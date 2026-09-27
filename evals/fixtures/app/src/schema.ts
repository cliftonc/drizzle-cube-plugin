/**
 * Eval fixture schema: a small multi-tenant SaaS / e-commerce app.
 * Every table carries organisationId - the tenant key.
 */
import { pgTable, integer, text, real, boolean, timestamp, jsonb } from 'drizzle-orm/pg-core'

export const organisations = pgTable('organisations', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  name: text('name').notNull()
})

export const customers = pgTable('customers', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  organisationId: integer('organisation_id').notNull(),
  name: text('name').notNull(),
  email: text('email'),
  plan: text('plan'),            // 'free' | 'pro' | 'enterprise'
  region: text('region'),        // 'EU' | 'NA' | 'APAC'
  country: text('country'),
  isActive: boolean('is_active').default(true),
  createdAt: timestamp('created_at').defaultNow().notNull()
})

export const products = pgTable('products', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  organisationId: integer('organisation_id').notNull(),
  name: text('name').notNull(),
  category: text('category'),
  price: real('price')
})

export const orders = pgTable('orders', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  organisationId: integer('organisation_id').notNull(),
  customerId: integer('customer_id').notNull(),
  status: text('status').notNull(), // 'pending' | 'paid' | 'refunded'
  total: real('total').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull()
})

export const orderItems = pgTable('order_items', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  organisationId: integer('organisation_id').notNull(),
  orderId: integer('order_id').notNull(),
  productId: integer('product_id').notNull(),
  quantity: integer('quantity').notNull(),
  unitPrice: real('unit_price').notNull()
})

// Product analytics event stream (signup, view_pricing, start_trial, upgrade, ...)
export const events = pgTable('events', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  organisationId: integer('organisation_id').notNull(),
  customerId: integer('customer_id').notNull(),
  eventType: text('event_type').notNull(),
  properties: jsonb('properties'),
  timestamp: timestamp('timestamp').notNull()
})

export const schema = { organisations, customers, products, orders, orderItems, events }
export type Schema = typeof schema
