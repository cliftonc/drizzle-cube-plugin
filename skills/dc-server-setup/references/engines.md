# Database engines

Pass `engineType` on every non-SQLite setup, whether on the compiler or the adapter. Auto-detection returns `sqlite` when the Drizzle instance has `all` and `run`. Anything else with `execute` becomes `postgres`. MySQL, SingleStore, DuckDB, Databend and Snowflake are never detected: without `engineType` they get Postgres SQL and fail at query time.

## Engine table

| Engine | Install | Table builders | `engineType` |
|---|---|---|---|
| PostgreSQL | `postgres` (postgres-js) | `drizzle-orm/pg-core` | `'postgres'` |
| Neon / node-postgres | `@neondatabase/serverless` or `pg` | `drizzle-orm/pg-core` | `'postgres'` (see type gap below) |
| MySQL 8.0.14+ | `mysql2` | `drizzle-orm/mysql-core` | `'mysql'` |
| SingleStore | `mysql2` | `drizzle-orm/singlestore-core` | `'singlestore'` |
| SQLite | `better-sqlite3` | `drizzle-orm/sqlite-core` | `'sqlite'` (detected automatically, but set it anyway) |
| DuckDB | `@duckdb/node-api` `@leonardovida-md/drizzle-neo-duckdb` | `drizzle-orm/pg-core` | `'duckdb'` |
| Databend | `databend-driver` `drizzle-databend` | `drizzle-orm/pg-core` | `'databend'` |
| Snowflake | `snowflake-sdk` `drizzle-snowflake` | `snowflakeTable` etc. from `drizzle-snowflake` | `'snowflake'` |

## Creating the Drizzle instance

Each block below is a complete `db.ts` for one engine. Add `{ schema }` (for SQLite, MySQL, SingleStore, DuckDB and Databend, as the second `drizzle()` argument; for Snowflake, inside the options object), then pass `db` with the matching `engineType` to the compiler or adapter.

```ts
// PostgreSQL: postgres-js, the tested default
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
export const db = drizzle(postgres(process.env.DATABASE_URL ?? 'postgres://localhost/app'))   // engineType: 'postgres'
```

```ts
// MySQL: a pool or a single connection; mode 'default'
import mysql from 'mysql2/promise'
import { drizzle } from 'drizzle-orm/mysql2'
export const db = drizzle(mysql.createPool(process.env.DATABASE_URL ?? 'mysql://localhost/app'), { mode: 'default' }) // 'mysql'
```

```ts
// SingleStore
import mysql from 'mysql2/promise'
import { drizzle } from 'drizzle-orm/singlestore'
export const db = drizzle(mysql.createPool(process.env.DATABASE_URL ?? 'mysql://localhost/app'))  // 'singlestore'
```

```ts
// SQLite
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
export const db = drizzle(new Database('analytics.db'))                                          // 'sqlite'
```

```ts
// DuckDB: open ONE instance per file per process and reuse it; opening the same file twice can hang or fail
import { DuckDBInstance } from '@duckdb/node-api'
import { drizzle } from '@leonardovida-md/drizzle-neo-duckdb'
const instance = await DuckDBInstance.create('analytics.duckdb')
export const db = drizzle(await instance.connect())                                              // 'duckdb'
```

```ts
// Databend: drizzle() with a DSN string is async
import { drizzle } from 'drizzle-databend'
export const db = await drizzle(process.env.DATABEND_DSN ?? 'databend://user:pass@localhost:8000/default?sslmode=disable') // 'databend'
```

```ts
// Snowflake: async; the session flag makes quoted identifiers match
import { drizzle } from 'drizzle-snowflake'
export const db = await drizzle({
  connection: {
    account: process.env.SNOWFLAKE_ACCOUNT ?? '',
    username: process.env.SNOWFLAKE_USER ?? '',
    password: process.env.SNOWFLAKE_PASSWORD ?? '',
    database: 'ANALYTICS',
    warehouse: 'COMPUTE_WH',
    schema: 'PUBLIC'
  },
  initStatements: ['ALTER SESSION SET QUOTED_IDENTIFIERS_IGNORE_CASE = TRUE']
})                                                                                               // 'snowflake'
```

These pairings match drizzle-cube's own test setups. The Snowflake flag matters: without it, drizzle-snowflake's quoted lowercase column names don't match Snowflake's uppercase identifiers in cross-CTE references. Some older docs show `drizzle-orm/snowflake-sdk`, which is wrong; use `drizzle-snowflake`.

### Type gap: node-postgres and Neon

In 0.9.6, `drizzle-orm/node-postgres`, `drizzle-orm/neon-serverless` and `drizzle-orm/neon-http` instances **fail to typecheck** against the `drizzle` option. Their `execute()` resolves to `{ rows }`, and the declared type expects an array. The Postgres executor unwraps `{ rows }` at runtime, so they work. The mismatch is only in the types. Prefer postgres-js. If you must use one of these drivers, cast once at the boundary:

```ts
import { Pool } from '@neondatabase/serverless'
import { drizzle } from 'drizzle-orm/neon-serverless'
import { SemanticLayerCompiler } from 'drizzle-cube/server'
import type { DrizzleDatabase } from 'drizzle-cube/server'

const neonDb = drizzle(new Pool({ connectionString: process.env.DATABASE_URL }))
// Type-only mismatch in 0.9.6: execute() resolves to { rows }, the executor unwraps it at runtime.
export const semanticLayer = new SemanticLayerCompiler({
  drizzle: neonDb as unknown as DrizzleDatabase,
  engineType: 'postgres'
})
```

## Feature support by engine

| Feature | Limitation |
|---|---|
| Flow queries (Sankey paths) | **Not on SQLite**; validation rejects them. DuckDB, Databend and Snowflake can't use LATERAL here, so `joinStrategy: 'auto'` falls back to window functions and an explicit `'lateral'` is rejected. |
| Retention queries | **Not on SQLite, MySQL or SingleStore**; validation rejects them. Supported on Postgres and DuckDB. Databend and Snowflake are not blocked, but they have less test coverage. |
| `percentile` / `median` / `p95` / `p99` measures, funnel time-to-convert percentiles | MySQL, SingleStore and SQLite degrade to NULL. Databend **throws**. Postgres, DuckDB and Snowflake are supported. |
| `rlsSetup` | Needs `db.transaction`; it throws if the driver has none. Transaction-scoped settings (`set_config(..., true)` / `SET LOCAL`) are a Postgres feature. `neon-http` has no interactive transactions, so use `neon-serverless` (Pool) or postgres-js. |
| Edge runtimes (Workers, Vercel edge) | postgres-js, mysql2, better-sqlite3 and DuckDB need Node. On the edge, use an HTTP or WebSocket driver such as Neon. Next.js routes need `export const runtime = 'nodejs'` otherwise. |

Grouped queries over generated EAV attribute dimensions fail on Postgres and on MySQL with `only_full_group_by`, but pass on SQLite. Don't treat a green SQLite test run as proof for Postgres.
