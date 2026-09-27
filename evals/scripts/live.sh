#!/usr/bin/env bash
# Call a live drizzle-cube server the way the plugin's MCP tools do.
# Server: $DC_SERVER (default https://try.drizzle-cube.dev, the public demo); token: $DC_TOKEN (optional).
#
#   live.sh discover '{"topic":"sales","intent":"revenue by region"}'   # MCP tools: discover | validate | load
#   live.sh load '{"query":{"measures":["Employees.count"]}}'
#   live.sh meta                                                       # REST GET  /cubejs-api/v1/meta
#   live.sh dry-run '{"measures":["Employees.count"]}'                 # REST POST /cubejs-api/v1/dry-run
#
# MCP tools print the tool's JSON result text; REST endpoints print the raw response.
set -euo pipefail
server="${DC_SERVER:-https://try.drizzle-cube.dev}"
auth=()
[ -n "${DC_TOKEN:-}" ] && auth=(-H "Authorization: Bearer $DC_TOKEN")
cmd="${1:?usage: live.sh <discover|validate|load|meta|dry-run|explain> [json]}"
args="${2:-{\}}"

case "$cmd" in
  discover|validate|load)
    body=$(printf '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"%s","arguments":%s}}' "$cmd" "$args")
    curl -sS -m 60 -X POST "$server/mcp" ${auth[@]+"${auth[@]}"} \
      -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d "$body" \
      | python3 -c 'import json,sys; r=json.load(sys.stdin); res=r.get("result") or r; print("\n".join(c.get("text","") for c in res.get("content",[])) if "content" in res else json.dumps(res, indent=2))'
    ;;
  meta)
    curl -sS -m 60 "$server/cubejs-api/v1/meta" ${auth[@]+"${auth[@]}"} ;;
  dry-run|explain)
    curl -sS -m 60 -X POST "$server/cubejs-api/v1/$cmd" ${auth[@]+"${auth[@]}"} -H 'content-type: application/json' -d "{\"query\":$args}" ;;
  *) echo "unknown command: $cmd" >&2; exit 2 ;;
esac
