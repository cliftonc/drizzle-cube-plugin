---
name: dc-charts
description: Use when picking a chart and writing chartType / chartConfig / displayConfig for drizzle-cube — bar, line, area, pie/donut, KPI, gauge, table, records table, heatmap, box plot, funnel, sankey, retention and the rest — plus axis/number formatting, the MCP `chart` tool and custom chart types. For apps built on drizzle-cube, not for contributing to drizzle-cube itself.
---

# drizzle-cube charts

A chart is three objects that travel together, wherever they appear:

| Where | Shape |
|---|---|
| Portlet `analysisConfig.charts[mode]` | `{ chartType, chartConfig, displayConfig }`. All three are required, so use `{}` when one is empty |
| MCP `chart` tool args | `{ query, chart: { type, title?, chartConfig?, displayConfig? } }` |
| `<LazyChart>` / `<AnalyticsPortlet>` props | `chartType`, `chartConfig`, `displayConfig` as separate props |

- `chartType` names the renderer (29 built-ins, or a custom type).
- `chartConfig` (`ChartAxisConfig`) maps query fields onto the chart's drop zones.
- `displayConfig` (`ChartDisplayConfig`) holds looks and formatting only.

The dashboard/portlet envelope belongs to **dc-dashboards**. Query syntax belongs to **dc-queries**.

## Pick the chart from the question

| The question | chartType | Minimum query |
|---|---|---|
| How do categories compare? | `bar` (stack with `series`) | measure + dimension |
| How does it change over time? | `line`, or `area` for volume/stacked share | measure + time dimension |
| This period against the last one? | `line` + `compareDateRange` | see dc-queries |
| Which days/weeks are busy? | `activityGrid` | measure + time dimension (day/week) |
| What share does each part have? | `proportionBar` (easiest to read), `pie` (≤ ~7 slices), `treemap` (many parts) | 1 measure + 1 dimension |
| Several measures across a few categories? | `radar`; `radialBar` for a single measure | measure + dimension |
| Are two measures related? | `scatter`; `bubble` adds size and colour | 2 measures (+ label dimension) |
| How is the value spread within each group? | `boxPlot` (summary stats), `dotStrip` (every record as a dot) | see chart-types.md |
| Where do two dimensions intersect? | `heatmap` | measure + **2 dimensions** |
| One headline number | `kpiNumber` | 1 measure, no dimensions |
| Change since the previous period | `kpiDelta` | 1 measure + time dimension |
| Progress toward a goal or limit | `gauge` | 1 measure (+ optional max measure) |
| A number inside a sentence | `kpiText` | 1 measure |
| An aggregated grid of numbers | `table` | anything |
| A list of individual records (orders, users) | `recordsTable` | `ungrouped: true` + dimensions |
| A heading, a note, or text built from data | `markdown` | none, or any query as a template |
| How do the start and end values bridge? | `waterfall` | measure + ordered dimension |
| Open/close/high/low per period | `candlestick` | 2–4 measures + time dimension |
| One profile across ordered measures (e.g. T-2 … T+5) | `measureProfile` | ≥ 2 measures |
| Conversion through steps | `funnel` | funnel query (`analysisType: 'funnel'`) |
| Paths into or out of an event | `sankey` / `sunburst` | flow query (`analysisType: 'flow'`) |
| Do cohorts come back? | `retentionCombined` / `retentionHeatmap` | retention query (`analysisType: 'retention'`) |

Every type's zones, limits and display options are in [references/chart-types.md](references/chart-types.md).

## The shape, end to end

"Monthly revenue by plan, stacked, in dollars." This is a portlet `analysisConfig`:

```json
{
  "version": 1,
  "analysisType": "query",
  "activeView": "chart",
  "query": {
    "measures": ["Orders.revenue"],
    "dimensions": ["Customers.plan"],
    "timeDimensions": [{ "dimension": "Orders.createdAt", "granularity": "month", "dateRange": "last 12 months" }]
  },
  "charts": {
    "query": {
      "chartType": "bar",
      "chartConfig": {
        "xAxis": ["Orders.createdAt"],
        "yAxis": ["Orders.revenue"],
        "series": ["Customers.plan"]
      },
      "displayConfig": {
        "stackType": "normal",
        "leftYAxisFormat": { "unit": "currency", "currencyCode": "USD", "decimals": 0 }
      }
    }
  }
}
```

Through the MCP `chart` tool, the same chart is `{ "query": {…same…}, "chart": { "type": "bar", "title": "Revenue by plan", "chartConfig": {…}, "displayConfig": {…} } }`.

## Rules

