#!/bin/bash
# Exercise the production build in isolated browser profiles with synthetic inputs.
set -euo pipefail
export APP_URL=http://127.0.0.1:4173
unset D1_LIVE
if [[ -z "${CHROME:-}" && "$(uname -s)" == Darwin ]]; then
  export CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
fi
case "${1:-}" in
  '')
    server_cmd=(node scripts/serve.mjs)
    suites=(tests/browser.mjs tests/*-browser.mjs)
    ;;
  --native-smoke)
    case "$(uname -s)-$(uname -m)" in
      Darwin-arm64) server_cmd=(bin/flow-darwin-arm64) ;;
      Linux-x86_64) server_cmd=(bin/flow-linux-amd64) ;;
      *) echo 'Unsupported launcher platform.' >&2; exit 2 ;;
    esac
    suites=(tests/browser.mjs)
    ;;
  *) echo 'Usage: scripts/check-browser.sh [--native-smoke]' >&2; exit 2 ;;
esac
"${server_cmd[@]}" &
server=$!
trap 'kill "$server" 2>/dev/null || true; wait "$server" 2>/dev/null || true' EXIT
for i in {1..50}; do
  kill -0 "$server"
  if curl --noproxy '*' -fs "$APP_URL/" >/dev/null; then break; fi
  sleep 0.1
done
kill -0 "$server"
curl --noproxy '*' -fsS "$APP_URL/" >/dev/null
for suite in "${suites[@]}"; do
  echo "Running $suite"
  node "$suite"
done
