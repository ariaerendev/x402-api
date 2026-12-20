// One Cloudflare Worker, several x402-paid hosts (routed by Host header). See README.md.
import { makeSite } from "./common.js";
import aigentra from "./sites/aigentra.js";
import ariaeren from "./sites/ariaeren.js";
import yukiyaki from "./sites/yukiyaki.js";
import zenzen from "./sites/zenzen.js";
import rektlabs from "./sites/rektlabs.js";
import { handleMcp } from "./mcp.js";
import { track, classify, uaClass, statsResponse } from "./stats.js";

const OPENAI_MODELS = { object: "list", data: [
  ...["llama-3.1-8b", "sea-lion-27b", "mistral-small-24b", "llama-3.2-3b"].map((id) => ({ id, object: "model", created: 1795000000, owned_by: "aigentra", endpoint: "/v1/chat/completions", pricing: { per_call_usd: 0.0015, protocol: "x402", network: "base", asset: "USDC" } })),
  ...["gpt-oss-120b", "llama-3.3-70b", "gemma-4-26b", "glm-4.7-flash"].map((id) => ({ id, object: "model", created: 1795000000, owned_by: "aigentra", endpoint: "/v1/chat/large", pricing: { per_call_usd: 0.003, protocol: "x402", network: "base", asset: "USDC" } })),
  { id: "bge-m3", object: "model", created: 1795000000, owned_by: "aigentra", endpoint: "/v1/embeddings", pricing: { per_call_usd: 0.001, protocol: "x402", network: "base", asset: "USDC" } },
  { id: "bge-small-en", object: "model", created: 1795000000, owned_by: "aigentra", endpoint: "/v1/embeddings", pricing: { per_call_usd: 0.001, protocol: "x402", network: "base", asset: "USDC" } },
  { id: "flux-1-schnell", object: "model", created: 1795000000, owned_by: "aigentra", endpoint: "/v1/images/generations", pricing: { per_call_usd: 0.008, protocol: "x402", network: "base", asset: "USDC" } },
], note: "Pay per call with x402 (USDC on Base). No API key: call the endpoint, get HTTP 402, pay, retry. Docs: https://api.aigentra.xyz/llms.txt" };

export const defs = [aigentra, ariaeren, yukiyaki, zenzen, rektlabs];
const SITE_TAGS = { "api.aigentra.xyz": ["agent-api"], "api.ariaeren.dev": ["developer-tools"], "api.yukiyaki.id": ["indonesia"], "api.zenzen.fun": ["onchain"], "api.rektlabs.fun": ["crypto"] };
for (const d of defs) d.tags = SITE_TAGS[d.host];
for (const d of defs) d.siblings = defs.map((x) => x.host).filter((h) => h !== d.host);
const apps = {};
const get = (host) => (apps[host] ||= makeSite(defs.find((d) => d.host === host)));

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // Clients that copy paths out of Markdown/docs send a trailing backtick, quote or bracket (e.g. /v1/news/hn%60) and got 404.
    // Rewrite to the clean path so they receive the normal x402 challenge.
    const cleaned = url.pathname.replace(/(?:%60|`|%22|"|%27|'|%3E|%3C|\*|\)|\]|>)+$/i, "");
    if (cleaned !== url.pathname && cleaned.startsWith("/v1/")) { url.pathname = cleaned; request = new Request(url.toString(), request); }
    const host = url.hostname;
    const def = defs.find((d) => d.host === host) || aigentra; // workers.dev and others fall back to the aigentra API
    let path = url.pathname;
    if (path === "/stats") return statsResponse(env, request);

    if (path === "/mcp" || path === "/mcp/" || (path === "/mcp/all" && def.host === aigentra.host)) {
      const sites = path === "/mcp/all" ? defs.map((d) => get(d.host)) : [get(def.host)];
      const body = request.method === "POST" ? await request.clone().text() : "";
      const res = await handleMcp(request, env, sites);
      if (request.method === "POST" && body.includes('"tools/call"')) ctx.waitUntil((async () => {
        try {
          const rq = JSON.parse(body); const out = await res.clone().json();
          const tool = rq.params?.name || "?"; const r = out.result || {};
          const kind = r._meta?.["x402/payment-response"]?.success ? "paid" : (r.isError && r.structuredContent?.accepts) ? "challenge" : r.isError ? "error" : "ok_unpaid";
          const ep = def.endpoints.find((e) => path === "/mcp/all" ? tool.endsWith(e.path.replace(/^\/v1\//, "").replace(/\W+/g, "_")) : e.path.replace(/^\/v1\//, "").replace(/\W+/g, "_") === tool);
          const fake = { headers: new Headers(kind === "paid" ? { "payment-response": btoa(JSON.stringify(r._meta["x402/payment-response"])) } : {}) };
          await track(env, { host: def.host, path: `/mcp/${tool}`, kind, ua: "mcp-client", price: ep?.price, res: fake, channel: "mcp" });
        } catch {}
      })());
      return res;
    }

    // OpenAI-compatible discovery: clients probe /v1/models before calling /v1/chat/completions (free, no payment).
    if (def.host === aigentra.host) {
      if (request.method === "GET" && ["/v1/models", "/v1/openai/models", "/v1/model/list", "/models"].includes(path)) {
        ctx.waitUntil(track(env, { host: def.host, path: "/v1/models", kind: "ok_unpaid", ua: uaClass(request) }));
        return new Response(JSON.stringify(OPENAI_MODELS), { headers: { "content-type": "application/json", "access-control-allow-origin": "*", "cache-control": "public, max-age=3600" } });
      }
      const alias = { "/v1/openai/chat/completions": "/v1/chat/completions", "/chat/completions": "/v1/chat/completions", "/v1/openai/embeddings": "/v1/embeddings", "/v1/openai/chat/large": "/v1/chat/large", "/v1/openai/images/generations": "/v1/images/generations" }[path];
      if (alias) { const u = new URL(request.url); u.pathname = alias; request = new Request(u.toString(), request); path = alias; }
    }
    // Directory bots probe these under /v1 and get 404s: serve the same free docs.
    const docAlias = { "/v1/openapi.json": "/openapi.json", "/v1/llms.txt": "/llms.txt", "/v1/x402.json": "/.well-known/x402.json", "/v1/.well-known/x402": "/.well-known/x402", "/.well-known/openapi.json": "/openapi.json" }[path];
    if (docAlias && (request.method === "GET" || request.method === "HEAD")) { const u = new URL(request.url); u.pathname = docAlias; request = new Request(u.toString(), request); path = docAlias; }
    const res = await get(def.host).fetch(request, env, ctx);
    if (path.startsWith("/v1/")) {
      const kind = classify(request, res);
      const ep = def.endpoints.find((e) => e.path === path);
      ctx.waitUntil(track(env, { host: def.host, path, kind, ua: uaClass(request), price: ep?.price, res, req: request }));
    }
    return res;
  },
};
