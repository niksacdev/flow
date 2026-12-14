#!/bin/bash
set -eu
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "$(dirname "$0")"
if ! command -v node >/dev/null || ! node -e 'process.exit(process.arch === "arm64" && process.versions.node.startsWith("24.") ? 0 : 1)'; then
  echo "Only this optional developer verification needs native Apple Silicon Node.js 24 on your PATH." >&2
  echo "To use Flow, open Open-Flow.command. The app includes its own launcher." >&2
  exit 1
fi
exec node scripts/verify-ai.mjs
