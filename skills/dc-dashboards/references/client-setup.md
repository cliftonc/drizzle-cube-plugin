# Client setup, provider, hooks and builder components

## Contents
- [Install](#install)
- [Entry points](#entry-points)
- [CubeProvider](#cubeprovider)
- [Feature flags](#feature-flags)
- [Hooks](#hooks)
- [AnalysisBuilder](#analysisbuilder)
- [DataBrowser and SchemaVisualization](#databrowser-and-schemavisualization)
- [A single chart without a dashboard](#a-single-chart-without-a-dashboard)

## Install

```bash
npm install drizzle-cube react@18 react-dom@18 recharts@^3 react-is react-grid-layout@^2
```

| Package | When you need it |
|---|---|
| `react`, `react-dom` 18 | Always |
| `recharts` ^3 + `react-is` | bar, line, area, pie, scatter, radar, radialBar, funnel, sankey, sunburst, treemap, waterfall, measureProfile, i.e. most charts. Optional peer since 0.13.0, so npm no longer installs it for you: list it yourself. Without it those charts show an install placeholder |
| `react-grid-layout` ^2.1 | `AnalyticsDashboard`'s grid layout (the default). Since 0.13.0, without it the grid shows an install placeholder and `layoutMode: 'rows'` still works. **On 0.12 and earlier, install it for any `AnalyticsDashboard`**: the dashboard imported it statically, so the build failed without it |
| `@nivo/heatmap` ^0.99 | `heatmap` chart type (loaded lazily) |
| `exceljs` >=4 | `features.xlsExport`. Since 0.13.0 it is not bundled, so install it |
| `modern-screenshot` ^4.4 | `features.thumbnail` |
| `@xyflow/react` ^12 + `elkjs` | `drizzle-cube/client/schema` and `features.showSchemaDiagram` |

No `d3`: since 0.13.0 the d3 modules for bubble, activityGrid, treemap and gauge are bundled. On 0.12 and earlier, add `d3@^7`.

Import the stylesheet once at your app entry (or, in a standalone page file where you don't know the entry, in that file):

```ts
import 'drizzle-cube/client/styles.css'
```

It is **not** imported by the JS entry. Without it, components render unstyled. The CSS
namespaces its Tailwind utilities with a `dc:` prefix and ships no preflight/reset, so it will not
restyle your app. React 19 is outside the declared peer range (`^18`).

## Entry points

| Import | Contents |
|---|---|
| `drizzle-cube/client` | Everything below except `useRetentionQuery` and `SchemaVisualization`: components, `CubeProvider`, most hooks, types, theme and export utilities |
| `drizzle-cube/client/components` | UI components only, no charts |
| `drizzle-cube/client/charts` | Chart components, statically imported (`drizzle-cube/client` lazy-loads them instead) |
| `drizzle-cube/client/hooks` | Query hooks, **including `useRetentionQuery`** (only exported here), plus `useDirtyStateTracking`, `useFilterValues`, `useResponsiveDashboard` |
| `drizzle-cube/client/providers` | `CubeProvider` and the context hooks |
| `drizzle-cube/client/utils` | Chart/format utilities, `createDashboardLayout`, `generatePortletId`, export helpers |
| `drizzle-cube/client/icons` | Icon registry (`registerIcons`, `setIcon`, …) |
| `drizzle-cube/client/schema` | `SchemaVisualization` (needs `@xyflow/react` + `elkjs`) |
| `drizzle-cube/client/styles.css` | The stylesheet |

## CubeProvider

Wrap everything that renders drizzle-cube components. It creates the HTTP client, loads `/meta`
once, and provides a TanStack `QueryClient`.

| Prop | Type / default | Notes |
|---|---|---|
| `apiOptions` | `{ apiUrl?, headers?, credentials? }`, default `{ apiUrl: '/cubejs-api/v1' }` | `credentials` defaults to `'include'` (cookies are sent). `apiOptions.token` exists in the type but is **ignored**; use the `token` prop |
| `token` | `string` | Sent verbatim as the `Authorization` header, with no `Bearer ` prefix added |
| `features` | `FeaturesConfig` | Merged over the defaults below |
| `dashboardModes` | `('rows' \| 'grid')[]`, default `['rows', 'grid']` | Layout modes the edit toolbar offers. A config whose `layoutMode` isn't listed falls back to `rows` if allowed |
| `enableBatching` | `boolean`, default `true` | Portlet queries that fire within `batchDelayMs` (default 50) go out as one `POST /batch` |
| `batchDelayMs` | `number` | |
| `queryClient` | TanStack `QueryClient` | Pass your own to share its cache; otherwise one is created |
| `customCharts` | `ChartDefinition[]` | Register or override chart types (see dc-charts) |
| `locale` | `string`, default `'en-GB'` | Also sent as the `X-DC-Locale` header |
| `translations` | `Record<string, string>` | Overrides for individual UI strings |
| `debugI18n` | `boolean` | Logs missing translation keys |
| `options` | `{ skip?, resetResultSetOnChange?, subscribe? }` | Rarely needed |

There is **no `theme` prop** (see theming.md). Give `apiOptions` and `features` stable identity,
either as module constants or with `useMemo`. The client is memoised on those objects, so a new
object on every render rebuilds it. To switch tenant or token at runtime, change the `token`
prop; `useCubeApi().updateApiConfig(apiOptions, token)` is the imperative alternative.

## Feature flags

`FeaturesConfig` (`features` prop):

| Flag | Default | Effect |
|---|---|---|
| `enableAI` | `true` | AI query generation in the builder. Calls `aiEndpoint`; set `false` if the server doesn't mount the AI routes |
| `aiEndpoint` | `'/api/ai/generate'` | |
| `aiExplainEndpoint` | `'/api/ai/explain/analyze'` | AI analysis in the execution-plan panel |
| `editToolbar` | `'both'` | `'floating'` \| `'top'` \| `'both'` |
| `floatingToolbarPosition` | `'right'` | `'left'` \| `'right'` |
| `manualRefresh` | `false` | Queries wait for the user to click Refresh after config changes |
| `thumbnail` | off | `{ enabled, width?=1600, height?=1200, format?='png'\|'jpeg', quality? }`. On leaving edit mode the dashboard is captured and passed to `onSaveThumbnail(dataUri)`. Return a URL and it's written to `config.thumbnailUrl` through `onConfigChange` (not `onSave`), so it's persisted with the next save. Needs `modern-screenshot` |
| `xlsExport` | off | `{ enabled, filenamePrefix? }`: adds a per-portlet XLSX download. Needs `exceljs` |
| `dashboardImportExport` | off | `{ enabled, filenamePrefix? }`: toolbar buttons to export and import the dashboard as JSON (see dashboard-config.md) |
| `showSchemaDiagram` | `false` | Schema diagram button in the builder. Needs `@xyflow/react` + `elkjs` |

## Hooks

All hooks must run inside `CubeProvider`.

```tsx
// RevenueByRegion.tsx
import { useMemo } from 'react'
import { useCubeMeta, useCubeQuery, type CubeQuery } from 'drizzle-cube/client'

export function RevenueByRegion({ plan }: { plan: string }) {
  // Memoise so the hook sees a stable query (it debounces 300ms by default).
  const query = useMemo<CubeQuery>(() => ({
    measures: ['Orders.revenue'],
    dimensions: ['Customers.region'],
    filters: [{ member: 'Customers.plan', operator: 'equals', values: [plan] }]
  }), [plan])

  const { rawData, isLoading, error } = useCubeQuery(query)
  const { getFieldLabel, metaLoading } = useCubeMeta()

  if (isLoading || metaLoading) return <p>Loading…</p>
  if (error) return <p role="alert">{error.message}</p>

  const rows = (rawData ?? []) as Array<Record<string, string | number | null>>
  return (
    <table>
      <thead>
        <tr><th>{getFieldLabel('Customers.region')}</th><th>{getFieldLabel('Orders.revenue')}</th></tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={i}><td>{row['Customers.region']}</td><td>{row['Orders.revenue']}</td></tr>
        ))}
      </tbody>
    </table>
  )
}
```

| Hook | Returns / use |
|---|---|
| `useCubeQuery(query \| null, { skip?, debounceMs?=300, keepPreviousData?=true, staleTime?, resetResultSetOnChange? })` | Alias of `useCubeLoadQuery`. `{ rawData, resultSet, isLoading, isFetching, isDebouncing, error, isValidQuery, refetch({ bustCache? }), needsRefresh, executeQuery, warnings, … }`. There is no `data` field: use `rawData` (rows keyed by `Cube.member`) or `resultSet.rawData()`/`tablePivot()` |
| `useMultiCubeLoadQuery(multiQueryConfig)` | Same idea for a `MultiQueryConfig` |
| `useCubeMeta()` | `{ meta, labelMap, metaLoading, metaError, getFieldLabel, refetchMeta }`. `meta.cubes[]` lists the measures, dimensions and segments visible to this security context |
| `useCubeMetaQuery({ enabled?, staleTime? })` | TanStack-query version of `/meta` |
| `useFunnelQuery`, `useFlowQuery(serverFlowQuery)` | Funnel and flow execution |
| `useRetentionQuery` | Retention. **Import from `drizzle-cube/client/hooks`** |
| `useDryRunQuery`, `useExplainQuery` | Generated SQL / EXPLAIN for a query |
| `useCubeApi()` | `{ cubeApi, updateApiConfig, batchCoordinator, … }`. `cubeApi.load(query)` for imperative calls |
| `useCubeFeatures()` | `{ features, updateFeatures, dashboardModes }` |

For query shape (filters, date ranges, `order`, `limit`) see **dc-queries**.

## AnalysisBuilder

A full self-service query/chart editor with query, funnel, flow and retention modes. It is the
same editor the dashboard opens when a portlet is edited. It is lazy-loaded, and it can take a
ref.

```tsx
// ExploreThenPin.tsx
import { useRef } from 'react'
import {
  AnalysisBuilder,
  DataBrowser,
  type AnalysisBuilderRef,
  type PortletConfig
} from 'drizzle-cube/client'
import { SchemaVisualization } from 'drizzle-cube/client/schema' // needs @xyflow/react + elkjs

export function ExploreThenPin({ onPin }: { onPin: (portlet: PortletConfig) => void }) {
  const builderRef = useRef<AnalysisBuilderRef>(null)

  const pin = () => {
    const analysisConfig = builderRef.current?.getAnalysisConfig()
    if (!analysisConfig) return
    onPin({ id: crypto.randomUUID(), title: 'New chart', analysisConfig, x: 0, y: 0, w: 6, h: 5 })
  }

  return (
    <>
      <AnalysisBuilder
        ref={builderRef}
        maxHeight="calc(100vh - 120px)"
        storageKey="explore:acme" // scope the localStorage draft per tenant/user
        initialQuery={{ measures: ['Orders.revenue'], dimensions: ['Customers.region'] }}
        initialChartConfig={{ chartType: 'bar' }}
      />
      <button type="button" onClick={pin}>Add to dashboard</button>
    </>
  )
}

export function RawData() {
  return <DataBrowser defaultCube="Orders" defaultPageSize={50} maxHeight="70vh" />
}

export function Schema() {
  return <SchemaVisualization height={600} />
}
```

Props: `initialQuery` (`CubeQuery | MultiQueryConfig`), `initialChartConfig`
(`{ chartType?, chartConfig?, displayConfig? }`), `initialAnalysisType`,
`initialFunnelState` / `initialFlowState` / `initialRetentionState`, `initialData`,
`colorPalette`, `maxHeight`, `className`, `hideSettings`, `disableLocalStorage`, `storageKey`,
`onQueryChange(query)`, `onChartConfigChange(cfg)`.

- **There is no `initialAnalysisConfig` prop.** To reopen a saved `AnalysisConfig` in query mode,
  pass `initialQuery={cfg.query}` and `initialChartConfig={cfg.charts.query}`.
- The ref (`AnalysisBuilderRef`) provides `getAnalysisConfig()`, which returns the canonical
  object for `PortletConfig.analysisConfig`, as well as `executeQuery()`, `clearQuery()`,
  `getChartConfig()`, `getAnalysisType()`, and the deprecated `getQueryConfig()`.
- By default the builder saves its workspace to `localStorage` and restores it on mount. It also
  reads a `#share=` URL hash on mount. Set `storageKey` per user or tenant, or pass
  `disableLocalStorage` when `initial*` props should always win.

## DataBrowser and SchemaVisualization

- `DataBrowser` provides row-level browsing of one cube, with column picking, sorting, filters and
  paging. Props: `defaultCube`, `defaultPageSize` (20), `maxHeight` ('100vh'),
  `loadingComponent`, `className`.
- `SchemaVisualization` (from `drizzle-cube/client/schema` only) is an interactive cube and join
  diagram built from `/meta`. Props: `height`, `searchTerm`, `highlightedCubes`,
  `highlightedFields`, `onFieldClick(cube, field, 'measure' | 'dimension')`, `className`.

## A single chart without a dashboard

`AnalyticsPortlet` renders one query and chart. Its `query` prop is a **JSON string**:

```tsx
// RevenueSparkline.tsx
import { AnalyticsPortlet } from 'drizzle-cube/client'

const revenueQuery = JSON.stringify({
  measures: ['Orders.revenue'],
  timeDimensions: [{ dimension: 'Orders.createdAt', granularity: 'month', dateRange: 'last 12 months' }]
})

export function RevenueSparkline() {
  return (
    <AnalyticsPortlet
      query={revenueQuery}
      chartType="area"
      chartConfig={{ xAxis: ['Orders.createdAt'], yAxis: ['Orders.revenue'] }}
      displayConfig={{ showLegend: false }}
      height={240}
    />
  )
}
```

It also accepts `dashboardFilters` + `dashboardFilterMapping`, `title`, `eagerLoad`,
`loadingComponent`, and `colorPalette`. Here (and on `AnalysisBuilder`) `colorPalette` is a
`ColorPalette` object (`{ name, label, colors: string[], gradient: string[] }`), not a palette
name. The name lookup is internal, so write the colours out yourself.
