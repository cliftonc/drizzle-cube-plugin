# Plugin skill evals

Checks that the skills in `skills/` make Claude produce **correct drizzle-cube code**: code that compiles against the published package and queries that the real query compiler accepts. The comparison is against a baseline (no skill, or the previous skill version).

Re-run the evals whenever you change a skill, and after every drizzle-cube release. The skills track the library's API, so a new release can quietly break them.

## Layout

```
evals/
  <skill>/evals.json        test cases for one skill (skill-creator format)
  fixtures/app/             tiny TypeScript app every run works in
    src/schema.ts           Drizzle schema: organisations, customers, products,
                            orders, order_items, events (all tenant-scoped)
    src/db.ts               postgres-js drizzle instance
    golden/cubes.ts         reference cubes over that schema (the "server's" cubes)
    golden/validate-query.ts
  scripts/
    prepare-run.sh <dir>    fresh copy of the fixture app for one run (node_modules symlinked)
    typecheck.sh <dir>      tsc --noEmit on a run dir → "TYPECHECK: PASS|FAIL"
    validate-query.sh <f>   validate a query / AnalysisConfig / DashboardConfig
                            (.json or .ts default export) against golden/cubes.ts
                            with drizzle-cube's own compiler + a silent-result lint
                            → "VALIDATE: PASS|FAIL" + SQL
    live.sh <tool> [json]   call a live server's MCP tools / REST (default: try.drizzle-cube.dev)
    grade-programmatic.py   run the script-checkable expectations for an iteration
    build-review.py         lay an iteration out for skill-creator's benchmark + viewer
  live/evals.json           live-server question-answering cases
  workspace/                run output — gitignored, never committed
```

