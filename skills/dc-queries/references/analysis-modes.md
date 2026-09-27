# Analysis modes: funnel, flow, retention

Contents: [Before you start](#before-you-start) · [Engine support](#engine-support) · [Funnel](#funnel) · [Flow](#flow) · [Retention](#retention)

## Before you start

- A mode query is **only** `{ funnel: {...} }`, `{ flow: {...} }` or `{ retention: {...} }`. Leave out `measures`, `dimensions` and `ungrouped`. Put only one mode in a query, and don't also use `compareDateRange`.
- Each mode runs over an **event-stream cube**: one row per event, with an entity id (the `bindingKey`, e.g. a user or customer id) and a timestamp. In discover or meta output these cubes have `meta.eventStream: { bindingKey, timeDimension }`, so copy those two values. If no such cube exists, it needs defining first (see `dc-cubes`).
- Plain validation only checks that the cubes exist. Mode rules (step count, depth, ISO durations, engine support, periods) are checked when the SQL is built. Use `drizzle_cube_dry_run` to see them. With the MCP `validate` tool, if you get `isValid: true` and no `sql`, SQL generation failed.
- Filters inside steps use the normal [filter shapes](filters.md) (including the `set`/`notSet` placeholder value) and accept only dimensions. A filter on a cube with no join path to the event cube is dropped silently.

## Engine support

| Mode | Postgres | MySQL | SQLite | SingleStore | DuckDB | Snowflake | Databend |
|---|---|---|---|---|---|---|---|
| funnel | yes | yes | yes | yes | yes | yes | yes |
| flow | yes | yes | **no** | yes | yes | yes | yes |
| retention | yes | **no** | **no** | **no** | yes | yes | yes |

For flow, `joinStrategy: "lateral"` fails on engines without LATERAL-in-CTE support (SQLite, DuckDB, Databend, Snowflake). The default, `"auto"`, falls back to `"window"`.

## Funnel

"Of the people who did A, how many then did B, then C?"

```ts
funnel: {
  bindingKey: 'Events.customerId'            // or [{ cube, dimension }] per cube for multi-cube funnels
  timeDimension: 'Events.timestamp'          // or [{ cube, dimension }]
  steps: Array<{
    name: string                             // required
    filter?: Filter | Filter[]               // what makes an event count as this step
    timeToConvert?: string                   // ISO 8601 duration from the previous step: 'P7D', 'PT1H', 'P1M'
    cube?: string                            // multi-cube funnels only
  }>                                         // at least 2
  includeTimeMetrics?: boolean               // adds avg/median/p90/min/max seconds to convert
  globalTimeWindow?: string                  // ISO duration: every step must happen within this long of step 0
}
```

Worked example (validated): signups in Q1 2026 who added to cart within 7 days, then purchased within 14 days.

```json
{
  "funnel": {
    "bindingKey": "Events.customerId",
    "timeDimension": "Events.timestamp",
    "steps": [
      {
        "name": "Signed up",
        "filter": [
          { "member": "Events.eventType", "operator": "equals", "values": ["signup"] },
          { "member": "Events.timestamp", "operator": "inDateRange", "values": ["2026-01-01", "2026-03-31"] }
        ]
      },
      { "name": "Added to cart", "filter": { "member": "Events.eventType", "operator": "equals", "values": ["add_to_cart"] }, "timeToConvert": "P7D" },
      { "name": "Purchased", "filter": { "member": "Events.eventType", "operator": "equals", "values": ["purchase"] }, "timeToConvert": "P14D" }
    ],
    "includeTimeMetrics": true
  }
}
```

- Put the date range **only on step 0**. It picks the cohort that enters the funnel. On later steps, the date range would cut off conversions that happen after it ends.
- Writing `timeToConvert` as `"7 days"` fails. It must be an ISO 8601 duration.
- Result: one row per step, `{ step, stepIndex, count, conversionRate (null for step 0), cumulativeConversionRate, avgSecondsToConvert?, medianSecondsToConvert?, p90SecondsToConvert?, ... }`. The rates are 0–1.

## Flow

"What do people do before and after X?" This gives Sankey or sunburst data.

```ts
flow: {
  bindingKey: 'Events.customerId'
  timeDimension: 'Events.timestamp'
  eventDimension: 'Events.eventType'         // its values become node labels
  startingStep: { name: string; filter?: Filter | Filter[] }
  stepsBefore: number                        // 0–5 (4 or more gives a performance warning)
  stepsAfter: number                         // 0–5
  entityLimit?: number                       // caps the entities scanned. Set it on big tables
  outputMode?: 'sankey' | 'sunburst'         // default 'sankey'. 'sunburst' forces stepsBefore to 0
  joinStrategy?: 'auto' | 'lateral' | 'window'
}
```

Worked example (validated): the 3 events before and 2 after a purchase.

```json
{
  "flow": {
    "bindingKey": "Events.customerId",
    "timeDimension": "Events.timestamp",
    "eventDimension": "Events.eventType",
    "startingStep": {
      "name": "Purchase",
      "filter": { "member": "Events.eventType", "operator": "equals", "values": ["purchase"] }
    },
    "stepsBefore": 3,
    "stepsAfter": 2,
    "entityLimit": 10000,
    "outputMode": "sankey"
  }
}
```

Result: `{ nodes: [{ id, name, layer, value }], links: [{ source, target, value }] }`. `layer` is negative before the start, 0 at the start, and positive after. Node ids look like `before_2_view`, `start_purchase`, `after_1_review`.

## Retention

"Of users who first showed up in period P, what share came back in each later period?"

```ts
retention: {
  timeDimension: 'Events.timestamp'          // or { cube, dimension }
  bindingKey: 'Events.customerId'            // or [{ cube, dimension }]
  dateRange: { start: 'YYYY-MM-DD', end: 'YYYY-MM-DD' }   // an OBJECT (not an array or relative string). Required. Cohort entry window
  granularity: 'day' | 'week' | 'month'
  periods: number                            // 1–52. Period 0 is the entry period
  retentionType: 'classic' | 'rolling'       // classic: active exactly in period N. rolling: in N or any later period
  cohortFilters?: Filter | Filter[]          // which events put a user in the cohort
  activityFilters?: Filter | Filter[]        // which events count as "returned"
  breakdownDimensions?: string[]             // one retention curve per value, e.g. ['Events.eventType']
}
```

Worked example (validated): weekly retention, measured by purchases, for people who signed up in Q1 2026.

```json
{
  "retention": {
    "timeDimension": "Events.timestamp",
    "bindingKey": "Events.customerId",
    "dateRange": { "start": "2026-01-01", "end": "2026-03-31" },
    "granularity": "week",
    "periods": 8,
    "retentionType": "classic",
    "cohortFilters": { "member": "Events.eventType", "operator": "equals", "values": ["signup"] },
    "activityFilters": { "member": "Events.eventType", "operator": "equals", "values": ["purchase"] }
  }
}
```

Result: flat rows `{ period, cohortSize, retainedUsers, retentionRate (0–1), breakdownValues? }`. The client pivots them into a matrix. Retention needs a start date before the end date and a `retentionType`. Leaving out either one is an error.
