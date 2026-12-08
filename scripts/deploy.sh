#!/usr/bin/env bash
# Deploy dist/ to the manaweb Worker on Cloudflare.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${CLOUDFLARE_API_TOKEN:?set CLOUDFLARE_API_TOKEN}"
: "${CLOUDFLARE_ACCOUNT_ID:?set CLOUDFLARE_ACCOUNT_ID}"
NAME="${1:-manaweb}"
node scripts/build.mjs
printf '{"main_module":"worker.js","compatibility_date":"2026-01-01"}' > dist/metadata.json
curl -sS --max-time 90 -X PUT \
  "https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/workers/scripts/${NAME}" \
  -H "Authorization: Bearer ${CLOUDFLARE_API_TOKEN}" \
  -F "metadata=@dist/metadata.json;type=application/json" \
  -F "worker.js=@dist/worker.js;type=application/javascript+module" \
  -F "data.js=@dist/data.js;type=application/javascript+module" \
  -F "assets.js=@dist/assets.js;type=application/javascript+module" \
  -F "fonts.js=@dist/fonts.js;type=application/javascript+module" \
  -o dist/deploy.json -w 'deploy=%{http_code}\n'
head -c 300 dist/deploy.json; echo
