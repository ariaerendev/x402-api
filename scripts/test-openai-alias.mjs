const w = (await import("../src/index.js")).default;
const ctx = { waitUntil() {} };
for (const [m, u] of [["GET","https://api.aigentra.xyz/v1/models"],["GET","https://api.aigentra.xyz/v1/openai/chat/completions?prompt=hi"],["POST","https://api.aigentra.xyz/chat/completions"],["GET","https://api.ariaeren.dev/v1/models"],["GET","https://api.aigentra.xyz/v1/chat/completions?prompt=hi"]]) {
  const r = await w.fetch(new Request(u, { method: m, headers: {"content-type":"application/json"}, body: m==="POST" ? JSON.stringify({messages:[{role:"user",content:"hi"}]}) : undefined }), {}, ctx);
  const pr = r.headers.get("payment-required"); let res = "";
  try { res = JSON.parse(atob(pr)).resource?.url || ""; } catch {}
  console.log(r.status, m, u, res, (await r.text()).slice(0, 100).replace(/\n/g, " "));
}