# Built-in chart types (drizzle-cube 0.9.6)

One entry per `chartType`. How to read an entry:

- **Zones** are `chartConfig` keys, written as `key: accepted field types`.
  - **req** means the zone is mandatory.
  - `≤n` is the zone's `maxItems`.
  - `dim` is a dimension, `time` a time dimension, `measure` a measure.
- **Display** lists the `displayConfig` options with their defaults.
- **Flags** are the booleans each chart reads: `showLegend`, `showGrid`, `showTooltip` (default `true`) and `showAllXLabels`, `hideHeader` (default `false`).
- *(untyped)* marks an option the chart reads that is missing from `ChartDisplayConfig`. A TypeScript object literal will reject it, so put it in JSON or a separately declared object.

## Contents
- [Comparison](#comparison): bar, radar, radialBar
- [Trend](#trend): line, area, activityGrid
- [Part-of-whole](#part-of-whole): pie, proportionBar, treemap
- [Distribution & correlation](#distribution--correlation): scatter, bubble, boxPlot, dotStrip, heatmap
- [KPI](#kpi): kpiNumber, kpiDelta, kpiText, gauge
- [Tables & text](#tables--text): table, recordsTable, markdown
- [Funnel, flow, retention](#funnel-flow-retention): funnel, sankey, sunburst, retentionHeatmap, retentionCombined
- [Specialised](#specialised): waterfall, candlestick, measureProfile
- [Optional peer dependencies](#optional-peer-dependencies)

## Comparison

### bar
- **Use for:** comparing a measure across categories or time buckets. Split into grouped bars with `series`, or stack them.
- **Query:** ≥1 measure + a dimension or time dimension. Add a second dimension for `series`.
- **Zones:**
  - `xAxis`: dim|time (optional)
  - `yAxis` **req**: measure, any count. Dual axis via `yAxisAssignment`.
  - `series`: dim
- **Display:** `stackType` `none` (or `normal` | `percent`), `target`, `leftYAxisFormat`, `rightYAxisFormat`.
- **Flags:** legend, grid, tooltip, allXLabels, hideHeader.

### radar
- **Use for:** several measures, or one measure per series, across 3–10 categories.
- **Query:** measure(s) + dimension.
- **Zones:**
  - `xAxis` **req**: dim (the spokes)
  - `yAxis` **req**: measure, any count
  - `series`: dim
- **Display:** `leftYAxisFormat`.
- **Flags:** legend, grid, tooltip, hideHeader.

### radialBar
- **Use for:** one measure across a handful of categories, drawn as rings.
- **Query:** 1 measure + dimension, few rows.
- **Zones:**
  - `xAxis` **req**: dim
  - `yAxis` **req**: measure ≤1
- **Display:** `leftYAxisFormat`.
- **Flags:** legend, tooltip, hideHeader.

## Trend

### line
- **Use for:** a measure changing over time. Split into one line per value with `series`. It also overlays prior periods for a `compareDateRange` query.
- **Query:** measure(s) + time dimension with a granularity.
- **Zones:**
  - `xAxis` **req**: dim|time
  - `yAxis` **req**: measure, any count. Dual axis via `yAxisAssignment`.
  - `series`: dim
- **Display:**
  - `showPoints` `true`, `connectNulls` `false`, `showSummary` `false` (the latest value and its change shown above the plot)
  - `target`
  - `priorPeriodStyle` `dashed` (or `dotted` | `solid`), `priorPeriodOpacity` `0.5` (0.1–1)
  - `leftYAxisFormat`, `rightYAxisFormat`
- **Flags:** legend, grid, tooltip, allXLabels, hideHeader.

### area
- **Use for:** trends where volume matters, or where stacked parts make up a total (`stackType: 'percent'` shows share over time).
- **Query:** same as line.
- **Zones:** same as line.
- **Display:** `stackType` `none`, `showPoints` `false`, `connectNulls` `false`, `showSummary` `false`, `target`, `leftYAxisFormat`, `rightYAxisFormat`.
- **Flags:** as line.

### activityGrid
- **Use for:** a GitHub-style calendar of intensity, to spot busy days or weeks.
- **Query:** 1 measure + time dimension at granularity `hour`, `day`, `week`, `month` or `quarter`, over a long date range.
- **Zones:**
  - `dateField` **req**: time ≤1
  - `valueField` **req**: measure ≤1
- **Display:** `showLabels` `true`, `fitToWidth` `false`, `showTooltip`, `hideHeader`.

## Part-of-whole

### pie
- **Use for:** share of a total across a small number of slices (≤ ~7). There is no `donut` type: make a donut with `innerRadius`.
- **Query:** 1 measure + 1 dimension.
- **Zones:**
  - `xAxis` **req**: dim ≤1
  - `yAxis` **req**: measure ≤1
- **Display:** `innerRadius` `'0%'` (or `'20%'`, `'40%'`, `'60%'`, `'80%'`); `leftYAxisFormat` formats the slice values.
- **Flags:** legend, tooltip, hideHeader.

### proportionBar
- **Use for:** share of a total as one 100 %-wide bar with a labelled legend. It is easier to compare than a pie and more compact.
- **Query:** 1 measure + 1 dimension.
- **Zones:**
  - `xAxis` **req**: dim|time ≤1
  - `yAxis` **req**: measure ≤1
- **Display:** `showLabels` `true`, `showPercentages` `true`, `sortSegments` `false` (largest first when `true`), `decimals` `0` (0–2), `hideHeader`.
- **MCP:** not available in the MCP `chart` tool.

### treemap
- **Use for:** share across many parts, as nested rectangles.
- **Query:** 1 measure + dimension. Optionally add a colour dimension or measure.
- **Zones:**
  - `xAxis` **req**: dim (the first is the cell label)
  - `yAxis` **req**: measure ≤1 (the area)
  - `series`: dim ≤1 (colours cells by category, or by numeric value)
- **Display:** `leftYAxisFormat`.
- **Flags:** legend, tooltip, hideHeader.

## Distribution & correlation

### scatter
- **Use for:** the relationship between two measures, one point per row.
- **Query:** 2 measures + an identity dimension (e.g. `Customers.name`). Alternatively, 1 measure + 1 dimension plots the dimension on x.
- **Zones:**
  - `xAxis` **req**: dim|time|measure ≤1
  - `yAxis` **req**: measure ≤1
  - `series`: dim ≤1 (colour groups)
- **Display:** `xAxisFormat`, `leftYAxisFormat`.
- **Flags:** legend, grid, tooltip, hideHeader.

### bubble
- **Use for:** a scatter with a third measure as bubble size and an optional colour.
- **Query:** ≥2 measures (3 is typical) + a label dimension.
- **Zones:**
  - `xAxis` **req**: dim|time|measure ≤1
  - `yAxis` **req**: measure ≤1
  - `sizeField` **req**: measure, as a **string**
  - `series` **req**: dim ≤1 (bubble label/identity)
  - `colorField`: dim|measure, as a **string**
- **Display:** `minBubbleSize` `5`, `maxBubbleSize` `50`, `bubbleOpacity` `0.7`, `xAxisFormat`, `leftYAxisFormat`.
- **Flags:** legend, grid, tooltip, hideHeader.

### boxPlot
- **Use for:** comparing the spread of a value across groups, one box per `xAxis` row.
- **Query:** a dimension + pre-aggregated statistic measures, so the cube needs measures of type `min`, `max`, `percentile`, `median`, `avg` or `stddev`.
- **Zones:**
  - `xAxis` **req**: dim|time ≤1
  - `yAxis` **req**: measure ≤5. **How many measures you give sets the mode.**
    - 5 measures, in order `[min, q1, median, q3, max]`: a true box plot.
    - 3 measures, in order `[avg, stddev, median]`: a box of avg ± 1 sd with whiskers at ± 2 sd.
    - 1 measure: a flat marker only, which is no real distribution.
    - 2 measures: an error.
- **Display:** `leftYAxisFormat`, `hideHeader`.
- To show the raw values rather than summary statistics, use `dotStrip`.

### dotStrip
- **Use for:** a beeswarm. Every row is a dot, laid out in one horizontal band per category. It shows the actual distribution and its outliers.
- **Query:** 1 measure + band dimension + identity dimension (e.g. `Customers.name`), so that each result row is one dot.
- **Zones:**
  - `xAxis` **req**: dim|time ≤1 (the bands)
  - `yAxis` **req**: measure ≤1 (dot position)
  - `series`: dim ≤1 (the dot's identity label)
- **Display:** `showMedianMarker` `true`, `showBandStats` `true` (`n=` and spread badges), `showExtremeLabels` `false`, `dotSize` `medium` (or `small` | `large`), `bandSort` `none` (or `valueDesc` | `valueAsc` | `count`), `xAxisFormat`.
- **Flags:** grid, tooltip, hideHeader.
- **Limits:** 50 bands, 500 dots per band.
- **MCP:** not available in the MCP `chart` tool.

### heatmap
- **Use for:** a measure at the intersection of two categorical axes (weekday × hour, region × plan).
- **Query:** 1 measure + **2 dimensions**.
- **Zones:**
  - `xAxis` **req**: dim ≤1 (columns)
  - `yAxis` **req**: **dim** ≤1 (rows)
  - `valueField` **req**: measure ≤1 (cell colour)
- **Display:** `showLabels` `false`, `showLegend` `true`, `showTooltip`. These are *(untyped)*: `cellShape` `rect` (or `circle`), `xAxisFormat`, `yAxisFormat`, `valueFormat`.
- **Limits:** capped at 50 × 50 cells.
- **Needs:** `@nivo/heatmap`.

## KPI

### kpiNumber
- **Use for:** a single headline value.
- **Query:** 1 measure and **no dimensions** (one row). With several rows, it displays their **average** and a min/max range.
- **Zones:** `yAxis` **req**: measure ≤1.
- **Display:**
  - `prefix`, `suffix`, `decimals` `0` (the value auto-abbreviates to K/M/B)
  - `target` (shows variance vs the target)
  - `layout` `auto` (or `compact` for a tidy strip of several KPIs)
  - `valueColorIndex` `0` (palette index)
  - `useLastCompletePeriod` `true`, `skipLastPeriod` `false` (only matter when a time dimension is present)
  - `hideHeader`

### kpiDelta
- **Use for:** the latest value and its change vs the previous period, with an optional histogram of the change.
- **Query:** 1 measure + a time dimension with a granularity. It compares the last row with the one before, so it needs ≥2 rows.
- **Zones:**
  - `yAxis` **req**: measure ≤1
  - `xAxis`: dim|time ≤1 (the ordering field)
- **Display:** `prefix`, `suffix`, `decimals` `1`, `positiveColorIndex` `2`, `negativeColorIndex` `3`, `showHistogram` `true`, `showBaseline` `false` (a `previous → current` line in compact layout), `layout` `auto`, `useLastCompletePeriod` `true` (drops a partial current period), `skipLastPeriod` `false`, `hideHeader`.

### kpiText
- **Use for:** a value inside a sentence.
- **Query:** 1 measure.
- **Zones:** `yAxis` **req**: measure ≤1.
- **Display:**
  - `template`, default `'${fieldLabel}: ${value}'`. The variables are `${value}` (formatted), `${rawValue}`, `${field}`, `${fieldLabel}`, `${min}`, `${max}` and `${count}`.
  - `decimals` `0`, `valueColorIndex` `0`, `hideHeader`.

### gauge
- **Use for:** progress toward a goal or a capacity (utilisation, quota attainment).
- **Query:** 1 measure (+ optional max measure), one row. It reads the first row.
- **Zones:** `yAxis` **req**: measure ≤2, as `[value, max?]`.
- **Display:**
  - `minValue` `0`.
  - `maxValue`: the displayConfig value wins, then `yAxis[1]`'s value, then `100`.
  - `thresholds`: `[{ value, color }]`. Each `value` is the **lower bound as a 0–1 fraction** of min→max. Values are clamped and sorted, and anything below the first band uses the accent colour.
  - `showCenterLabel` `true`, `showPercentage` `false`, `leftYAxisFormat`, `hideHeader`.
- **Example:** `[{ "value": 0, "color": "#ef4444" }, { "value": 0.5, "color": "#f59e0b" }, { "value": 0.8, "color": "#22c55e" }]` paints red for 0–50 %, amber for 50–80 % and green for 80–100 %.
- **Needs:** `d3-shape`.

## Tables & text

### table
- **Use for:** an aggregated grid of numbers, in any query shape. It pivots a time dimension into columns by default.
- **Zones:** `xAxis`: dim|time|measure (optional column list and order; all fields when empty).
- **Display:** `pivotTimeDimension` (`true` when a time dimension is present; `false` to keep rows), `leftYAxisFormat` (numeric cells), `hideHeader`.

### recordsTable
- **Use for:** a paginated list of individual records, one row each, with per-column formatting and click-through.
- **Query:** `"ungrouped": true` + the dimensions to show. The chart is record-grain, so the AnalysisBuilder forces `ungrouped` on. Include every field used by `columns`, `hiddenColumns` and `rowLink`.
- **Zones:**
  - `columns`: dim|time|measure (render order; all query fields when omitted)
  - `hiddenColumns`: fields fetched but not shown, e.g. an id used only in `rowLink`
- **Display:**
  - `columnFormats` `{ [field]: ColumnFormatConfig }`. Columns are plain text unless formatted. See formatting.md.
  - `rowLink` `{ urlTemplate: '/orders/{Orders.id}', target: 'self' (or 'blank') }`
  - `pageSize` `25` (or `50` | `100`)
  - `columnWidths` `{ [field]: px }`, `hideHeader`

### markdown
- **Use for:** headings, notes, section dividers, and narrative computed from data.
- **Query:** optional. With no query, `content` is literal Markdown. With a query, `content` is a [Knap](https://knap.md) template rendered against the result.
- **Template variables:**
  - `rows`: fields renamed to snake_case aliases, so `Orders.revenue` becomes `orders_revenue`
  - `first` and `last` (aliased rows)
  - `labelled`: keys are the human field labels
  - `data`: the raw dotted keys, e.g. `{{ data[0]["Orders.revenue"] }}`
  - `rowCount`
  - `fields` (`key`/`alias`/`label`)
- **Loops:** use `rows` inside `{% for %}` loops, because Knap reads a dotted key as nested access.
- **Filters:** standard Knap filters work, e.g. `| number_format`, `| round`, `| table`.
- **Zones:** none. Use `chartConfig: {}`.
- **Display:** `content`, `fontSize` `medium` (or `small` | `large`), `alignment` `left` (or `center` | `right`), `accentColorIndex` `0`, `accentBorder` `none` (or `left` | `top` | `bottom`), `transparentBackground` `false`, `autoHeight` `true`, `hideHeader` `true`.
- **MCP:** not available in the MCP `chart` tool, which always runs a query.
- **Example:** `"content": "## {{ rowCount }} regions\n{% for r in rows %}- **{{ r.customers_region }}**: {{ r.orders_revenue | number_format }}\n{% endfor %}"`.

## Funnel, flow, retention

These render the result of a mode query, not rows. Use them with `analysisType` set to `funnel`, `flow` or `retention` and the chart stored under `charts.funnel`, `charts.flow` or `charts.retention`. Each takes `chartConfig: {}`. The mode supplies the defaults: `funnel`, `sankey` and `retentionCombined`. The queries are covered in dc-queries.

### funnel
- **Use for:** conversion through ordered steps.
- **Query:** funnel.
- **Display:**
  - `funnelStyle` `bars` (or `funnel` for trapezoids), `funnelOrientation` `horizontal` (or `vertical`)
  - `showFunnelConversion` `true`, `showFunnelAvgTime` `false`, `showFunnelMedianTime` `false`, `showFunnelP90Time` `false`
  - `funnelStepLabels` (`string[]`), `hideSummaryFooter` `false`, `hideHeader`

### sankey
- **Use for:** paths between events before and after a starting step.
- **Query:** flow.
- **Display:** *(untyped)* `linkOpacity` `'0.5'` (or `'0.3'` | `'0.7'`), *(untyped)* `showNodeLabels` `true`, `hideSummaryFooter` `true`.

### sunburst
- **Use for:** the same flow as sankey, drawn as radial rings.
- **Query:** flow.
- **Display:** `innerRadius` as a **number** of px, `40` (0–100), `hideSummaryFooter` `true`.
- **Type conflict:** `ChartDisplayConfig.innerRadius` is typed `string` (for pie), so set a sunburst's number in JSON rather than in a typed TypeScript literal.

### retentionCombined
- **Use for:** cohort retention as curves, a grid, or both.
- **Query:** retention.
- **Display:** `retentionDisplayMode` `line` (or `heatmap` | `combined`), `showLegend` `true`, `showGrid` `true`, `showTooltip` `true`.

### retentionHeatmap
- **Use for:** the classic cohort × period retention grid on its own.
- **Query:** retention.
- **Display:** `showLegend` `true`, `showTooltip` `true`.
- **MCP:** neither retention chart is available in the MCP `chart` tool.

## Specialised

### waterfall
- **Use for:** how sequential positive and negative contributions build up to a total (a P&L bridge, month-over-month change).
- **Query:** 1 measure + an ordered dimension, with `order` set in the query.
- **Zones:**
  - `xAxis` **req**: dim|time ≤1
  - `yAxis` **req**: measure ≤1
- **Display:** `showTotal` `true`, `showConnectorLine` `true`, `showDataLabels` `false`, `leftYAxisFormat`, `showTooltip`, `hideHeader`.

### candlestick
- **Use for:** open/close/high/low per period (prices, or daily min/max ranges).
- **Query:** time dimension + 2–4 measures.
- **Zones:**
  - `xAxis` **req**: time|dim ≤1
  - `yAxis` **req**: measure, **in order**
- **Display:**
  - `rangeMode` `ohlc` or `range`. With `ohlc`, `yAxis` is `[open, close, high?, low?]` and at least 2 measures are needed. With `range`, `yAxis` is `[high, low]`.
  - `bullColor` `#22c55e`, `bearColor` `#ef4444` (real CSS colours here), `showWicks` `true`, `leftYAxisFormat`, `hideHeader`.

### measureProfile
- **Use for:** a set of measures that are themselves ordered steps (T-2, T-1, T, T+1…). Each measure becomes one x point.
- **Query:** ≥2 measures in order. Optionally add a `series` dimension, for one line per value (averaged across its rows).
- **Zones:**
  - `yAxis` **req**: measure, any count, in x order
  - `series`: dim ≤1
- **Display:** `lineType` `monotone` (or `linear` | `step`), `showReferenceLineAtZero` `true`, `showDataLabels` `false`, `showLegend` `true`, `leftYAxisFormat`, `showTooltip`, `hideHeader`.

## Optional peer dependencies

- Most charts need `recharts`.
- `heatmap` needs `@nivo/heatmap`.
- `gauge` needs `d3-shape`.

A missing package renders an install hint in place of the chart.
