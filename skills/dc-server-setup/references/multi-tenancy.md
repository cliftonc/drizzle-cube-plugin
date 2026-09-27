# Multi-tenancy: security context, direct calls, cube sets, RLS, caching

Contents:
1. Designing the security context
2. Calling the compiler directly
3. Per-tenant cube sets
4. Postgres Row-Level Security
5. Result caching

## 1. Designing the security context

The object `extractSecurityContext` returns reaches every cube's `sql` as `ctx.securityContext`. It also feeds the cache key, the cube-set lookup and `rlsSetup`. Design it on purpose:

- **Derive it only from verified credentials:** a checked JWT, a server session, or an API key looked up in your database. A tenant id in a header, query param or body is attacker-controlled. If users belong to several organisations and choose one per request, take the requested id but **check membership server-side** before returning it.
- **Keep it small, flat and JSON-serialisable.** Include what cubes filter on (`organisationId`), plus anything row or role logic needs (`userId`, `roles`). The whole object is hashed into the cache key, so each extra field shrinks cache sharing (section 5).
- **Match the types your cubes compare against.** If `organisation_id` is an integer column, return a number, not the JWT's string claim.
- The adapter merges a `locale` key into the context from the `X-DC-Locale` request header. Don't use `locale` for anything else.
- Every endpoint calls the extractor, including `/meta`. If you truly want anonymous, public metadata, return `SINGLE_TENANT_CONTEXT` for anonymous requests. Only do this when no cube depends on a tenant.
- Cube `sql` filters are the isolation mechanism (dc-cubes). A cube without a `where` logs a warning at query time unless it's marked `public: true` or `rlsSetup` is configured.

## 2. Calling the compiler directly

Use this for background jobs, reports, tests, or your own endpoints. Every call takes the security context explicitly.

```ts
import { SINGLE_TENANT_CONTEXT } from 'drizzle-cube/server'
import type { SecurityContext } from 'drizzle-cube/server'
import { semanticLayer } from './semantic-layer'

const ctx: SecurityContext = { organisationId: 42 } // from a trusted source, e.g. the job's tenant row

const query = { measures: ['Orders.revenue'], dimensions: ['Orders.status'] }
const check = semanticLayer.validateQuery(query, ctx)
if (!check.isValid) throw new Error(check.errors.join(', '))

const result = await semanticLayer.execute(query, ctx)            // there is no load()
console.log(result.data)

const { sql, params } = await semanticLayer.dryRun(query, ctx)     // SQL without executing
console.log(sql, params)

const cubes = semanticLayer.getMetadata(ctx).map((m) => m.name)   // what /meta returns for ctx
console.log(cubes, semanticLayer.getCubeNames(SINGLE_TENANT_CONTEXT)) // base set only
```

The other context-taking reads are `getCube`, `getAllCubes`, `getAllCubesMap`, `hasCube` and `explainQuery(query, ctx)`. `execute(query, ctx, { skipCache: true })` bypasses the cache lookup but still caches the fresh result. `SINGLE_TENANT_CONTEXT` (a frozen `{}`) means "no tenancy". Use it only for base-set introspection or with cubes that don't filter by tenant; cube filters on `organisationId` would compare against `undefined`.

## 3. Per-tenant cube sets

Most apps don't need these: one set of cubes plus a `where` on `securityContext` already isolates **rows**. Use cube sets when the **shape** differs per tenant, meaning which cubes, dimensions or measures exist. The usual case is user-defined attributes. Cube sets require a compiler you own; pass it to the adapter as `semanticLayer`.

```ts
import { eq } from 'drizzle-orm'
import { SemanticLayerCompiler, defineCube } from 'drizzle-cube/server'
import type { Cube, QueryContext, BaseQueryDefinition } from 'drizzle-cube/server'
import { db } from './db'
import { schema, customers, organisations } from './schema'
import { ordersCube, customersCube } from './cubes'

// A tenant-specific replacement for the base Customers cube (same name → overlays it).
function buildCustomersCube(extraDimensions: string[]): Cube {
  return defineCube('Customers', {
    sql: (ctx: QueryContext): BaseQueryDefinition => ({
      from: customers,
      where: eq(customers.organisationId, ctx.securityContext.organisationId as number)
    }),
    measures: customersCube.measures,
    dimensions: {
      ...customersCube.dimensions,
      ...(extraDimensions.includes('region')
        ? { region: { name: 'region', type: 'string' as const, sql: customers.region } }
        : {})
    }
  })
}

export const semanticLayer = new SemanticLayerCompiler({
  drizzle: db,
  schema,
  engineType: 'postgres',
  contextToCubeSetId: (ctx) => (ctx.organisationId === undefined ? undefined : String(ctx.organisationId)),
  missingCubeSet: 'base', // or 'throw' when every tenant MUST have a set
  onCubeSetRegistered: (info) => console.log(`cube set ${info.setId}: ${info.dimensionCount} dims in ${info.durationMs}ms`)
})

// Base set: shared by every tenant.
semanticLayer.registerCube(ordersCube)
semanticLayer.registerCube(customersCube)

// One set per tenant, at boot. Re-run for a tenant whenever its definitions change.
export async function registerTenantCubeSets(): Promise<void> {
  for (const org of await db.select().from(organisations)) {
    const extras = org.name.endsWith('(EU)') ? ['region'] : [] // your per-tenant config lookup
    semanticLayer.registerCubeSet(String(org.id), [buildCustomersCube(extras)])
  }
  semanticLayer.validateCubeReferences() // throws on joins to cubes a set can't see
  console.log(semanticLayer.getCubeSetStats())
}
await registerTenantCubeSets()
```

