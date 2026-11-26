#!/bin/bash
# Resubmits PayAPI Market routes that hit the hourly email/wallet cap.
set -u
cd /workspace/x402-api
EMAIL=arya@ariaeren.dev
LOG=research/payapi-retry.log
sleep "${1:-3700}"
submit() {
  local name="$1" json="$2"
  echo "==== $(date -Iseconds) $name ====" >> "$LOG"
  curl -sS -m 180 -o "/tmp/payapi-retry-$name.json" -w "HTTP %{http_code} time %{time_total}s\n" \
    -X POST https://payapi.market/api/agent/submit-listing \
    -H 'content-type: application/json' -H 'accept: application/json' -H 'user-agent: aigentra-x402-submit/1.0' \
    -d "{\"contact_email\":\"$EMAIL\",\"urls\":$json}" >> "$LOG" 2>&1
  python3 -c "import json;d=json.load(open('/tmp/payapi-retry-$name.json'));
print(json.dumps([{ 'url':r.get('url'),'status':r.get('status'),'code':r.get('code'),'listing_id':r.get('listing_id')} for r in (d.get('results') or [])] if isinstance(d,dict) and d.get('results') else d, indent=2)[:4000])" >> "$LOG" 2>&1
}
submit ariaeren-left '["https://api.ariaeren.dev/v1/jwt/decode","https://api.ariaeren.dev/v1/qr","https://api.ariaeren.dev/v1/regex/test","https://api.ariaeren.dev/v1/deps/advisories","https://api.ariaeren.dev/v1/text/pii-redact","https://api.ariaeren.dev/v1/text/injection-check"]'
submit yuki '["https://api.yukiyaki.id/v1/id/terbilang","https://api.yukiyaki.id/v1/jp/romaji","https://api.yukiyaki.id/v1/food/barcode","https://api.yukiyaki.id/v1/id/prayer-times"]'
sleep 3700
submit yuki2 '["https://api.yukiyaki.id/v1/id/holidays"]'
submit zenzen '["https://api.zenzen.fun/v1/token/dex","https://api.zenzen.fun/v1/base/balance","https://api.zenzen.fun/v1/solana/balance","https://api.zenzen.fun/v1/base/gas"]'
submit rekt '["https://api.rektlabs.fun/v1/rekt/score","https://api.rektlabs.fun/v1/trending/boosted","https://api.rektlabs.fun/v1/new/profiles","https://api.rektlabs.fun/v1/rekt/search"]'
echo "==== $(date -Iseconds) done ====" >> "$LOG"
