// Registers each paid route on x402scan using a throwaway SIWX identity key (holds no funds, NOT the payout wallet).
import fs from "node:fs";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { createSIWxPayload, encodeSIWxHeader } from "@x402/extensions/sign-in-with-x";
const KEYFILE = new URL("../.siwx-identity-key", import.meta.url);
let pk = fs.existsSync(KEYFILE) ? fs.readFileSync(KEYFILE, "utf8").trim() : null;
if (!pk) { pk = generatePrivateKey(); fs.writeFileSync(KEYFILE, pk, { mode: 0o600 }); }
const acct = privateKeyToAccount(pk);
console.log("identity", acct.address);
const EP = "https://www.x402scan.com/api/x402/registry/register";
const urls = process.argv.slice(2);
for (const url of urls) {
  const body = JSON.stringify({ url });
  const r1 = await fetch(EP, { method: "POST", headers: { "content-type": "application/json" }, body });
  const pr = JSON.parse(Buffer.from(r1.headers.get("payment-required"), "base64").toString());
  const ext = pr.extensions["sign-in-with-x"];
  const info = { ...ext.info, chainId: "eip155:8453", type: "eip191" };
  const payload = await createSIWxPayload(info, acct, r1.url);
  const r2 = await fetch(EP, { method: "POST", headers: { "content-type": "application/json", "SIGN-IN-WITH-X": encodeSIWxHeader(payload) }, body });
  console.log(url, r2.status, (await r2.text()).slice(0, 800));
}
