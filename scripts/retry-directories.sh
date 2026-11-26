#!/bin/bash
# Re-submits to rate-limited directories after cool-down. Log: research/retry.log
cd /workspace/x402-api
sleep ${1:-3700}
{
for u in https://api.aigentra.xyz/v1/ai/translate https://api.ariaeren.dev/v1/text/pii-redact; do echo "x402dash $u $(curl -s -m 40 -X POST https://api.x402dash.com/v1/register -H 'content-type: application/json' -d "{\"url\":\"$u\"}" | head -c 120)"; done
for h in api.aigentra.xyz api.ariaeren.dev api.yukiyaki.id api.rektlabs.fun api.zenzen.fun; do echo "agent402 $h $(curl -s -m 60 -X POST https://agent402.tools/api/index/register -H 'content-type: application/json' -d "{\"origin\":\"https://$h\"}" | head -c 160)"; done
} >> research/retry.log 2>&1
