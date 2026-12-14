#!/bin/bash
# Finder launcher for the pinned, locally installed LFM3-Omni weights.
# This script never downloads weights or enables remote inference.
set -eu
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
. "$(dirname "$0")/install-mac.sh"
server=llama-server
if [[ "${1:-}" == --managed || -x "$llama_bin" ]]; then server="$llama_bin"; fi

if ! command -v "$server" >/dev/null 2>&1; then
  echo "Flow needs llama.cpp. Follow the one-time setup in docs/MODELS.md." >&2
  exit 1
fi
if [[ ! -f "$model_dir/model.gguf" || ! -f "$model_dir/mmproj.gguf" ]]; then
  echo "Flow couldn't find both model files in $model_dir." >&2
  echo "Follow the one-time setup in docs/MODELS.md before starting the assistant." >&2
  exit 1
fi

cd "$model_dir"
echo "Checking Flow's local model files…"
check_sha model.gguf "$model_sha"
check_sha mmproj.gguf "$projector_sha"

port=8080
load_ai_settings
extra=()
if [[ "${1:-}" == "--managed" ]]; then extra=(-lv 2); fi
if [[ "${1:-}" == "--verify" ]]; then
  port=18186
  # Detailed loading logs are captured only for synthetic verification requests.
  extra=(-lv 4)
  if [[ "$(uname -s)" == Darwin ]]; then
    device="$("$server" --list-devices 2>&1 | awk -F: '/^[[:space:]]*Metal[0-9]*:/ {gsub(/ /,"",$1); print $1; exit}')"
    [[ "$device" =~ ^Metal[0-9]*$ ]] || { echo "No Metal device found." >&2; exit 1; }
    extra+=(-dev "$device" -ngl all)
  fi
fi
if [[ -n "$threads" ]]; then extra+=(-t "$threads"); fi
echo "Starting local AI for the Flow editor at http://127.0.0.1:4173."
echo "Keep this window open. Press Control-C here to stop local AI."
exec "$server" -m model.gguf --mmproj mmproj.gguf \
  --host 127.0.0.1 --port "$port" --alias lfm3-omni \
  --offline --no-agent --no-ui --cors-origins http://127.0.0.1:4173 \
  --reasoning off --temp 0 --jinja --parallel 1 --cache-ram 0 -c "$context" ${extra[@]+"${extra[@]}"}
