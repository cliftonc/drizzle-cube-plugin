# Dimensions and cube-level options

Contents: [Dimension fields](#dimension-fields) · [SQL forms](#sql-forms) · [Time dimensions](#time-dimensions) · [Hierarchies](#hierarchies) · [Cube-level options](#cube-level-options) · [Event streams](#event-streams-funnels-flows-retention) · [Full example](#full-example)

## Dimension fields

| Field | Notes |
|---|---|
| `name` | Same string as the record key. The member is `Cube.key`. |
| `type` | `'string' \| 'number' \| 'time' \| 'boolean'`. It drives the filter operators, the UI widgets and date handling. Numeric IDs are `number`. |
| `sql` | A column, a `sql\`…\`` expression, or `(ctx) => column \| SQL`. |
| `primaryKey` | `true` on the grain column. Used for fan-out de-duplication. It must be a plain column, not a function (see SKILL.md rule 4). |
| `title`, `description`, `synonyms` | Labels and AI matching hints. `title` defaults to the key. |
| `shown` | `false` removes it from `/meta`, the field picker and AI prompts. Queries, filters, `drillMembers` and join keys can still use it. Use it for surrogate IDs and foreign keys. |
| `granularities` | Time dimensions only. See below. |
| `format`, `meta` | Accepted, but 0.9.6 doesn't pass them to `/meta` or result annotations. Handle display formatting in chart config (**dc-charts**). |
| `correlatesOn` | Set by `buildAttributeDimensions`. You rarely set it by hand (see `eav-attributes.md`). |

## SQL forms

| Need | `sql` |
|---|---|
| Plain column | `customers.region` |
| Derived value | `` sql`COALESCE(${customers.plan}, 'free')` `` |
| Boolean flag | `` sql`${customers.plan} IN ('pro', 'enterprise')` `` with `type: 'boolean'` |
| Bucketing | `` sql`CASE WHEN ${orders.total} >= 100 THEN 'large' ELSE 'small' END` `` |
| JSON field (Postgres) | `` sql`${events.properties}->>'plan'` `` |
| Cast in the engine's dialect | `(ctx) => ctx.cast(col, 'integer' \| 'decimal' \| 'timestamp')` |
| Cast free text safely | `(ctx) => ctx.tryCast(col, 'decimal')`, which yields `NULL` for unparseable rows instead of failing the query |

Always interpolate columns with `${col}` inside `sql` templates. Never concatenate strings: interpolation keeps the column references and parameters that make the SQL injection-safe. Expressions are engine-specific (`split_part`, `->>`), so write them for your database.

## Time dimensions

- Give timestamps and dates `type: 'time'`. Queries pick a granularity through `timeDimensions` (see **dc-queries**).
- If you leave out `granularities`, the advertised set is `['year', 'quarter', 'month', 'week', 'day', 'hour']`. Restrict it for date-only columns (`['year', 'quarter', 'month', 'week', 'day']`), or add `'minute'` / `'second'` for event logs.
- Model one time dimension per meaningful timestamp (`createdAt`, `paidAt`). You don't need a separate dimension per granularity.

## Hierarchies

Hierarchies are ordered drill paths over **this cube's** dimension keys, from coarsest to finest. A dimension may appear in several hierarchies, and a hidden (`shown: false`) level is dropped from the metadata.

```ts
hierarchies: {
  geography: { name: 'geography', title: 'Geography', levels: ['region', 'country'] }
}
```

## Cube-level options

| Option | Notes |
|---|---|
| `defineCube(name, def)` | `name` is the cube name used in every member reference. Use PascalCase and keep it stable, because saved dashboards store it. |
| `sql: (ctx) => ({ from, where?, joins? })` | `from` accepts a Drizzle table, view, subquery (`db.select()….as('x')`) or `SQL`. `where` holds the tenant filter plus any permanent row filter (combine them with `and(…)`). `joins` holds intra-cube table joins, `[{ table, on, type? }]`, for pulling in columns from a lookup table without making it a cube. Each joined table needs its own tenant condition in `where` or `on`. |
| `ctx` | `ctx.securityContext` (from your server's `extractSecurityContext`), `ctx.db`, and `ctx.cast` / `ctx.tryCast`. |
| `title`, `description`, `exampleQuestions` | Shown in the UI. The AI agent uses them to pick cubes. |
| `hierarchies` | See above. |
| `meta` | Free-form. `meta.eventStream` has a special meaning (next section). |
| `public: true` | Only for genuinely shared, non-tenant data. It suppresses the "cube has no security filtering" warning that is logged when `where` is missing. |

There are no `segments`. For a reusable subset, use a filtered measure, or a dimension that users filter on.

## Event streams (funnels, flows, retention)

Funnel, flow and retention analysis in the Analysis Builder only offer cubes that declare `meta.eventStream`. Both values are fully qualified dimension names on the same cube:

```ts
meta: {
  eventStream: {
    bindingKey: 'Events.customerId',   // the entity that moves through steps
    timeDimension: 'Events.timestamp'  // ordering of events
  }
}
```

The cube also needs the matching dimensions and a string dimension such as `eventType` for step filters.

## Full example

```ts
import { and, eq, gte, sql } from 'drizzle-orm'
import { defineCube } from 'drizzle-cube/server'
import type { QueryContext } from 'drizzle-cube/server'
import { customers, events } from './schema'

function orgId(ctx: QueryContext): number {
  const id = ctx.securityContext.organisationId
  if (typeof id !== 'number') throw new Error('securityContext.organisationId missing')
  return id
}

export const customersCube = defineCube('Customers', {
  sql: (ctx) => ({
    from: customers,
    where: eq(customers.organisationId, orgId(ctx))
  }),
  hierarchies: {
    geography: { name: 'geography', title: 'Geography', levels: ['region', 'country'] }
  },
  dimensions: {
    id: { name: 'id', type: 'number', sql: customers.id, primaryKey: true, shown: false },
    name: { name: 'name', type: 'string', sql: customers.name },
    region: { name: 'region', type: 'string', sql: customers.region },
    country: { name: 'country', type: 'string', sql: customers.country },
    plan: {
      name: 'plan',
      type: 'string',
      sql: sql`COALESCE(${customers.plan}, 'free')`,
      synonyms: ['tier', 'subscription']
    },
    isPaying: {
      name: 'isPaying',
      type: 'boolean',
      sql: sql`${customers.plan} IN ('pro', 'enterprise')`
    },
    emailDomain: {
      name: 'emailDomain',
      type: 'string',
      sql: sql`split_part(${customers.email}, '@', 2)`,
      description: 'Domain part of the customer email'
    },
    createdAt: {
      name: 'createdAt',
      title: 'Signup date',
      type: 'time',
      sql: customers.createdAt,
      granularities: ['year', 'quarter', 'month', 'week', 'day']
    }
  },
  measures: {
    count: { name: 'count', type: 'count', sql: customers.id }
  }
})

export const eventsCube = defineCube('Events', {
  description: 'Product analytics events (signup, view_pricing, upgrade, ...)',
  sql: (ctx) => ({
    from: events,
    // Tenant filter plus a permanent row filter
    where: and(
      eq(events.organisationId, orgId(ctx)),
      gte(events.timestamp, sql`now() - interval '2 years'`)
    )
  }),
  meta: {
    eventStream: { bindingKey: 'Events.customerId', timeDimension: 'Events.timestamp' }
  },
  dimensions: {
    id: { name: 'id', type: 'number', sql: events.id, primaryKey: true, shown: false },
    customerId: { name: 'customerId', type: 'number', sql: events.customerId },
    eventType: { name: 'eventType', type: 'string', sql: events.eventType },
    plan: { name: 'plan', type: 'string', sql: sql`${events.properties}->>'plan'` },
    timestamp: {
      name: 'timestamp',
      type: 'time',
      sql: events.timestamp,
      granularities: ['month', 'week', 'day', 'hour', 'minute']
    }
  },
  measures: {
    count: { name: 'count', type: 'count', sql: events.id },
    uniqueCustomers: { name: 'uniqueCustomers', type: 'countDistinct', sql: events.customerId }
  }
})
```
