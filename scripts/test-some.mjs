globalThis.__NOPAY = 1;
const { defs } = await import("/workspace/x402-api/src/index.js");
const { makeSite } = await import("/workspace/x402-api/src/common.js");
const want = process.argv.slice(2);
for (const d of defs) {
  const app = makeSite(d);
  for (const e of d.endpoints) {
    if (want.length && !want.includes(e.path)) continue;
    const qs = new URLSearchParams(e.input).toString();
    const t0=Date.now();
    const r = await app.request(`https://${d.host}${e.path}?${qs}`);
    const t = await r.text();
    console.log(`${r.status} ${Date.now()-t0}ms ${d.host}${e.path}\n  ${t.slice(0, 1500)}`);
  }
}
