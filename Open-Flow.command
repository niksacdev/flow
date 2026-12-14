#!/bin/bash
# One-time setup for the prebuilt release. No package managers or admin rights.
set -eu
umask 077
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
cd "$(dirname "$0")"
. scripts/install-mac.sh
check_launcher

start_flow() {
  case "$1" in
    ensemble) exec "$launcher" --open --ensemble ;;
    ai) exec "$launcher" --open --with-ai ;;
    editor) exec "$launcher" --open ;;
    *) echo "Invalid saved choice. Run bash Open-Flow.command --editor-only." >&2; exit 1 ;;
  esac
}

mode_file="$flow_dir/start-mode"
mode=""
setup=no
case "${1:-}" in
  --with-ai) mode=ai; setup=yes ;;
  --ensemble) mode=ensemble; setup=yes ;;
  --editor-only) mode=editor ;;
  '')
    if [[ -f "$mode_file" ]]; then
      # Reopening needs no installer, staging directory or preference write.
      mode="$(cat "$mode_file")"
      start_flow "$mode"
    else
      echo "Flow includes an Apple Silicon launcher. The editor works offline with no downloads."
      echo "Optional AI adds llama.cpp and LiquidAI LFM3-Omni (~1.4 GB) from GitHub and Hugging Face."
      echo "Review the license at https://huggingface.co/LiquidAI/LFM3-Omni-2B-GGUF"
      echo "After setup, writing and inference run locally. No vault is needed during installation."
      echo "The optional ensemble adds LiquidAI d1 for command suggestions (~1.1 GB more)."
      echo "Review its license at https://huggingface.co/LiquidAI/d1-2B-GGUF"
      read -r -p "Choose local AI: [y] Omni, [e] Omni + d1, [N] editor only. " answer || exit 1
      case "$answer" in
        y|Y|[Yy][Ee][Ss]) mode=ai; setup=yes ;;
        e|E) mode=ensemble; setup=yes ;;
        *) mode=editor ;;
      esac
    fi ;;
  *) echo 'Usage: bash Open-Flow.command [--with-ai | --ensemble | --editor-only]'; exit 1 ;;
esac

mkdir -p "$flow_dir"
stage="$(mktemp -d "$flow_dir/setup.XXXXXXXX")"
cleanup() { [[ -z "$stage" ]] || rm -rf -- "$stage"; }
trap cleanup EXIT
trap 'exit 130' INT TERM HUP
if [[ "$setup" = yes ]]; then
  if ! install_ai; then
    retry=--with-ai
    if [[ "$mode" = ensemble ]]; then retry=--ensemble; fi
    mode=editor
    echo "AI installation failed. Starting the editor only. To retry, run:"
    echo "bash Open-Flow.command $retry"
  elif [[ "$mode" = ensemble ]] && ! install_d1; then
    mode=ai
    echo 'd1 installation failed. Starting with Omni only. To retry, run:'
    echo 'bash Open-Flow.command --ensemble'
  fi
fi
printf '%s\n' "$mode" > "$stage/start-mode"
mv -f "$stage/start-mode" "$mode_file"
cleanup
stage=""
start_flow "$mode"
