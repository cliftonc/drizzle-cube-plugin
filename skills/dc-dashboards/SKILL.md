---
name: dc-dashboards
description: Use when building or embedding analytics dashboards or the analysis builder in a React app with drizzle-cube — CubeProvider setup, AnalyticsDashboard, DashboardConfig/PortletConfig/AnalysisConfig JSON, dashboard filters, grid vs rows layout, sections and groups, saving/loading/importing dashboards, hooks, and theming the client. For apps that use drizzle-cube/client, not for contributing to drizzle-cube itself.
---

# drizzle-cube dashboards (React client, v0.9.x)

A dashboard is one JSON document, `DashboardConfig`: a flat list of portlets, each carrying an
`AnalysisConfig` (query plus chart settings), a layout, and optional dashboard filters.
`<AnalyticsDashboard>` renders and edits it inside `<CubeProvider>`. Your app stores the JSON;
the library never persists anything itself.

Sibling skills: query shape (measures, filters, date ranges, funnels) is in **dc-queries**;
per-chart `chartConfig`/`displayConfig` options are in **dc-charts**; cubes and the server API
are in **dc-cubes** / **dc-server-setup**.

Contents: [Canonical page](#canonical-page) · [Canonical config](#canonical-config) ·
[Rules](#rules) · [Read next](#read-next)

## Canonical page

Install `drizzle-cube react@18 react-dom@18 recharts@^3 react-is react-grid-layout@^2` (on drizzle-cube 0.12 and earlier, add `d3@^7`).
All but React are optional peers that npm won't install for you: list them. `react-grid-layout` drives the default grid layout.

```tsx
// SalesDashboardPage.tsx
import { useCallback, useState } from 'react'
import 'drizzle-cube/client/styles.css' // see rule 9
import {
  AnalyticsDashboard, CubeProvider,
  type CubeApiOptions, type DashboardConfig, type FeaturesConfig
} from 'drizzle-cube/client'
import { salesDashboard } from './salesDashboard'

// Module-level constants: a new object on every render rebuilds the API client.
const apiOptions: CubeApiOptions = { apiUrl: '/cubejs-api/v1' }
const features: FeaturesConfig = {
  enableAI: false, // the default (true) needs the server's /api/ai routes
  dashboardImportExport: { enabled: true }
}

async function saveDashboard(id: string, config: DashboardConfig): Promise<void> {
  const res = await fetch(`/api/dashboards/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ config })
  })
  if (!res.ok) throw new Error(`Save failed: ${res.status}`) // throwing keeps the dashboard dirty
}

export function SalesDashboardPage({ token }: { token: string }) {
  // Controlled component: it renders `config`, so feed every change back into state.
  const [config, setConfig] = useState<DashboardConfig>(salesDashboard)
  const handleSave = useCallback((next: DashboardConfig) => saveDashboard('sales', next), [])

  return (
    <CubeProvider apiOptions={apiOptions} token={`Bearer ${token}`} features={features}>
      <AnalyticsDashboard
        config={config}
        editable
        onConfigChange={setConfig}
        onSave={handleSave}
        dashboardMeta={{ name: 'Sales' }}
      />
    </CubeProvider>
  )
}
```

## Canonical config

```ts
// salesDashboard.ts
import type { DashboardConfig } from 'drizzle-cube/client'

