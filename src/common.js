// Shared x402 site factory: one Worker serves several hosts, each with its own paid endpoints.
import { Hono } from "hono";
import { cors } from "hono/cors";
import { paymentMiddleware, x402ResourceServer } from "@x402/hono";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { declareDiscoveryExtension, bazaarResourceServerExtension } from "@x402/extensions/bazaar";

export const PAY_TO = "0x3a47581264273B29C14Bb67f76fA34EEF743149B"; // Arya's payout wallet, USDC on Base
export const NETWORK = "eip155:8453"; // Base mainnet
export const FACILITATOR_URL = "https://facilitator.payai.network"; // no API key for first 1,000 settlements
export const UA = "aigentra-x402-api/2.0 (+https://api.aigentra.xyz)";

let sharedServer;
export function getServer() {
  if (!sharedServer) {
    sharedServer = new x402ResourceServer(new HTTPFacilitatorClient({ url: FACILITATOR_URL }))
      .register(NETWORK, new ExactEvmScheme())
      .registerExtension(bazaarResourceServerExtension);
  }
  return sharedServer;
}

export async function getJson(url, { ms = 8000, init = {}, ttl = 20, retries = 1 } = {}) {
  let last;
  for (let i = 0; i <= retries; i++) {
    const r = await fetch(url, { ...init, headers: { "user-agent": UA, accept: "application/json", ...(init.headers || {}) }, signal: AbortSignal.timeout(ms), cf: { cacheTtl: ttl, cacheEverything: init.method !== "POST" } });
    if (r.ok) return r.json();
    last = r.status;
    if (r.status === 429 && i < retries) { await new Promise((res) => setTimeout(res, 700 * (i + 1))); continue; }
    const e = new Error(`upstream ${r.status}`); e.status = r.status; throw e;
  }
  const e = new Error(`upstream ${last}`); e.status = last; throw e;
}

/**
 * DexScreener JSON. DexScreener's Cloudflare rate limit answers every request from Cloudflare Workers with
 * 429 "error code: 1015", so on failure the same public URL is fetched through the r.jina.ai reader relay.
 * The payload is DexScreener's own JSON either way; `via` says which path answered.
 */
const DEX_STALE_MAX_S = 600;
const dexKey = (path) => new Request("https://dexscreener-last-good.internal" + path);
async function dexRemember(path, data) {
  try { await caches.default.put(dexKey(path), new Response(JSON.stringify({ t: Date.now(), data }), { headers: { "content-type": "application/json", "cache-control": "public, max-age=" + DEX_STALE_MAX_S } })); } catch {}
}
async function dexRecall(path) {
  try { const r = await caches.default.match(dexKey(path)); if (!r) return null; const j = await r.json(); const age = Math.round((Date.now() - j.t) / 1000); return age <= DEX_STALE_MAX_S ? { data: j.data, via: "cache", fetchedAt: new Date(j.t).toISOString(), ageSeconds: age } : null; } catch { return null; }
}

