#!/bin/bash
# Resubmits fixed PayAPI-flagged routes after the hourly email cap (Dec 16, 2026).
cd /workspace/x402-api
LOG=research/payapi-retry.log
sleep "${1:-3750}"
echo "==== $(date -Iseconds) resubmit fixed flagged routes (retry) ====" >> $LOG
curl -sS -m 180 -X POST https://payapi.market/api/agent/submit-listing -H 'content-type: application/json' -H 'accept: application/json' -H 'user-agent: aigentra-x402-submit/1.0' -d '{"contact_email":"arya@ariaeren.dev","urls":["https://api.ariaeren.dev/v1/deps/advisories","https://api.ariaeren.dev/v1/text/pii-redact","https://api.zenzen.fun/v1/solana/balance"]}' >> $LOG 2>&1
echo >> $LOG
