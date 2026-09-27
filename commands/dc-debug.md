---
description: Debug a failing or slow drizzle-cube query - validation, generated SQL, execution plan
argument-hint: "<query JSON or file path>"
allowed-tools:
  - Read
  - Glob
  - Grep
  - mcp__plugin_drizzle-cube_drizzle-cube__drizzle_cube_config
  - mcp__plugin_drizzle-cube_drizzle-cube__drizzle_cube_meta
  - mcp__plugin_drizzle-cube_drizzle-cube__drizzle_cube_validate
  - mcp__plugin_drizzle-cube_drizzle-cube__drizzle_cube_dry_run
  - mcp__plugin_drizzle-cube_drizzle-cube__drizzle_cube_explain
---

Debug the drizzle-cube query in ``: inline JSON, a file path, or a code snippet. If it's empty, ask for the query.

1. **Extract the query.** Pull the query object out of code if needed: `useCubeQuery(...)` args, an `analysisConfig.query`, a portlet, or a REST body `{ query }`.
2. **Validate.** Call `drizzle_cube_validate`, then `drizzle_cube_dry_run` for the generated SQL, `cubesUsed` and join analysis. Most failures are one of:

   | Symptom | Likely cause → fix |
   |---|---|
   | member not found | Typo or wrong cube. Call `drizzle_cube_meta` and use the exact `Cube.member` name (case-sensitive). The member may also be hidden for this tenant (per-tenant cube sets) or `shown: false`. |
   | a measure used as a dimension, or the reverse | Move it to the right array. Meta lists measures and dimensions separately. |
   | "no join path" / wrong cross-cube numbers | The cubes aren't joined, or the join direction is wrong. Fix the cube `joins` (see the `dc-cubes` skill). Inflated sums mean a hasMany fan-out, so check the relationship types. |
   | date filter ignored (all-time numbers) or thousands of rows for a total | Use the portable forms: an `inDateRange` filter with `values: [], dateRange: "…"` (or two absolute dates) for totals; a `timeDimensions` entry with `granularity` for trends. 0.9.6 servers silently drop a relative string in `values` and group a granularity-less time dimension by raw timestamp. See `dc-queries`. |
   | a filter has no effect but the query is valid | Confirm against the WHERE clause in the dry-run SQL. On 0.9.6 servers `notStartsWith`/`notEndsWith`, unknown operators and `set`/`notSet` with empty `values` are dropped; array operators do nothing off Postgres. See `dc-queries` `references/filters.md`. |
   | funnel/flow/retention rejected | Needs an event-stream cube, and flow/retention aren't supported on every engine. See `dc-queries` `references/analysis-modes.md`. |
   | ungrouped rejected | Ungrouped queries only allow sum/avg/min/max/number measures and at least one dimension. |
   | empty result | The tenant filter: the token's security context may point at a tenant with no rows. Also check the `dateRange` against the data. |

3. **Check performance** if the query is slow or the user asks. Call `drizzle_cube_explain`. Look for sequential scans on large tables (suggest an index on the tenant column plus the filtered/joined columns), large row estimates (add `limit` or narrow the `dateRange`), and CTE pre-aggregation behind hasMany joins (expected, not a bug).
4. **Report.** Give the verdict (valid/invalid, and the root cause in one line), the fixed query, and the generated SQL (trimmed). Add plan highlights and concrete recommendations if you ran explain. If the fix belongs in a cube definition rather than the query, say which file and field.
