# AnalysisConfig reference

`AnalysisConfig` is the one versioned format for "a query plus how to chart it". It is used in
three places:

| Where | Format |
|---|---|
| `PortletConfig.analysisConfig` | `AnalysisConfig` |
| Share URLs (`#share=…`) | `AnalysisConfig`, compressed |
| `AnalysisBuilder` localStorage | `AnalysisWorkspace`: `{ version: 1, activeType, modes: { query?, funnel?, flow?, retention? } }`, one `AnalysisConfig` per mode |

## Contents
- [Shape](#shape)
- [Examples for every mode](#examples-for-every-mode)
- [Mode notes](#mode-notes)
- [Helpers](#helpers)
- [Share URLs](#share-urls)

## Shape

```ts
interface AnalysisConfig {
  version: 1
  analysisType: 'query' | 'funnel' | 'flow' | 'retention'
  activeView: 'table' | 'chart' // builder only; dashboards always render the chart
  charts: { [K in AnalysisType]?: { chartType; chartConfig; displayConfig } }
  query: CubeQuery | MultiQueryConfig      // analysisType 'query'
       | { funnel: {...} }                 // 'funnel'
       | { flow: {...} }                   // 'flow'
       | { retention: {...} }              // 'retention'
}
```

- `query` is the **executable object**, sent to the server as-is. It is an object, not a JSON
  string, unlike the legacy `PortletConfig.query`.
- `charts` is keyed by mode, so one config can remember a bar chart for query mode and a funnel
  chart for funnel mode. **Renderers read `charts[analysisType]`**; if that entry is missing, a
  dashboard falls back to a `line` chart. All three keys are required inside an entry; use `{}`
  when you have nothing to set.
- The discriminated types are `QueryAnalysisConfig`, `FunnelAnalysisConfig`,
  `FlowAnalysisConfig` and `RetentionAnalysisConfig`, all exported from `drizzle-cube/client`.
  Annotate with the specific type to get the right `query` shape checked.
- Chart options: see **dc-charts**. Query semantics (filters, date ranges, funnel rules): see
  **dc-queries**.

A single query is shown in SKILL.md. A markdown or text portlet is also query mode, with an
empty query:

```ts
{ version: 1, analysisType: 'query', activeView: 'chart', query: {},
  charts: { query: { chartType: 'markdown', chartConfig: {}, displayConfig: { content: '## Notes', hideHeader: true } } } }
```

## Examples for every mode

```ts
// modes.ts
import type {
  AnalysisConfig,
  DashboardConfig,
  FlowAnalysisConfig,
  FunnelAnalysisConfig,
  QueryAnalysisConfig,
  RetentionAnalysisConfig
} from 'drizzle-cube/client'

// Multi-query: several queries in one chart. 'concat' stacks the result sets;
// 'merge' joins them on mergeKeys.
export const multiQuery: QueryAnalysisConfig = {
  version: 1,
  analysisType: 'query',
  activeView: 'chart',
  query: {
    queries: [
      { measures: ['Orders.revenue'], timeDimensions: [{ dimension: 'Orders.createdAt', granularity: 'month' }] },
      { measures: ['Customers.count'], timeDimensions: [{ dimension: 'Customers.createdAt', granularity: 'month' }] }
    ],
    mergeStrategy: 'concat',
    queryLabels: ['Revenue', 'New customers']
  },
  charts: {
    query: { chartType: 'line', chartConfig: {}, displayConfig: { showLegend: true } }
  }
}

export const funnel: FunnelAnalysisConfig = {
  version: 1,
  analysisType: 'funnel',
  activeView: 'chart',
  query: {
    funnel: {
      bindingKey: 'Events.customerId', // the entity that moves through the steps
      timeDimension: 'Events.timestamp',
      steps: [
        { name: 'Signed up', filter: { member: 'Events.eventType', operator: 'equals', values: ['signup'] } },
        { name: 'Viewed product', filter: { member: 'Events.eventType', operator: 'equals', values: ['product_view'] } },
        {
          name: 'Purchased',
          filter: { member: 'Events.eventType', operator: 'equals', values: ['purchase'] },
          timeToConvert: 'P7D' // ISO 8601 duration from the previous step
        }
      ],
      includeTimeMetrics: true
    }
  },
  charts: {
    funnel: { chartType: 'funnel', chartConfig: {}, displayConfig: { funnelOrientation: 'horizontal' } }
  }
}

export const flow: FlowAnalysisConfig = {
  version: 1,
  analysisType: 'flow',
  activeView: 'chart',
  query: {
    flow: {
      bindingKey: 'Events.customerId',
      timeDimension: 'Events.timestamp',
      eventDimension: 'Events.eventType', // its values become the node labels
      startingStep: {
        name: 'Checkout',
        filter: { member: 'Events.eventType', operator: 'equals', values: ['checkout'] }
      },
      stepsBefore: 2,
      stepsAfter: 3,
      joinStrategy: 'auto'
    }
  },
  charts: {
    flow: { chartType: 'sankey', chartConfig: {}, displayConfig: {} }
  }
}

export const retention: RetentionAnalysisConfig = {
  version: 1,
  analysisType: 'retention',
  activeView: 'chart',
  query: {
    retention: {
      timeDimension: 'Events.timestamp',
      bindingKey: 'Events.customerId',
      dateRange: { start: '2026-01-01', end: '2026-06-30' }, // an object, not a preset string
      granularity: 'week',
      periods: 12,
      retentionType: 'classic', // or 'rolling'
      breakdownDimensions: ['Events.eventType']
    }
  },
  charts: {
    retention: { chartType: 'retentionCombined', chartConfig: {}, displayConfig: { retentionDisplayMode: 'heatmap' } }
  }
}

const all: AnalysisConfig[] = [multiQuery, funnel, flow, retention]

// One full-width portlet per mode.
export const modesDashboard: DashboardConfig = {
  portlets: all.map((analysisConfig, i) => ({
    id: `p${i}`, title: analysisConfig.analysisType, x: 0, y: i * 6, w: 12, h: 6, analysisConfig
  }))
}
```

## Mode notes

- **funnel**: `bindingKey` is the entity that moves through the funnel (user, customer);
  `timeDimension` orders its events. Each step is `{ name, filter?, timeToConvert?, cube? }`.
  Set `cube` only for multi-cube funnels, where `bindingKey` and `timeDimension` become
  `[{ cube, dimension }]` arrays. The chart is `funnel`.
- **flow**: paths before and after a starting event. Use `chartType: 'sunburst'` with
  `outputMode: 'sunburst'` for a path tree instead of a Sankey diagram.
- **retention**: cohorts by first activity in `dateRange`, measured over `periods` ×
  `granularity` (`'day' | 'week' | 'month'`). Optional `cohortFilters`, `activityFilters` and
  `breakdownDimensions`. Use `chartType: 'retentionCombined'` (or `'retentionHeatmap'`).
  `createDefaultRetentionConfig()` produces `'heatmap'`, but the builder writes
  `'retentionCombined'`, so copy the builder.
- Dashboard filters: funnels receive mapped filters on their first step. Flow and retention
  portlets ignore dashboard filters.

## Helpers

All of these are exported from `drizzle-cube/client`:

| Helper | Use |
|---|---|
| `createDefaultConfig(type?)`, `createDefaultQueryConfig()`, `createDefaultFunnelConfig()`, `createDefaultFlowConfig()`, `createDefaultRetentionConfig()` | Empty skeletons to fill in. The query default is a bar chart with empty measures |
| `isValidAnalysisConfig(x)` | Type guard for unknown JSON (from storage or a URL). Checks `version === 1`, a known `analysisType`, that `query` is an object, and `activeView`. **Structural only**: it does not check that members exist |
| `isQueryConfig` / `isFunnelConfig` / `isFlowConfig` / `isRetentionConfig` | Narrow the union |
| `isMultiQuery(queryConfig)`, `isSingleQuery(queryConfig)`, `isMultiQueryConfig(query)` | Distinguish single from multi-query |
| `isValidAnalysisWorkspace`, `createDefaultWorkspace` | For the builder's localStorage format |
| `migrateLegacyPortlet(...)`, `migrateConfig(...)` | Convert old `query`/`chartType` portlets. The dashboard already does this on read |

Use `isValidAnalysisConfig` whenever an `AnalysisConfig` comes from outside the type system,
rather than casting. To check that members exist, compare them against `useCubeMeta().meta`, or
dry-run the query on the server.

## Share URLs

`generateShareUrl`, `parseShareUrl`, `compressAndEncode`, `decodeAndDecompress` and
`isShareableSize` are exported from `drizzle-cube/client`.

- `generateShareUrl(config)` returns `origin + pathname + '#share=<compressed>'`. If the result
  would be too long, it retries with `charts` dropped (the query only), and returns `null` if even
  that is too long. `isShareableSize(config)` gives `{ ok, size, maxSize }`.
- `parseShareUrl()` reads the current `location.hash` and returns an `AnalysisConfig` or `null`.
- `AnalysisBuilder` reads a `#share=` hash automatically on mount, then clears it. Mount the
  builder on the route the link points to.
- Share links carry only the query and chart settings, never data or credentials. The recipient's
  own security context decides what they see.
