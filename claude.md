# Drizzle Cube Plugin: notes for working on this repo

This Claude Code plugin helps people **use** [drizzle-cube](https://github.com/cliftonc/drizzle-cube) in their apps. It isn't for working on drizzle-cube itself. User-facing docs are in `README.md`.

## Layout

```
.claude-plugin/       plugin.json (version) + marketplace.json
.mcp.json             registers the stdio MCP server (dist/index.js)
src/index.ts          MCP server: 8 drizzle_cube_* tools proxying a drizzle-cube server
dist/index.js         built server (committed; rebuild with npm run build)
skills/               dc-cubes, dc-server-setup, dc-queries, dc-dashboards, dc-charts
commands/             /dc-setup, /dc-ask, /dc-debug, /dc-create-cube, /dc-create-dashboard, /dc-add-chart
evals/                re-runnable skill evals (see evals/README.md)
```

## Rules for skills

- **Stay on the user side.** Skills cover using the published `drizzle-cube` package: server APIs, adapters, query JSON, client components. They don't cover drizzle-cube internals.
- **Check facts against the library source, not its docs.** The source of truth is `drizzle-cube/src` at the version pinned in `evals/fixtures/app/package.json`. The docs site has lagged the code before.
- **Keep SKILL.md short and link down.** Aim for about 200 lines, with detail in `references/`. Each fact lives in one file; other skills link to it by skill name.
- **Every complete code block must compile.** Check it with `evals/scripts/typecheck.sh`, and check query JSON with `evals/scripts/validate-query.sh`.
- **Re-run the evals** after editing a skill or bumping drizzle-cube. Don't read `evals/*/evals.json` while writing skill content, so the skills aren't fitted to the test cases.

## MCP server notes

- **Config:** read from `.drizzle-cube.json`, then `~/.drizzle-cube/config.json`, then the env vars `DRIZZLE_CUBE_SERVER_URL`/`DRIZZLE_CUBE_API_TOKEN`. The default is `http://localhost:3001`.
- **`mode`** (`auto`, `mcp` or `rest`) controls whether `load`, `discover` and `validate` go through the server's `/mcp` endpoint or REST. In `auto`, a failed MCP call switches the rest of the session to REST.
- **Known gaps:**
  - The `discover` REST fallback only exists on the Next.js adapter.
  - `topic` and `intent` are both required, though the server treats them as optional.
  - There's no proxy for the server's `chart` tool.
  - The server's MCP `instructions` aren't forwarded.
- **Tool names from Claude Code's side** are `mcp__plugin_drizzle-cube_drizzle-cube__drizzle_cube_*`. Commands list these in `allowed-tools`.

## Release

Bump `version` in both `package.json` and `.claude-plugin/plugin.json`, run `npm run build`, commit and tag.
