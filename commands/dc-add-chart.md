---
description: Add a chart (portlet) to an existing drizzle-cube dashboard
argument-hint: "<what to chart> [dashboard file]"
allowed-tools:
  - Read
  - Write
  - Edit
  - Glob
  - Grep
  - mcp__plugin_drizzle-cube_drizzle-cube__drizzle_cube_meta
  - mcp__plugin_drizzle-cube_drizzle-cube__drizzle_cube_discover
  - mcp__plugin_drizzle-cube_drizzle-cube__drizzle_cube_validate
---

Add a chart for: ``. Use the `dc-charts` skill to pick the chart type and write `chartConfig`/`displayConfig`, and the `dc-dashboards` skill for portlet and layout structure.

1. **Find the dashboard.** Use the path in the arguments, otherwise Grep for `DashboardConfig` / `portlets:`. Read it to learn its `layoutMode`, its filters, and how its existing portlets are shaped.
2. **Build the query** with real members (`drizzle_cube_discover` or `drizzle_cube_meta`, or the cube files), and check it with `drizzle_cube_validate`.
3. **Choose the chart** from the question being answered (`dc-charts` selection table). Every field in `chartConfig` must appear in the query.
4. **Insert the portlet.**
   - Give it a unique `id`, a `title`, and an `analysisConfig` in the same style as its neighbours.
   - Grid layout: place it on the first free row (`y` = max of `y + h`, 12 columns wide in total).
   - Rows layout: add it to an existing row or a new row, keeping each row's column widths summing to 12.
   - Add its id to `dashboardFilterMapping` for each dashboard filter that should apply to it.
5. **Verify.** Typecheck if TS. Summarise what was added and where.
