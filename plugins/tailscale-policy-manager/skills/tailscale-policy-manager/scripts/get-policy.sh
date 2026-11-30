#!/bin/bash
# Fetches the current Tailscale policy and prints to stdout as HuJSON
# Usage: export TS_API_KEY and TS_TAILNET from your secret manager (e.g. `op run --env-file=<file> --`);
#        never type the key inline (it lands in shell history).
#        ./get-policy.sh > policy.hujson

set -e

TAILNET="${TS_TAILNET:--}"
TOKEN="${TS_API_KEY}"

if [[ -z "$TOKEN" ]]; then
  echo "ERROR: TS_API_KEY must be set" >&2
  exit 1
fi

curl -s \
  -u "${TOKEN}:" \
  -H "Accept: application/hujson" \
  "https://api.tailscale.com/api/v2/tailnet/${TAILNET}/acl"
