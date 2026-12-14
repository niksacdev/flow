#!/bin/bash
# Exercise the production build in isolated browser profiles with synthetic inputs.
set -euo pipefail
export APP_URL=http://127.0.0.1:4173
unset D1_LIVE
if [[ -z "${CHROME:-}" && "$(uname -s)" == Darwin ]]; then
  export CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
fi
node scripts/serve.mjs &
server=$!
trap 'kill "$server" 2>/dev/null || true; wait "$server" 2>/dev/null || true' EXIT
for i in {1..50}; do
  kill -0 "$server"
  if curl --noproxy '*' -fs "$APP_URL/" >/dev/null; then break; fi
  sleep 0.1
done
kill -0 "$server"
curl --noproxy '*' -fsS "$APP_URL/" >/dev/null
for suite in tests/browser.mjs tests/*-browser.mjs; do
  echo "Running $suite"
  node "$suite"
done
