#!/bin/bash
# Launch the optional decision model. This command never downloads weights.
set -eu
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
. "$(dirname "$0")/install-mac.sh"

if [[ ! -x "$llama_bin" || ! -f "$model_dir/$d1_file" ]]; then
  echo 'Local d1 is unavailable. Run bash Open-Flow.command --ensemble from the Flow folder.' >&2
  exit 1
fi

load_ai_settings
cd "$model_dir"
echo 'Checking the d1 decision model…'
check_sha "$d1_file" "$d1_sha"
echo 'Starting d1 on 127.0.0.1:8087 for local command suggestions.'
exec "$llama_bin" -m "$d1_file" --host 127.0.0.1 --port 8087 --alias d1-2b \
  --offline --no-agent --no-ui --cors-origins http://127.0.0.1:4173 \
  --parallel 1 --cache-ram 0 -b 8192 -ub 8192 -t "${threads:-4}" -c 8192 -lv 2