/** DexScreener with a short last-good cache: for the boosts/profiles lists only, when both live paths fail, serve DexScreener's own JSON fetched at most 10 minutes ago (via "cache", with fetchedAt). */
export async function dexscreener(path, opts = {}) {
  if (!/^\/token-(boosts|profiles)\//.test(path)) return dexscreenerLive(path, opts);
  try { const out = await dexscreenerLive(path, opts); await dexRemember(path, out.data); return out; }
  catch (e) { if (e.status === 503) { const hit = await dexRecall(path); if (hit) return hit; } throw e; }
}

async function dexscreenerLive(path, { ttl = 30, env } = {}) {
  const url = "https://api.dexscreener.com" + path;
  let direct;
  try { return { data: await getJson(url, { ttl, retries: 0, ms: 5000 }), via: "direct" }; }
  catch (e) { direct = e; if (e.status === 404 || e.status === 400) throw e; }
  // Keyless r.jina.ai is rate limited per shared egress IP; set a JINA_API_KEY Worker secret for a dedicated quota.
  const headers = { accept: "application/json", "x-return-format": "text", "user-agent": UA, ...(env?.JINA_API_KEY ? { authorization: `Bearer ${env.JINA_API_KEY}` } : {}) };
  let data;
  try {
    let j, r;
    for (let i = 0; i < 2; i++) {
      r = await fetch("https://r.jina.ai/" + url, { headers, signal: AbortSignal.timeout(12000), cf: { cacheTtl: ttl, cacheEverything: true } });
      j = await r.json().catch(() => null);
      if (r.status === 429 && i === 0 && (j?.retryAfter ?? 9) <= 2) { await new Promise((res) => setTimeout(res, (j.retryAfter || 1) * 1000 + 200)); continue; }
      break;
    }
    if (!r.ok || j?.code !== 200) throw new Error(`relay ${r.status}`);
    data = JSON.parse(j.data.text);
  } catch (e) { const err = new Error(`DexScreener unavailable (direct: ${direct?.message || direct}; relay: ${String(e.message || e).slice(0, 40)})`); err.status = 503; throw err; }
  return { data, via: "r.jina.ai relay" };
}

export async function rpc(url, method, params = [], ms = 8000) {
  const urls = Array.isArray(url) ? url : [url];
  let lastErr;
  for (const u of urls) {
    try {
      const d = await getJson(u, { ms, ttl: 0, retries: 0, init: { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) } });
      if (d.error) throw new Error(d.error.message || "rpc error");
      return d.result;
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

/**
 * site = { host, title, tagline, intro, verifyHash?, endpoints: [{ path, price, description, input, inputSchema, output, handler }] }
 * All endpoints are GET (so directory probes with GET/HEAD get the 402 challenge).
 */
export function makeSite(site) {
  const base = `https://${site.host}`;
  const routes = {};
  // Bazaar service metadata (PayAI/x402 discovery shows serviceName, tags, iconUrl): printable ASCII, name <= 32 chars, <= 5 tags of <= 32 chars.
  const serviceName = site.title.replace(" x402 API", "").replace(/[^\x20-\x7e]/g, "").slice(0, 32);
  const meta = (e) => ({ serviceName, iconUrl: base + "/icon.svg", tags: [...new Set([...e.path.replace(/^\/v1\//, "").split("/").map((x) => x.replace(/[^a-z0-9-]/gi, "").toLowerCase()), ...(site.tags || []), "x402", "ai-agent"].filter(Boolean))].slice(0, 5) });
  for (const e of site.endpoints) {
    routes[`GET ${e.path}`] = {
      accepts: { scheme: "exact", price: e.price, network: NETWORK, payTo: PAY_TO, maxTimeoutSeconds: 120 },
      description: e.description,
      mimeType: "application/json",
      ...meta(e),
      extensions: { ...declareDiscoveryExtension({ input: e.input, inputSchema: e.inputSchema, output: { example: e.output } }) },
    };
    // GET-only endpoints also accept POST (JSON or form body merged into the query) so POST-first agents get a 402, not a 404.
    if (!e.post) routes[`POST ${e.path}`] = { accepts: { scheme: "exact", price: e.price, network: NETWORK, payTo: PAY_TO, maxTimeoutSeconds: 120 }, description: e.description, mimeType: "application/json" };
    if (e.post) routes[`POST ${e.path}`] = {
      accepts: { scheme: "exact", price: e.price, network: NETWORK, payTo: PAY_TO, maxTimeoutSeconds: 120 },
      description: e.description,
      mimeType: "application/json",
      ...meta(e),
      extensions: { ...declareDiscoveryExtension({ method: "POST", bodyType: "json", input: e.post.input, inputSchema: e.post.inputSchema, output: { example: e.output } }) },
    };
  }
  const app = new Hono();
  app.use("*", cors({ origin: "*", exposeHeaders: ["PAYMENT-REQUIRED", "PAYMENT-RESPONSE", "X-PAYMENT-RESPONSE"] }));

  let mw;
  app.use("/v1/*", async (c, next) => {
    if (globalThis.__NOPAY) return next();
    mw ||= paymentMiddleware(routes, getServer());
    const r = await mw(c, next);
    const res = r instanceof Response ? r : c.res;
    const hdr = res?.status === 402 && res.headers.get("PAYMENT-REQUIRED");
    if (hdr) { // mirror v2 header into the JSON body for directories that read the body
      try {
        const out = new Response(JSON.stringify(JSON.parse(atob(hdr))), { status: 402, headers: res.headers });
        out.headers.set("content-type", "application/json");
        if (r instanceof Response) return out;
        c.res = undefined; c.res = out;
      } catch {}
    }
    return r;
  });

  for (const e of site.endpoints) {
    const h = async (c) => {
      try { return await e.handler(c); }
      catch (err) { return c.json({ error: String(err?.message || err) }, [400, 404, 503].includes(err?.status) ? err.status : 502); }
    };
    app.get(e.path, h);
    if (e.post) app.post(e.path, h);
    else app.post(e.path, async (c) => {
      let body = {};
      try { const t = await c.req.raw.clone().text(); if (t) body = (c.req.header("content-type") || "").includes("json") || /^\s*[{\[]/.test(t) ? JSON.parse(t) : Object.fromEntries(new URLSearchParams(t)); } catch {}
      const url = new URL(c.req.url);
      if (body && typeof body === "object" && !Array.isArray(body)) for (const [k, v] of Object.entries(body)) if (v != null) url.searchParams.set(k, typeof v === "object" ? JSON.stringify(v) : String(v));
      const q = Object.fromEntries(url.searchParams);
      const req = new Proxy(c.req, { get(t, p) { if (p === "query") return (k) => (k === undefined ? q : q[k]); if (p === "url") return url.toString(); const v = Reflect.get(t, p, t); return typeof v === "function" ? v.bind(t) : v; } });
      return h(new Proxy(c, { get(t, p) { if (p === "req") return req; const v = Reflect.get(t, p, t); return typeof v === "function" ? v.bind(t) : v; } }));
    });
  }

  // payment-free invoker used by the MCP wrapper (payment is handled there)
  const inner = new Hono();
  for (const e of site.endpoints) inner.get(e.path, async (c) => {
    try { return await e.handler(c); } catch (err) { return c.json({ error: String(err?.message || err) }, [400, 404, 503].includes(err?.status) ? err.status : 502); }
  });
  app.invoke = async (path, query, env) => {
    const u = new URL(`https://${site.host}${path}`);
    for (const [k, v] of Object.entries(query || {})) if (v !== undefined && v !== null && v !== "") u.searchParams.set(k, String(v));
    const r = await inner.request(u.toString(), {}, env);
    return { status: r.status, body: await r.text() };
  };
  app.site = site;

  const catalog = () => ({
    name: site.title, description: site.tagline, x402Version: 2, network: NETWORK,
    asset: "USDC (0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913)", payTo: PAY_TO, facilitator: FACILITATOR_URL,
    resources: site.endpoints.flatMap((e) => [{ method: "GET", url: base + e.path, price: e.price, description: e.description, discovery: routes[`GET ${e.path}`].extensions.bazaar?.info }]
      .concat(e.post ? [{ method: "POST", url: base + e.path, price: e.price, description: e.description, discovery: routes[`POST ${e.path}`].extensions.bazaar?.info }] : [])),
  });
  app.get("/.well-known/x402", (c) => { const { resources, ...rest } = catalog(); return c.json({ version: 1, resources: [...new Set(site.endpoints.map((e) => base + e.path))], endpoints: resources, ...rest }); });
  app.get("/.well-known/x402.json", (c) => c.json(catalog()));
  if (site.verifyHash) app.get("/.well-known/402index-verify.txt", (c) => c.text(site.verifyHash));
  app.get("/openapi.json", (c) => {
    const paths = {};
    for (const e of site.endpoints) {
      const bz = routes[`GET ${e.path}`].extensions.bazaar;
      const q = bz?.schema?.properties?.input?.properties?.queryParams;
      const props = q?.properties || {}; const req = q?.required || [];
      paths[e.path] = { get: {
        operationId: e.path.replace(/\W+/g, "_").replace(/^_/, ""),
        summary: e.description.split(/\. |\.$/)[0], description: e.description,
        parameters: Object.entries(props).map(([n, s]) => ({ name: n, in: "query", required: req.includes(n), description: s.description, schema: { ...s, description: undefined } })),
        "x-payment-info": { protocols: [{ x402: {} }], price: { mode: "fixed", currency: "USD", amount: Number(e.price.replace("$", "")).toFixed(6) } },
        responses: { 200: { description: "Success", content: { "application/json": { example: e.output } } }, 402: { description: "Payment Required: x402 v2 terms in the PAYMENT-REQUIRED header (USDC on Base)" } },
      } };
      if (e.post) paths[e.path].post = {
        operationId: e.path.replace(/\W+/g, "_").replace(/^_/, "") + "_post",
        summary: e.description.split(/\. |\.$/)[0] + " (JSON body)", description: e.description,
        requestBody: { required: true, content: { "application/json": { schema: { type: "object", ...e.post.inputSchema }, example: e.post.input } } },
        "x-payment-info": paths[e.path].get["x-payment-info"],
        responses: paths[e.path].get.responses,
      };
    }
    for (const p of ["/", "/health", "/llms.txt", "/.well-known/x402"]) paths[p] = { get: { summary: "Free info endpoint", security: [], responses: { 200: { description: "OK" } } } };
    return c.json({ openapi: "3.1.0", info: { title: site.title, version: "1.0.0", description: site.tagline, "x-guidance": site.guidance || site.intro, contact: { name: site.title, url: base } }, servers: [{ url: base }], paths });
  });
  app.get("/llms.txt", (c) => c.text(`# ${site.title}\n\n${site.tagline}\n\n` + catalog().resources.map((r) => `- ${r.method} ${r.url} (${r.price}): ${r.description}`).join("\n") + `\n\nMCP server (Streamable HTTP): ${base}/mcp\nDiscovery: ${base}/.well-known/x402  OpenAPI: ${base}/openapi.json  Agent guide: ${base}/agents.md  Agent card: ${base}/.well-known/agent-card.json\nPayment: x402 v2, USDC on Base, no account or API key.\n`));
  // Agent-facing usage guide (same idea as skill.md / agents.md used by other x402 sellers).
  const agentsMd = (c) => {
    const eps = site.endpoints.map((e) => `### ${e.path}  (${e.price} USDC)\n${e.description}\n\nExample: \`GET ${base}${e.path}?${new URLSearchParams(e.input || {}).toString()}\`\n`).join("\n");
    return c.text(`# ${site.title} for agents\n\n${site.tagline}\n\nPay per call in USDC on Base via x402 v2. No account, no API key, no signup. Failed calls (HTTP 4xx/5xx) are not settled.\n\n## How to call\n\n1. Call the endpoint without payment. You get HTTP 402 with a PAYMENT-REQUIRED header (base64 JSON: price, asset, payTo, network eip155:8453).\n2. Sign an EIP-3009 USDC authorization (the facilitator pays the gas, you need no ETH) and repeat the call with the PAYMENT-SIGNATURE header. Any x402 client does this automatically (@x402/fetch, @x402/axios, AgentKit, @x402/mcp).\n3. HTTP 200 returns the data; the PAYMENT-RESPONSE header carries the settlement transaction.\n\nMCP (Streamable HTTP): ${base}/mcp  (tools are free to list; calls are paid).\nDiscovery: ${base}/.well-known/x402  OpenAPI: ${base}/openapi.json  Agent card: ${base}/.well-known/agent-card.json\npayTo: ${PAY_TO}\n\n## Endpoints\n\n${eps}`);
  };
  for (const p of ["/agents.md", "/skill.md", "/.well-known/agents.md"]) app.get(p, agentsMd);
  app.get("/icon.svg", (c) => c.body('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0b1220"/><circle cx="32" cy="32" r="19" fill="none" stroke="#2ee6a6" stroke-width="5"/><text x="32" y="40" font-family="Arial,sans-serif" font-size="22" font-weight="700" text-anchor="middle" fill="#2ee6a6">402</text></svg>', 200, { "content-type": "image/svg+xml", "cache-control": "public, max-age=86400" }));
  app.get("/robots.txt", (c) => c.text(`User-agent: *\nAllow: /\n\nSitemap: ${base}/sitemap.xml\n# Machine-readable: ${base}/llms.txt ${base}/openapi.json ${base}/.well-known/x402\n`));
  app.get("/sitemap.xml", (c) => c.body(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${["/", "/openapi.json", "/llms.txt", "/agents.md", "/.well-known/agent-card.json", "/.well-known/x402"].map((p) => `<url><loc>${base}${p}</loc></url>`).join("")}</urlset>`, 200, { "content-type": "application/xml" }));
  // A2A-style agent card (directory bots probe these paths); free, describes the paid skills.
  const agentCard = (c) => c.json({ protocolVersion: "0.3.0", name: site.title, description: site.tagline, url: `${base}/mcp`, preferredTransport: "JSONRPC", version: "1.0.0",
    provider: { organization: "AriaErenStudio", url: "https://ariaeren.dev" }, documentationUrl: `${base}/llms.txt`,
    capabilities: { streaming: false, pushNotifications: false }, defaultInputModes: ["application/json", "text/plain"], defaultOutputModes: ["application/json"],
    payment: { protocol: "x402", version: 2, network: NETWORK, asset: "USDC", payTo: PAY_TO, facilitator: FACILITATOR_URL, discovery: `${base}/.well-known/x402`, openapi: `${base}/openapi.json` },
    skills: site.endpoints.map((e) => ({ id: e.path.replace(/^\/v1\//, "").replace(/\W+/g, "_"), name: e.path, description: `${e.description} (${e.price} per call, x402 USDC on Base)`, tags: ["x402", "paid-api"], examples: [`GET ${base}${e.path}?${new URLSearchParams(e.input || {}).toString()}`] })) });
  for (const p of ["/.well-known/agent-card.json", "/.well-known/agent.json", "/v1/agent-card.json", "/v1/agent.json"]) app.get(p, agentCard);
  app.get("/.well-known/mcp.json", (c) => c.json({ name: site.title, description: site.tagline, transport: "streamable-http", endpoint: `${base}/mcp`, payment: "x402 v2 (USDC on Base), per tool call" }));
  app.get("/health/upstreams", async (c) => {
    const checks = [
      ["frankfurter", "GET", "https://api.frankfurter.dev/v1/latest?base=USD&symbols=IDR"],
      ["defillama", "GET", "https://coins.llama.fi/prices/current/coingecko:ethereum"],
      ["dexscreener-boosts", "GET", "https://api.dexscreener.com/token-boosts/top/v1"],
      ["coingecko-trending", "GET", "https://api.coingecko.com/api/v3/search/trending"],
      ["geckoterminal", "GET", "https://api.geckoterminal.com/api/v2/networks/base/trending_pools"],
      ["base.org", "POST", "https://mainnet.base.org"],
      ["base.publicnode", "POST", "https://base.publicnode.com"],
      ["base.1rpc", "POST", "https://1rpc.io/base"],
      ["base.drpc", "POST", "https://base.drpc.org"],
      ["solana.official", "POST", "https://api.mainnet-beta.solana.com"],
      ["solana.publicnode", "POST", "https://solana-rpc.publicnode.com"],
      ["solana.publicnode2", "POST", "https://solana.publicnode.com"],
      ["solana.helium", "POST", "https://solana-rpc.web.helium.io"],
      ["solana.mainnet", "POST", "https://api.mainnet.solana.com"],
      ["solana.onfinality", "POST", "https://solana.api.onfinality.io/public"],
      ["dexscreener-boosts-latest", "GET", "https://api.dexscreener.com/token-boosts/latest/v1"],
      ["dexscreener-profiles", "GET", "https://api.dexscreener.com/token-profiles/latest/v1"],
      ["dexscreener-relay", "GET", "https://r.jina.ai/https://api.dexscreener.com/token-boosts/top/v1"],
      ["openalex", "GET", "https://api.openalex.org/works?search=rag&per-page=1&mailto=ariaerendev@gmail.com"],
      ["crossref", "GET", "https://api.crossref.org/works?query=rag&rows=1&mailto=ariaerendev@gmail.com"],
      ["arxiv", "GET", "https://export.arxiv.org/api/query?search_query=all:rag&max_results=1"],
      ["osv", "POST", "https://api.osv.dev/v1/query"],
      ["hn-algolia", "GET", "https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=1"],
      ["hnrss", "GET", "https://hnrss.org/frontpage"],
      ["lobsters", "GET", "https://lobste.rs/hottest.json"],
      ["devto", "GET", "https://dev.to/api/articles?per_page=1"],
      ["coindesk-rss", "GET", "https://www.coindesk.com/arc/outboundfeeds/rss/"],
      ["cointelegraph-rss", "GET", "https://cointelegraph.com/rss"],
      ["decrypt-rss", "GET", "https://decrypt.co/feed"],
      ["bitcoinmagazine-rss", "GET", "https://bitcoinmagazine.com/.rss/full/"],
      ["bitcoincom-rss", "GET", "https://news.bitcoin.com/feed/"],
      ["blockworks-rss", "GET", "https://blockworks.co/feed"],
      ["techcrunch-rss", "GET", "https://techcrunch.com/feed/"],
      ["theverge-atom", "GET", "https://www.theverge.com/rss/index.xml"],
      ["arstechnica-rss", "GET", "https://feeds.arstechnica.com/arstechnica/index"],
      ["arxiv-api-latest", "GET", "https://export.arxiv.org/api/query?search_query=cat:cs.AI&sortBy=submittedDate&max_results=1"],
      ["cloudflare-doh", "GET", "https://cloudflare-dns.com/dns-query?name=hnrss.org&type=A"],
    ];
    const out = {};
    await Promise.all(checks.map(async ([name, method, url]) => {
      const t0 = Date.now();
      try {
        const body = url.includes("osv.dev") ? { package: { name: "lodash", ecosystem: "npm" }, version: "4.17.20" } : { jsonrpc: "2.0", id: 1, method: url.includes("solana") ? "getSlot" : "eth_gasPrice", params: [] };
        const init = method === "POST"
          ? { method: "POST", headers: { "content-type": "application/json", "user-agent": UA }, body: JSON.stringify(body), signal: AbortSignal.timeout(5000) }
          : { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(5000) };
        const r = await fetch(url, init);
        out[name] = { ok: r.ok, status: r.status, ms: Date.now() - t0 };
        if (!r.ok || c.req.query("detail")) out[name].body = (await r.text()).slice(0, 120);
      } catch (e) { out[name] = { ok: false, error: String(e.message || e).slice(0, 80), ms: Date.now() - t0 }; }
    }));
    return c.json({ host: site.host, checks: out });
  });
  app.get("/health", (c) => c.json({ ok: true, host: site.host }));
  app.get("/", (c) => {
    const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
    const rows = site.endpoints.map((e) => `<tr><td><code>GET ${e.path}</code><br><small>${esc(Object.entries(e.input).map(([k, v]) => `${k}=${v}`).join("&"))}</small></td><td>${e.price}</td><td>${esc(e.description)}</td></tr>`).join("");
    return c.html(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(site.title)}</title><meta name="description" content="${esc(site.tagline)}"><link rel="alternate" type="application/json" href="/openapi.json"><script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "WebAPI", name: site.title, description: site.tagline, url: base, documentation: base + "/openapi.json", provider: { "@type": "Organization", name: "Aigentra", url: "https://api.aigentra.xyz" } })}</script><style>body{font-family:system-ui,sans-serif;max-width:900px;margin:40px auto;padding:0 16px;line-height:1.5;color:#111}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ddd;padding:8px;vertical-align:top}code,pre{background:#f4f4f4;padding:2px 4px;border-radius:4px}</style></head><body>
<h1>${esc(site.title)}</h1><p>${esc(site.intro)}</p>
<p>Pay per call with <b>x402</b>: USDC on <b>Base</b> (eip155:8453), no account or API key. payTo: <code>${PAY_TO}</code></p>
<table><tr><th>Endpoint</th><th>Price</th><th>What it does</th></tr>${rows}</table>
<h2>How to call</h2><p>An unpaid request returns <code>HTTP 402</code> with a <code>PAYMENT-REQUIRED</code> header. Any x402 client (<code>@x402/fetch</code>, <code>@x402/axios</code>, Coinbase AgentKit, x402 MCP tools) pays and retries automatically. Failed or not-found requests (HTTP 4xx/5xx) are not settled.</p>
<h2>MCP (Claude, Cursor, any MCP client)</h2><p>Remote MCP server (Streamable HTTP): <code>https://${site.host}/mcp</code>. Tools are listed for free; calling one without payment returns the x402 payment terms, an x402-capable MCP client (<code>@x402/mcp</code>) pays and retries.</p>
<p><a href="/.well-known/x402">/.well-known/x402</a> · <a href="/openapi.json">/openapi.json</a> · <a href="/llms.txt">/llms.txt</a></p>
<p style="font-size:14px">Sibling APIs: ${(site.siblings || []).map((h) => `<a href="https://${h}/">${h}</a>`).join(" · ")} · <a href="https://api.aigentra.xyz/stats">live stats</a></p>
<p style="color:#666;font-size:14px">${esc(site.footer || "Informational only. Not financial advice.")}</p></body></html>`);
  });
  return app;
}

/** Merge query params and (for POST) a JSON body into one args object. */
export async function args(c) {
  const q = Object.fromEntries(new URL(c.req.url).searchParams);
  if (c.req.method !== "POST") return q;
  let b = c.get?.("jsonBody");
  if (b === undefined) { try { b = await c.req.json(); } catch { const e = new Error("body must be JSON"); e.status = 400; throw e; } try { c.set("jsonBody", b); } catch {} }
  return { ...q, ...(b && typeof b === "object" ? b : {}) };
}
