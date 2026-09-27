/**
 * Validate a query JSON file against the fixture's reference cubes and print
 * the SQL drizzle-cube would generate. No database connection is opened.
 *
 * Usage: evals/scripts/validate-query.sh <file.json|file.ts>
 * Accepts: a bare query; { query } (AnalysisConfig, MCP chart-tool args);
 * or a DashboardConfig ({ portlets }) - every portlet's analysisConfig.query
 * is validated (markdown portlets without a query are skipped).
 * Also fails queries that are correct on this build but silently wrong on
 * drizzle-cube 0.9.6 servers (portability lint, see lint() below).
 * Exit 0 = all valid; exit 1 = any invalid (errors printed as grading evidence).
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { SemanticLayerCompiler } from 'drizzle-cube/server'
import { schema } from '../src/schema'
import { allCubes } from './cubes'

const file = process.argv[2]
if (!file) { console.error('usage: validate-query <query.json>'); process.exit(2) }
// .json is parsed; .ts/.js modules are imported and their default export (or
// first exported object) is used - lets dashboard evals validate a DashboardConfig module.
async function load(path: string): Promise<any> {
  if (path.endsWith('.json')) return JSON.parse(readFileSync(path, 'utf8'))
  const mod = await import(pathToFileURL(resolve(path)).href)
  return mod.default ?? Object.values(mod).find((v) => v && typeof v === 'object')
}
const raw = await load(file)

const db = drizzle(postgres('postgres://unused/none', { max: 1 }), { schema })
const layer = new SemanticLayerCompiler({ drizzle: db, schema, engineType: 'postgres' })
allCubes.forEach((c) => layer.registerCube(c))
const ctx = { organisationId: 1 }

type Target = { label: string; query: any }
const targets: Target[] = []
if (Array.isArray(raw.portlets)) {
  for (const p of raw.portlets) {
    const q = p.analysisConfig?.query
    const empty = !q || (typeof q === 'object' && Object.keys(q).length === 0)
    if (empty) { console.log(`- portlet ${p.id}: no query (skipped)`); continue }
    targets.push({ label: `portlet ${p.id}`, query: q })
  }
} else {
  targets.push({ label: 'query', query: raw.query && typeof raw.query === 'object' ? raw.query : raw })
}

// Portability lint. The drizzle-cube build under test validates or correctly
// handles every form below, but drizzle-cube 0.9.6 servers (still deployed, e.g.
// the public demo) accept them and silently return wrong results. The skills teach
// one form that is right on both, so these count as failures. Everything 0.9.6 got
// wrong that the core now rejects itself (unknown operators, unparseable dates,
// inDateRange without a range) is left to validateQuery. Drop this once 0.9.6 is
// no longer a supported server version.
const NO_VALUE_OPS = new Set(['set', 'notSet', 'isEmpty', 'isNotEmpty'])
const NOT_ON_096 = new Set(['notStartsWith', 'notEndsWith'])
function lint(q: any): string[] {
  const issues: string[] = []
  const walk = (f: any) => {
    if (!f || typeof f !== 'object') return
    for (const key of ['and', 'or', 'filters']) if (Array.isArray(f[key])) f[key].forEach(walk)
    if (!f.member) return
    const values = Array.isArray(f.values) ? f.values : []
    if (NOT_ON_096.has(f.operator)) issues.push(`${f.member}: '${f.operator}' is ignored by 0.9.6 servers - use notLike`)
    if (NO_VALUE_OPS.has(f.operator) && values.length === 0) issues.push(`${f.member}: '${f.operator}' with no values is dropped by 0.9.6 servers - pass a placeholder value`)
    if (f.operator === 'inDateRange' && !f.dateRange && values.length === 1) issues.push(`${f.member}: inDateRange with one value in values is dropped by 0.9.6 servers - use values: [] plus dateRange, or two dates`)
  }
  ;(q.filters ?? []).forEach(walk)
  for (const td of q.timeDimensions ?? []) {
    if (td.dateRange && !td.granularity && !q.ungrouped) issues.push(`${td.dimension}: timeDimension with dateRange but no granularity groups by raw timestamp on 0.9.6 servers - use an inDateRange filter for a total over a period`)
  }
  return issues
}

let failed = false
for (const { label, query } of targets) {
  // Multi-query configs hold several queries; validate each.
  const queries = Array.isArray(query.queries) ? query.queries : [query]
  for (const q of queries) {
    const result = layer.validateQuery(q, ctx)
    if (!result.isValid) {
      failed = true
      console.log(`- ${label}: FAIL ${JSON.stringify(result.errors)}`)
      continue
    }
    const lintIssues = lint(q)
    if (lintIssues.length) {
      failed = true
      console.log(`- ${label}: FAIL (portability lint) ${JSON.stringify(lintIssues)}`)
      continue
    }
    try {
      const { sql } = await layer.dryRun(q, ctx)
      console.log(`- ${label}: PASS`)
      if (targets.length === 1) console.log(sql)
    } catch (err) {
      failed = true
      console.log(`- ${label}: FAIL (sql generation) ${err instanceof Error ? err.message : String(err)}`)
    }
  }
}
console.log(failed ? 'VALIDATE: FAIL' : 'VALIDATE: PASS')
process.exit(failed ? 1 : 0)
