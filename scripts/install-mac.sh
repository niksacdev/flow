# Shared by the Finder launchers. Keep compatible with macOS Bash 3.2.
flow_dir="$HOME/Library/Application Support/Flow"
# Reuse an older installation in place. If both folders exist, keep them separate.
legacy_dir="$HOME/Library/Application Support/Dayleaf"
if [[ ! -e "$flow_dir" && ! -L "$flow_dir" && -d "$legacy_dir" ]]; then
  flow_dir="$legacy_dir"
fi
launcher=./bin/flow-darwin-arm64
llama_release=llama-b13171
llama_bin="$flow_dir/$llama_release/llama-server"
model_dir="$flow_dir/Models"
model_rev=d508b88f08a5b4286f2d2805a6a8d69a0ff44c72
model_url="https://huggingface.co/LiquidAI/LFM3-Omni-2B-GGUF/resolve/$model_rev"
llama_sha=2aabc6be47f7287c30c734c6af2118a765b8e1db17bde84af3a34c134561d84b
model_sha=9f8d30e9d4fd7a9349d586e077988229b3ca0a0e4ad730897563d1eccc9893e2
projector_sha=0a746c0794782a16d4456b230c2a0b5888a2d94a6677211edbed7d7a4177a39a
d1_rev=4a181094d1b6addfaa3a0956f78e7ab2aa406a0c
d1_file=d1-2B-Q4_K_M.gguf
d1_sha=adca5789ad30ae6027e8e936749bb9f19673097492ab26fa1c5b69643ca50b4b

# Check the local release before saving preferences or fetching optional AI files.
check_launcher() {
  if [[ "$(uname -s)" != Darwin || "$(uname -m)" != arm64 ]]; then
    echo "Open Flow in a native Terminal on an Apple Silicon Mac. See docs/INSTALL.md." >&2
    return 1
  fi
  if [[ ! -f dist/index.html ]]; then
    echo "Use the complete Flow release ZIP. Source checkouts need npm run build." >&2
    return 1
  fi
  if [[ ! -f "$launcher" || ! -x "$launcher" ]]; then
    echo "The native Flow launcher is missing or not executable. Extract the complete Mac ZIP again." >&2
    echo "For a source checkout, run bash scripts/build-launcher.sh." >&2
    return 1
  fi
}

check_sha() {
  local sum
  sum="$(shasum -a 256 < "$1")" || return 1
  if [[ "${sum%% *}" != "$2" ]]; then
    echo "Unexpected SHA-256 for $1. Check docs/INSTALL.md before retrying." >&2
    return 1
  fi
}

download() {
  local url="$1" sha="$2" destination="$3" partial
  if [[ -e "$destination" ]]; then
    check_sha "$destination" "$sha"
    return
  fi
  partial="$stage/$(basename "$destination").part"
  echo "Downloading ${url##*/}…"
  curl -q --fail --location --proto '=https' --proto-redir '=https' \
    --retry 3 --connect-timeout 20 --speed-time 90 --speed-limit 256 \
    --progress-bar --output "$partial" "$url" || return 1
  check_sha "$partial" "$sha" || return 1
  mv -n "$partial" "$destination" || return 1
  [[ ! -e "$partial" ]] || check_sha "$destination" "$sha"
}

install_runtime() {
  local release="$1" path="$2" url="$3" sha="$4"
  if [[ -e "$flow_dir/$release" ]]; then
    if [[ ! -x "$flow_dir/$release/$path" ]]; then
      echo "Incomplete runtime at $flow_dir/$release. See docs/INSTALL.md." >&2
      return 1
    fi
    return 0
  fi
  download "$url" "$sha" "$stage/$release.tar.gz" || return 1
  tar -xzf "$stage/$release.tar.gz" -C "$stage" || return 1
  [[ -x "$stage/$release/$path" ]] || return 1
  mv "$stage/$release" "$flow_dir/" || return 1
}

install_ai() {
  install_runtime "$llama_release" llama-server \
    "https://github.com/ggml-org/llama.cpp/releases/download/b13171/$llama_release-bin-macos-arm64.tar.gz" \
    "$llama_sha" || return 1
  mkdir -p "$model_dir" || return 1
  download "$model_url/LFM3-Omni-2B-Q4_K_M.gguf" "$model_sha" "$model_dir/model.gguf" || return 1
  download "$model_url/mmproj-LFM3-Omni-2B-Q4_K_M.gguf" "$projector_sha" "$model_dir/mmproj.gguf"
}

# The optional decision model shares the runtime installed by install_ai.
install_d1() {
  download "https://huggingface.co/LiquidAI/d1-2B-GGUF/resolve/$d1_rev/$d1_file" \
    "$d1_sha" "$model_dir/$d1_file"
}

# Read as data only. No sourcing, command substitution or arbitrary flags.
load_ai_settings() {
  context=8192
  threads=""
  local line
  [[ -f "$flow_dir/runtime.env" ]] || return 0
  while IFS= read -r line || [[ -n "$line" ]]; do
    case "$line" in
      ''|'#'*) ;;
      CONTEXT=4096|CONTEXT=8192|CONTEXT=16384|CONTEXT=32768) context="${line#*=}" ;;
      THREADS=[1-9]|THREADS=[12][0-9]|THREADS=3[012]) threads="${line#*=}" ;;
      *) echo 'Invalid setting in runtime.env. See docs/INSTALL.md.' >&2; return 1 ;;
    esac
  done < "$flow_dir/runtime.env"
}
