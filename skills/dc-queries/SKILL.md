---
name: dc-queries
description: Use when writing or fixing drizzle-cube / Cube.js-style semantic queries (measures, dimensions, filters, timeDimensions, date ranges, period comparison, funnels, flows, retention, raw rows), when answering data questions against a drizzle-cube server with the drizzle_cube_* MCP tools, or when a query errors or returns wrong numbers. For apps using drizzle-cube, not contributing to it.
---

# Writing drizzle-cube queries

A query is one JSON object (`SemanticQuery` on the server, `CubeQuery` in `drizzle-cube/client`). The same object works in `POST /cubejs-api/v1/load`, `useCubeQuery`, a chart's `analysisConfig.query` and the `drizzle_cube_*` MCP tools. Cubes are `dc-cubes`, chart config `dc-charts`, dashboards `dc-dashboards`, servers `dc-server-setup`.

## Query shape

```json
{
  "measures": ["Orders.revenue", "Orders.count"],
  "dimensions": ["Customers.region"],
  "timeDimensions": [
    { "dimension": "Orders.createdAt", "granularity": "month", "dateRange": "last 6 months" }
  ],
  "filters": [
    { "member": "Orders.status", "operator": "equals", "values": ["paid", "shipped"] }
  ],
  "order": { "Orders.revenue": "desc" },
  "limit": 500
}
```

- `measures` aggregate; `dimensions` group. Dimensions may come from any cube joined to the measure's cube; the engine finds the join path.
- `timeDimensions`: a `time` dimension with `granularity` (`second` … `year`) and `dateRange`. See [references/time.md](references/time.md).
- `filters`: ANDed list of `{ member, operator, values }`, `{ or: [...] }` or `{ and: [...] }`. A filter on a measure becomes HAVING. Give `set`/`notSet`/`isEmpty`/`isNotEmpty` a placeholder `"values": ["x"]` (0.9.6 servers drop them otherwise). Operators: [references/filters.md](references/filters.md).
- `order` is an **object** `{ member: "asc" | "desc" }`, and only selected members can be ordered. Time series come back time-ascending by default, so leave `order` out of them.
- `limit`/`offset` (no default limit), `ungrouped`/`total` for raw rows ([references/ungrouped.md](references/ungrouped.md)), `funnel`/`flow`/`retention` modes ([references/analysis-modes.md](references/analysis-modes.md)).

Member names are exactly `Cube.field`, case-sensitive. Result rows use the same keys; a time dimension keeps its plain name and its value is the bucket start. The server applies the tenant filter, so never add one yourself.

## Rules

1. **Put time in the output only when the user asks for it.**
   - Total over a period ("revenue last month", "top 5 this quarter"): a filter, no `timeDimensions`:
     `{ "member": "Orders.createdAt", "operator": "inDateRange", "values": [], "dateRange": "last 30 days" }`. For fixed dates use `"values": ["2026-01-01", "2026-03-31"]` instead.
   - Trend ("by week", "monthly"): one `timeDimensions` entry with **both** `granularity` and `dateRange`.

   These two forms behave the same on every server version. Older servers (0.9.6) silently mishandle the shortcuts (a relative string inside `values`, or a time dimension with no granularity), so don't use them.
2. **Take member names from discover or meta, never guess.** A valid query on the wrong field is a confident wrong answer.
3. **Validate, then read the SQL, before loading.** Check every filter and date range you intended appears in WHERE/HAVING.
4. **Period-over-period is one query with `compareDateRange`**, not two ([time.md](references/time.md#period-comparison-comparedaterange)).
5. **Raw records use `ungrouped: true`**, not grouping by the primary key.
6. **Keep each `or` group on one cube, and don't mix measures and dimensions in it.** Top-level AND across cubes is fine.
7. **Funnel, flow and retention need an event-stream cube** (`meta.eventStream`), and not every engine runs every mode ([engine table](references/analysis-modes.md#engine-support)).

## Answering a question with the MCP tools

1. `drizzle_cube_discover` with `topic` (keyword) and `intent` (the whole question); both are required. It returns matching `cubes` (measures, dimensions, joins, `meta.eventStream`) plus the server's query guides. If it fails (its REST fallback exists only on Next.js servers, so a 404 is normal elsewhere) or you know the cubes, use `drizzle_cube_meta`.
2. Build the query from names copied from that output. Decide rule 1 first.
3. `drizzle_cube_validate`. Over MCP: `{ isValid, errors[], warnings[], correctedQuery?, sql? }`; read a `correctedQuery` before adopting it (fuzzy match), and `isValid` without `sql` means SQL generation failed, so run `drizzle_cube_dry_run`. Over the REST fallback: `{ valid, sql: { sql, params }, cubesUsed }` or `API error (400)`.
4. `drizzle_cube_load` returns `{ data, annotation, query }`. `drizzle_cube_batch({ queries })` runs several; one failure doesn't stop the rest. `drizzle_cube_explain` shows the plan for slow queries.
5. Answer with the numbers, the period as absolute dates (relative ranges resolve in UTC on the server), the filters applied, and the query.

Connection errors: `drizzle_cube_config` shows URL, token presence, `mode` and `mcpStatus`.

## Common errors

| Error / symptom | Fix |
|---|---|
| `"order": [["Orders.count","desc"]]` | Object form `{ "Orders.count": "desc" }` |
| `Cannot order by 'X': field is not selected` | Select X, or drop it from `order` |
| `Ungrouped queries are incompatible with hasMany relationships` / count measure rejected | See [ungrouped.md](references/ungrouped.md) |
| Zeros where you expected gaps in a trend | `"fillMissingDatesValue": null` or `"fillMissingDates": false` |
| `Flow/Retention queries are not supported on …` | Engine limit; funnel runs everywhere |

## From app code

- **REST:** `POST /cubejs-api/v1/load` with `{ "query": {...} }`; rows are in `results[0].data`. Also `GET /meta`, `POST /dry-run`, `POST /batch` (`{ queries }`), `POST /explain`.
- **React:** `useCubeQuery(query, { skip?, debounceMs? })` inside `CubeProvider` returns `{ rawData, resultSet, isLoading, error, refetch }`; pass `null` to skip. `resultSet.totalCount()` needs `total: true`.
