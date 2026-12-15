// Simulates the Worker's upstream failures (OpenAlex budget 429, DexScreener 1015, blocked Solana RPCs) to exercise the fallback paths locally.
const realFetch = globalThis.fetch;
const block = [/api\.openalex\.org/, /^https:\/\/api\.dexscreener\.com/, /solana\.publicnode\.com/, /api\.mainnet-beta\.solana\.com/];
globalThis.fetch = (u, init) => { const s = String(u?.url || u); if (block.some((r) => r.test(s))) return Promise.resolve(new Response("error code: 1015", { status: 429 })); return realFetch(u, init); };
globalThis.__NOPAY = 1;
const { defs } = await import("../src/index.js");
const { makeSite } = await import("../src/common.js");
for (const d of defs) {
  const app = makeSite(d);
  for (const e of d.endpoints) {
    if (!["/v1/research/papers", "/v1/solana/balance", "/v1/trending/boosted", "/v1/new/profiles"].includes(e.path)) continue;
    const r = await app.request(`https://${d.host}${e.path}?${new URLSearchParams(e.input)}`);
    const t = await r.text();
    console.log(`${r.status} ${d.host}${e.path}\n  ${t.slice(0, 500)}\n  ...${t.slice(-200)}`);
  }
}
