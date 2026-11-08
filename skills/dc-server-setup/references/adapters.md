# Framework adapters

Contents:
1. Shared options
2. Endpoints
3. Hono
4. Express
5. Fastify
6. Next.js (App Router)
7. Passing your own compiler
8. CORS and status codes

All four adapters run the same core handlers, so request and response shapes are identical across frameworks. The examples assume `db`, `schema` and cubes like those in SKILL.md, and that the extractor returns `{ organisationId, userId }` from a verified token.

## 1. Shared options

| Option | Default | Notes |
|---|---|---|
| `extractSecurityContext` | required | Hono `(c)`, Express `(req, res)`, Fastify `(request)`, Next `(request, context?)`. Runs on every REST, MCP and agent request. It may be async. |
| `cubes` | — | Required unless you pass `semanticLayer`. An empty array throws at startup. |
| `drizzle`, `schema` | — | Your Drizzle instance and schema object. Express, Fastify and Next.js type `drizzle` as required even when you pass `semanticLayer` (Hono doesn't). |
| `engineType` | auto | `'postgres' \| 'mysql' \| 'sqlite' \| 'singlestore' \| 'duckdb' \| 'databend' \| 'snowflake'`. Always set it (engines.md). |
| `semanticLayer` | — | Your own `SemanticLayerCompiler`. The adapter then **ignores** `cubes`, `drizzle`, `schema`, `engineType`, `cache` and `rlsSetup` (section 7). |
| `basePath` | `'/cubejs-api/v1'` | REST prefix. Not supported on Next.js, where your route folder sets the path. |
| `cors` | off | Hono: `hono/cors` options. Express: `cors` package options. Fastify: `@fastify/cors` options. Next: `{ origin, methods, allowedHeaders, credentials }`. The `X-DC-Locale` header is added to allowed headers automatically. |
| `cache` | off | `{ provider, defaultTtlMs, keyPrefix, ... }`; see multi-tenancy.md. |
| `rlsSetup` | off | `async (tx, securityContext) => {...}`; see multi-tenancy.md. |
| `mcp` | `{ enabled: true }` | See mcp.md. |
| `agent` | off | `{ provider: 'anthropic' \| 'openai' \| 'google', apiKey, model, maxTurns, ... }`. Adds `POST {basePath}/agent/chat` (SSE) for the AI notebook UI and needs that provider's SDK (for example `@anthropic-ai/sdk`). Don't set `allowClientApiKey: true` in production. |
| `jsonLimit` (Express) / `bodyLimit` (Fastify) | `'10mb'` / `10485760` | Request body size limit. |

## 2. Endpoints

These paths are relative to `basePath`. The MCP endpoint is not under `basePath`.

| Method | Path | Purpose |
|---|---|---|
| POST, GET | `/load` | Runs a query. POST body `{ "query": {...} }`; GET `?query=<url-encoded JSON>`. Send `x-cache-control: no-cache` to bypass the result cache. |
| POST | `/batch` | `{ "queries": [...] }` runs several queries in one request. |
| GET | `/meta` | Cubes, measures and dimensions visible to **this** security context. |
| POST, GET | `/sql` | Generated SQL and params, without executing. |
| POST, GET | `/dry-run` | Validation plus SQL plus query analysis, without executing. |
| POST | `/explain` | The database `EXPLAIN` plan. |
| POST | `/agent/chat` | Only when `agent` is set. |
| POST, GET, DELETE | `mcp.basePath` (default `/mcp`) | MCP Streamable HTTP. On by default. |

Every REST response carries `Cache-Control: private, no-store`.

## 3. Hono

SKILL.md has the complete example using `createCubeRoutes`. The other entry points:

```ts
import { createCubeApp, mountCubeRoutes } from 'drizzle-cube/adapters/hono'
// createCubeApp(options) returns a new Hono app with only the cube routes.
// mountCubeRoutes(app, options) is the same as app.route('/', createCubeRoutes(options)).
```

`c` is typed `any` in `extractSecurityContext`, so `c.get('securityContext')` needs no cast. `drizzle-cube/adapters/hono` works on Workers, Bun and Node. On edge runtimes, pick a driver that runs there (engines.md).

## 4. Express

Express 5 is the peer dependency. The router installs its own `express.json()`, so you don't need to add body parsing for cube routes.

```ts
import express from 'express'
import type { Request, Response, NextFunction } from 'express'
import { jwtVerify } from 'jose'
import { createCubeRouter } from 'drizzle-cube/adapters/express'
import type { SecurityContext } from 'drizzle-cube/server'
import { db } from './db'
import { schema } from './schema'
import { ordersCube, customersCube } from './cubes'

const jwtSecret = process.env.JWT_SECRET
if (!jwtSecret) throw new Error('JWT_SECRET is required')
const secret = new TextEncoder().encode(jwtSecret)

// Verify first, stash the tenant on res.locals, return a real 401 on failure.
async function requireTenant(req: Request, res: Response, next: NextFunction) {
  if (req.method === 'OPTIONS') return next()
  const token = req.get('authorization')?.replace(/^Bearer /, '')
  if (!token) return res.status(401).json({ error: 'Unauthorized' })
  try {
    const { payload } = await jwtVerify(token, secret)
    if (typeof payload.orgId !== 'number') return res.status(403).json({ error: 'No tenant' })
    const ctx: SecurityContext = { organisationId: payload.orgId, userId: payload.sub }
    res.locals.securityContext = ctx
    next()
  } catch {
    res.status(401).json({ error: 'Invalid token' })
  }
}

const app = express()
app.use(['/cubejs-api', '/mcp'], requireTenant)
app.use(createCubeRouter({
  cubes: [ordersCube, customersCube],
  drizzle: db,
  schema,
  engineType: 'postgres',
  extractSecurityContext: (_req, res) => res.locals.securityContext as SecurityContext,
  cors: { origin: ['https://app.example.com'], credentials: true }
}))

app.listen(3001)
```

`mountCubeRoutes(app, options)` does `app.use('/', createCubeRouter(options))`. `createCubeApp(options)` returns a new Express app.

## 5. Fastify

Fastify 5. Register `cubePlugin` with `await fastify.register(...)`. Avoid the adapter's `createCubeApp` helper: it builds Fastify through `require()`, which is fragile in ESM apps.

```ts
import Fastify from 'fastify'
import { jwtVerify } from 'jose'
import { cubePlugin } from 'drizzle-cube/adapters/fastify'
import type { SecurityContext } from 'drizzle-cube/server'
import { db } from './db'
import { schema } from './schema'
import { ordersCube } from './cubes'

declare module 'fastify' {
  interface FastifyRequest { securityContext?: SecurityContext }
}

const jwtSecret = process.env.JWT_SECRET
if (!jwtSecret) throw new Error('JWT_SECRET is required')
const secret = new TextEncoder().encode(jwtSecret)

const fastify = Fastify({ logger: true })

// Root-level hook: runs before the plugin's routes, so bad tokens get a 401.
fastify.addHook('onRequest', async (request, reply) => {
  const path = request.url.split('?')[0]
  if (request.method === 'OPTIONS') return
  if (!path.startsWith('/cubejs-api/') && path !== '/mcp') return
  const token = request.headers.authorization?.replace(/^Bearer /, '')
  if (!token) return reply.code(401).send({ error: 'Unauthorized' })
  try {
    const { payload } = await jwtVerify(token, secret)
    if (typeof payload.orgId !== 'number') return reply.code(403).send({ error: 'No tenant' })
    request.securityContext = { organisationId: payload.orgId, userId: payload.sub }
  } catch {
    return reply.code(401).send({ error: 'Invalid token' })
  }
})

await fastify.register(cubePlugin, {
  cubes: [ordersCube],
  drizzle: db,
  schema,
  engineType: 'postgres',
  extractSecurityContext: (request) => {
    if (!request.securityContext) throw new Error('unauthenticated request reached cube routes')
    return request.securityContext
  }
})

await fastify.listen({ port: 3001, host: '0.0.0.0' })
```

`registerCubeRoutes(fastify, options)` is the same as `await fastify.register(cubePlugin, options)`. Add the auth hook at the root, before `register`, so it covers the plugin's routes.

## 6. Next.js (App Router)

`createCubeHandlers(options)` returns `{ load, meta, sql, dryRun, batch, explain, mcpRpc?, agentChat? }`. Each one is a `(request, context?) => Promise<Response>`. Build the handlers **once** in a shared module so every route uses one compiler and one cache. You write the routes yourself. Next.js has no `basePath` option: the folder path sets the URL.

```ts
// lib/cube.ts — build the handlers ONCE and share them between route files
import type { NextRequest } from 'next/server'
import { jwtVerify } from 'jose'
import { createCubeHandlers } from 'drizzle-cube/adapters/nextjs'
import type { SecurityContext } from 'drizzle-cube/server'
import { db } from '@/lib/db'
import { schema } from '@/lib/schema'
import { ordersCube } from '@/lib/cubes'

const secret = new TextEncoder().encode(process.env.JWT_SECRET ?? '')

// Verified contexts, keyed by the request object the route handed us.
const verified = new WeakMap<Request, SecurityContext>()

/** Verify the bearer token; returns a 401 Response if it is missing or bad. */
export async function authenticate(request: NextRequest): Promise<Response | null> {
  const token = request.headers.get('authorization')?.replace(/^Bearer /, '')
  if (!token || !process.env.JWT_SECRET) return Response.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const { payload } = await jwtVerify(token, secret)
    if (typeof payload.orgId !== 'number') return Response.json({ error: 'No tenant' }, { status: 403 })
    verified.set(request, { organisationId: payload.orgId, userId: payload.sub })
    return null
  } catch {
    return Response.json({ error: 'Invalid token' }, { status: 401 })
  }
}

export const cubeHandlers = createCubeHandlers({
  cubes: [ordersCube],
  drizzle: db,
  schema,
  engineType: 'postgres',
  extractSecurityContext: (request) => {
    const ctx = verified.get(request)
    if (!ctx) throw new Error('route did not call authenticate()')
    return ctx
  }
})
```

```ts
// app/cubejs-api/v1/[...path]/route.ts — serves /cubejs-api/v1/{load,meta,sql,dry-run,batch,explain}
import type { NextRequest } from 'next/server'
import type { RouteHandler } from 'drizzle-cube/adapters/nextjs'
import { authenticate, cubeHandlers } from '@/lib/cube'

export const runtime = 'nodejs' // postgres-js needs Node, not the edge runtime

const routes: Record<string, RouteHandler> = {
  load: cubeHandlers.load,
  meta: cubeHandlers.meta,
  sql: cubeHandlers.sql,
  'dry-run': cubeHandlers.dryRun,
  batch: cubeHandlers.batch,
  explain: cubeHandlers.explain
}

async function dispatch(request: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params
  const handler = routes[path.join('/')]
  if (!handler) return Response.json({ error: 'Not found' }, { status: 404 })
  const denied = await authenticate(request)
  return denied ?? handler(request)
}

export { dispatch as GET, dispatch as POST }
```

```ts
// app/mcp/route.ts — MCP Streamable HTTP endpoint at /mcp
import type { NextRequest } from 'next/server'
import { authenticate, cubeHandlers } from '@/lib/cube'

export const runtime = 'nodejs'

async function mcp(request: NextRequest) {
  if (!cubeHandlers.mcpRpc) return Response.json({ error: 'MCP disabled' }, { status: 404 })
  const denied = await authenticate(request)
  return denied ?? cubeHandlers.mcpRpc(request)
}

export { mcp as GET, mcp as POST, mcp as DELETE }
```

Next.js notes:
- The code above typechecks against drizzle-cube 0.9.6 with Next 15, where `params` is a Promise. On Next 14, `params` is a plain object.
- For CORS, pass `cors` to `createCubeHandlers`. Also export an `OPTIONS` handler built with `createOptionsHandler(corsOptions)` from `drizzle-cube/adapters/nextjs`.
- If you use `agent`, route `agent/chat` to `cubeHandlers.agentChat`.

## 7. Passing your own compiler

Own the compiler when you need cube sets, want to call `execute()` outside HTTP, or share one compiler between REST and a custom MCP server:

```ts
import { createCubeRoutes } from 'drizzle-cube/adapters/hono'
import { semanticLayer } from './semantic-layer' // new SemanticLayerCompiler({ drizzle, schema, engineType, cache, rlsSetup, ... })

createCubeRoutes({ semanticLayer, extractSecurityContext: (c) => c.get('securityContext') })
```

With `semanticLayer` set, any `cubes`, `cache`, `rlsSetup`, `engineType`, `drizzle` and `schema` you pass to the adapter are **silently ignored**. Register cubes and configure caching and RLS on the compiler. Express, Fastify and Next.js still need `drizzle` because of their types; pass the same `db`.

## 8. CORS and status codes

- If the browser client is on a different origin, set the adapter's `cors` option or your framework's CORS middleware, and include `Authorization` in the allowed headers. Your auth middleware must let `OPTIONS` through.
- The adapter's `cors` applies to all its routes, `/mcp` included. `/mcp` also checks the request's `Origin` against `mcp.allowedOrigins` (mcp.md), so a browser origin calling `/mcp` must be in both. If you list `allowHeaders` yourself, include `Authorization` and the `Mcp-*` headers.
- Status codes: validation errors return 400 `{ error }`. Execution errors return 500. A throwing `extractSecurityContext` returns 500, which is why auth lives in middleware.
