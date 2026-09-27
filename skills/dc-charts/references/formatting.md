# Number, axis and column formatting

## Contents
- [AxisFormatConfig](#axisformatconfig)
- [Which key each chart reads](#which-key-each-chart-reads)
- [Records-table columnFormats and rowLink](#records-table-columnformats-and-rowlink)
- [Colours and palettes](#colours-and-palettes)

## AxisFormatConfig

This is the one number formatter behind the axes, tooltips, gauge labels and records-table number columns. Formatting a number through it keeps locale grouping, currency symbols and K/M/B abbreviation consistent, and the viewer's locale decides separators.

```ts
interface AxisFormatConfig {
  label?: string          // axis title, overriding the field title
  unit?: 'currency' | 'percent' | 'number' | 'custom'   // default: number
  abbreviate?: boolean    // K / M / B. Defaults to TRUE once any format object is set
  decimals?: number       // 0–4; omitted = 0 for integers, else 2
  customPrefix?: string   // unit 'custom' only
  customSuffix?: string   // unit 'custom' only
  currencyCode?: string   // ISO 4217, e.g. 'USD'; default comes from the viewer's locale
}
```

These are real outputs (en-US):

| Config | 1 250 000 | 0.75 | 42.5 |
|---|---|---|---|
| `{}` | 1.25M | — | — |
| `{ unit: 'currency', currencyCode: 'USD' }` | $1.25M | — | — |
| `{ unit: 'currency', currencyCode: 'EUR', abbreviate: false, decimals: 0 }` | €1,250,000 | — | — |
| `{ unit: 'percent', decimals: 1 }` | — | **0.8%** (wrong for a ratio) | 42.5% |
| `{ unit: 'percent', decimals: 1, abbreviate: false }` | — | 75.0% | 42.5% |
| `{ unit: 'custom', customSuffix: ' ms', abbreviate: false }` | 1,250,000 ms | — | — |

`percent` multiplies by 100 only when `|value| ≤ 1` **and** `abbreviate` is `false`. That gives two rules:

- For a 0–1 ratio measure, always pass `abbreviate: false`.
- For a measure that is already 0–100, either setting works.

`AxisFormatConfig` is not exported by name from `drizzle-cube/client`. In TypeScript, write `NonNullable<ChartDisplayConfig['leftYAxisFormat']>`.

## Which key each chart reads

| Chart | Keys |
|---|---|
| bar, line, area | `leftYAxisFormat`, `rightYAxisFormat` (right axis is used when `chartConfig.yAxisAssignment` sends a measure `'right'`) |
| scatter, bubble | `xAxisFormat` (numeric x), `leftYAxisFormat` |
| pie, radar, radialBar, treemap, boxPlot, waterfall, candlestick, measureProfile, gauge, table | `leftYAxisFormat` (the chart's single value scale) |
| dotStrip | `xAxisFormat` (the value axis runs horizontally) |
| heatmap | `xAxisFormat`, `yAxisFormat`, `valueFormat` (the last two are untyped) |
| kpiNumber, kpiDelta, kpiText | **not** AxisFormatConfig. Use `prefix`, `suffix` and `decimals`, which auto-abbreviate to K/M/B. For a currency KPI, use `prefix: '$'`. `formatValue: (n) => string` also works, but only as a React prop, because it is a function and cannot be stored in a saved config. |
| proportionBar | `decimals` (0–2) for the percentage labels |
| recordsTable | per column, via `columnFormats[field].numberFormat` |

Dual axis example (bar/line/area only):

```json
"chartConfig": { "xAxis": ["Orders.createdAt"], "yAxis": ["Orders.revenue", "Orders.count"],
                 "yAxisAssignment": { "Orders.count": "right" } },
"displayConfig": { "leftYAxisFormat": { "unit": "currency", "label": "Revenue" },
                   "rightYAxisFormat": { "unit": "number", "abbreviate": false, "label": "Orders" } }
```

## Records-table columnFormats and rowLink

A records-table column is plain text unless you give it a format. The kind is never inferred from the data, so set one for every numeric, date, status or ratio column.

```ts
columnFormats: {
  [field: string]: {
    kind: 'text' | 'number' | 'date' | 'badge' | 'progress'   // required on every entry
    numberFormat?: AxisFormatConfig                           // kind 'number'
    dateGranularity?: 'second' | 'minute' | 'hour' | 'day' | 'week' | 'month' | 'quarter' | 'year'  // kind 'date'
    badgeColors?: Array<{ value: string; colorIndex: number }>  // kind 'badge'; ARRAY, palette index
    progressMin?: number; progressMax?: number                // kind 'progress'; default 0–100, clamped
    progressStyle?: 'bar' | 'circle'                          // kind 'progress'
    label?: string                                            // header override
    align?: 'left' | 'right'                                  // right-align numbers
  }
}
rowLink: { urlTemplate: string; target?: 'self' | 'blank' }   // default 'self'
pageSize: 25 | 50 | 100                                       // default 25
```

- **badgeColors:** a value with no entry renders as a neutral badge, not a guessed colour. `colorIndex` indexes the dashboard palette, not a colour name, so badges follow the palette when it changes.
- **urlTemplate:** `{Cube.field}` tokens are filled from the row, hidden columns included, and the values are URL-encoded. Only relative paths and `http(s)` URLs render as links. If a token refers to a field the row lacks, that row gets no link, so put id fields in the query and in `chartConfig.hiddenColumns`.

```json
{
  "chartType": "recordsTable",
  "chartConfig": {
    "columns": ["Orders.createdAt", "Orders.status", "Orders.total"],
    "hiddenColumns": ["Orders.id"]
  },
  "displayConfig": {
    "pageSize": 50,
    "columnFormats": {
      "Orders.createdAt": { "kind": "date", "dateGranularity": "day", "label": "Placed" },
      "Orders.status": { "kind": "badge", "badgeColors": [
        { "value": "paid", "colorIndex": 2 }, { "value": "refunded", "colorIndex": 3 } ] },
      "Orders.total": { "kind": "number", "align": "right",
        "numberFormat": { "unit": "currency", "currencyCode": "USD", "abbreviate": false, "decimals": 2 } }
    },
    "rowLink": { "urlTemplate": "/orders/{Orders.id}", "target": "self" }
  }
}
```

Its query is `{ "ungrouped": true, "dimensions": ["Orders.id", "Orders.createdAt", "Orders.status", "Orders.total"], "order": { "Orders.createdAt": "desc" }, "limit": 500 }` (see dc-queries for ungrouped rules; e.g. ungrouped queries cannot cross a hasMany join).

## Colours and palettes

- **Where colours come from:** the dashboard's palette. Set it with `DashboardConfig.colorPalette` (a name, default `'default'`); the dashboard shape is in dc-dashboards. `ChartDisplayConfig.colors` is not read by the built-in charts.
- **Palette names:** `default`, `ocean`, `sunset`, `forest`, `purple`, `monochrome`, `pastel`, `vibrant`, `d3Category10`, `d3Tableau10`, `colorBrewerSet1`, `colorBrewerSet2`, `colorBrewerDark2`, `colorBrewerPaired`, `viridis`, `plasma`, `inferno`, `magma`, `cividis`, `turbo`, `warm`, `cool`, `earth`, `autumn`, `spring`, `winter`, `neon`, `retro`, `corporate`, `material`.
- **Series vs gradient colours:** each palette has `colors` for series and `gradient` for continuous scales. Heatmap, bubble and activityGrid use the gradient.
- **Palette indexes:** options ending in `ColorIndex` (`valueColorIndex`, `positiveColorIndex`, `negativeColorIndex`, `accentColorIndex`, `badgeColors[].colorIndex`) take a palette index.
- **Raw CSS colours:** these are the exceptions: gauge `thresholds[].color`, and candlestick `bullColor` / `bearColor`.
- **Standalone use:** `<AnalyticsPortlet>` and `<LazyChart>` take a whole `colorPalette: ColorPalette` object (`{ name, label, colors, gradient }`) instead of a name.
