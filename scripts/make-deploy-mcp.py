# Builds deploy-mcp.js (code for the Cloudflare MCP `execute` tool) from bundle/index.js.
# Usage: npx wrangler deploy --dry-run --minify --outdir bundle && python3 scripts/make-deploy-mcp.py
import json
src = open('bundle/index.js').read()
domains = [  # (hostname, zone_id)
  ("api.aigentra.xyz", "a376e9a453e94c0b11f988abfe12e4d9"),
  ("api.ariaeren.dev", "461d8bcfd162b2927065a7b6681e0ff9"),
  ("api.yukiyaki.id", "d15e2fad78c45a83013c6487b288c141"),
  ("api.zenzen.fun", "9083ca4f9d69b392f6c7d633982ceba0"),
  ("api.rektlabs.fun", "1b738253e6c47bfb0248a9d952ef82e2"),
]
code = """async () => {
const code = %s;
const metadata = { main_module: "index.js", compatibility_date: "2026-11-01", compatibility_flags: ["nodejs_compat"], bindings: [{ type: "d1", name: "DB", id: "e5a068ce-f8da-4869-9644-977c423f07c3" }, { type: "ai", name: "AI" }] };
const form = new FormData();
form.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
form.append("index.js", new Blob([code], { type: "application/javascript+module" }), "index.js");
const r = await cloudflare.request({ method: "PUT", path: `/accounts/${accountId}/workers/scripts/x402-api`, body: form });
const sub = await cloudflare.request({ method: "POST", path: `/accounts/${accountId}/workers/scripts/x402-api/subdomain`, body: { enabled: true, previews_enabled: false } });
const doms = [];
for (const [hostname, zone_id] of %s) {
  const d = await cloudflare.request({ method: "PUT", path: `/accounts/${accountId}/workers/domains`, body: { hostname, service: "x402-api", zone_id, environment: "production" } });
  doms.push({ hostname: d.result.hostname, enabled: d.result.enabled });
}
return { ok: r.success, size: code.length, sub: sub.result, doms };
}""" % (json.dumps(src), json.dumps(domains))
open('deploy-mcp.js','w').write(code)
print('deploy-mcp.js', len(code))
