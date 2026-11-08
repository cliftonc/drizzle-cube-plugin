# MCP: letting Claude and other AI clients query your cubes

Contents:
1. The built-in endpoint
2. Securing it
3. MCPOptions
4. Connecting clients
5. Cube tools inside your own MCP server

## 1. The built-in endpoint

Every adapter serves an MCP Streamable HTTP endpoint (protocol 2025-11-25) at `/mcp`. It is **on by default** and uses the same compiler and `extractSecurityContext` as REST. Change the path with `mcp.basePath`; it is not under the REST `basePath`. Turn it off with `mcp: { enabled: false }`.

`POST /mcp` carries JSON-RPC: `initialize`, `tools/list`, `tools/call`, `resources/list`, `prompts/list` and `ping`. `GET /mcp` opens an SSE keep-alive stream. `DELETE /mcp` returns 405, because the server keeps no sessions.

| Tool | What it does |
|---|---|
| `discover` | Finds cubes by `topic` or `intent`. It also returns the full query-language reference and the date-filtering guide, which clients are told to read first. |
| `validate` | Checks a query, suggests corrections and returns the SQL. |
| `load` | Executes a query: regular, funnel, flow or retention. |
| `chart` | Only with `mcp.app` enabled. Runs the same query as `load` and renders it in the interactive MCP App chart UI. |

Default prompts (query guide, query language, date filtering), default resources and a **live per-tenant schema resource** are exposed as well. The schema resource is resolved per request with the caller's security context. `discover` and `validate` return an error, not the base cube list, when the context can't be resolved.

`MCPOptions.tools` exists in the type but the built-in endpoint **ignores** it. All tools are always listed. To expose a subset, embed the tools in your own server (section 5).

## 2. Securing it

- **Auth:** your REST auth covers MCP only if your middleware covers the `/mcp` path; mount it on both (SKILL.md). The token an AI client sends in `Authorization: Bearer …` reaches `extractSecurityContext` like any other request, so each connection sees only its own tenant.
- **Origin check, as defence in depth against DNS rebinding.** With no `allowedOrigins` set, drizzle-cube allows loopback origins (`localhost`, `127.x`, `[::1]`) and requests with **no** `Origin` header, such as the Claude connector, Claude Code and curl. Every other browser origin gets a 403.
  - Setting `allowedOrigins` **replaces** that default with exact matches. Loopback is no longer implied, so list `http://localhost:5173` yourself if you need it. Requests without an `Origin` header are still allowed.
  - `'*'` allows every origin. Avoid it on public deployments; use exact origins plus OAuth.
  - The adapter's `cors` option does not cover this check. A browser front-end calling `/mcp` needs both.
- **OAuth for public deployments:** set `mcp.resourceMetadataUrl`. Requests without a bearer token then get `401` with `WWW-Authenticate: Bearer resource_metadata="…"`, which is what the Claude connector's OAuth flow expects. drizzle-cube does **not** serve the metadata document or validate tokens. Serve `/.well-known/oauth-protected-resource` yourself and verify the token in your middleware or extractor. If your auth middleware runs before drizzle-cube, as in SKILL.md, the 401 it returns on `/mcp` must set the same `WWW-Authenticate: Bearer resource_metadata="<url>"` header, or clients can't discover how to log in.
- MCP responses don't go through the REST `Cache-Control` wrapper. Still, don't put `/mcp` behind a shared cache: every response is tenant-scoped.

## 3. MCPOptions

```ts
import { Hono } from 'hono'
import { createCubeRoutes } from 'drizzle-cube/adapters/hono'
import type { SecurityContext } from 'drizzle-cube/server'
import { db } from './db'
import { schema } from './schema'
import { ordersCube, customersCube } from './cubes'

const app = new Hono<{ Variables: { securityContext: SecurityContext } }>()
// app.use('/mcp', requireTenant)  ← same bearer-token middleware as REST (SKILL.md)

app.route('/', createCubeRoutes({
  cubes: [ordersCube, customersCube],
  drizzle: db,
  schema,
  engineType: 'postgres',
  extractSecurityContext: (c) => c.get('securityContext'),
  mcp: {
    // Browser/hosted clients that send an Origin header. Listing origins REPLACES the
    // loopback default, so add localhost back if you still need it.
    allowedOrigins: ['https://app.example.com', 'http://localhost:5173'],
    // OAuth 2.1: requests without a Bearer token get 401 + WWW-Authenticate pointing here.
    resourceMetadataUrl: 'https://api.example.com/.well-known/oauth-protected-resource',
    serverName: 'acme-analytics',
    instructions: (defaults) => `${defaults}\n\nRevenue is in EUR. "Active customer" means Customers.isActive = true.`,
    app: true // adds the `chart` tool + interactive chart UI resource
  }
}))

// drizzle-cube does not serve this document — you do (RFC 9728).
app.get('/.well-known/oauth-protected-resource', (c) => c.json({
  resource: 'https://api.example.com/mcp',
  authorization_servers: ['https://auth.example.com'],
  bearer_methods_supported: ['header']
}))

export default app
```