export const salesDashboard: DashboardConfig = {
  layoutMode: 'grid',
  colorPalette: 'ocean',
  filters: [
    { id: 'date', label: 'Order date', // relative ranges go in dateRange, never in values
      filter: { member: 'Orders.createdAt', operator: 'inDateRange', values: [], dateRange: 'last 90 days' } },
    { id: 'region', label: 'Region',
      filter: { member: 'Customers.region', operator: 'equals', values: [] } } // empty = inactive
  ],
  portlets: [
    {
      id: 'revenue-kpi', title: 'Revenue', x: 0, y: 0, w: 4, h: 3,
      dashboardFilterMapping: ['date', 'region'],
      analysisConfig: {
        version: 1, analysisType: 'query', activeView: 'chart',
        query: { measures: ['Orders.revenue'] }, // a total: no timeDimensions
        charts: { query: { chartType: 'kpiNumber', chartConfig: { yAxis: ['Orders.revenue'] },
          displayConfig: { prefix: '$', decimals: 0 } } }
      }
    },
    {
      id: 'revenue-trend', title: 'Revenue by month', x: 4, y: 0, w: 8, h: 6,
      dashboardFilterMapping: ['date', 'region'],
      analysisConfig: {
        version: 1, analysisType: 'query', activeView: 'chart',
        query: {
          measures: ['Orders.revenue', 'Orders.count'],
          timeDimensions: [{ dimension: 'Orders.createdAt', granularity: 'month' }]
        },
        charts: { query: { chartType: 'line',
          chartConfig: { xAxis: ['Orders.createdAt'], yAxis: ['Orders.revenue', 'Orders.count'] },
          displayConfig: { showLegend: true } } }
      }
    },
    {
      id: 'orders-by-region', title: 'Orders by region', x: 0, y: 3, w: 4, h: 3,
      dashboardFilterMapping: ['date'],
      analysisConfig: {
        version: 1, analysisType: 'query', activeView: 'chart',
        query: { measures: ['Orders.count'], dimensions: ['Customers.region'], order: { 'Orders.count': 'desc' } },
        charts: { query: { chartType: 'bar',
          chartConfig: { xAxis: ['Customers.region'], yAxis: ['Orders.count'] }, displayConfig: {} } }
      }
    }
  ]
}
```

## Rules

1. **Write `analysisConfig`; never write `query`/`chartType`/`chartConfig`/`displayConfig` on a
   portlet.** Those legacy fields are only migrated when a dashboard is read, and exporting a
   dashboard fails on legacy data that won't migrate. drizzle-cube's own dev seed still uses
   them, so don't copy it.
2. **Use only members that exist in `/meta` for the viewer's security context** (`Cube.member`,
   case-sensitive). Unknown members come back as a 4xx that is not retried, so the portlet shows
   an error. Check with `useCubeMeta()` or the query validator before shipping a config.
3. **Put the chart under `charts[analysisType]`.** The dashboard renders only that entry (falling
   back to `line`) and ignores `activeView`, so for a table use `chartType: 'table'`.
4. **Lay out on 12 columns, and use `layoutMode: 'rows'` for sections and groups.** Keep
   `x + w <= 12`. In rows mode each row's column widths should sum to 12; the library
   re-balances them if they don't, but you won't get the widths you intended. Every portlet
   needs `x/y/w/h`, even in rows mode. Configs without `layoutMode` render as grid, and section
   headers and groups exist only in explicit `rows`.
5. **Filters apply only where they're mapped.** A dashboard filter affects a portlet only if its
   id is in that portlet's `dashboardFilterMapping`. Flow and retention portlets ignore dashboard
   filters.
6. **Filter dates with a regular `inDateRange` filter whose range is in `dateRange`**
   (`values: []`), not in `values`, which 0.9.6 servers silently drop. A universal time filter
   (`isUniversalTime`) only rewrites the `dateRange` of time dimensions already in a query, so
   it suits time-series portlets only; KPIs and breakdowns need the regular filter.
7. **Keep `config` in state and persist the whole object from `onSave`.** `onSave` fires as an
   auto-save after every edit (drag, resize, portlet save, filter change, import), not from a Save
   button. Throw from it to keep the dirty flag set.
8. **Give the `CubeProvider` props a stable identity and pass auth through `token`.** The client
   is rebuilt whenever `apiOptions` changes identity. `token` is sent exactly as given in the
   `Authorization` header, so add `Bearer ` yourself if your server expects it.
   `apiOptions.token` is ignored.
9. **Import `drizzle-cube/client/styles.css` once, at the app entry.** The JS entry
   doesn't import it, and without it everything renders unstyled. If you're writing a
   standalone page and don't know where the entry is, import it in that page file (a
   duplicate import is harmless; a missing one isn't).

## Read next

Open only the reference your task needs; the canonical examples above cover the common case.

- `references/client-setup.md`: install and peers, CSS, every `CubeProvider` prop and
  feature flag, hooks, `AnalysisBuilder`, `DataBrowser`, `SchemaVisualization`, single charts.
- `references/dashboard-config.md`: every `DashboardConfig`/`PortletConfig` field, grid
  vs rows, sections, groups, filters and mapping, palettes, import/export, persistence.
- `references/analysis-config.md`: `AnalysisConfig` shape for query/multi-query/funnel/
  flow/retention, helpers, and share URLs.
- `references/theming.md`: `--dc-*` variables, dark/neon, `applyTheme`/`setTheme`.