1. **Every field in `chartConfig` must also be in the query.** Charts read result columns by name, so a field missing from the query renders blank without an error. A time dimension goes in bare (`"Orders.createdAt"`), with no granularity suffix.
2. **Put measures and dimensions in the right zones.** `yAxis`, `valueField` and `sizeField` take measures. `xAxis`, `series` and `dateField` take dimensions. The zone's `acceptTypes` in chart-types.md is the contract. Scatter/bubble `xAxis` and the table zones also accept measures.
3. **Always write zones as arrays** (`"xAxis": ["Orders.status"]`), even when `maxItems` is 1. That is the typed shape. The exceptions are `sizeField` and `colorField`, which are plain strings.
4. **`funnel`, `sankey`, `sunburst`, `retentionHeatmap` and `retentionCombined` need their analysis mode.** They render the payload of a funnel, flow or retention query, not rows. Set `analysisType` and store the chart under `charts.funnel`, `charts.flow` or `charts.retention`, with `chartConfig: {}`.
5. **`heatmap` `yAxis` is a dimension.** It is the row axis, and the measure goes in `valueField`. The query needs two dimensions and one measure.
6. **Gauge `thresholds` are 0–1 fractions of min→max, not raw values.** Each `{ value, color }` is the *lower bound* of its band: `[{ "value": 0, "color": "#ef4444" }, { "value": 0.7, "color": "#22c55e" }]` paints red below 70 % and green from 70 %. The range is `minValue` (default 0) to `maxValue`, or else the second `yAxis` measure, or else 100.
7. **Use `recordsTable` for row-level lists, not `table`.** `table` shows aggregates. `recordsTable` shows one row per record, with pagination, per-column formats and row links. Pair it with `"ungrouped": true` in the query.
8. **Format numbers with `AxisFormatConfig`, not prefix strings.** Use `leftYAxisFormat: { unit: 'currency' }` rather than hand-writing `$`, because currency, locale grouping and K/M/B abbreviation all come from it. For a 0–1 ratio, use `{ unit: 'percent', abbreviate: false }`: when abbreviation is on (the default), 0.42 shows as "0.42%". The KPI charts are the exception and use `prefix`/`suffix`/`decimals`. See [references/formatting.md](references/formatting.md).
9. **Give `kpiNumber` a single-row query.** With several rows it shows their *average*. For a total, leave out dimensions. `kpiDelta` needs the time dimension, because it compares the last row with the one before. For single-value charts (`kpiNumber`, `kpiText`, `gauge`) over a period, restrict the period with an `inDateRange` filter (`values: []`, `dateRange`), not a `timeDimensions` entry (dc-queries rule 1).

## Common displayConfig keys

- `showLegend`, `showGrid`, `showTooltip` default to `true`.
- `showAllXLabels` and `hideHeader` default to `false`.
- `stackType` (`none` | `normal` | `percent`) applies to bar and area.
- `target` is a string (`"100"`, or `"50,75"` for a band) on bar, line, area and kpiNumber.
- `connectNulls` and `showPoints` apply to line and area.
- `priorPeriodStyle` and `priorPeriodOpacity` apply to line with `compareDateRange`.
- Colours come from the dashboard `colorPalette` (see formatting.md). Colour options such as `valueColorIndex` and `badgeColors[].colorIndex` are indexes into that palette, not CSS colours.

Some options exist in the type but no built-in chart reads them, so don't rely on them: `displayConfig.colors`, bar `orientation`, `comparisonMode`.

For two scales on one chart (bar/line/area), use `chartConfig.yAxisAssignment: { "Orders.count": "right" }` and format that axis with `rightYAxisFormat`.

## Checks before you hand it over

- Validate the query (`semanticLayer.validateQuery`, the adapter's `/dry-run`, or `drizzle_cube_validate`).
- Every `chartConfig` field is in the query (rule 1); every **req** zone in chart-types.md is filled and none exceeds its `max`.
- In TypeScript, type it as `AnalysisConfig` from `drizzle-cube/client` so bad keys and zone shapes fail to compile. A misspelt `chartType` still compiles (custom types are allowed), and a few chart-specific keys marked *(untyped)* in chart-types.md aren't in the type.

## Read next

Open only the reference your task needs.


- [references/chart-types.md](references/chart-types.md) has one entry per built-in type: when to use it, the query it needs, its zones and its display options with defaults.
- [references/formatting.md](references/formatting.md) covers `AxisFormatConfig`, which key each chart reads, records-table `columnFormats`/`rowLink`, and palettes.
- [references/custom-charts.md](references/custom-charts.md) covers registering your own chart type (`customCharts` / `chartPluginRegistry`) and the MCP tool's type list.
- **dc-dashboards** covers placing the chart in a portlet or dashboard. **dc-queries** covers building the query, including funnel, flow, retention, `compareDateRange` and `ungrouped`.