| Option | Default | Effect |
|---|---|---|
| `enabled` | `true` | Set `false` to remove `/mcp` entirely. |
| `basePath` | `'/mcp'` | Endpoint path. |
| `allowedOrigins` | loopback plus no-Origin | See section 2. |
| `resourceMetadataUrl` | none | Requires a bearer token and advertises your OAuth metadata. |
| `instructions` | built-in workflow rules | A string replaces them; `(defaults) => string` extends them. Clients merge this into the model's system prompt, so it's the best place for business definitions. |
| `prompts`, `resources` | built-ins | An array replaces the defaults; `(defaults) => [...]` extends them. The live schema resource is always appended. |
| `app` | off | `true` or `{ defaultLocale: 'nl-NL', detectBrowserLocale: false }`. Adds the `chart` tool and the chart UI resource. |
| `serverName` | `'drizzle-cube'` | `serverInfo.name` in the `initialize` response. |

Put business context in cube and member `description`s and `exampleQuestions` (dc-cubes). `discover` surfaces them per cube, and `instructions` holds cross-cutting rules.

## 4. Connecting clients

- **Claude Code:** `claude mcp add --transport http analytics https://api.example.com/mcp --header "Authorization: Bearer $TOKEN"`. It sends no `Origin` header, so the default policy lets it through.
- **Claude (web and desktop) custom connectors** and other hosted clients: give them the public `https://…/mcp` URL. They expect OAuth, so set `resourceMetadataUrl` and serve the metadata document.
- **This plugin's `drizzle_cube_*` tools:** run `/dc-setup` with the server's base URL. It adds `/mcp` and `/cubejs-api/v1` itself.
- Local testing: `curl -X POST localhost:3001/mcp -H 'Content-Type: application/json' -H "Authorization: Bearer $TOKEN" -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`.

## 5. Cube tools inside your own MCP server

If you already run an MCP server, for example with `@modelcontextprotocol/sdk`, add the cube tools to it instead of using `/mcp`. Use `getCubeTools` from `drizzle-cube/mcp`. Note that its option is `getSecurityContext`, **not** `extractSecurityContext`.

```ts
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { ListToolsRequestSchema, CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { getCubeTools } from 'drizzle-cube/mcp'
import { mcpAppHtml } from 'drizzle-cube/mcp-app-html' // only if you want the chart app
import { semanticLayer } from './semantic-layer' // your own SemanticLayerCompiler with cubes registered

const cubeTools = getCubeTools({
  semanticLayer,
  // Called on every tool call. Resolve the tenant from YOUR server's auth, never from tool args.
  getSecurityContext: async () => ({ organisationId: Number(process.env.ANALYTICS_ORG_ID) }),
  toolPrefix: 'analytics_',
  app: { html: mcpAppHtml } // adds the `chart` tool + its UI resource; omit for no app
})

const server = new Server({ name: 'my-app', version: '1.0.0' }, { capabilities: { tools: {} } })

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [...cubeTools.definitions /*, ...yourOtherTools */]
}))

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  if (cubeTools.handles(req.params.name)) {
    // Spread: MCPToolResult is an interface, the SDK wants an index-signature object.
    const result = await cubeTools.handle(req.params.name, req.params.arguments, req)
    return { ...result }
  }
  throw new Error(`Unknown tool ${req.params.name}`)
})

await server.connect(new StdioServerTransport())
```

- `getSecurityContext(meta)` receives whatever you pass as the third argument to `handle()`, here the SDK request. Over HTTP transports, read your verified auth from there.
- `toolPrefix` defaults to `'drizzle_cube_'`. `tools` limits the exposed set (`['discover', 'load']`). `app: { html: mcpAppHtml }` adds `chart` plus its UI resource; locale options go next to `html` (`{ html: mcpAppHtml, defaultLocale: 'nl-NL' }`). Since 0.13.0 `getCubeTools` does not bundle the ~2 MB HTML, and `app: true` throws a `TypeError`. On 0.12 and earlier it took `app: true`. The adapters' `mcp: { app: true }` (section above) is unchanged in every version. `cubeTools.prompts` and `cubeTools.resources` are there for your `prompts/list` and `resources/list` handlers.
- Returning `cubeTools.handle(...)` directly fails to typecheck against `@modelcontextprotocol/sdk` 1.30, because `MCPToolResult` is an interface with no index signature. That's why the example spreads it into a new object.
