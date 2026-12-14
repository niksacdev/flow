#!/bin/sh
# Build the desktop launcher from the standard library with a local Go 1.27.5+ SDK.
set -eu
root=$(CDPATH='' cd "$(dirname "$0")/.." && pwd)
cd "$root/launcher"
export CGO_ENABLED=0 GOTOOLCHAIN=local
if ! go version 2>/dev/null | grep -q '^go version go'; then
  echo 'Building Flow requires Go 1.27.5 or later on PATH.' >&2
  exit 1
fi

if [ "$#" -eq 0 ]; then set -- darwin-arm64 linux-amd64; fi
mkdir -p "$root/bin"
for target do
  case "$target" in
    darwin-arm64|linux-amd64) ;;
    *) echo "Usage: scripts/build-launcher.sh [darwin-arm64] [linux-amd64]" >&2; exit 2 ;;
  esac
  echo "Building bin/flow-$target"
  GOOS="${target%-*}" GOARCH="${target#*-}" go build -trimpath -buildvcs=false \
    -mod=readonly -ldflags='-s -w' -o "$root/bin/flow-$target" .
done
