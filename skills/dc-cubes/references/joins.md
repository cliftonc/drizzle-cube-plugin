# Joins

Contents: [Join fields](#join-fields) · [Relationships](#relationships) · [Declare both directions](#declare-both-directions) · [Star schemas and fan-out](#star-schemas-and-fan-out) · [Many-to-many](#many-to-many-belongstomany) · [Target references](#target-references) · [Other options](#other-options) · [Full example](#full-example)

Cube joins let one query mix members from several cubes (`Orders.revenue` by `Customers.region`). The planner finds the join path, emits the SQL joins, and applies **each** cube's own `sql().where`, so every cube in the path stays tenant-scoped.

## Join fields

```ts
joins: {
  Customers: {                              // key: a label only; name it after the target
    targetCube: () => customersCube,        // cube | () => cube | 'CubeName'
    relationship: 'belongsTo',
    on: [{ source: orders.customerId, target: customers.id }]
  }
}
```

| Field | Notes |
|---|---|
| `targetCube` | This decides the join. The record key is ignored, and members are addressed by the target cube's name. |
| `relationship` | `'belongsTo' \| 'hasOne' \| 'hasMany' \| 'belongsToMany'`. |
| `on` | `[{ source, target, as? }]`. `source` is a column of **this** cube's table and `target` is a column of the target's table. Several entries are ANDed (composite keys). `as` is an optional comparator (default `eq`). |
| `sqlJoinType` | Overrides the default SQL join: `'inner' \| 'left' \| 'right' \| 'full'`. |
| `preferredFor` | `['CubeName', …]`: prefer this edge when routing to those cubes. |
| `through` | Only for `belongsToMany`. |

## Relationships

| Relationship | Declare on | Meaning | Default SQL join |
|---|---|---|---|
| `belongsTo` | the table holding the foreign key (Orders → Customers) | many-to-one | `INNER` (the FK is expected to exist) |
| `hasOne` | the parent (Customers → CustomerProfile) | one-to-zero-or-one | `LEFT` |
| `hasMany` | the parent (Customers → Orders) | one-to-many. It triggers fan-out protection. | `LEFT` |
| `belongsToMany` | either side of a junction table | many-to-many via `through` | `LEFT` (both hops) |

If a `belongsTo` FK is nullable, set `sqlJoinType: 'left'` so rows without a parent aren't dropped.

## Declare both directions

For every foreign key, put `belongsTo` on the child **and** `hasMany` on the parent.

The planner can traverse a join backwards when it looks for a path. But it picks the base (FROM) cube only from cubes whose **own declared** joins reach every other cube in the query. Here is what happens to `{ measures: ['Customers.count', 'Orders.count'], dimensions: ['Customers.name'] }` when there are two customers and only one of them has orders:

| Declared joins | Result |
|---|---|
| Only `Orders belongsTo Customers` | Orders is the base and the join is `INNER`. The customer without orders is missing, and `Customers.count` = 1. |
| Plus `Customers hasMany Orders` | Customers is the base and the join is `LEFT`. Both customers appear, `Customers.count` = 2, and `Orders.count` is `null` for the second customer. |

## Star schemas and fan-out

A fact cube (OrderItems) `belongsTo` each dimension-like cube (Orders, Products). Each of those declares `hasMany` back to the fact. With both directions in place:

- `Products.category` × `OrderItems.units` starts from Products and reaches OrderItems through its `hasMany`.
- `Orders.revenue` × `OrderItems.units` doesn't double-count `revenue`. When a query crosses a `hasMany`, the planner pre-aggregates the affected cubes' measures in CTEs, keyed on the join columns and `primaryKey` dimensions, and then joins the results. This is why every cube needs a plain-column `primaryKey`.
- Two facts that share a dimension (Orders and Events, both under Customers) work the same way. Declare `hasMany` from Customers to each fact.

`countDistinct` is safe across fan-out without any help. `sum`, `count` and `avg` depend on the protection above, so don't turn it off by giving `hasMany` edges the wrong relationship.

## Many-to-many (belongsToMany)

Use `belongsToMany` when a junction table only links two cubes and has no measures of its own. If the junction carries data (quantity, price), model it as its own fact cube instead (see the star schema above).

```ts
Products: {
  targetCube: () => productsCube,
  relationship: 'belongsToMany',
  on: [],                                   // unused for belongsToMany, but required by the type
  through: {
    table: orderItems,
    sourceKey: [{ source: orders.id, target: orderItems.orderId }],       // this cube → junction
    targetKey: [{ source: orderItems.productId, target: products.id }],   // junction → target
    securitySql: (securityContext) =>
      eq(orderItems.organisationId, securityContext.organisationId as number)
  }
}
```

- `securitySql` receives the **security context itself**, not `ctx`, and returns `SQL | SQL[]`. Always set it: the junction table isn't a cube, so nothing else scopes it.
- `belongsToMany` edges are **not** traversed in reverse. If you need Products → Orders as well, declare a second `belongsToMany` on Products with the keys swapped.

## Target references

| Form | Use when | Caveat |
|---|---|---|
| `() => ordersCube` + `let ordersCube: Cube` forward declaration | Cubes in one module that reference each other | Assign every forward-declared variable before registration. |
| `ordersCube` (direct) | The target is already defined and never points back | It is `undefined` if referenced before assignment, which is why mutual joins need a thunk. |
| `'Orders'` (string) | Cubes split across files, or per-tenant cube sets where the target differs by tenant | It is resolved against the registered (per-tenant) cubes at query time. An unknown name logs a warning and the join is **skipped**. Call `semanticLayer.validateCubeReferences()` after registering to fail fast on typos. |

## Other options

- **Composite keys:** list several pairs in `on`, e.g. `[{ source: a.orgId, target: b.orgId }, { source: a.code, target: b.code }]`.
- **Non-equality join:** `{ source: events.timestamp, target: customers.createdAt, as: (source, target) => gte(source, target) }`.
- **`preferredFor`:** when two paths reach the same cube (Employees → Departments → Teams vs Employees → EmployeeTeams → Teams), add `preferredFor: ['Teams']` to the first hop of the path you mean. Otherwise the planner picks the shortest path, which may have the wrong semantics.
- **Intra-cube table joins** (`sql: () => ({ from, joins: [{ table, on, type }] })`) are a different thing. They enrich one cube with columns from a lookup table and aren't cube joins (see `dimensions.md`).

## Full example

A star schema with Orders and Products around the OrderItems fact:

```ts
import { eq, sql } from 'drizzle-orm'
import { defineCube } from 'drizzle-cube/server'
import type { Cube, QueryContext } from 'drizzle-cube/server'
import { orders, orderItems, products } from './schema'

function orgId(ctx: QueryContext): number {
  const id = ctx.securityContext.organisationId
  if (typeof id !== 'number') throw new Error('securityContext.organisationId missing')
  return id
}

let ordersCube: Cube
let orderItemsCube: Cube
let productsCube: Cube

ordersCube = defineCube('Orders', {
  sql: (ctx) => ({ from: orders, where: eq(orders.organisationId, orgId(ctx)) }),
  joins: {
    OrderItems: {
      targetCube: () => orderItemsCube,
      relationship: 'hasMany',
      on: [{ source: orders.id, target: orderItems.orderId }]
    }
  },
  dimensions: {
    id: { name: 'id', type: 'number', sql: orders.id, primaryKey: true },
    status: { name: 'status', type: 'string', sql: orders.status },
    createdAt: { name: 'createdAt', type: 'time', sql: orders.createdAt }
  },
  measures: {
    count: { name: 'count', type: 'count', sql: orders.id },
    revenue: { name: 'revenue', type: 'sum', sql: orders.total }
  }
})

orderItemsCube = defineCube('OrderItems', {
  sql: (ctx) => ({ from: orderItems, where: eq(orderItems.organisationId, orgId(ctx)) }),
  joins: {
    Orders: {
      targetCube: () => ordersCube,
      relationship: 'belongsTo',
      on: [{ source: orderItems.orderId, target: orders.id }]
    },
    Products: {
      targetCube: () => productsCube,
      relationship: 'belongsTo',
      on: [{ source: orderItems.productId, target: products.id }]
    }
  },
  dimensions: {
    id: { name: 'id', type: 'number', sql: orderItems.id, primaryKey: true, shown: false }
  },
  measures: {
    units: { name: 'units', type: 'sum', sql: orderItems.quantity },
    lineRevenue: {
      name: 'lineRevenue',
      type: 'sum',
      sql: sql`${orderItems.quantity} * ${orderItems.unitPrice}`
    }
  }
})

productsCube = defineCube('Products', {
  sql: (ctx) => ({ from: products, where: eq(products.organisationId, orgId(ctx)) }),
  joins: {
    OrderItems: {
      targetCube: () => orderItemsCube,
      relationship: 'hasMany',
      on: [{ source: products.id, target: orderItems.productId }]
    }
  },
  dimensions: {
    id: { name: 'id', type: 'number', sql: products.id, primaryKey: true },
    name: { name: 'name', type: 'string', sql: products.name },
    category: { name: 'category', type: 'string', sql: products.category }
  },
  measures: {
    count: { name: 'count', type: 'count', sql: products.id },
    avgPrice: { name: 'avgPrice', type: 'avg', sql: products.price }
  }
})

export const allCubes = [ordersCube, orderItemsCube, productsCube]
```
