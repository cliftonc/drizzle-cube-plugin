---
description: Create a drizzle-cube dashboard (DashboardConfig) from the cubes your server exposes
argument-hint: "<what the dashboard is about>"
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

Create a dashboard for: ``. Use the `dc-dashboards` skill for DashboardConfig/PortletConfig/AnalysisConfig structure and layout, and the `dc-charts` skill to pick and configure each chart.

1. **Learn what exists.**
   - Get the real members: `drizzle_cube_meta` if a server is connected, otherwise read the cube files.
   - Find how the app stores dashboards: Grep for `DashboardConfig`, `AnalyticsDashboard` or an existing config file, and match it.
2. **Plan the story.** Propose 4–8 portlets and confirm briefly. A typical order: a KPI row with the headline numbers, then the trend over time, then breakdowns, then detail tables. Pick the layout: `rows` if you want section headers or combined portlets, `grid` otherwise. Add a universal date filter if any portlet is time-based.
3. **Validate every portlet query** with `drizzle_cube_validate` (or re-check member names against the cube files when offline). Fix any errors before writing.
4. **Write the DashboardConfig**, typed as `DashboardConfig` from `drizzle-cube/client`, where the app keeps dashboards (a file, a seed, or a DB row). Every portlet uses `analysisConfig`, not the deprecated `query`/`chartType` fields.
5. **Verify.** Typecheck if it's a TS file. Tell the user how to view it: the `AnalyticsDashboard` page, or wire one up per the `dc-dashboards` skill.