How it behaves:
- **Resolution:** if `contextToCubeSetId` is not configured, or returns `undefined`, `null` or `''`, the tenant gets the base set. A registered id gets that set merged over the base set **by cube name**. An unregistered id falls back to the base set, or throws when `missingCubeSet: 'throw'` is set.
- **Registration is synchronous boot and admin work.** `registerCubeSet`, `unregisterCubeSet`, `hasCubeSet`, `getCubeSetIds` and `getCubeSetStats` take no context. The merge happens at registration time, so requests pay nothing. `DC_DEBUG=cubesets` logs per-set timing.
- **Invalidation:** re-registering a set bumps its generation. That drops its cached `/meta` and changes its result-cache key, so stale results are never served. Changing the base set (`registerCube`, `removeCube`, `clearCubes`) rebuilds every set.
- **Multi-process deployments:** the registry lives in memory. When a tenant's definitions change, broadcast the change yourself (pub/sub, queue) and re-register in **every** process.
- Overlay cubes still need their own `where` on `securityContext`. A cube set changes shape, not row isolation.
- Generated per-record attribute dimensions (EAV) in grouped queries must also group by the record's primary key on Postgres and MySQL (engines.md).

## 4. Postgres Row-Level Security

`rlsSetup` pushes isolation into the database. drizzle-cube opens a transaction for every **executed** query and calls your hook with that transaction and the request's context. The hook sets session state that your policies read. `/sql` and `/dry-run` never execute, so they skip it. Configure it on the compiler, or as the adapter's `rlsSetup` if the adapter builds the compiler.

```ts
import { sql } from 'drizzle-orm'
import { SemanticLayerCompiler } from 'drizzle-cube/server'
import { db } from './db'
import { schema } from './schema'
import { ordersCube } from './cubes'

export const semanticLayer = new SemanticLayerCompiler({
  drizzle: db,
  schema,
  engineType: 'postgres',
  // Runs inside a transaction before EVERY executed query, with that request's context.
  rlsSetup: async (tx, securityContext) => {
    if (!tx.execute) throw new Error('driver has no execute()')
    // set_config(name, value, is_local=true) == SET LOCAL, but the value is a bound parameter.
    await tx.execute(sql`select set_config('app.organisation_id', ${String(securityContext.organisationId)}, true)`)
    await tx.execute(sql`set local role analytics_reader`) // constant — no user input
  }
})
semanticLayer.registerCube(ordersCube)
```

```sql
-- once, as a migration
create role analytics_reader nologin;
grant analytics_reader to app_user;                 -- the role your connection logs in as
grant select on orders, customers to analytics_reader;
alter table orders enable row level security;
create policy tenant_isolation on orders
  using (organisation_id = current_setting('app.organisation_id', true)::int);
```

- **Never interpolate context values into SQL text.** Older docs show ``sql.raw(`SET LOCAL app.organisation_id = '${orgId}'`)``, which is injectable if the value is ever attacker-influenced. `SET` can't take bind parameters; `set_config(..., true)` can, with the same transaction scope.
- For Supabase-style policies, use the same pattern: `set_config('request.jwt.claims', <JSON string as a bound parameter>, true)`, then `set local role authenticated`.
- The driver needs interactive transactions: postgres-js, node-postgres or `neon-serverless`. `neon-http` won't work. Each query costs one extra round trip for the transaction and the settings.
- Keep the cube-level `where` filters too, for defence in depth. With `rlsSetup` set, drizzle-cube stops warning about cubes that have no `where`, so an accidental omission is now silent.

## 5. Result caching

Caching is off by default. It caches executed query results (`/load`, `/batch`, MCP `load`), not metadata. The metadata cache is built in and per cube set.

