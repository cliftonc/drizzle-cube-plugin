# Raw rows: `ungrouped`, `total`, paging

`ungrouped: true` returns **records**, not aggregates ("list the last 50 orders", drill-downs, exports). There is no GROUP BY; measures come back as their raw column value per row (`Orders.revenue` is that order's `total`).

```json
{
  "dimensions": ["Orders.id", "Orders.status"],
  "measures": ["Orders.revenue"],
  "timeDimensions": [{ "dimension": "Orders.createdAt", "dateRange": "last 7 days" }],
  "ungrouped": true,
  "order": { "Orders.createdAt": "desc" },
  "limit": 50,
  "offset": 0,
  "total": true
}
```

A time dimension without granularity is fine here: it returns the raw timestamp.

## Rules (validation errors if broken)

- At least one `dimensions` or `timeDimensions` entry.
- Measures must be `sum`, `avg`, `min`, `max` or `number`, with no cube-level `filters`. Counts, distinct counts, percentiles, stddev and window measures are rejected; each row is already one record.
- No `compareDateRange`, `fillMissingDates: true` or funnel/flow/retention.
- No hasMany step on the join path. Newer servers accept child records plus `belongsTo` parent columns when the child is the base cube (give the child more of the selected dimensions); 0.9.6 servers reject any pair of cubes where one declares `hasMany` to the other. Portable options: members from one cube only, or drop `ungrouped` and group by the primary key plus parent dimensions (no count measures), or add a denormalised dimension to the cube (`dc-cubes`).

## `total` and paging

- `total: true` adds the row count ignoring `limit`/`offset` (groups, for grouped queries) at the cost of an extra query. Client: `resultSet.totalCount()`.
- Page with `limit` + `offset` and a stable `order`. There is no default limit.
- Over MCP `drizzle_cube_load`, an `order` on a time dimension not also in `dimensions` is dropped; order by e.g. `Orders.id` for newest-first lists.
