#!/bin/bash
# Retries the 2 aigentra routes that hit PayAPI's hourly payTo cap on 27 Nov.
cd /workspace/x402-api
sleep "${1:-3800}"
LOG=research/payapi-retry.log
for u in https://api.aigentra.xyz/v1/images/generations https://api.aigentra.xyz/v1/embeddings; do
  echo "==== $(date -Iseconds) $u ====" >> $LOG
  curl -sS -m 180 -X POST https://payapi.market/api/agent/submit-listing -H 'content-type: application/json' -H 'accept: application/json' -H 'user-agent: aigentra-x402-submit/1.0' -d "{\"contact_email\":\"arya@ariaeren.dev\",\"urls\":[\"$u\"]}" >> $LOG 2>&1; echo >> $LOG
  sleep 3800
done
echo "==== $(date -Iseconds) aigentra-retry done ====" >> $LOG
