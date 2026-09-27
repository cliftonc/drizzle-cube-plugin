# Measures

Contents: [Fields](#fields) · [Types](#types) · [Filtered measures](#filtered-measures) · [Calculated measures](#calculated-measures) · [Statistical measures](#statistical-measures) · [Window measures](#window-measures) · [Full example](#full-example)

## Fields

| Field | Notes |
|---|---|
| `name` | Same string as the record key. |
| `type` | See [Types](#types). |
| `sql` | A column, a `sql\`…\`` expression, or `(ctx) => column \| SQL`. Required for every type except `calculated` and post-aggregation window measures. |
| `title`, `description`, `synonyms` | Shown in the UI and used by the AI agent to match natural language ("sales" → `revenue`). |
| `filters` | `Array<(ctx) => SQL>`. The filters are ANDed and compiled to `AGG(CASE WHEN … THEN sql END)`. |
| `calculatedSql`, `dependencies` | Only for `type: 'calculated'`. `dependencies` is auto-detected from the template. |
| `statisticalConfig` | `{ percentile?: 0–100, useSample?: boolean }`. |
| `windowConfig` | See [Window measures](#window-measures). |
| `drillMembers` | Dimensions shown when a user drills into a value. They can be cross-cube (`'Customers.name'`), and bare names are qualified with this cube's name. |
| `shown` | `false` hides the measure from `/meta`, the field picker and AI prompts. It stays queryable and usable as a dependency. |
| `format` | Typed as `'currency' \| 'percent' \| 'number' \| 'integer'`, but 0.9.6 doesn't pass it to metadata or result annotations. Set display formatting in the chart config instead (**dc-charts** skill). |

Don't use `rollingWindow`: it is declared in the types but nothing reads it. For trailing windows, use `movingSum`/`movingAvg`.

## Types

| Type | SQL | Notes |
|---|---|---|
| `count` | `COUNT(sql)` | Point `sql` at the primary key. |
| `countDistinct` | `COUNT(DISTINCT sql)` | Unique customers, etc. It stays correct across fan-out. |
| `sum`, `avg`, `min`, `max` | as named | Under `hasMany` fan-out the planner pre-aggregates them, and it re-derives `avg` as a weighted average. |
| `number` | `sql` as written, unwrapped | `sql` must already be an aggregate (`sql\`SUM(…) / NULLIF(COUNT(…), 0)\``). When pre-aggregated it is re-combined with `SUM`, so ratios break under fan-out. Prefer `calculated` for ratios. |
| `calculated` | template over other measures | See [Calculated measures](#calculated-measures). |
| `stddev`, `stddevSamp`, `variance`, `varianceSamp` | population / sample | `useSample: true` on `stddev`/`variance` has the same effect as the `Samp` types. |
| `percentile`, `median`, `p95`, `p99` | `PERCENTILE_CONT`-style | `percentile` reads `statisticalConfig.percentile` (default 50). |
| `lag`, `lead`, `rank`, `denseRank`, `rowNumber`, `ntile`, `firstValue`, `lastValue`, `movingAvg`, `movingSum` | window function | See [Window measures](#window-measures). |
| ~~`countDistinctApprox`~~, ~~`runningTotal`~~ | falls through to `COUNT(sql)` | They are accepted by the type but not implemented. Don't use them. |

Engine gaps: when an engine can't run a statistical type, it returns `NULL` and logs a warning instead of failing:

| Engine | Returns NULL for |
|---|---|
| SQLite | stddev/variance family, all percentiles |
| MySQL / SingleStore | percentiles (`percentile`, `median`, `p95`, `p99`) |
| Postgres, DuckDB, Snowflake, Databend | none |

## Filtered measures

Conditional aggregation over the same table. Each filter is a function, so it can read `ctx` (for example, `ctx.securityContext`):

```ts
paidRevenue: {
  name: 'paidRevenue',
  type: 'sum',
  sql: orders.total,
  filters: [() => eq(orders.status, 'paid')]
}
```

`count` with a filter counts only the matching rows, because the `CASE` yields `NULL` for the others.

## Calculated measures

`calculatedSql` is a SQL template in which `{member}` stands for another measure's aggregated expression.

- `{revenue}` is a measure on the same cube. `{Customers.count}` is a measure on another cube, and the query has to be able to join to it.
- Always guard division with `NULLIF(…, 0)`. Multiply by `1.0` when both sides are integer counts, or integer division truncates on Postgres/SQLite.
- Calculated measures can reference other calculated measures. `registerCube` rejects missing dependencies, self and circular references, and malformed templates.
- For cross-cube references, register the referenced cube **first**. `registerCube` checks dependencies against the cubes registered so far, so registering Orders before Customers throws `references unknown cube 'Customers'`. Ordering your `allCubes` array with dependencies first is enough.
- Text outside `{…}` goes into the SQL verbatim, as raw SQL. Keep it to arithmetic and SQL functions, and never build the template from user input.

```ts
refundRate: {
  name: 'refundRate',
  type: 'calculated',
  calculatedSql: '1.0 * {refundedCount} / NULLIF({count}, 0)'
}
```

## Statistical measures

```ts
medianOrder: { name: 'medianOrder', type: 'median', sql: orders.total },
p90Order: { name: 'p90Order', type: 'percentile', sql: orders.total, statisticalConfig: { percentile: 90 } },
orderStddev: { name: 'orderStddev', type: 'stddevSamp', sql: orders.total }
```

## Window measures

There are two modes, and which one you get depends on whether `windowConfig.measure` is set.

| Mode | Set | Behaviour |
|---|---|---|
| **Post-aggregation** (usual) | `windowConfig.measure: 'revenue'` and no `sql` | Aggregates the base measure by the query's dimensions and time granularity first, then applies the window over those result rows. The base measure is added to the query automatically. Use it for period-over-period, moving averages over months, and ranking groups. |
| Row-level | `sql` + `windowConfig` with no `measure` | Applies the window per source row. Use it for ungrouped listings. |

`windowConfig` fields:

| Field | Meaning |
|---|---|
| `measure` | Base measure name (`'revenue'` or `'Orders.revenue'`). |
| `operation` | `'raw' \| 'difference' \| 'ratio' \| 'percentChange'`. Defaults to `difference` for `lag`/`lead` and `raw` for the rest. |
| `orderBy` | `[{ field, direction }]`. `field` is a dimension key (a time dimension in the query uses its granularity) or the base measure name (for ranks). If you leave it out, the first time dimension in the query is used. |
| `partitionBy` | Dimension keys on this cube. |
| `offset`, `defaultValue` | For `lag`/`lead` (offset defaults to 1). |
| `nTile` | Bucket count for `ntile` (default 4). |
| `frame` | `{ type: 'rows' \| 'range', start: n \| 'unbounded', end: n \| 'current' \| 'unbounded' }`. A number for `start` means n PRECEDING, and a number for `end` means n FOLLOWING. |

```ts
revenueChange: {
  name: 'revenueChange',
  title: 'Revenue vs previous period',
  type: 'lag',
  windowConfig: {
    measure: 'revenue',
    operation: 'percentChange',
    orderBy: [{ field: 'createdAt', direction: 'asc' }]
  }
}
```

## Full example

Every type above on one cube:

```ts
import { eq, sql } from 'drizzle-orm'
import { defineCube } from 'drizzle-cube/server'
import type { Measure } from 'drizzle-cube/server'
import { orders } from './schema'

const measures: Record<string, Measure> = {
  count: { name: 'count', type: 'count', sql: orders.id },
  buyers: { name: 'buyers', title: 'Buying customers', type: 'countDistinct', sql: orders.customerId },
  revenue: { name: 'revenue', type: 'sum', sql: orders.total, synonyms: ['sales'] },
  largestOrder: { name: 'largestOrder', type: 'max', sql: orders.total },
  paidRevenue: {
    name: 'paidRevenue',
    type: 'sum',
    sql: orders.total,
    filters: [() => eq(orders.status, 'paid')]
  },
  refundedCount: {
    name: 'refundedCount',
    type: 'count',
    sql: orders.id,
    filters: [() => eq(orders.status, 'refunded')]
  },
  refundRate: {
    name: 'refundRate',
    type: 'calculated',
    calculatedSql: '1.0 * {refundedCount} / NULLIF({count}, 0)'
  },
  // Cross-cube: needs a Customers cube with a `count` measure, joined to Orders
  revenuePerCustomer: {
    name: 'revenuePerCustomer',
    type: 'calculated',
    calculatedSql: '{revenue} / NULLIF({Customers.count}, 0)'
  },
  paidShare: {
    name: 'paidShare',
    type: 'number',
    sql: sql`SUM(CASE WHEN ${orders.status} = 'paid' THEN ${orders.total} ELSE 0 END) / NULLIF(SUM(${orders.total}), 0)`
  },
  medianOrder: { name: 'medianOrder', type: 'median', sql: orders.total },
  p90Order: { name: 'p90Order', type: 'percentile', sql: orders.total, statisticalConfig: { percentile: 90 } },
  orderStddev: { name: 'orderStddev', type: 'stddevSamp', sql: orders.total },
  revenueChange: {
    name: 'revenueChange',
    type: 'lag',
    windowConfig: {
      measure: 'revenue',
      operation: 'percentChange',
      orderBy: [{ field: 'createdAt', direction: 'asc' }]
    }
  },
  revenue3PeriodAvg: {
    name: 'revenue3PeriodAvg',
    type: 'movingAvg',
    windowConfig: {
      measure: 'revenue',
      orderBy: [{ field: 'createdAt', direction: 'asc' }],
      frame: { type: 'rows', start: 2, end: 'current' }
    }
  },
  revenueRank: {
    name: 'revenueRank',
    type: 'rank',
    windowConfig: { measure: 'revenue', orderBy: [{ field: 'revenue', direction: 'desc' }] }
  }
}

export const ordersCube = defineCube('Orders', {
  sql: (ctx) => ({
    from: orders,
    where: eq(orders.organisationId, Number(ctx.securityContext.organisationId))
  }),
  dimensions: {
    id: { name: 'id', type: 'number', sql: orders.id, primaryKey: true },
    status: { name: 'status', type: 'string', sql: orders.status },
    createdAt: { name: 'createdAt', type: 'time', sql: orders.createdAt }
  },
  measures
})
```

The `Number(...)` here is shorthand. In real code, use a guard that throws on a missing value, like `orgId()` in SKILL.md.
