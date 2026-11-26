// Lightweight analytics in Cloudflare D1 (free plan: 100k writes/day). Tables: stats(day,host,path,kind,ua,n), payments(...)
export function uaClass(req) {
  if (req.method === "HEAD") return "head-probe";
  const ua = (req.headers.get("user-agent") || "").toLowerCase();
  if (!ua) return "none";
  if (/x402|agentkit|payai|coinbase|@x402/.test(ua)) return "x402-client";
  if (/bot|crawl|spider|scan|dash|index|probe|monitor|uptime|402|agent402/.test(ua)) return "directory-bot";
  if (/mozilla|safari|chrome|firefox/.test(ua)) return "browser";
  if (/curl|python|node|axios|go-http|undici|okhttp|java|ruby|deno|bun|fetch/.test(ua)) return "script";
  return "other";
}

async function bump(env, row) {
  await env.DB.prepare("INSERT INTO stats (day,host,path,kind,ua,n) VALUES (?1,?2,?3,?4,?5,1) ON CONFLICT(day,host,path,kind,ua) DO UPDATE SET n=n+1")
    .bind(new Date().toISOString().slice(0, 10), row.host, row.path, row.kind, row.ua).run();
}

export function classify(req, res) {
  const hasPay = req.headers.has("payment-signature") || req.headers.has("x-payment");
  if (res.status === 402) return hasPay ? "pay_rejected" : "challenge";
  if (res.status >= 400) return "error";
  if (res.headers.get("payment-response") || res.headers.get("x-payment-response")) return "paid";
  return "ok_unpaid"; // free pages
}

export async function track(env, { host, path, kind, ua, price, res, channel = "http", req }) {
  if (!env?.DB) return;
  try {
    await bump(env, { host, path, kind, ua });
    if (kind === "pay_rejected" && req) {
      let reason = null, payer = null, value = null, net = null;
      try { const b = await res.clone().json(); reason = String(b.error || b.invalidReason || "").slice(0, 200) || null; } catch {}
      try { const h = req.headers.get("payment-signature") || req.headers.get("x-payment"); const j = JSON.parse(atob(h)); const au = j.payload?.authorization || {}; payer = au.from || null; value = au.value || null; net = j.accepted?.network || j.network || null; } catch {}
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS rejections (ts TEXT, host TEXT, path TEXT, reason TEXT, payer TEXT, value TEXT, network TEXT, ua TEXT)").run();
      await env.DB.prepare("INSERT INTO rejections VALUES (?1,?2,?3,?4,?5,?6,?7,?8)").bind(new Date().toISOString(), host, path, reason, payer, value, net, (req.headers.get("user-agent") || "").slice(0, 120)).run();
    }
    if (kind === "paid") {
      let payer = null, tx = null;
      try { const j = JSON.parse(atob(res.headers.get("payment-response") || res.headers.get("x-payment-response"))); payer = j.payer || null; tx = j.transaction || null; } catch {}
      await env.DB.prepare("INSERT INTO payments (ts,host,path,amount_usd,payer,tx,channel) VALUES (?1,?2,?3,?4,?5,?6,?7)")
        .bind(new Date().toISOString(), host, path, price ? Number(String(price).replace("$", "")) : null, payer, tx, channel).run();
    }
  } catch (e) { /* analytics must never break the API */ }
}

export async function statsResponse(env, req) {
  if (!env?.DB) return new Response(JSON.stringify({ error: "stats unavailable" }), { status: 503, headers: { "content-type": "application/json" } });
  const url = new URL(req.url);
  const days = Math.min(Math.max(parseInt(url.searchParams.get("days") || "7", 10) || 7, 1), 90);
  const since = new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10);
  const [byEp, byDay, pay, payers, recent] = await Promise.all([
    env.DB.prepare("SELECT host,path,kind,SUM(n) n FROM stats WHERE day>=?1 AND path LIKE '/v1/%' OR (day>=?1 AND path LIKE '/mcp%') GROUP BY host,path,kind").bind(since).all(),
    env.DB.prepare("SELECT day,kind,SUM(n) n FROM stats WHERE day>=?1 GROUP BY day,kind ORDER BY day").bind(since).all(),
    env.DB.prepare("SELECT COUNT(*) n, ROUND(COALESCE(SUM(amount_usd),0),4) usd FROM payments WHERE ts>=?1").bind(since).first(),
    env.DB.prepare("SELECT COUNT(DISTINCT payer) n FROM payments WHERE ts>=?1").bind(since).first(),
    env.DB.prepare("SELECT ts,host,path,amount_usd,payer,tx,channel FROM payments ORDER BY ts DESC LIMIT 20").all(),
  ]);
  const eps = {};
  for (const r of byEp.results) { const k = r.host + r.path; (eps[k] ||= { host: r.host, path: r.path, challenge: 0, paid: 0, pay_rejected: 0, error: 0 })[r.kind] = r.n; }
  const endpoints = Object.values(eps).map((e) => ({ ...e, conversion: e.challenge ? +(e.paid / e.challenge).toFixed(4) : null })).sort((a, b) => b.paid - a.paid || b.challenge - a.challenge);
  const kinds = (url.searchParams.get("ua") === "1") ? (await env.DB.prepare("SELECT ua,kind,SUM(n) n FROM stats WHERE day>=?1 AND (path LIKE '/v1/%' OR path LIKE '/mcp%') GROUP BY ua,kind").bind(since).all()).results : undefined;
  const body = { windowDays: days, since, totals: { paidCalls: pay.n, paidUsd: pay.usd, uniquePayers: payers.n }, endpoints, daily: byDay.results, recentPayments: recent.results, ...(kinds ? { byClient: kinds } : {}),
    notes: "challenge = unpaid request that got HTTP 402 (includes directory probes: see ?ua=1); paid = settled payment; conversion = paid/challenge." };
  if ((req.headers.get("accept") || "").includes("text/html") && url.searchParams.get("format") !== "json") {
    const rows = endpoints.map((e) => `<tr><td>${e.host}${e.path}</td><td>${e.challenge}</td><td>${e.paid}</td><td>${e.pay_rejected}</td><td>${e.error}</td></tr>`).join("");
    return new Response(`<!doctype html><meta charset=utf-8><title>x402 stats</title><style>body{font-family:system-ui;max-width:960px;margin:30px auto;padding:0 12px}td,th{border:1px solid #ddd;padding:6px}table{border-collapse:collapse}</style><h1>x402 stats (last ${days}d)</h1><p>Paid calls: <b>${pay.n}</b> · revenue: <b>$${pay.usd}</b> · unique payers: <b>${payers.n}</b></p><table><tr><th>endpoint</th><th>402 challenges</th><th>paid</th><th>rejected</th><th>errors</th></tr>${rows}</table><p><a href="?format=json&days=${days}&ua=1">JSON</a></p>`, { headers: { "content-type": "text/html; charset=utf-8" } });
  }
  return new Response(JSON.stringify(body, null, 2), { headers: { "content-type": "application/json", "access-control-allow-origin": "*" } });
}
