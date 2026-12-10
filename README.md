# Aigentra x402 APIs

Pay-per-call APIs for AI agents. Each request is charged in USDC on Base through [x402](https://www.x402.org) (HTTP 402). No account and no API key.

One Cloudflare Worker (`x402-api`) serves five hosts, routed by the `Host` header.

**Network:** Base mainnet (`eip155:8453`) · **Asset:** USDC `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` · **payTo:** `0x3a47581264273B29C14Bb67f76fA34EEF743149B`  
**Facilitator:** [PayAI](https://facilitator.payai.network) · **Protocol:** x402 v2 (exact scheme)

Failed calls (HTTP 400+) are not settled. The Worker runs on Cloudflare's free plan, including the daily Workers AI allowance for the LLM, image, and embedding routes.

## Live hosts

| Host | What it is | Landing | OpenAPI | Discovery | MCP |
| --- | --- | --- | --- | --- | --- |
| [api.aigentra.xyz](https://api.aigentra.xyz) | LLM chat, images, embeddings, prices, web reader, research, news, wiki, translate, summarize | [/](https://api.aigentra.xyz/) | [openapi.json](https://api.aigentra.xyz/openapi.json) | [/.well-known/x402](https://api.aigentra.xyz/.well-known/x402) | [/mcp](https://api.aigentra.xyz/mcp) |
| [api.ariaeren.dev](https://api.ariaeren.dev) | Dev utilities: hash, JWT, regex, QR, PII redact, prompt-injection check, dependency advisories | [/](https://api.ariaeren.dev/) | [openapi.json](https://api.ariaeren.dev/openapi.json) | [/.well-known/x402](https://api.ariaeren.dev/.well-known/x402) | [/mcp](https://api.ariaeren.dev/mcp) |
| [api.yukiyaki.id](https://api.yukiyaki.id) | Indonesia / Japan utilities: terbilang, holidays, prayer times, romaji, food barcodes | [/](https://api.yukiyaki.id/) | [openapi.json](https://api.yukiyaki.id/openapi.json) | [/.well-known/x402](https://api.yukiyaki.id/.well-known/x402) | [/mcp](https://api.yukiyaki.id/mcp) |
| [api.zenzen.fun](https://api.zenzen.fun) | Wallet balances (Base, Solana), Base gas, DEX token lookup | [/](https://api.zenzen.fun/) | [openapi.json](https://api.zenzen.fun/openapi.json) | [/.well-known/x402](https://api.zenzen.fun/.well-known/x402) | [/mcp](https://api.zenzen.fun/mcp) |
| [api.rektlabs.fun](https://api.rektlabs.fun) | Token risk score, trending/boosted tokens, new profiles, search | [/](https://api.rektlabs.fun/) | [openapi.json](https://api.rektlabs.fun/openapi.json) | [/.well-known/x402](https://api.rektlabs.fun/.well-known/x402) | [/mcp](https://api.rektlabs.fun/mcp) |

Each host also serves free `/health`, `/llms.txt`, `/robots.txt`, and `/sitemap.xml`. `https://api.aigentra.xyz/mcp/all` exposes every paid tool across the five hosts. Public request stats (no personal data): [api.aigentra.xyz/stats](https://api.aigentra.xyz/stats).

## Paid endpoints

### api.aigentra.xyz

| Path | Price | Notes |
| --- | --- | --- |
| `POST` or `GET` `/v1/chat/completions` | $0.0015 | OpenAI-compatible chat. Models: `llama-3.1-8b` (default), `sea-lion-27b` (Southeast Asian languages, incl. Indonesian), `mistral-small-24b`, `llama-3.2-3b` |
| `POST` or `GET` `/v1/chat/large` | $0.003 | OpenAI-compatible chat on larger models: `gpt-oss-120b` (default), `llama-3.3-70b`, `gemma-4-26b`, `glm-4.7-flash`; up to 2,048 output tokens |
| `GET` `/v1/ai/answer` | $0.005 | Cited short answer grounded in live Wikipedia (en/id) via a 70B model |
| `POST` or `GET` `/v1/images/generations` | $0.008 | OpenAI-compatible images. FLUX.1 schnell, 1024×1024 JPEG as `data[0].b64_json` |
| `POST` or `GET` `/v1/embeddings` | $0.001 | OpenAI-compatible embeddings. `bge-m3` (multilingual, 1024-d, default) or `bge-small-en` |
| `/v1/crypto/price` | $0.002 | Live token prices in USD (optional IDR), CoinGecko id or `chain:contract` |
| `/v1/web/read` | $0.003 | Public URL → clean Markdown + metadata |
| `/v1/fx/idr` | $0.001 | USD/IDR (and other) FX via ECB |
| `/v1/research/papers` | $0.005 | Academic paper search (OpenAlex) |
| `/v1/news/hn` | $0.003 | Hacker News search (Algolia) |
| `/v1/wiki/summary` | $0.002 | Wikipedia summary |
| `/v1/ai/translate` | $0.005 | Translation (M2M100), incl. Indonesian |
| `/v1/ai/summarize` | $0.01 | Text summarization (Llama 3.1 8B) |

### api.ariaeren.dev

| Path | Price | Notes |
| --- | --- | --- |
| `/v1/hash` | $0.001 | SHA-256 / keccak and friends |
| `/v1/json/inspect` | $0.001 | Inspect and path-query JSON |
| `/v1/jwt/decode` | $0.001 | Decode a JWT (no verification of trust) |
| `/v1/qr` | $0.002 | QR code |
| `/v1/regex/test` | $0.001 | Test a regular expression |
| `/v1/deps/advisories` | $0.003 | Package vulnerability advisories (OSV) |
| `/v1/text/pii-redact` | $0.002 | Redact common PII patterns |
| `/v1/text/injection-check` | $0.002 | Prompt-injection heuristic |

### api.yukiyaki.id

| Path | Price | Notes |
| --- | --- | --- |
| `/v1/id/terbilang` | $0.001 | Spell out Indonesian rupiah amounts |
| `/v1/jp/romaji` | $0.001 | Japanese → romaji |
| `/v1/food/barcode` | $0.005 | Open Food Facts lookup |
| `/v1/id/prayer-times` | $0.002 | Prayer times for Indonesian cities |
| `/v1/id/holidays` | $0.001 | Indonesian public holidays |

### api.zenzen.fun

| Path | Price | Notes |
| --- | --- | --- |
| `/v1/token/dex` | $0.005 | DEX token lookup |
| `/v1/base/balance` | $0.002 | ETH + USDC balance on Base |
| `/v1/solana/balance` | $0.002 | SOL balance |
| `/v1/base/gas` | $0.001 | Base gas price |

### api.rektlabs.fun

| Path | Price | Notes |
| --- | --- | --- |
| `/v1/rekt/score` | $0.005 | Token risk signals |
| `/v1/trending/boosted` | $0.003 | Boosted / trending tokens (DexScreener, CoinGecko fallback) |
| `/v1/new/profiles` | $0.003 | Newly created token profiles |
| `/v1/rekt/search` | $0.005 | Token search |

All paid routes also accept `GET` (so directory probes work). The three OpenAI-compatible routes also accept `POST` with a JSON body.

## Quick start (pay with x402)

```js
import { wrapFetchWithPaymentFromConfig } from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm";

const fetchWithPayment = wrapFetchWithPaymentFromConfig(fetch, {
  schemes: [{ network: "eip155:8453", client: new ExactEvmScheme(account) }],
});

const res = await fetchWithPayment("https://api.aigentra.xyz/v1/chat/completions", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    model: "llama-3.1-8b",
    messages: [{ role: "user", content: "Explain x402 in one sentence." }],
    max_tokens: 128,
  }),
});
```

Or call any `GET` URL with query parameters, for example:

`https://api.aigentra.xyz/v1/crypto/price?ids=bitcoin,ethereum&idr=true`

## MCP

Each host exposes a Streamable HTTP MCP server at `/mcp`. Paid tools are wrapped with `@x402/mcp`, so an MCP client that can pay x402 can call them directly.

```json
{ "mcpServers": { "aigentra": { "url": "https://api.aigentra.xyz/mcp" } } }
```

## Layout

```
src/index.js          Host router, stats, MCP entry
src/common.js         Site factory (x402 middleware, OpenAPI, landing, discovery)
src/mcp.js            MCP server per host
src/stats.js          Request analytics (Cloudflare D1)
src/sites/*.js        Endpoints for each host
scripts/              Local handler tests and live 402 verification
```

## Develop locally

```bash
npm install
# Run every handler against live upstreams, payment bypassed:
node --input-type=module -e 'globalThis.__NOPAY=1' scripts/local-test.mjs
# Check that production endpoints still return a valid 402:
node scripts/verify-402.mjs
```

Deploy with [Wrangler](https://developers.cloudflare.com/workers/wrangler/) (`npx wrangler deploy --minify`) using a Cloudflare API token, or through the Cloudflare API. `wrangler.toml` already lists the five custom domains. AI endpoints need a Workers AI binding named `AI`; stats need a D1 binding named `DB`.

## Directories

The endpoints are listed on [x402scan](https://www.x402scan.com), [x402dash](https://x402dash.com), [402index](https://402index.io), and [Agent402](https://agent402.tools). PayAI's catalog picks them up after a settled payment.

Also on [PayAPI Market](https://payapi.market/api/search-hacker-news-stories-via-algolia-for-a-query-title-url-points) (settlement-verified routes, for example [rekt-risk score](https://payapi.market/api/heuristic-rekt-risk-score-0-safe-ish-to-100-rekt-for-a-token-address-on-any) and [new DexScreener token profiles](https://payapi.market/api/newest-token-profiles-published-on-dexscreener-up-to-30-chain-token)) and [x402 List](https://x402-list.com/services/aigentra-x402-apis).

[![Listed on PayAPI Market](https://payapi.market/badge/search-hacker-news-stories-via-algolia-for-a-query-title-url-points.svg)](https://payapi.market/api/search-hacker-news-stories-via-algolia-for-a-query-title-url-points)

## License

MIT

## MCP registry listings

Each host's MCP server is published in the official MCP Registry (namespace verified by DNS TXT on the domain): `xyz.aigentra/api`, `dev.ariaeren/api`, `id.yukiyaki/api`, `fun.zenzen/api`, `fun.rektlabs/api`. Metadata lives in [`registry/`](registry/). Agent guides: `/agents.md`, `/skill.md`; A2A card: `/.well-known/agent-card.json`.
