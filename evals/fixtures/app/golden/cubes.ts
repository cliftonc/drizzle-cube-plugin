/**
 * Reference cubes for the eval fixture schema.
 * Used by scripts/validate-query.ts to validate query-writing evals, and as
 * the "server's cubes" that query/chart/dashboard prompts are written against.
 * Kept out of src/ so cube-authoring evals start from a schema with no cubes.
 */
import { eq } from 'drizzle-orm'
import { defineCube, type Cube } from 'drizzle-cube/server'
import { customers, orders, orderItems, products, events } from '../src/schema'

const tenant = (ctx: { securityContext: Record<string, unknown> }) =>
  ctx.securityContext.organisationId as number

let customersCube: Cube
let ordersCube: Cube
let orderItemsCube: Cube
let productsCube: Cube

customersCube = defineCube('Customers', {
  title: 'Customers',
  sql: (ctx) => ({ from: customers, where: eq(customers.organisationId, tenant(ctx)) }),
  joins: {
    Orders: { targetCube: () => ordersCube, relationship: 'hasMany', on: [{ source: customers.id, target: orders.customerId }] }
  },
  dimensions: {
    id: { name: 'id', type: 'number', sql: customers.id, primaryKey: true },
    name: { name: 'name', type: 'string', sql: customers.name },
    plan: { name: 'plan', type: 'string', sql: customers.plan },
    region: { name: 'region', type: 'string', sql: customers.region },
    country: { name: 'country', type: 'string', sql: customers.country },
    isActive: { name: 'isActive', type: 'boolean', sql: customers.isActive },
    createdAt: { name: 'createdAt', type: 'time', sql: customers.createdAt }
  },
  measures: {
    count: { name: 'count', title: 'Customers', type: 'count', sql: customers.id },
    activeCount: { name: 'activeCount', type: 'count', sql: customers.id, filters: [() => eq(customers.isActive, true)] }
  }
})

ordersCube = defineCube('Orders', {
  title: 'Orders',
  sql: (ctx) => ({ from: orders, where: eq(orders.organisationId, tenant(ctx)) }),
  joins: {
    Customers: { targetCube: () => customersCube, relationship: 'belongsTo', on: [{ source: orders.customerId, target: customers.id }] },
    OrderItems: { targetCube: () => orderItemsCube, relationship: 'hasMany', on: [{ source: orders.id, target: orderItems.orderId }] }
  },
  dimensions: {
    id: { name: 'id', type: 'number', sql: orders.id, primaryKey: true },
    status: { name: 'status', type: 'string', sql: orders.status },
    total: { name: 'total', type: 'number', sql: orders.total },
    createdAt: { name: 'createdAt', type: 'time', sql: orders.createdAt }
  },
  measures: {
    count: { name: 'count', type: 'count', sql: orders.id },
    revenue: { name: 'revenue', type: 'sum', sql: orders.total, format: 'currency' },
    avgOrderValue: { name: 'avgOrderValue', type: 'avg', sql: orders.total, format: 'currency' },
    medianOrderValue: { name: 'medianOrderValue', type: 'median', sql: orders.total, format: 'currency' },
    paidRevenue: { name: 'paidRevenue', type: 'sum', sql: orders.total, filters: [() => eq(orders.status, 'paid')] }
  }
})

orderItemsCube = defineCube('OrderItems', {
  sql: (ctx) => ({ from: orderItems, where: eq(orderItems.organisationId, tenant(ctx)) }),
  joins: {
    Orders: { targetCube: () => ordersCube, relationship: 'belongsTo', on: [{ source: orderItems.orderId, target: orders.id }] },
    Products: { targetCube: () => productsCube, relationship: 'belongsTo', on: [{ source: orderItems.productId, target: products.id }] }
  },
  dimensions: {
    id: { name: 'id', type: 'number', sql: orderItems.id, primaryKey: true }
  },
  measures: {
    unitsSold: { name: 'unitsSold', type: 'sum', sql: orderItems.quantity }
  }
})

productsCube = defineCube('Products', {
  sql: (ctx) => ({ from: products, where: eq(products.organisationId, tenant(ctx)) }),
  joins: {
    OrderItems: { targetCube: () => orderItemsCube, relationship: 'hasMany', on: [{ source: products.id, target: orderItems.productId }] }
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

export const eventsCube: Cube = defineCube('Events', {
  title: 'Product events',
  sql: (ctx) => ({ from: events, where: eq(events.organisationId, tenant(ctx)) }),
  meta: { eventStream: { bindingKey: 'Events.customerId', timeDimension: 'Events.timestamp' } },
  dimensions: {
    id: { name: 'id', type: 'number', sql: events.id, primaryKey: true },
    customerId: { name: 'customerId', type: 'number', sql: events.customerId },
    eventType: { name: 'eventType', type: 'string', sql: events.eventType },
    timestamp: { name: 'timestamp', type: 'time', sql: events.timestamp }
  },
  measures: {
    count: { name: 'count', type: 'count', sql: events.id },
    uniqueCustomers: { name: 'uniqueCustomers', type: 'countDistinct', sql: events.customerId }
  }
})

export const allCubes: Cube[] = [customersCube, ordersCube, orderItemsCube, productsCube, eventsCube]
