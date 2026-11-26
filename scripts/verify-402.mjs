// Verifies every endpoint of every host returns a correct x402 402 challenge (GET and HEAD).
globalThis.__NOPAY = 1;
const { defs } = await import("../src/index.js");
const WANT = "0x3a47581264273B29C14Bb67f76fA34EEF743149B".toLowerCase();
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913".toLowerCase();
let bad = 0;
for (const d of defs) for (const e of d.endpoints) {
  for (const method of ["GET", "HEAD", ...(e.post ? ["POST"] : [])]) {
    const qs = method === "POST" ? "" : new URLSearchParams(e.input).toString();
    const init = method === "POST" ? { method, headers: { "content-type": "application/json" }, body: JSON.stringify(e.post.input) } : { method };
    let r; try { r = await fetch(`https://${d.host}${e.path}?${qs}`, init); } catch (x) { console.log("FAIL", d.host, e.path, String(x)); bad++; continue; }
    const h = r.headers.get("payment-required");
    let a = null; try { a = JSON.parse(atob(h)).accepts[0]; } catch {}
    const amt = Math.round(Number(e.price.slice(1)) * 1e6);
    const ok = r.status === 402 && a && a.payTo.toLowerCase() === WANT && a.network === "eip155:8453" && a.asset.toLowerCase() === USDC && a.scheme === "exact" && Number(a.amount) === amt;
    if (!ok) bad++;
    console.log(ok ? "OK  " : "FAIL", method, r.status, d.host + e.path, a ? `${a.amount} ${a.payTo}` : "");
  }
}
console.log(bad ? `${bad} FAILURES` : "ALL OK");
