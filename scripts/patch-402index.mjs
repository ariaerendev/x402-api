// Enrich our 402index.io listings (description, category, price, asset, network) via PATCH with domain-claim tokens.
// usage: node scripts/patch-402index.mjs [--apply]
import fs from "node:fs";
globalThis.__NOPAY = 1;
const { defs } = await import("../src/index.js");
const APPLY = process.argv.includes("--apply");
const raw = fs.readFileSync(new URL("../.directory-claims.txt", import.meta.url), "utf8");
const tok = {};
for (const m of raw.matchAll(/(api\.[a-z0-9.]+) token=([0-9a-f]+)/g)) tok[m[1]] = m[2];
const a = raw.match(/verification_token=([0-9a-f]+)/); if (a) tok["api.aigentra.xyz"] = a[1];
const CAT = { "/v1/embeddings": "ai/inference", "/v1/images/generations": "media/images", "/v1/chat/completions": "ai/llm", "/v1/chat/large": "ai/llm",
  "/v1/ai/summarize": "ai/text", "/v1/ai/translate": "ai/text", "/v1/ai/answer": "ai/text", "/v1/crypto/price": "crypto/prices", "/v1/news/hn": "real-time-data/news",
  "/v1/research/papers": "research/papers", "/v1/fx/idr": "finance/macro", "/v1/web/read": "web-scraping/content-extraction", "/v1/wiki/summary": "tools/search",
  "/v1/qr": "media/qrcode", "/v1/deps/advisories": "developer-tools/package-intelligence", "/v1/text/pii-redact": "tools/security", "/v1/text/injection-check": "tools/security",
  "/v1/food/barcode": "data/public-data", "/v1/id/prayer-times": "utility/time", "/v1/id/holidays": "utilities/calendar",
  "/v1/base/balance": "crypto/balances", "/v1/solana/balance": "crypto/balances", "/v1/base/gas": "blockchain/gas", "/v1/token/dex": "crypto/market-data",
  "/v1/rekt/score": "crypto-security", "/v1/trending/boosted": "crypto/market-data", "/v1/new/profiles": "crypto/market-data", "/v1/rekt/search": "crypto/market-data", "/v1/web/feeds": "real-time-data/news", "/v1/news/dev": "real-time-data/news", "/v1/news/crypto": "real-time-data/news", "/v1/news/tech": "real-time-data/news", "/v1/news/arxiv": "research/papers", "/v1/domain/intel": "tools/security", "/v1/url/inspect": "tools/security", "/v1/pkg/info": "developer-tools/package-intelligence", "/v1/base/tx": "crypto/transactions", "/v1/base/token": "crypto/market-data" };
let ok = 0, bad = 0;
for (const d of defs) {
  const r = await (await fetch("https://402index.io/api/v1/services?limit=100&q=" + d.host.split(".")[1])).json();
  const mine = r.services.filter((s) => s.url.startsWith("https://" + d.host + "/"));
  for (const s of mine) {
    const path = new URL(s.url).pathname;
    const e = d.endpoints.find((x) => x.path === path);
    if (!e) { console.log("SKIP no def", s.url); continue; }
    const body = { domain: d.host, verification_token: tok[d.host], description: e.description.slice(0, 480), category: CAT[path] || "developer-tools/utilities",
      price_usd: Number(e.price.slice(1)), payment_asset: "USDC", payment_network: "Base", http_method: "GET" };
    if (!body.verification_token) { console.log("NO TOKEN", d.host); bad++; continue; }
    if (!APPLY) { console.log("DRY", s.url, body.category, body.price_usd, body.description.slice(0, 60)); continue; }
    const res = await fetch("https://402index.io/api/v1/services/" + s.id, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const t = await res.text();
    if (res.ok) ok++; else bad++;
    console.log(res.status, s.url, res.ok ? "" : t.slice(0, 200));
    await new Promise((z) => setTimeout(z, 400));
  }
}
console.log("ok", ok, "bad", bad);
