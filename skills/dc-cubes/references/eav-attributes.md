# Custom fields (EAV attributes)

Suppose tenants define their own fields ("Account manager", "Contract value"), and your app stores one row per (record, attribute) in a value table. `buildAttributeDimensions` turns each attribute into an ordinary dimension that you can filter, sort, group, drill and export like any other.

## Options

| Option | Notes |
|---|---|
| `attributes` | `AttributeDefinition[]` = `{ id, name, valueType? }`, loaded from your attribute-definition table. |
| `valueTable` | The junction/value table. |
| `recordKey` | The primary key of the record being extended (`customers.id`). |
| `foreignKey` | The value-table column that points at the record. |
| `attributeKey` | The value-table column that identifies the attribute. |
| `valueColumn` | The value-table column that holds the value (usually text). |
| `security` | **Required**, `(ctx) => SQL`. It is applied inside every subquery, because the subquery reads the value table directly and would otherwise see every tenant's values. |
| `types` | `{ [attributeId]: 'string' \| 'number' \| 'time' }`. Overrides `valueType`. |
| `namePrefix` | Defaults to `attr_`. |
| `shown` | Passed through to every generated dimension. |

## Behaviour to know

- **Member names come from the attribute id** (`Customers.attr_42`), and `name` becomes the `title`. Renaming an attribute changes its label without breaking saved dashboards.
- **Set `valueType` for anything that isn't text.** Filtering and sorting run in SQL, so an untyped number sorts `100` before `9`. `number` and `time` values are cast with `tryCast`, so one bad value gives `NULL` for that row instead of a failed query.
- Each dimension is a correlated `(SELECT … LIMIT 1)` subquery. Duplicate (record, attribute) rows don't error.
- **Grouped queries group per record.** The builder sets `correlatesOn: recordKey`, so the record key is added to `GROUP BY`. That makes "count customers by attribute" count records at record grain. It doesn't collapse into one row per attribute value. To aggregate freely *by* an attribute, pivot it into a real column with a database view and model the view as a cube.
- Performance: projecting a page of rows is cheap, but filtering and sorting on an attribute scan the base table. That's fine up to tens of thousands of rows. Beyond that, use a pivoted view.
- **Attributes are per tenant, so the cube is too.** Build one cube per organisation at startup (and whenever attribute definitions change), and register it with `registerCubeSet(String(orgId), [...])` plus a `contextToCubeSetId` option that maps the security context to that id. The **dc-server-setup** skill covers that registration. Don't register one tenant's attribute cube as the shared base cube, because every tenant would then see that tenant's field names.

## Example

```ts
import { eq } from 'drizzle-orm'
import { pgTable, integer, text } from 'drizzle-orm/pg-core'
import { defineCube, buildAttributeDimensions } from 'drizzle-cube/server'
import type { AttributeDefinition, Cube, QueryContext } from 'drizzle-cube/server'
import { customers } from './schema'
import { db } from './db'

// App-owned tables: attribute definitions + one value row per (customer, attribute)
export const customerAttributes = pgTable('customer_attributes', {
  id: integer('id').primaryKey(),
  organisationId: integer('organisation_id').notNull(),
  name: text('name').notNull(),
  valueType: text('value_type').$type<'string' | 'number' | 'time'>()
})

export const customerAttributeValues = pgTable('customer_attribute_values', {
  organisationId: integer('organisation_id').notNull(),
  customerId: integer('customer_id').notNull(),
  attributeId: integer('attribute_id').notNull(),
  value: text('value')
})

function orgId(ctx: QueryContext): number {
  const id = ctx.securityContext.organisationId
  if (typeof id !== 'number') throw new Error('securityContext.organisationId missing')
  return id
}

export async function loadAttributes(organisationId: number): Promise<AttributeDefinition[]> {
  const rows = await db
    .select()
    .from(customerAttributes)
    .where(eq(customerAttributes.organisationId, organisationId))
  return rows.map((r) => ({ id: r.id, name: r.name, valueType: r.valueType ?? undefined }))
}

// Build the tenant's Customers cube with one dimension per custom field
export function buildCustomersCube(attributes: AttributeDefinition[]): Cube {
  return defineCube('Customers', {
    sql: (ctx) => ({ from: customers, where: eq(customers.organisationId, orgId(ctx)) }),
    dimensions: {
      id: { name: 'id', type: 'number', sql: customers.id, primaryKey: true },
      name: { name: 'name', type: 'string', sql: customers.name },
      ...buildAttributeDimensions({
        attributes,
        valueTable: customerAttributeValues,
        recordKey: customers.id,
        foreignKey: customerAttributeValues.customerId,
        attributeKey: customerAttributeValues.attributeId,
        valueColumn: customerAttributeValues.value,
        security: (ctx) => eq(customerAttributeValues.organisationId, orgId(ctx))
      })
    },
    measures: {
      count: { name: 'count', type: 'count', sql: customers.id }
    }
  })
}
```

Usage: `buildCustomersCube(await loadAttributes(orgId))`, registered as that org's cube set (see **dc-server-setup**).
