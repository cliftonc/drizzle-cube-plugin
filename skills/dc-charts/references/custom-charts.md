# Custom chart types

Register your own chart when no built-in fits. A custom chart shows up in the AnalysisBuilder picker, gets drop zones and display options there, and renders in dashboards. It is stored exactly like a built-in: `chartType: 'yourType'` plus `chartConfig`/`displayConfig`.

## Contents
- [Register](#register)
- [ChartDefinition](#chartdefinition)
- [The component](#the-component)
- [Overriding a built-in](#overriding-a-built-in)
- [Where custom charts do not reach](#where-custom-charts-do-not-reach)

## Register

Two ways, both taking `ChartDefinition`s:

- **Declaratively, on the provider** (recommended). This registers on mount and unregisters on change.
  - Define the array at module scope or memoise it. A new array on every render re-registers every time.
  ```tsx
  import { CubeProvider, type ChartDefinition } from 'drizzle-cube/client'

  export const customCharts: ChartDefinition[] = [
    { type: 'bullet', label: 'Bullet', config: bulletConfig, lazyComponent: () => import('./BulletChart') },
  ]

  <CubeProvider apiOptions={apiOptions} token={token} customCharts={customCharts}>…</CubeProvider>
  ```
- **Imperatively** (library code, tests):
  ```ts
  import { chartPluginRegistry } from 'drizzle-cube/client'
  chartPluginRegistry.register(definition)
  chartPluginRegistry.unregister('bullet')
  ```
  - Other methods: `isCustom(type)`, `getCustomTypes()`, and `subscribe`/`getSnapshot` (for `useSyncExternalStore`).

## ChartDefinition

```ts
interface ChartDefinition {
  type: string                     // the chartType string stored in configs; must be unique
  label: string                    // picker label (a plain string, or an i18n key if you ship translations)
  config: ChartTypeConfig          // drop zones + display options; see below
  component?: ComponentType<ChartProps>                                // eager
  lazyComponent?: () => Promise<{ default: ComponentType<ChartProps> }> // code-split; use instead of component
  icon?: ComponentType<IconProps>  // picker icon; defaults to the bar icon
  dependencies?: { packageName: string; installCommand: string } // shown if the lazy import fails
}

interface ChartTypeConfig {
  dropZones: AxisDropZoneConfig[]          // required ([] for none)
  displayOptions?: string[]                // boolean toggles by key: 'showLegend', 'showGrid', 'showTooltip', 'hideHeader', …
  displayOptionsConfig?: DisplayOptionConfig[]
  isAvailable?: (ctx: { measureCount: number; dimensionCount: number; timeDimensionCount: number })
               => { available: boolean; reason?: string }   // greys the chart out in the picker
  validate?: (chartConfig) => { isValid: boolean; message?: string }
  skipQuery?: boolean                      // content-only chart that can render without a query (like markdown)
  recordGrain?: boolean                    // lists records: the builder makes its query `ungrouped`
  clickableElements?: { bar?, point?, slice?, cell?, node?, area?, row?: boolean }  // enables drill-down
  label?, description?, useCase?: string
}

interface AxisDropZoneConfig {
  key: string            // the chartConfig key it writes: 'xAxis' | 'yAxis' | 'series' | 'sizeField' | …
  label: string
  acceptTypes?: ('dimension' | 'timeDimension' | 'measure')[]
  mandatory?: boolean
  maxItems?: number
  enableDualAxis?: boolean   // L/R toggle per measure → chartConfig.yAxisAssignment
  description?, emptyText?: string
}

interface DisplayOptionConfig {
  key: string            // the displayConfig key it writes
  label: string
  type: 'boolean' | 'string' | 'number' | 'select' | 'buttonGroup' | 'color' | 'paletteColor'
      | 'axisFormat' | 'stringArray' | 'thresholdBands' | 'columnFormats' | 'rowLink'
  defaultValue?: any
  options?: { value: any; label: string }[]   // select / buttonGroup
  min?, max?, step?: number                   // number
  placeholder?, description?: string
  placement?: 'chart' | 'display'             // which editor tab; default 'display'
}
```

- **Zone keys:** reuse the standard keys (`xAxis`, `yAxis`, `series`, …) wherever they fit. They are typed on `ChartAxisConfig`, and the AI agent's config inference knows how to fill them.
- **Option types:** `axisFormat` gives the standard AxisFormatConfig editor (formatting.md), and `paletteColor` stores a palette index.

## The component

The component receives `ChartProps`: `data` (the result rows, keyed by the full field names), `chartConfig`, `displayConfig`, `queryObject`, `height`, `colorPalette`, and drill props (`onDataPointClick`, `drillEnabled`).

```tsx
import type { ChartDefinition, ChartProps } from 'drizzle-cube/client'

function BulletChart({ data, chartConfig, displayConfig, colorPalette, height }: ChartProps) {
  const label = chartConfig?.xAxis?.[0]
  const [value, target] = chartConfig?.yAxis ?? []
  if (!label || !value || !target) return <div>Configure a label, value and target</div>
  const color = colorPalette?.colors[0] ?? 'currentColor'
  return (
    <div style={{ height }}>
      {data.map((row) => {
        const pct = Math.min(100, (Number(row[value]) / Number(row[target])) * 100 || 0)
        return (
          <div key={String(row[label])}>
            {displayConfig?.showLegend !== false && <span>{String(row[label])}</span>}
            <div style={{ width: `${pct}%`, background: color, height: 8 }} />
          </div>
        )
      })}
    </div>
  )
}

export const bulletChart: ChartDefinition = {
  type: 'bullet',
  label: 'Bullet',
  component: BulletChart,
  config: {
    dropZones: [
      { key: 'xAxis', label: 'Label', acceptTypes: ['dimension'], mandatory: true, maxItems: 1 },
      { key: 'yAxis', label: 'Value, Target', acceptTypes: ['measure'], mandatory: true, maxItems: 2 },
    ],
    displayOptions: ['showLegend', 'hideHeader'],
    isAvailable: ({ measureCount, dimensionCount }) =>
      measureCount >= 2 && dimensionCount >= 1 ? { available: true } : { available: false, reason: 'Needs 2 measures and a dimension' },
  },
}
```

Component guidelines:

- **Read fields from `chartConfig`,** never by guessing column names. The zones are what the user configured, and the builder may store a `maxItems: 1` zone as a bare string, so accept `string | string[]` there.
- **Take colours from `colorPalette`,** so the chart follows the dashboard theme.
- **Keep `displayConfig` JSON-serialisable.** It is saved with the portlet.

## Overriding a built-in

Registering a `type` equal to a built-in (e.g. `'bar'`) replaces it everywhere in the client. `unregister('bar')` restores the original.

## Where custom charts do not reach

- **The MCP `chart` tool** renders in a single bundled MCP App, which can only draw its own fixed list: `bar`, `line`, `area`, `pie`, `scatter`, `treemap`, `kpiNumber`, `kpiDelta`, `kpiText`, `table`, `recordsTable`, `radar`, `radialBar`, `bubble`, `funnel`, `waterfall`, `gauge`, `boxPlot`, `candlestick`, `activityGrid`, `measureProfile`, `sankey`, `sunburst`, `heatmap`. Custom types, `markdown`, `dotStrip`, `proportionBar`, `retentionHeatmap` and `retentionCombined` are not accepted. The tool only exists when the server's MCP option `app` is enabled (see dc-server-setup).
- **The server-side AI agent** reads only the built-in chart configs, so it won't suggest or validate your custom type. Custom charts are a client-side feature.
