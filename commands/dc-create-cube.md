---
description: Generate drizzle-cube cube definitions from your Drizzle schema
argument-hint: "<table or area, e.g. 'orders and customers'>"
allowed-tools:
  - Read
  - Write
  - Edit
  - Glob
  - Grep
  - Bash(npx tsc --noEmit*)
---

Create or extend drizzle-cube cubes for: ``. Follow the `dc-cubes` skill. It has the canonical cube shape, measure/dimension/join rules and the reasons behind them.

1. **Find the schema and existing cubes.**
   - Glob/Grep for Drizzle table definitions (`pgTable`, `mysqlTable`, `sqliteTable`) and existing `defineCube(` calls. Reuse the project's cube file layout and naming.
   - Find where cubes are registered (`cubes: [` passed to an adapter, or `registerCube`). The `dc-server-setup` skill covers registration.
2. **Find the tenant key.**
   - Look for the column the app scopes data by (`organisationId`, `tenantId`, `workspaceId`…) and what the server's `extractSecurityContext` returns.
   - Every cube must filter on it. If there's no tenant column, ask whether the app is single-tenant before generating an unfiltered cube.
3. **Propose, then write.**
   - Briefly list the cubes, measures, dimensions and joins you'll add, including the join direction for each relationship.
   - Write the files, then register the new cubes wherever existing cubes are registered.
4. **Verify.** Run the project's typecheck (`npx tsc --noEmit`, or its script) and fix any errors. If a server is connected (`/dc-setup`), also suggest a smoke query via `/dc-ask`.
