#!/bin/bash
# usage: register-402index.sh <url> <name>   (domain must be claimed/verified for instant approval)
curl -s -m 90 -X POST https://402index.io/api/v1/register -H 'content-type: application/json' -d "{\"url\":\"$1\",\"name\":\"$2\",\"protocol\":\"x402\"}" | head -c 400; echo
