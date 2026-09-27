# Filters

```ts
type Filter =
  | { member: 'Cube.field'; operator: Operator; values: unknown[]; dateRange?: string | [string, string] }
  | { and: Filter[] }
  | { or: Filter[] }
```

- The top-level `filters` array is ANDed. The client group form `{ type: 'and' | 'or', filters: [...] }` is also accepted.
- `values` is **always an array**: `["paid"]`, `[100]`, `[true]`.
- `member` can be a dimension (WHERE) or a measure (HAVING), from any joined cube.
- `dateRange` is only allowed with `inDateRange` on a `time` dimension.

## Operators

"SQL" is what Postgres generates.

| Operator | `values` | Applies to | SQL |
|---|---|---|---|
| `equals` / `notEquals` | 1+ (several become IN) | any | `=` / `<>`, `IN` / `NOT IN` |
| `in` / `notIn` | 1+ | any | `IN` / `NOT IN` |
| `contains` / `notContains` | 1 | string | `ILIKE %v%` / `NOT ILIKE` |
| `startsWith` / `endsWith` | 1 | string | `ILIKE v%` / `ILIKE %v` |
| `like` / `notLike` | 1, your own `%` `_` | string | `LIKE` / `NOT LIKE` (case-sensitive) |
| `ilike` | 1 | string | `ILIKE` |
| `regex` / `notRegex` | 1 | string | `~*` / `!~*` (MySQL `REGEXP`, SQLite `GLOB`) |
| `gt` `gte` `lt` `lte` | 1 | number, time, measure | `>` `>=` `<` `<=` |
| `between` / `notBetween` | 2 | number | inclusive `>= a AND <= b` / `< a OR > b` |
| `set` / `notSet` | placeholder `["x"]` | any | `IS NOT NULL` / `IS NULL` |
| `isEmpty` / `isNotEmpty` | placeholder `["x"]` | string | `IS NULL OR = ''` / `IS NOT NULL AND <> ''` |
| `inDateRange` | `[]` + `dateRange`, or 2 dates | time | `>= start AND <= end` |
| `beforeDate` / `afterDate` | 1 date | time | strict `<` / `>` |
| `arrayContains` / `arrayOverlaps` / `arrayContained` | 1+ | Postgres array column | `@>` / `&&` / `<@` |

- "Doesn't start/end with": use `notLike` with `["A%"]` / `["%Ltd"]`. (`notStartsWith`/`notEndsWith` exist on newer servers only.)
- `set`/`notSet`/`isEmpty`/`isNotEmpty` ignore their value, but 0.9.6 servers drop the filter when `values` is empty, so always pass one placeholder. The same applies inside funnel/flow/retention step filters.
- `contains`/`startsWith`/`endsWith` case sensitivity follows the engine (ILIKE on Postgres, collation on MySQL/SQLite).
- Empty strings and `null`s are removed from `values`. If nothing is left, `equals` matches no rows and other value operators add no condition.
- Array operators add **no condition** on engines other than Postgres.

## Dates

- `inDateRange`: `"values": [], "dateRange": "last 30 days"` (any [dateRange form](time.md#daterange-forms)), or `"values": ["2026-01-01", "2026-03-31"]`. A date-only end includes the whole day (UTC).
- `beforeDate`/`afterDate` are strict: `afterDate ["2026-01-01"]` excludes rows at exactly midnight UTC.
- Don't also put a `timeDimensions[].dateRange` on the same field; choose by whether time is in the output.

## Measure filters and nesting

```json
{
  "measures": ["Orders.revenue"],
  "dimensions": ["Customers.country"],
  "filters": [
    { "member": "Orders.createdAt", "operator": "inDateRange", "values": ["2026-01-01", "2026-06-30"] },
    {
      "or": [
        { "member": "Customers.plan", "operator": "equals", "values": ["enterprise"] },
        {
          "and": [
            { "member": "Customers.region", "operator": "equals", "values": ["EMEA"] },
            { "member": "Customers.isActive", "operator": "equals", "values": [true] }
          ]
        }
      ]
    },
    { "member": "Orders.revenue", "operator": "gt", "values": [10000] }
  ],
  "order": { "Orders.revenue": "desc" },
  "limit": 10
}
```

This gives `WHERE … AND (plan = 'enterprise' OR (region = 'EMEA' AND is_active))` and `HAVING sum(total) > 10000`.

- `and`/`or` nest to any depth. Keep each `or` group's members on **one cube**: on 0.9.6 servers a cross-cube `or` over a pre-aggregated hasMany cube is split and ANDed without an error. Check the dry-run SQL if you need one.
- An `or` group can't mix measures and dimensions (they land in HAVING and WHERE); split them into top-level filters.
- Funnel step filters can't use measures.
