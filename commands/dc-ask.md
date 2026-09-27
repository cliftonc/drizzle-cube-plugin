---
description: Answer a data question (or run a given query) against the connected drizzle-cube server
argument-hint: "<question or query JSON>"
allowed-tools:
  - Read
  - Write
  - mcp__plugin_drizzle-cube_drizzle-cube__drizzle_cube_config
  - mcp__plugin_drizzle-cube_drizzle-cube__drizzle_cube_meta
  - mcp__plugin_drizzle-cube_drizzle-cube__drizzle_cube_discover
  - mcp__plugin_drizzle-cube_drizzle-cube__drizzle_cube_validate
  - mcp__plugin_drizzle-cube_drizzle-cube__drizzle_cube_dry_run
  - mcp__plugin_drizzle-cube_drizzle-cube__drizzle_cube_load
  - mcp__plugin_drizzle-cube_drizzle-cube__drizzle_cube_batch
---

Answer: ``

Use the `dc-queries` skill for query syntax, date handling and analysis modes (funnel, flow, retention). Follow this loop:

1. **Find the fields, don't guess them.**
   - For a natural-language question, call `drizzle_cube_discover` with a short `topic` and the full question as `intent`. Its response lists matching cubes with suggested measures and dimensions, and includes the server's own query-language and date-filtering guides. Follow them.
   - If the user already gave member names, or discover is unavailable (`mode: rest` against a non-Next.js server), call `drizzle_cube_meta` instead.
   - If nothing matches, say so and list the closest cubes. Don't invent members.
2. **Build the query.** Use exact `Cube.member` names from step 1.
   - A total over a period: a filter `{ "member": "…", "operator": "inDateRange", "values": [], "dateRange": "last 30 days" }`, no `timeDimensions`.
   - A time series: a `timeDimensions` entry with both `granularity` and `dateRange`.
   - Top-N: `order` plus `limit`. Period comparison: `compareDateRange`, not two queries.
3. **Validate.** Call `drizzle_cube_validate`. Fix errors and re-validate; never load an invalid query. If it returns a `correctedQuery`, check it and tell the user what changed. Read the SQL and check every filter and date range is in WHERE/HAVING.
4. **Load.** Call `drizzle_cube_load`. For several independent queries, use `drizzle_cube_batch`.
5. **Answer.**
   - Lead with the answer in a sentence, then a small table. Round sensibly and keep units and currency.
   - State the period and filters you applied, and note empty results or truncation (the limit you hit).
   - Offer the query JSON. If the user wants it on a dashboard, hand off to `/dc-add-chart`.

For a query that errors or is slow, use `/dc-debug`.
