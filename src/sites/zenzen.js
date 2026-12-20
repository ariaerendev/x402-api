import { getJson, rpc, dexscreener } from "../common.js";

const BASE_RPCS = ["https://base.publicnode.com", "https://base.drpc.org", "https://1rpc.io/base", "https://mainnet.base.org"];
// api.mainnet-beta.solana.com returns 403 "provider is blocked" to Cloudflare Workers, so it is last; order = what answered from the Worker in testing.
const SOL_RPCS = ["https://solana.publicnode.com", "https://solana-rpc.web.helium.io", "https://solana-rpc.publicnode.com", "https://api.mainnet-beta.solana.com"];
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
        const { data: d } = await dexscreener(`/latest/dex/tokens/${a}`, { ttl: 15, env: c.env });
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
      input: { address: "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM" },
      inputSchema: { properties: { address: { type: "string", description: "Solana base58 address" } }, required: ["address"] },
      output: { address: "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM", lamports: 9000003432430313, sol: 9000003.432430313, usdc: 1250000.5, usdcAccounts: 1, slot: 481624632, network: "solana-mainnet", rpc: "solana.publicnode.com" },
      handler: async (c) => {
        const a = (c.req.query("address") || "").trim();
        if (!isSol(a)) return c.json({ error: "invalid Solana address" }, 400);
        const errs = [];
        for (const url of SOL_RPCS) {
          try {
            const bal = await rpc(url, "getBalance", [a, { commitment: "confirmed" }], 5000);
            const tok = await rpc(url, "getTokenAccountsByOwner", [a, { mint: USDC_SOL }, { encoding: "jsonParsed", commitment: "confirmed" }], 5000);
            if (typeof bal?.value !== "number") throw new Error("bad getBalance result");
            const usdc = (tok.value || []).reduce((s, t) => s + (Number(t.account?.data?.parsed?.info?.tokenAmount?.uiAmountString) || 0), 0);
            return c.json({ address: a, lamports: bal.value, sol: bal.value / 1e9, usdc, usdcAccounts: (tok.value || []).length, slot: bal.context.slot, network: "solana-mainnet", rpc: new URL(url).hostname });
          } catch (e) { errs.push(`${new URL(url).hostname}: ${String(e.message || e).slice(0, 40)}`); }
        }
        const e = new Error(`all Solana RPCs failed (${errs.join("; ")})`); e.status = 503; throw e;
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
    {
      path: "/v1/base/tx", price: "$0.002",
      description: "Inspect and decode a Base mainnet transaction hash including status, gas fee, block timestamp, and decoded ERC-20 and USDC Transfer events",
      input: { hash: "0x643bb81140f88f6f89421bdff22dec9bf06908930424b22fc7b2f7c06c0c6695" },
      inputSchema: { properties: { hash: { type: "string", description: "Base mainnet transaction hash (0x + 64 hex chars)" } }, required: ["hash"] },
      output: { hash: "0x643bb81140f88f6f89421bdff22dec9bf06908930424b22fc7b2f7c06c0c6695", network: "base", status: "success", blockNumber: 39000000, timestamp: "2026-12-18T06:37:13.000Z", from: "0x...", to: "0x...", valueEth: 0, gasUsed: 65000, effectiveGasPriceGwei: 0.005, feeEth: 0.000000325, erc20Transfers: [{ token: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", symbol: "USDC", from: "0x...", to: "0x...", amountRaw: "2000", usdcAmount: 0.002 }], logCount: 2 },
      handler: async (c) => {
        const hash = (c.req.query("hash") || "").trim();
        if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) return c.json({ error: "hash must be a 0x-prefixed 64-hex-char Base transaction hash" }, 400);
        const [tx, receipt] = await Promise.all([
          rpc(BASE_RPCS, "eth_getTransactionByHash", [hash]),
          rpc(BASE_RPCS, "eth_getTransactionReceipt", [hash]).catch(() => null),
        ]);
        if (!tx) { const e = new Error("transaction not found on Base mainnet"); e.status = 404; throw e; }
        let timestamp = null;
        if (receipt?.blockNumber) {
          const blk = await rpc(BASE_RPCS, "eth_getBlockByNumber", [receipt.blockNumber, false]).catch(() => null);
          if (blk?.timestamp) timestamp = new Date(num(blk.timestamp) * 1000).toISOString();
        }
        const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
        const erc20Transfers = (receipt?.logs || [])
          .filter((l) => l.topics?.[0]?.toLowerCase() === TRANSFER_TOPIC && l.topics.length >= 3)
          .slice(0, 25)
          .map((l) => {
            const raw = BigInt(l.data && l.data !== "0x" ? l.data : "0x0");
            const isUsdc = l.address?.toLowerCase() === USDC_BASE.toLowerCase();
            return {
              token: l.address,
              ...(isUsdc ? { symbol: "USDC" } : {}),
              from: "0x" + l.topics[1].slice(26),
              to: "0x" + l.topics[2].slice(26),
              amountRaw: raw.toString(),
              ...(isUsdc ? { usdcAmount: Number(raw) / 1e6 } : {}),
            };
          });
        const gasUsed = receipt?.gasUsed ? num(receipt.gasUsed) : null;
        const gasPriceWei = receipt?.effectiveGasPrice ? BigInt(receipt.effectiveGasPrice) : (tx.gasPrice ? BigInt(tx.gasPrice) : null);
        const effectiveGasPriceGwei = gasPriceWei !== null ? Number(gasPriceWei) / 1e9 : null;
        const feeEth = receipt?.gasUsed && gasPriceWei !== null ? Number(BigInt(receipt.gasUsed) * gasPriceWei) / 1e18 : null;
        const status = !receipt ? "pending" : receipt.status === "0x1" ? "success" : "reverted";
        return c.json({
          hash: tx.hash,
          network: "base",
          status,
          blockNumber: receipt?.blockNumber ? num(receipt.blockNumber) : (tx.blockNumber ? num(tx.blockNumber) : null),
          timestamp,
          from: tx.from,
          to: tx.to,
          nonce: tx.nonce ? num(tx.nonce) : null,
          valueWei: BigInt(tx.value || "0x0").toString(),
          valueEth: Number(BigInt(tx.value || "0x0")) / 1e18,
          gasLimit: tx.gas ? num(tx.gas) : null,
          gasUsed,
          effectiveGasPriceGwei,
          feeEth,
          erc20Transfers,
          logCount: receipt?.logs?.length ?? 0,
        });
      },
    },
    {
      path: "/v1/base/token", price: "$0.002",
      description: "Inspect any ERC-20 token contract on Base mainnet: contract check, name, symbol, decimals, total supply, and optional holder balance",
      input: { address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" },
      inputSchema: { properties: { address: { type: "string", description: "Base mainnet ERC-20 contract address (0x + 40 hex chars)" }, holder: { type: "string", description: "Optional wallet address (0x + 40 hex chars) to check token balance for" } }, required: ["address"] },
      output: { address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", network: "base", isContract: true, codeSizeBytes: 2500, name: "USD Coin", symbol: "USDC", decimals: 6, totalSupplyRaw: "3500000000000000", totalSupply: "3500000000" },
      handler: async (c) => {
        const addr = (c.req.query("address") || "").trim();
        const holder = (c.req.query("holder") || "").trim();
        if (!/^0x[0-9a-fA-F]{40}$/.test(addr)) return c.json({ error: "address must be a valid 0x EVM contract address" }, 400);
        if (holder && !/^0x[0-9a-fA-F]{40}$/.test(holder)) return c.json({ error: "holder must be a valid 0x EVM address" }, 400);
        const call = (data) => rpc(BASE_RPCS, "eth_call", [{ to: addr, data }, "latest"]).catch(() => null);
        const decodeStr = (hex) => {
          if (!hex || hex === "0x" || hex.length < 66) return null;
          const clean = hex.slice(2);
          try {
            if (clean.length === 64) {
              const bytes = new Uint8Array(32);
              for (let i = 0; i < 32; i++) bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
              return new TextDecoder("utf-8", { fatal: false }).decode(bytes).replace(/\0+$/g, "").trim() || null;
            }
            const offset = parseInt(clean.slice(0, 64), 16) * 2;
            const len = parseInt(clean.slice(offset, offset + 64), 16);
            if (!Number.isFinite(len) || len <= 0 || len > 512) return null;
            const strHex = clean.slice(offset + 64, offset + 64 + len * 2);
            const bytes = new Uint8Array(len);
            for (let i = 0; i < len; i++) bytes[i] = parseInt(strHex.slice(i * 2, i * 2 + 2), 16);
            return new TextDecoder("utf-8", { fatal: false }).decode(bytes).replace(/\0+$/g, "").trim() || null;
          } catch { return null; }
        };
        const formatUnits = (raw, dec) => {
          if (raw === null || dec === null || dec < 0 || dec > 36) return null;
          const s = raw.toString().padStart(dec + 1, "0");
          if (dec === 0) return s;
          const whole = s.slice(0, -dec);
          const frac = s.slice(-dec).replace(/0+$/, "");
          return frac ? `${whole}.${frac}` : whole;
        };
        const [code, nameHex, symHex, decHex, supHex, balHex] = await Promise.all([
          rpc(BASE_RPCS, "eth_getCode", [addr, "latest"]),
          call("0x06fdde03"),
          call("0x95d89b41"),
          call("0x313ce567"),
          call("0x18160ddd"),
          holder ? call("0x70a08231000000000000000000000000" + holder.slice(2).toLowerCase()) : Promise.resolve(null),
        ]);
        const isContract = Boolean(code && code !== "0x");
        const codeSizeBytes = isContract ? Math.floor((code.length - 2) / 2) : 0;
        const decimals = decHex && decHex !== "0x" ? Number(BigInt(decHex)) : null;
        const totalSupplyRaw = supHex && supHex !== "0x" ? BigInt(supHex) : null;
        const holderBalRaw = holder && balHex && balHex !== "0x" ? BigInt(balHex) : null;
        return c.json({
          address: addr,
          network: "base",
          isContract,
          codeSizeBytes,
          name: decodeStr(nameHex),
          symbol: decodeStr(symHex),
          decimals: decimals !== null && decimals <= 36 ? decimals : null,
          totalSupplyRaw: totalSupplyRaw !== null ? totalSupplyRaw.toString() : null,
          totalSupply: formatUnits(totalSupplyRaw, decimals),
          ...(holder ? {
            holder,
            holderBalanceRaw: holderBalRaw !== null ? holderBalRaw.toString() : null,
            holderBalance: formatUnits(holderBalRaw, decimals),
          } : {}),
        });
      },
    },
  ],
};