| Skill | Cases | Programmatic checks |
|---|---|---|
| `dc-cubes` | customers+orders cubes, advanced measures, event-stream cube | typecheck |
| `dc-server-setup` | Hono + JWT + MCP, Express + per-tenant cube sets, Next.js + Snowflake | typecheck (Next.js/Snowflake case is grader-only: those packages aren't in the fixture) |
| `dc-queries` | comparison query, top-N, funnel | validate-query |
| `dc-dashboards` | KPI/trend dashboard, rows layout with sections, React page | typecheck + validate-query |
| `dc-charts` | distribution chart, gauge with thresholds, records table | validate-query |
| `live/` (for `dc-queries` and `/dc-ask`) | 6 data questions answered against a real server | grader re-runs each case's `reference_query` live and compares numbers |

The other expectations in each `evals.json` are checked by a grader agent reading the output.

**What `validate-query.sh` checks beyond validity.** It runs drizzle-cube's own `validateQuery` and `dryRun` first; current builds reject unknown operators, unparseable dates and `inDateRange` without a range themselves. It then applies a *portability lint* (`lint()` in `golden/validate-query.ts`). Plugin users may point at servers still on drizzle-cube 0.9.6 (the public demo is one), and 0.9.6 accepts these forms but silently returns wrong results, so the skills teach one form that is right on both and the lint fails the rest:
- `inDateRange` with a single value in `values` (e.g. `['last 7 days']`): 0.9.6 drops the filter. Use `values: []` plus `dateRange`, or two dates.
- A grouped query's `timeDimension` with a `dateRange` but no `granularity`: 0.9.6 groups by raw timestamp. Use an `inDateRange` filter for a total.
- `set`/`notSet`/`isEmpty`/`isNotEmpty` with empty `values`: 0.9.6 drops the filter. Pass a placeholder.
- `notStartsWith`/`notEndsWith`: not implemented in 0.9.6. Use `notLike`.

Remove the lint once 0.9.6 is no longer a supported server version.

**Live suite.** `live/evals.json` runs against `DC_SERVER`, which defaults to the public demo `https://try.drizzle-cube.dev`. Set `DC_TOKEN` if the server needs one. Run agents call the server through `scripts/live.sh`:
- `live.sh discover|validate|load '<json args>'` calls the server's MCP tools, as the plugin does.
- `live.sh meta` and `live.sh dry-run '<query>'` call REST.

In the run prompt, replace "work in the app dir" with: "Use `<plugin>/evals/scripts/live.sh` to query the server (it stands in for the drizzle_cube_* MCP tools). Write your final answer to `<run>/outputs/answer.md`, including the queries you ran." The demo data changes over time, so no answers are hard-coded. The grader runs each `reference_query` at grading time and compares.

**Keep cases held out.** The people or agents who write a skill must not read `evals.json`, or the skill ends up fitted to the test prompts instead of the library. The prompts use the fixture's generic e-commerce schema, not the drizzle-cube dev schema (employees/departments), for the same reason.

## Setup (once)

```bash
cd evals/fixtures/app && npm install
```

To test a new drizzle-cube release, bump `drizzle-cube` in `fixtures/app/package.json` and reinstall. To test an unreleased build, run `npm run build && npm pack --pack-destination /tmp` in the drizzle-cube repo, then `npm i /tmp/drizzle-cube-*.tgz` in `fixtures/app`, and put the `^x.y.z` spec back in `package.json` afterwards (`node_modules` keeps the build until the next `npm install`). Also update `golden/cubes.ts` if the API changed. It must typecheck: `npx tsc --noEmit -p evals/fixtures/app`.

**Iteration 2 ran against a pre-release build** (drizzle-cube branch `fix/silent-query-drops`, packed as 0.9.6) that fixes most of 0.9.6's silent query drops. The next drizzle-cube release should become the pinned version; re-run the evals then.

## Running

The runs are driven by Claude Code using the **skill-creator** skill, which spawns the runs, grades them and opens a review viewer. From the plugin repo root, ask:

> Run the plugin evals in evals/ following evals/README.md. Iteration N, baseline = old_skill from git tag vX (or without_skill).

What that involves, so you can do it yourself or check that Claude does:

1. **Snapshot the baseline.**
   ```bash
   git archive <tag> skills commands | tar -x -C evals/workspace/skill-snapshot
   ```
   With uncommitted skill work, copy instead (`cp -R skills commands evals/workspace/skill-snapshot-iterN/`) before editing. Point the `old_skill` task.md at the snapshot's `skills/` and `commands/`.
2. **Prepare run dirs.** For each case and configuration, create `evals/workspace/iteration-N/<skill>/<case-name>/<with_skill|old_skill>/`, then:
   - Run `scripts/prepare-run.sh <run>/app`.
   - Copy the case's `files` into `app/` (paths are relative to `fixtures/app/`).
   - Copy the case entry, minus `expectations`, into `<case-name>/eval_metadata.json` (`{eval_id, eval_name, prompt, assertions}`).
   - Write `<run>/task.md`, which contains only the prompt, the skill to read, and the access rules. Never put assertions in it: it's the only file the run agent reads.

   For `live/` cases there is no `app/`. The task tells the agent to use `scripts/live.sh`, and in with_skill runs to follow `commands/dc-ask.md`.
3. **Spawn the runs.** Give each subagent just "Read <run>/task.md and carry out the task". Claude Code runs at most 20 subagents at a time, so start more as slots free up. Record `total_tokens` and `duration_ms` from each completion notification in `<run>/timing.json` (`{total_tokens, duration_ms, total_duration_seconds}`), because this data isn't saved anywhere else.

   The access rules in `task.md` say to read only the named skill, the run dir and `node_modules`. Without them, runs read drizzle-cube source and the comparison stops meaning anything.
4. **Grade.**
   ```bash
   evals/scripts/grade-programmatic.py evals/workspace/iteration-N   # writes <run>/programmatic.json
   ```
   Then spawn one grader agent per skill, following skill-creator's `agents/grader.md`. Each grader copies the programmatic results as they are and judges the other expectations from the files. It writes `<run>/grading.json` (`expectations: [{text, passed, evidence}]` plus `summary`). Live graders first run each `reference_query` with `live.sh` and compare the numbers against it.
5. **Aggregate and review.**
   ```bash
   evals/scripts/build-review.py evals/workspace/iteration-N      # -> iteration-N-review/ (+ copies changed app files into outputs/files/)
   SC=<skill-creator dir>; W=evals/workspace/iteration-N-review
   (cd $SC && python3 -m scripts.aggregate_benchmark $W --skill-name drizzle-cube-plugin)
   uv run --python 3.12 --no-project python $SC/eval-viewer/generate_review.py $W \
     --skill-name drizzle-cube-plugin --benchmark $W/benchmark.json [--previous-workspace <iteration-N-1-review>]
   ```
   The viewer needs Python 3.10 or newer, and macOS ships 3.9, hence `uv`. The benchmark's "Delta" column is old minus new, so a negative pass-rate delta means the new skills did better. Review the outputs in the viewer and leave feedback. It is saved to `feedback.json`.
6. **Improve the skill** from the failures and feedback, generalising rather than patching the specific prompt. Then run again as iteration N+1.

## Adding a case

Add an entry to `<skill>/evals.json`:
- **Prompt:** write it the way a real user would type it (casual, specific, naming files).
- **Programmatic assertion:** include one where possible ("typecheck.sh … prints TYPECHECK: PASS", "validate-query.sh … prints VALIDATE: PASS").
- **Grader expectations:** make them concrete and objectively checkable. "Uses extractSecurityContext" is good; "good code" is not.
- **Fixture:** if the case needs new tables or cubes, extend `fixtures/app/src/schema.ts` and `golden/cubes.ts` and check they still typecheck.

## Not covered yet

- **Trigger accuracy**: whether each skill fires for the right prompts. The next step is a `trigger.json` per skill plus skill-creator's `scripts.run_loop` description optimiser. Worth doing once the skill contents are stable.
- **Commands** (`/dc-ask`, …) that need a live drizzle-cube server. Test them manually against `npm run dev` in the drizzle-cube repo (server on `localhost:3001`).
