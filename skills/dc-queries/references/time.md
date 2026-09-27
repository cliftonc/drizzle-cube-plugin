# Time: filtering, grouping, comparing

```ts
timeDimensions: Array<{
  dimension: 'Cube.timeField'          // a `time` dimension
  granularity?: 'second' | 'minute' | 'hour' | 'day' | 'week' | 'month' | 'quarter' | 'year'
  dateRange?: string | [string, string]
  compareDateRange?: (string | [string, string])[]   // ≥2 entries → comparison mode
  fillMissingDates?: boolean           // default true
}>
```

## Filter by time vs group by time

| User asks | Write |
|---|---|
| "revenue last month", "top 5 products this quarter", "signups since Jan" | `filters: [{ member, operator: "inDateRange", values: [], dateRange }]`, no `timeDimensions` |
| "revenue by month", "weekly trend", "daily signups last 30 days" | `timeDimensions: [{ dimension, granularity, dateRange }]` |
| "this month vs last month" | `timeDimensions: [{ dimension, granularity, compareDateRange }]` |

Give every `timeDimensions` entry a `granularity` in grouped queries. Without one, newer servers treat it as a filter only, but 0.9.6 servers group by the raw timestamp and return a row per instant.

Total for a period:

```json
{
  "measures": ["Orders.revenue"],
  "dimensions": ["Products.category"],
  "filters": [
    { "member": "Orders.createdAt", "operator": "inDateRange", "values": [], "dateRange": "last month" }
  ],
  "order": { "Orders.revenue": "desc" },
  "limit": 5
}
```

Trend:

```json
{
  "measures": ["Orders.revenue"],
  "timeDimensions": [
    { "dimension": "Orders.createdAt", "granularity": "week", "dateRange": "last 12 weeks" }
  ],
  "fillMissingDatesValue": null
}
```

Values are truncated to the bucket start; weeks start on Monday. Retention supports only `day`, `week`, `month`.

## dateRange forms

All in **UTC**; they apply to `timeDimensions[].dateRange` and a filter's `dateRange`.

| Form | Meaning |
|---|---|
| `["2026-01-01", "2026-03-31"]` | From 00:00; a date-only end runs to 23:59:59.999, so the end day is included |
| `"2026-03-01"` | That whole day |
| relative string | below |

### Relative strings (case-insensitive)

| String | Range |
|---|---|
| `today`, `yesterday` | That calendar day |
| `this week` / `last week` | Monday–Sunday |
| `this month` / `last month`, `this quarter` / `last quarter`, `this year` / `last year` | That calendar period |
| `last N days` | N days **including today** |
| `last N weeks` | N×7 days including today (rolling, not Monday-aligned) |
| `last N months` | From the 1st of the month N−1 months ago to today (current month included) |
| `last N years` | From Jan 1 of (this year − N) to today, so `last 1 year` = last year + this year to date |

Anything else (`past 30 days`, `ytd`, `from X to Y`, …) is rejected by newer servers and silently ignored by 0.9.6 ones. Newer servers also parse `tomorrow`, `next week|month|quarter|year` and `last N quarters`; 0.9.6 doesn't. For anything outside the table, compute absolute dates and pass `["start", "end"]`.

## Period comparison (compareDateRange)

```json
{
  "measures": ["Orders.revenue"],
  "timeDimensions": [
    {
      "dimension": "Orders.createdAt",
      "granularity": "day",
      "compareDateRange": ["last 30 days", ["2026-07-30", "2026-08-28"]]
    }
  ]
}
```

- At least 2 entries (relative strings, single dates or `[start, end]`), used **instead of** `dateRange`. Keep a `granularity`.
- Give the earlier period as absolute dates: `"last 60 days"` overlaps the current period.
- Rows carry `__period`, `__periodIndex` (0 = first entry) and `__periodDayIndex` (bucket offset, used to overlay). `annotation.periods` lists the ranges.
- A dry run shows only the first period's SQL. Not combinable with `ungrouped`.

## Gap filling

- `fillMissingDates` (default true) inserts missing buckets when the time dimension has a granularity and a date range (its own `dateRange` or an `inDateRange` filter on the same field).
- Fill value: top-level `fillMissingDatesValue`, default `0`. Use `null` for averages/rates.

## Ordering

- With a time dimension and no `order`, rows are time-ascending. Without one, add `order` with `limit` for top-N.
- Through MCP `drizzle_cube_load`, `order` keys that aren't in `measures`/`dimensions` are dropped (falling back to first measure desc), so leave `order` out of time series. REST and `useCubeQuery` keep it.
