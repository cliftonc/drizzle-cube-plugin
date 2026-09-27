---
description: Connect the plugin to a drizzle-cube server (URL, token, MCP/REST mode) and verify it works
argument-hint: "[server-url]"
allowed-tools:
  - Read
  - Write
  - Bash(mkdir -p ~/.drizzle-cube)
  - AskUserQuestion
  - mcp__plugin_drizzle-cube_drizzle-cube__drizzle_cube_config
  - mcp__plugin_drizzle-cube_drizzle-cube__drizzle_cube_meta
  - mcp__plugin_drizzle-cube_drizzle-cube__drizzle_cube_discover
---

Connect this plugin's `drizzle_cube_*` tools to a running drizzle-cube server. Argument (optional): `` = server base URL.

## How the plugin connects

The tools read config from, in order: `./.drizzle-cube.json` → `~/.drizzle-cube/config.json` → env vars (`DRIZZLE_CUBE_SERVER_URL`, `DRIZZLE_CUBE_API_TOKEN`). With nothing configured they target `http://localhost:3001`.

```json
{ "serverUrl": "https://analytics.example.com", "apiToken": "optional-bearer-token", "mode": "auto" }
```

- `serverUrl` is the **base** URL. The plugin appends `/cubejs-api/v1/*` (REST) and `/mcp` (MCP) itself; a legacy URL ending in `/cubejs-api/v1` is stripped.
- `apiToken` is sent as `Authorization: Bearer …`. The server's `extractSecurityContext` turns it into the tenant context, so the token decides which data you see.
- `mode`: `auto` (default: try the server's `/mcp` endpoint, fall back to REST for the rest of the session), `mcp` (fail if MCP is unavailable), `rest` (never try MCP). `mode` is only read from the config files, not env vars.

## Steps

1. Call `drizzle_cube_config` to show the current URL, config source, mode, and whether a token is set. Never print the token itself.
2. If the user passed a URL, or the config is missing/wrong, ask for: server URL, token (optional), and scope. Use **project** (`.drizzle-cube.json`, add it to `.gitignore` if it holds a token) or **global** (`~/.drizzle-cube/config.json`). Write the file. For global, create the directory first.
3. Verify REST: call `drizzle_cube_meta`. Cubes listed means you're connected. A 401/403 means a token problem. A connection error means the wrong URL or the server is down. An empty cube list usually means the token maps to a tenant with no cubes.
4. Verify MCP: call `drizzle_cube_discover` with a topic taken from one of the cubes returned by meta. Then call `drizzle_cube_config` again and read `mcpStatus`:
   - `available`: keep `mode: "auto"`.
   - `unavailable` but meta worked: the server has MCP disabled or blocks this client. Set `mode: "rest"`. Discover's REST fallback (`/cubejs-api/v1/discover`) only exists on the Next.js adapter, so on Express/Fastify/Hono servers use `drizzle_cube_meta` instead of discover.
5. Report: config file path, server URL, mode, MCP status, token configured yes/no, cube count. Next step: `/dc-ask <question>`.

If the user is setting up the **server** itself rather than connecting to one, use the `dc-server-setup` skill.
