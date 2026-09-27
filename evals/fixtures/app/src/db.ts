import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { schema } from './schema'

export const db = drizzle(postgres(process.env.DATABASE_URL ?? 'postgres://localhost/app'), { schema })
