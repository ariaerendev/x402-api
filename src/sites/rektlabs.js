import { dexscreener } from "../common.js";
import { summarizePairs } from "./zenzen.js";

const isAddr = (a) => /^0x[0-9a-fA-F]{40}$/.test(a) || /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a);

export function rektScore(pairs) {
  if (!pairs?.length) return { score: 100, label: "no market found", reasons: ["No DEX trading pairs found for this address."] };
  const top = [...pairs].sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0))[0];
  let s = 0; const r = [];
  const liq = top.liquidity?.usd || 0;
  if (liq < 5000) { s += 35; r.push(`Very thin liquidity ($${Math.round(liq)}).`); } else if (liq < 25000) { s += 20; r.push(`Thin liquidity ($${Math.round(liq)}).`); } else if (liq < 100000) { s += 8; r.push(`Modest liquidity ($${Math.round(liq)}).`); }
  const ageH = top.pairCreatedAt ? (Date.now() - top.pairCreatedAt) / 3.6e6 : null;
  if (ageH !== null) { if (ageH < 24) { s += 25; r.push(`Pair is only ${Math.round(ageH)}h old.`); } else if (ageH < 168) { s += 10; r.push(`Pair is under 7 days old.`); } }
  const fdv = top.fdv || 0; if (liq > 0 && fdv / liq > 100) { s += 15; r.push(`FDV is ${Math.round(fdv / liq)}x liquidity.`); }
  const b = top.txns?.h24?.buys || 0, se = top.txns?.h24?.sells || 0;
  if (b + se > 20 && se / Math.max(1, b) > 1.5) { s += 10; r.push(`Sells outnumber buys ${se}:${b} in 24h.`); }
  const ch = top.priceChange?.h24; if (typeof ch === "number" && ch < -50) { s += 15; r.push(`Price down ${ch}% in 24h.`); }
  if (liq > 0 && (top.volume?.h24 || 0) / liq > 30) { s += 5; r.push("Extreme volume relative to liquidity."); }
  if (!r.length) r.push("No heuristic red flags triggered. This is not proof of safety.");
  s = Math.min(100, s);
  return { score: s, label: s >= 70 ? "probably rekt" : s >= 40 ? "degen risk" : s >= 20 ? "caution" : "looks ok-ish", reasons: r, basedOn: { pair: top.pairAddress, chain: top.chainId, dex: top.dexId } };
}

