// Runs /v1/ai/summarize locally with env.AI shimmed to the Workers AI REST API (needs CLOUDFLARE_API_TOKEN with Workers AI read).
globalThis.__NOPAY = 1;
const ACC = process.env.CF_ACCOUNT_ID || "dcf794e16f1a623c8b907acf3bd7448e";
const AI = { run: async (model, input) => { const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${ACC}/ai/run/${model}`, { method: "POST", headers: { authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`, "content-type": "application/json" }, body: JSON.stringify(input) }); const j = await r.json(); if (!j.success) throw new Error(JSON.stringify(j.errors)); return j.result; } };
const { defs } = await import("../src/index.js");
const { makeSite } = await import("../src/common.js");
const d = defs.find((x) => x.host === "api.aigentra.xyz"); const app = makeSite(d);
const e = d.endpoints.find((x) => x.path === "/v1/ai/summarize");
for (const qs of [new URLSearchParams(e.input).toString(), "", "text=" + encodeURIComponent("Paste the article text here (at least a few sentences)."), "style=bullets&sentences=3"]) {
  const r = await app.request(`https://api.aigentra.xyz/v1/ai/summarize?${qs}`, {}, { AI });
  console.log(r.status, qs.slice(0, 40) || "(empty)", "\n ", (await r.text()).slice(0, 700));
}
