# DashboardConfig reference

## Contents
- [AnalyticsDashboard props](#analyticsdashboard-props)
- [DashboardConfig fields](#dashboardconfig-fields)
- [PortletConfig fields](#portletconfig-fields)
- [Grid vs rows](#grid-vs-rows)
- [Rows mode: sections and groups](#rows-mode-sections-and-groups)
- [Dashboard filters](#dashboard-filters)
- [Colour palettes](#colour-palettes)
- [Import / export](#import--export)
- [Persisting dashboards](#persisting-dashboards)

## AnalyticsDashboard props

| Prop | Notes |
|---|---|
| `config: DashboardConfig` | Required. Controlled: the dashboard renders this prop, so store changes back into it |
| `editable?: boolean` | Default `false`. Shows the Edit toggle. Editing covers adding, editing, moving and resizing portlets, filters, layout mode and palette |
| `onConfigChange?(config)` | Fires on every change. Use it to update your state |
| `onSave?(config)` | Auto-save, called with the whole new config after each edit. Return a promise; if it rejects, the dashboard stays dirty |
| `onDirtyStateChange?(isDirty)` | For an "unsaved changes" indicator |
| `dashboardFilters?: DashboardFilter[]` | Programmatic filters, merged into `config.filters` **by `id`**. A matching id keeps the config's label and `isUniversalTime` but takes the prop's `filter`; ids that don't match are added. While this prop is non-empty, filter edits in the UI are ignored (a console warning is logged) |
| `onSaveThumbnail?(dataUri)` | With `features.thumbnail`. See client-setup.md |
| `dashboardMeta?: { name?, description? }` | Written into JSON exports |
| `onDashboardMetaChange?({ name, description? })` | Called after an import whose file carries a name, so you can rename your record |
| `loadingComponent?: ReactNode` | Replaces the default spinner in every portlet |

There are no `title`, `theme`, `height` or `dashboardId` props.

To drive filters from your own UI (for example a tenant-wide date picker in your header), keep
filter definitions in `config.filters` and pass only the changing values through
`dashboardFilters`, reusing the same ids.

## DashboardConfig fields

| Field | Type | Notes |
|---|---|---|
| `portlets` | `PortletConfig[]` | Required. A flat list, even when rows or groups arrange them |
| `layoutMode` | `'grid' \| 'rows'` | Treated as `'grid'` when absent |
| `grid` | `{ cols, rowHeight, minW, minH }` | Defaults `{ 12, 80, 2, 1 }`. `rowHeight` is in px per `h` unit. If you set `grid`, set all four fields |
| `rows` | `RowLayout[]` | Rows mode only. See below |
| `groups` | `PortletGroup[]` | Rows mode only, referenced from `rows` |
| `filters` | `DashboardFilter[]` | Dashboard-level filters |
| `colorPalette` | `string` | Palette name. Unknown names fall back to `'default'` |
| `eagerLoad` | `boolean` | Default `false`: portlets load when they scroll into view. `true` loads everything at once (useful for PDF or print) |
| `layouts` | `object` | react-grid-layout breakpoint layouts. The grid writes this when you drag; don't author it |
| `thumbnailUrl` / `thumbnailData` | `string` | Written by the thumbnail feature. `thumbnailData` is transient: drop it after you upload |

## PortletConfig fields

| Field | Notes |
|---|---|
| `id` | Unique within the dashboard. Referenced by `rows`, `groups` and nothing else |
| `title` | Header text. Markdown portlets usually use `''` with `displayConfig.hideHeader: true` |
| `analysisConfig` | The query and its chart settings (analysis-config.md). Technically optional, but always set it |
| `x, y, w, h` | Required grid position in grid units (`w` out of `grid.cols`, `h` × `rowHeight` px). In rows mode they are re-derived from `rows`, but still must be present |
| `dashboardFilterMapping` | `(string \| { filterId, member? })[]`. Lists which dashboard filters apply to this portlet |
| `eagerLoad` | Load this portlet immediately, overriding lazy loading |

Deprecated fields, **read-only**: `query`, `chartType`, `chartConfig`, `displayConfig`,
`analysisType`, and the `funnel*` fields. Old dashboards that use them are migrated into
`analysisConfig` when rendered. New configs must not contain them.

Typical sizes on the 12-column grid: KPI `w: 3–4, h: 2–3`; chart `w: 6–12, h: 5–6`; table
`w: 12, h: 6–10`.

## Grid vs rows

- **grid** (react-grid-layout): free placement by `x/y/w/h`, with portlets compacting upward.
  Use it for simple dashboards, and when layout must follow the portlets' `x/y`.
- **rows**: an ordered list of rows, each with a height and columns whose widths sum to
  `grid.cols`. It is responsive, and it is **required for section headers and portlet groups**.
  If `layoutMode: 'rows'` has no `rows`, rows are derived by bucketing portlets by `y`, and no
  groups are possible.

In rows mode, a portlet appears on the dashboard only if a row column (or a group cell)
references it. Column ids that don't exist are dropped, and row widths are re-balanced to sum to
`cols`, with each column at least `minW`. The edit toolbar offers only the modes in
`CubeProvider dashboardModes`. It hides "grid" while the dashboard has groups, because grid would
silently discard them.

## Rows mode: sections and groups

```ts
// opsDashboard.ts
import type { AnalysisConfig, DashboardConfig } from 'drizzle-cube/client'

// Small helper so each portlet stays one line of intent.
const chart = (
  query: Extract<AnalysisConfig, { analysisType: 'query' }>['query'],
  chartType: string,
  chartConfig = {},
  displayConfig = {}
): AnalysisConfig => ({
  version: 1,
  analysisType: 'query',
  activeView: 'chart',
  query,
  charts: { query: { chartType, chartConfig, displayConfig } }
})

export const opsDashboard: DashboardConfig = {
  layoutMode: 'rows',
  grid: { cols: 12, rowHeight: 80, minW: 2, minH: 1 },
  filters: [
    {
      id: 'date',
      label: 'Order date',
      filter: { member: 'Orders.createdAt', operator: 'inDateRange', values: [], dateRange: 'this quarter' }
    },
    { id: 'plan', label: 'Plan', filter: { member: 'Customers.plan', operator: 'in', values: [] } }
  ],
  portlets: [
    {
      id: 'sales-header', title: '', x: 0, y: 0, w: 12, h: 1,
      analysisConfig: chart({}, 'markdown', {}, {
        content: '## Sales\nRevenue and order volume for the selected period.',
        hideHeader: true
      })
    },
    {
      id: 'revenue', title: 'Revenue', x: 0, y: 1, w: 4, h: 3,
      dashboardFilterMapping: ['date', 'plan'],
      analysisConfig: chart(
        { measures: ['Orders.revenue'] },
        'kpiNumber', { yAxis: ['Orders.revenue'] }, { prefix: '$' }
      )
    },
    {
      id: 'orders', title: 'Orders', x: 4, y: 1, w: 4, h: 3,
      dashboardFilterMapping: ['date', 'plan'],
      analysisConfig: chart(
        { measures: ['Orders.count'] },
        'kpiNumber', { yAxis: ['Orders.count'] }
      )
    },
    {
      id: 'aov', title: 'Avg order value', x: 8, y: 1, w: 4, h: 3,
      dashboardFilterMapping: ['date', 'plan'],
      analysisConfig: chart(
        { measures: ['Orders.avgOrderValue'] },
        'kpiNumber', { yAxis: ['Orders.avgOrderValue'] }, { prefix: '$', decimals: 2 }
      )
    },
    {
      id: 'revenue-by-week', title: 'Revenue by week', x: 0, y: 4, w: 12, h: 5,
      dashboardFilterMapping: ['date', 'plan'],
      analysisConfig: chart(
        { measures: ['Orders.revenue'], timeDimensions: [{ dimension: 'Orders.createdAt', granularity: 'week' }] },
        'area', { xAxis: ['Orders.createdAt'], yAxis: ['Orders.revenue'] }
      )
    },
    {
      id: 'customers-header', title: '', x: 0, y: 9, w: 12, h: 1,
      analysisConfig: chart({}, 'markdown', {}, { content: '## Customers', hideHeader: true })
    },
    {
      id: 'customers-by-region', title: 'Customers by region', x: 0, y: 10, w: 6, h: 5,
      // Same date picker, applied to the customer signup date for this portlet.
      dashboardFilterMapping: ['plan', { filterId: 'date', member: 'Customers.createdAt' }],
      analysisConfig: chart(
        { measures: ['Customers.count'], dimensions: ['Customers.region'] },
        'pie', { xAxis: ['Customers.region'], yAxis: ['Customers.count'] }
      )
    },
    {
      id: 'active-customers', title: 'Active customers', x: 6, y: 10, w: 6, h: 2,
      analysisConfig: chart({ measures: ['Customers.activeCount'] }, 'kpiNumber', { yAxis: ['Customers.activeCount'] })
    },
    {
      id: 'top-products', title: 'Top products', x: 6, y: 12, w: 6, h: 3,
      dashboardFilterMapping: ['date'],
      analysisConfig: chart(
        { measures: ['OrderItems.unitsSold'], dimensions: ['Products.name'], order: { 'OrderItems.unitsSold': 'desc' }, limit: 5 },
        'table'
      )
    }
  ],
  rows: [
    { id: 'row-sales-header', h: 1, columns: [{ portletId: 'sales-header', w: 12 }] },
    { id: 'row-kpis', h: 3, columns: [
      { portletId: 'revenue', w: 4 }, { portletId: 'orders', w: 4 }, { portletId: 'aov', w: 4 }
    ] },
    { id: 'row-trend', h: 5, columns: [{ portletId: 'revenue-by-week', w: 12 }] },
    { id: 'row-customers-header', h: 1, columns: [{ portletId: 'customers-header', w: 12 }] },
    { id: 'row-customers', h: 5, columns: [
      { portletId: 'customers-by-region', w: 6 },
      { groupId: 'customer-detail', w: 6 }
    ] }
  ],
  groups: [
    {
      id: 'customer-detail',
      title: 'Customer detail',
      direction: 'row',
      // One cell holding a vertical stack of two portlets.
      cells: [{ portletIds: ['active-customers', 'top-products'] }]
    }
  ]
}
```

**Sections** are visual only. A row is a section header when it has exactly one column, that
column spans the full `cols` width, and it holds a `markdown` portlet with
`displayConfig.autoHeight` (which defaults to `true` for markdown). The header and every row
below it, up to the next header, are drawn as one card. Rows above the first header, and a
header with nothing beneath it, render as ordinary rows. If the header's markdown ends in `---`
or uses `accentBorder: 'bottom'`, the section doesn't draw its own divider. The config has no
`section` field.

**Groups** ("combination portlets") render several portlets inside one card:
- A row column references the group with `{ groupId, w }` in place of `{ portletId, w }`. The
  row's `h` is the group's height.
- `direction: 'row'` lays the `cells` out side by side, and `'column'` stacks them. Each cell's
  `portletIds` are stacked perpendicular to `direction`. Space is always divided evenly; there
  is no per-cell sizing. The nesting depth is two levels.
- A portlet belongs to at most one group, and should not also appear as a plain column.
- A group that isn't referenced by any row is dropped. A group that ends up holding only one
  portlet collapses back into a plain column. Groups are ignored in grid mode.
- `title` is optional; without it the group has no title bar.

## Dashboard filters

```ts
interface DashboardFilter {
  id: string
  label: string
  filter: { member, operator, values, dateRange? } | { type: 'and' | 'or', filters: Filter[] }
  isUniversalTime?: boolean
}
```

- **Opt-in per portlet.** A filter reaches a portlet only if the portlet's
  `dashboardFilterMapping` lists the filter's id. A portlet with no mapping ignores every
  dashboard filter, universal time included. When you add a filter in code, add its id to the
  mapping of every portlet it should affect. In the UI this is done with the filter's
  "select portlets" mode.
- **Regular filters** are ANDed with the portlet's own `filters`. A simple filter with empty
  `values` (other than `set`/`notSet`/`isEmpty`/`isNotEmpty`) counts as inactive and is skipped,
  so `values: []` means "no selection yet". Operators are the query filter operators (see
  dc-queries).
- **Date filters**: use a regular filter on the time member,
  `{ member: 'Orders.createdAt', operator: 'inDateRange', values: [], dateRange: 'last 30 days' }`,
  or two explicit dates, `values: ['2026-01-01', '2026-03-31']`. Keep a relative range out of
  `values`: 0.9.6 servers silently drop it. A regular date filter restricts totals, breakdowns
  and time series alike, which makes it the right default.
- **Per-portlet member override**: the mapping entry
  `{ filterId: 'date', member: 'Customers.createdAt' }` applies the same operator and range to
  `Customers.createdAt` for that portlet only (see `customers-by-region` above). Use it when
  portlets are dated by different fields. It works on simple filters only.
- **Universal time** (`isUniversalTime: true`, which the UI calls "Date Range"):
  `{ id, label, isUniversalTime: true, filter: { member: '__universal_time__', operator: 'inDateRange', values: [], dateRange: 'this quarter' } }`.
  The `member` is ignored. The range comes from `dateRange`, or else from `values` (one preset,
  or two dates). It **overwrites the `dateRange` of every entry in the mapped portlet's
  `timeDimensions`** and never adds a filter or time dimension. Portlets without
  `timeDimensions`, such as KPIs and category breakdowns, are unaffected (a granularity-less
  time dimension as a target breaks totals on 0.9.6 servers). Use universal time only when every
  mapped portlet is a time series; otherwise use a regular date filter. Funnel portlets receive it as an `inDateRange` filter on
  their first step.
- Retention and flow portlets ignore all dashboard filters.
- A mapping id with no matching filter does nothing. The import step reports it as a
  `unknownFilterMapping` warning.

## Colour palettes

`colorPalette` takes one of these 30 names, with `'default'` as the fallback:
`default`, `ocean`, `sunset`, `forest`, `purple`, `monochrome`, `pastel`, `vibrant`,
`d3Category10`, `d3Tableau10`, `colorBrewerSet1`, `colorBrewerSet2`, `colorBrewerDark2`,
`colorBrewerPaired`, `viridis`, `plasma`, `inferno`, `magma`, `cividis`, `turbo`, `warm`, `cool`,
`earth`, `autumn`, `spring`, `winter`, `neon`, `retro`, `corporate`, `material`.

Each palette has series colours (bar, line, pie, …) and a gradient (heatmap, bubble, activity
grid). Display options such as `valueColorIndex` and `accentColorIndex` index into the series colours.
Per-chart `displayConfig.colors` overrides the palette for that chart. The palette doesn't
follow the light/dark theme (see theming.md).

## Import / export

With `features.dashboardImportExport: { enabled: true }`, the edit toolbar exports a JSON file
and imports one. An import replaces the config through `onConfigChange` + `onSave`, and calls
`onDashboardMetaChange` if the file has a name. The file format:

```ts
interface DashboardExportFile {
  exportedAt: string // ISO timestamp
  name?: string
  description?: string
  config: DashboardConfig // portlets normalised to analysisConfig, thumbnail fields stripped
}
```

The same helpers are exported for your own code:

```tsx
// importExport.tsx
import type { ChangeEvent } from 'react'
import {
  createDashboardExport,
  dashboardExportFilename,
  downloadDashboardExport,
  readDashboardExportFile,
  type DashboardConfig
} from 'drizzle-cube/client'

export function exportDashboard(config: DashboardConfig, name: string) {
  const file = createDashboardExport(config, { name }) // { exportedAt, name, description?, config }
  downloadDashboardExport(file, dashboardExportFilename(name))
}

export function ImportButton({ onImport }: { onImport: (config: DashboardConfig, name?: string) => void }) {
  const handle = async (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0]
    if (!picked) return
    const result = await readDashboardExportFile(picked)
    if (!result.ok) {
      console.error('Import failed', result.errors) // e.g. [{ code: 'invalidPortlet', index: 2, path: '...' }]
      return
    }
    result.warnings.forEach((w) => console.warn(w.code, w))
    onImport(result.config, result.name)
  }
  return <input type="file" accept="application/json,.json" onChange={handle} />
}
```

- `parseDashboardExport(textOrValue)` accepts either the envelope or a **bare `DashboardConfig`**
  and returns `{ ok: true, config, name?, description?, warnings }` or
  `{ ok: false, errors: [{ code: 'invalidJson' | 'unknownFormat' | 'invalidConfig' | 'invalidPortlet', … }] }`.
  It checks structure, not whether members exist.
- `createDashboardExport` / `normalizeDashboardConfigForExport` throw if a legacy portlet can't
  be migrated. They fail the export instead of writing a broken chart as an empty one.
- `serializeDashboardExport(file)` gives pretty JSON, which suits git.

## Persisting dashboards

The library stores nothing, so the storage design is yours. A typical design:

- One row per dashboard: `id`, `organisationId` (the tenant key), `name`, `description`, `config`
  (JSON/JSONB holding the **whole** `DashboardConfig`), `updatedAt`. Always scope reads and writes
  by the tenant from the server-side security context, never by an id the client sends.
- Load: fetch the row and validate `config` before rendering. Run it through
  `parseDashboardExport(row.config)` and render `result.config` if `result.ok`, rather than
  casting unknown JSON to `DashboardConfig`.
- Save: `onSave` receives the complete next config. `PUT` it whole; don't diff or patch
  portlets. Saves fire often (each drag or resize), so make the endpoint idempotent, and
  consider debouncing on the server.
- Name and description belong to your record. They're not part of `DashboardConfig`, so update
  them separately. Don't resend a stale `config` alongside a rename.
- A dashboard's queries run against the viewer's security context, so the same config can be
  shared between tenants, and each tenant sees only its own data. Sharing only works if each
  tenant's cube set has the members the config uses.
