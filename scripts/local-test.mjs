// Runs every endpoint handler locally with payment bypassed (live upstreams) to check responses.
globalThis.__NOPAY = 1;
const { defs } = await import("../src/index.js");
const { makeSite } = await import("../src/common.js");
for (const d of defs) {
  const app = makeSite(d);
  for (const e of d.endpoints) {
    const qs = new URLSearchParams(e.input).toString();
    const r = await app.request(`https://${d.host}${e.path}?${qs}`);
    const t = await r.text();
    console.log(`${r.status} ${d.host}${e.path}  ${t.slice(0, 220).replace(/\n/g, " ")}`);
  }
}