export default {
  host: "api.rektlabs.fun",
  title: "REKTLABS x402 API",
  tagline: "Pay-per-call degen token checks for AI agents: heuristic rekt-risk score, DexScreener boosted tokens, newest token profiles. USDC on Base via x402.",
  intro: "Get roasted, get early: quick sanity checks for memecoin-style tokens, built only from public DexScreener data. Heuristics only, never advice.",
  guidance: "GET endpoints. /v1/rekt/score?address=<token> returns a 0-100 risk heuristic with reasons (EVM or Solana). /v1/trending/boosted lists top DexScreener-boosted tokens (paid promotion). /v1/new/profiles lists newest token profiles. Pay per call with x402 (USDC on Base).",
  verifyHash: "6449a8810b8098ab685d02329b1b75f76222515670f046ae14b2d7c6322e0b61",
  footer: "Heuristic score from public market data (DexScreener). Boosted lists are paid promotions. Not financial advice; most new tokens lose money.",
  endpoints: [
    {
      path: "/v1/rekt/score", price: "$0.005",
      description: "Heuristic rekt-risk score (0 safe-ish to 100 rekt) for a token address on any DexScreener chain, based on liquidity depth, pair age, FDV/liquidity, buy/sell imbalance, 24h drawdown and volume spikes. Returns label and human-readable reasons. Heuristic only, not a security audit.",
      input: { address: "So11111111111111111111111111111111111111112" },
      inputSchema: { properties: { address: { type: "string", description: "Token contract / mint address (EVM or Solana)" } }, required: ["address"] },
      output: { address: "So111...", score: 8, label: "looks ok-ish", reasons: ["No heuristic red flags triggered. This is not proof of safety."], basedOn: { pair: "0x..", chain: "solana", dex: "raydium" } },
      handler: async (c) => {
        const a = (c.req.query("address") || "").trim();
        if (!isAddr(a)) return c.json({ error: "address must be an EVM (0x..) or Solana address" }, 400);
        const { data: d } = await dexscreener(`/latest/dex/tokens/${a}`, { ttl: 15, env: c.env });
        const r = rektScore(d.pairs);
        const t = d.pairs?.[0]?.baseToken;
        return c.json({ address: a, token: t ? { symbol: t.symbol, name: t.name } : null, ...r, disclaimer: "Heuristic only. Not financial advice or a security audit.", source: "DexScreener" });
      },
    },
    {
      path: "/v1/trending/boosted", price: "$0.003",
      description: "Top tokens currently carrying the most DexScreener 'boosts' (paid promotion), up to 30, with chain, token address, boost amount, description and links. Promotion is not an endorsement; combine with a risk check.",
      input: {},
      inputSchema: { properties: {}, required: [] },
      output: { asOf: "2026-11-27T00:00:00.000Z", count: 30, tokens: [{ chain: "solana", address: "...", totalBoost: 500, description: "...", url: "https://dexscreener.com/..." }] },
      handler: async (c) => {
        // Real DexScreener boosts only: top/v1 (most active boosts), then latest/v1 aggregated per token. Never substitutes another "trending" list.
        let tokens = [], endpoint = "token-boosts/top/v1", via, fetchedAt, errs = [];
        try {
          const r = await dexscreener("/token-boosts/top/v1", { ttl: 30, env: c.env }); via = r.via; fetchedAt = r.fetchedAt;
          tokens = (Array.isArray(r.data) ? r.data : []).map((t) => ({ chain: t.chainId, address: t.tokenAddress, totalBoost: t.totalAmount ?? t.amount ?? null, description: t.description || null, url: t.url, links: (t.links || []).map((l) => l.url).filter(Boolean) }));
        } catch (e) { errs.push(`top: ${e.message}`); }
        if (!tokens.length) {
          try {
            const r = await dexscreener("/token-boosts/latest/v1", { ttl: 30, env: c.env }); via = r.via; fetchedAt = r.fetchedAt; endpoint = "token-boosts/latest/v1";
            const by = new Map();
            for (const t of Array.isArray(r.data) ? r.data : []) { const k = `${t.chainId}:${t.tokenAddress}`; const cur = by.get(k); const amt = t.totalAmount ?? t.amount ?? 0; if (!cur || amt > cur.totalBoost) by.set(k, { chain: t.chainId, address: t.tokenAddress, totalBoost: amt, description: t.description || null, url: t.url, links: (t.links || []).map((l) => l.url).filter(Boolean) }); }
            tokens = [...by.values()].sort((a, b) => (b.totalBoost || 0) - (a.totalBoost || 0));
          } catch (e) { errs.push(`latest: ${e.message}`); }
        }
        if (!tokens.length) { const e = new Error(errs.length ? `DexScreener boosts unavailable, try again shortly (${errs.join("; ")}). Not charged.` : "DexScreener returned no boosted tokens"); e.status = 503; throw e; }
        tokens = tokens.slice(0, 30);
        return c.json({ asOf: fetchedAt || new Date().toISOString(), count: tokens.length, tokens, note: "Boosts are paid promotion on DexScreener, not an endorsement.", source: `DexScreener ${endpoint}`, via });
      },
    },
    {
      path: "/v1/new/profiles", price: "$0.003",
      description: "Newest token profiles published on DexScreener (up to 30): chain, token address, description and social links. Useful for early discovery; most new tokens are extremely risky.",
      input: {},
      inputSchema: { properties: { chain: { type: "string", description: "Optional chain filter such as solana, base, ethereum, bsc" } }, required: [] },
      output: { asOf: "2026-11-27T00:00:00.000Z", count: 30, profiles: [{ chain: "base", address: "0x...", description: "...", url: "https://dexscreener.com/..." }] },
      handler: async (c) => {
        const chain = (c.req.query("chain") || "").toLowerCase();
        if (chain && !/^[a-z0-9-]{2,20}$/.test(chain)) return c.json({ error: "bad chain" }, 400);
        const { data: d, fetchedAt } = await dexscreener("/token-profiles/latest/v1", { ttl: 30, env: c.env });
        const profiles = (Array.isArray(d) ? d : []).filter((t) => !chain || t.chainId === chain).slice(0, 30).map((t) => ({ chain: t.chainId, address: t.tokenAddress, description: t.description || null, url: t.url, links: (t.links || []).map((l) => l.url).filter(Boolean) }));
        return c.json({ asOf: fetchedAt || new Date().toISOString(), count: profiles.length, profiles, source: "DexScreener" });
      },
    },
    {
      path: "/v1/rekt/search", price: "$0.005",
      description: "Find tokens by name or ticker across chains (DexScreener search) and get a heuristic rekt-risk score for each of the top matches by liquidity. Returns up to 5 tokens with chain, address, price, liquidity, 24h volume and score with reasons. Heuristic only, not advice.",
      input: { q: "pepe" },
      inputSchema: { properties: { q: { type: "string", description: "Token name or ticker" } }, required: ["q"] },
      output: { query: "pepe", count: 1, tokens: [{ chain: "ethereum", address: "0x...", symbol: "PEPE", priceUsd: 0.00001, liquidityUsd: 9000000, volume24hUsd: 5000000, rekt: { score: 5, label: "looks ok-ish", reasons: ["No heuristic red flags triggered. This is not proof of safety."] } }] },
      handler: async (c) => {
        const q = (c.req.query("q") || "").trim(); if (!q || q.length > 60) return c.json({ error: "q required (max 60 chars)" }, 400);
        const { data: d } = await dexscreener(`/latest/dex/search?q=${encodeURIComponent(q)}`, { ttl: 30, env: c.env });
        const byToken = new Map();
        for (const p of d.pairs || []) { const k = `${p.chainId}:${p.baseToken?.address}`; if (!byToken.has(k) || (byToken.get(k).liquidity?.usd || 0) < (p.liquidity?.usd || 0)) byToken.set(k, p); }
        const top = [...byToken.values()].sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0)).slice(0, 5);
        if (!top.length) { const e = new Error("no tokens found"); e.status = 404; throw e; }
        return c.json({ query: q, count: top.length, tokens: top.map((p) => ({ chain: p.chainId, address: p.baseToken?.address, symbol: p.baseToken?.symbol, name: p.baseToken?.name, priceUsd: p.priceUsd ? Number(p.priceUsd) : null, liquidityUsd: p.liquidity?.usd ?? null, volume24hUsd: p.volume?.h24 ?? null, rekt: (({ score, label, reasons }) => ({ score, label, reasons }))(rektScore([p])) })), disclaimer: "Heuristic only. Not financial advice or a security audit.", source: "DexScreener" });
      },
    },
  ],
};