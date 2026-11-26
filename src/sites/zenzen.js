import { getJson, rpc } from "../common.js";

const BASE_RPCS = ["https://base.publicnode.com", "https://1rpc.io/base", "https://mainnet.base.org"];
const SOL_RPCS = ["https://solana-rpc.publicnode.com", "https://api.mainnet-beta.solana.com"];
const USDC_BASE = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const USDC_SOL = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const num = (h) => Number(BigInt(h));
const isEvm = (a) => /^0x[0-9a-fA-F]{40}$/.test(a);
const isSol = (a) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a);

export function summarizePairs(pairs, limit = 5) {
  return pairs.sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0)).slice(0, limit).map((p) => ({
    chain: p.chainId, dex: p.dexId, pairAddress: p.pairAddress, base: { address: p.baseToken?.address, symbol: p.baseToken?.symbol, name: p.baseToken?.name }, quote: p.quoteToken?.symbol,
    priceUsd: p.priceUsd ? Number(p.priceUsd) : null, liquidityUsd: p.liquidity?.usd ?? null, volume24hUsd: p.volume?.h24 ?? null,
    change: { m5: p.priceChange?.m5 ?? null, h1: p.priceChange?.h1 ?? null, h6: p.priceChange?.h6 ?? null, h24: p.priceChange?.h24 ?? null },
    txns24h: p.txns?.h24 ?? null, fdv: p.fdv ?? null, marketCap: p.marketCap ?? null, createdAt: p.pairCreatedAt ? new Date(p.pairCreatedAt).toISOString() : null, url: p.url,
  }));
}

