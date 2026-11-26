// Real mainnet x402 payments. Reads key from test-wallet/key.json and NEVER prints it.
import { readFileSync } from "node:fs";
import { wrapFetchWithPaymentFromConfig, decodePaymentResponseHeader } from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm";
import { privateKeyToAccount } from "viem/accounts";

const KEY = JSON.parse(readFileSync(new URL("../test-wallet/key.json", import.meta.url), "utf8"));
const account = privateKeyToAccount(KEY.privateKey);
const EXPECTED = "0x2f17E88ecF4bB53f723bED686475Ab21FEcA8c17";
if (account.address.toLowerCase() !== EXPECTED.toLowerCase()) {
  throw new Error("key address mismatch: " + account.address);
}
console.log("payer", account.address);

const fetchWithPayment = wrapFetchWithPaymentFromConfig(fetch, {
  schemes: [{ network: "eip155:8453", client: new ExactEvmScheme(account) }],
});

const urls = process.argv.slice(2);
if (!urls.length) throw new Error("pass URLs");

for (const url of urls) {
  const t0 = Date.now();
  try {
    const res = await fetchWithPayment(url, { method: "GET", headers: { accept: "application/json", "user-agent": "aigentra-x402-paid-test/1.0" } });
    const hdr = res.headers.get("PAYMENT-RESPONSE") || res.headers.get("X-PAYMENT-RESPONSE") || res.headers.get("payment-response");
    let pay = null;
    if (hdr) {
      try { pay = decodePaymentResponseHeader(hdr); } catch { try { pay = JSON.parse(Buffer.from(hdr, "base64").toString()); } catch { pay = { rawLen: hdr.length }; } }
    }
    const body = await res.text();
    console.log(JSON.stringify({ url, status: res.status, ms: Date.now() - t0, payment: pay, body: body.slice(0, 400) }));
  } catch (e) {
    console.log(JSON.stringify({ url, error: String(e?.message || e), stack: String(e?.stack || "").split("\n").slice(0, 8) }));
  }
}