```ts
import { SemanticLayerCompiler, MemoryCacheProvider } from 'drizzle-cube/server'
import { db } from './db'
import { schema } from './schema'

const provider = new MemoryCacheProvider({ defaultTtlMs: 60_000, maxEntries: 10_000, cleanupIntervalMs: 60_000 })

export const semanticLayer = new SemanticLayerCompiler({
  drizzle: db,
  schema,
  engineType: 'postgres',
  cache: {
    provider,
    defaultTtlMs: 60_000,
    keyPrefix: 'analytics:prod:',
    // Safe ONLY if every cube filters on organisationId alone (no userId/role logic in cube sql):
    securityContextSerializer: (ctx) => `org:${String(ctx.organisationId)}|${String(ctx.locale ?? '')}`,
    onError: (error, op) => console.warn(`cache ${op} failed`, error.message),
    onCacheEvent: (e) => { if (e.type === 'error') console.warn('cache error', e.key) }
  }
})

// After a data load: drop every cached result for this deployment.
export async function invalidateAnalyticsCache(): Promise<number> {
  return provider.deletePattern('analytics:prod:*')
}
```

- **Key:** `keyPrefix + hash(normalised query) + hash(security context) + cube-set generation`. By default the *entire* context is hashed (`includeSecurityContext: true`), so a context carrying `userId` caches per user. A `securityContextSerializer` that keeps only the fields cubes filter on lets a tenant's users share entries. It's only safe when no cube reads the dropped fields. **Never** set `includeSecurityContext: false` in a multi-tenant app: it serves one tenant's results to another.
- **Options:** `provider` (required), `defaultTtlMs` (default 5 minutes), `keyPrefix` (default `'drizzle-cube:'`), `enabled`, `includeSecurityContext`, `securityContextSerializer`, `onError`, `onCacheEvent`. Cache errors are non-fatal, and the query still runs.
- **Bypass:** the request header `x-cache-control: no-cache` skips the lookup on `/load` and `/batch`, then stores the fresh result. Cached results include a `cache: { hit, cachedAt, ttlMs, ttlRemainingMs }` block.
- **Invalidation:** use TTL, or `provider.deletePattern('<keyPrefix>*')` after data changes. Keys contain hashes, not cube names, so per-cube patterns (and the exported `getCubeInvalidationPattern` helper) match nothing. Clear by prefix. To invalidate per tenant, use a per-tenant `keyPrefix`-style scheme in your own provider. Re-registering a cube set invalidates that tenant automatically.
- **Multi-process:** `MemoryCacheProvider` is per process and lost on restart. For several instances, implement `CacheProvider` over Redis or similar:

```ts
import type { CacheProvider, CacheGetResult } from 'drizzle-cube/server'

// Structural type: satisfied by ioredis / node-redis clients (adapt method names if needed).
interface RedisLike {
  get(key: string): Promise<string | null>
  set(key: string, value: string, mode: 'PX', ttlMs: number): Promise<unknown>
  del(...keys: string[]): Promise<number>
  exists(key: string): Promise<number>
  scan(cursor: string, match: 'MATCH', pattern: string, count: 'COUNT', n: number): Promise<[string, string[]]>
}

export class RedisCacheProvider implements CacheProvider {
  constructor(private redis: RedisLike, private defaultTtlMs = 300_000) {}

  async get<T = unknown>(key: string): Promise<CacheGetResult<T> | null> {
    const raw = await this.redis.get(key)
    if (!raw) return null
    const { value, cachedAt, ttlMs } = JSON.parse(raw) as { value: T; cachedAt: number; ttlMs: number }
    return { value, metadata: { cachedAt, ttlMs, ttlRemainingMs: Math.max(0, cachedAt + ttlMs - Date.now()) } }
  }

  async set<T = unknown>(key: string, value: T, ttlMs = this.defaultTtlMs): Promise<void> {
    await this.redis.set(key, JSON.stringify({ value, cachedAt: Date.now(), ttlMs }), 'PX', ttlMs)
  }

  async delete(key: string): Promise<boolean> {
    return (await this.redis.del(key)) > 0
  }

  async deletePattern(pattern: string): Promise<number> {
    let cursor = '0'
    let deleted = 0
    do {
      const [next, keys] = await this.redis.scan(cursor, 'MATCH', pattern, 'COUNT', 500)
      if (keys.length) deleted += await this.redis.del(...keys)
      cursor = next
    } while (cursor !== '0')
    return deleted
  }

  async has(key: string): Promise<boolean> {
    return (await this.redis.exists(key)) > 0
  }
}
```

- The result cache never replaces HTTP caching rules. Responses stay `Cache-Control: private, no-store`, and the React client caches through TanStack Query (dc-dashboards).
