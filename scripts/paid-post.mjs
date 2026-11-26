import { readFileSync } from "node:fs";
import { wrapFetchWithPaymentFromConfig, decodePaymentResponseHeader } from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm";
import { privateKeyToAccount } from "viem/accounts";
const account = privateKeyToAccount(JSON.parse(readFileSync(new URL("../test-wallet/key.json", import.meta.url), "utf8")).privateKey);
const f = wrapFetchWithPaymentFromConfig(fetch, { schemes: [{ network: "eip155:8453", client: new ExactEvmScheme(account) }] });
const [url, body] = process.argv.slice(2);
const r = await f(url, { method: "POST", headers: { "content-type": "application/json" }, body });
const h = r.headers.get("PAYMENT-RESPONSE"); let p = null; try { p = decodePaymentResponseHeader(h); } catch {}
console.log(r.status, p?.transaction, (await r.text()).slice(0, 300));