export default {
  host: "api.zenzen.fun",
  title: "Zenzen Onchain Reader x402 API",
  tagline: "Pay-per-call read-only onchain utilities for AI agents: DEX token snapshot across chains, Base and Solana wallet balances, Base gas. USDC on Base via x402.",
  intro: "Read-only crypto data for agents and bots, from free public sources (DexScreener, public Base and Solana RPC). No keys, no custody, nothing is ever signed.",
  guidance: "GET endpoints. /v1/token/dex?address=<token> gives top DEX pairs with price, liquidity, volume (any chain). /v1/base/balance?address=0x.. gives ETH and USDC on Base. /v1/solana/balance?address=.. gives SOL and USDC. /v1/base/gas gives gas price and base fee. Pay per call with x402 (USDC on Base).",
  verifyHash: "69e301921e8af4715c850168c93acb86d77bd8bff6d90328748db1c369ac6d07",
  footer: "Data from DexScreener and public RPC nodes; can be delayed or wrong. Informational only, not financial advice.",
  endpoints: [
    {
      path: "/v1/token/dex", price: "$0.005",
      description: "Market snapshot for any token address on any chain DexScreener covers (EVM or Solana): top 5 DEX pairs by liquidity with USD price, liquidity, 24h volume, price change (5m/1h/6h/24h), 24h transactions, FDV, market cap and pair age.",
      input: { address: "So11111111111111111111111111111111111111112" },
      inputSchema: { properties: { address: { type: "string", description: "Token contract / mint address" } }, required: ["address"] },
      output: { address: "So111...", pairCount: 120, pairs: [{ chain: "solana", dex: "raydium", priceUsd: 140.1, liquidityUsd: 5000000, volume24hUsd: 9000000, change: { h24: 2.1 } }] },
      handler: async (c) => {
        const a = (c.req.query("address") || "").trim();
        if (!isEvm(a) && !isSol(a)) return c.json({ error: "address must be an EVM (0x..) or Solana address" }, 400);
        const d = await getJson(`https://api.dexscreener.com/latest/dex/tokens/${a}`, { ttl: 15 });
        if (!d.pairs?.length) { const e = new Error("no trading pairs found"); e.status = 404; throw e; }
        return c.json({ address: a, pairCount: d.pairs.length, pairs: summarizePairs(d.pairs), source: "DexScreener" });
      },
    },
    {
      path: "/v1/base/balance", price: "$0.002",
      description: "ETH and USDC balances of an address on Base mainnet, read from a public RPC node. Returns raw and human units plus the latest block number.",
      input: { address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" },
      inputSchema: { properties: { address: { type: "string", description: "EVM address (0x + 40 hex)" } }, required: ["address"] },
      output: { address: "0x8335...", block: 25000000, eth: 0.0123, usdc: 150.25, ethWei: "12300000000000000", usdcRaw: "150250000" },
      handler: async (c) => {
        const a = (c.req.query("address") || "").trim();
        if (!isEvm(a)) return c.json({ error: "address must be 0x + 40 hex chars" }, 400);
        const data = "0x70a08231" + a.slice(2).toLowerCase().padStart(64, "0");
        // Sequential on purpose: public RPCs often 429 if the Worker opens several connections at once.
        const eth = await rpc(BASE_RPCS, "eth_getBalance", [a, "latest"]);
        const usdc = await rpc(BASE_RPCS, "eth_call", [{ to: USDC_BASE, data }, "latest"]);
        const blk = await rpc(BASE_RPCS, "eth_blockNumber");
        return c.json({ address: a, block: num(blk), eth: Number(BigInt(eth)) / 1e18, usdc: Number(BigInt(usdc)) / 1e6, ethWei: BigInt(eth).toString(), usdcRaw: BigInt(usdc).toString(), network: "base" });
      },
    },
    {
      path: "/v1/solana/balance", price: "$0.002",
      description: "SOL and USDC balances of a Solana wallet address, read from public Solana RPC nodes. Returns lamports, SOL, and total USDC across the wallet's token accounts.",
      input: { address: "Vote111111111111111111111111111111111111111" },
      inputSchema: { properties: { address: { type: "string", description: "Solana base58 address" } }, required: ["address"] },
      output: { address: "Vote1111...", sol: 1.5, lamports: 1500000000, usdc: 25.5, slot: 400000000 },
      handler: async (c) => {
        const a = (c.req.query("address") || "").trim();
        if (!isSol(a)) return c.json({ error: "invalid Solana address" }, 400);
        let lastErr;
        for (const url of SOL_RPCS) {
          try {
            const bal = await rpc(url, "getBalance", [a]);
            const tok = await rpc(url, "getTokenAccountsByOwner", [a, { mint: USDC_SOL }, { encoding: "jsonParsed" }]);
            const usdc = (tok.value || []).reduce((s, t) => s + (t.account.data.parsed.info.tokenAmount.uiAmount || 0), 0);
            return c.json({ address: a, lamports: bal.value, sol: bal.value / 1e9, usdc, slot: bal.context.slot, network: "solana-mainnet" });
          } catch (e) { lastErr = e; }
        }
        throw lastErr;
      },
    },
    {
      path: "/v1/base/gas", price: "$0.001",
      description: "Current gas conditions on Base mainnet: gas price and EIP-1559 base fee in gwei, plus latest block number and timestamp (raw gwei, no USD conversion).",
      input: {},
      inputSchema: { properties: {}, required: [] },
      output: { block: 25000000, timestamp: "2026-11-27T00:00:00.000Z", gasPriceGwei: 0.006, baseFeeGwei: 0.005 },
      handler: async (c) => {
        const blk = await rpc(BASE_RPCS, "eth_getBlockByNumber", ["latest", false]);
        let gp = blk.baseFeePerGas;
        try { gp = await rpc(BASE_RPCS, "eth_gasPrice"); } catch { /* base fee is enough */ }
        if (!gp) throw new Error("upstream 429");
        return c.json({ block: num(blk.number), timestamp: new Date(num(blk.timestamp) * 1000).toISOString(), gasPriceGwei: num(gp) / 1e9, baseFeeGwei: blk.baseFeePerGas ? num(blk.baseFeePerGas) / 1e9 : null, network: "base" });
      },
    },
  ],
};
