#!/bin/bash
# Build a developer preview on an Apple Silicon Mac after npm run build:desktop.
# Ad hoc signing checks bundle integrity. Distribution needs Developer ID and notarization.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ "$(uname -s)-$(uname -m)" == Darwin-arm64 ]] || {
  echo 'Package Flow on an Apple Silicon Mac.' >&2
  exit 1
}
[[ -f .desktop/app/desktop/main.js && -f .desktop/app/dist/index.html ]] || {
  echo 'Run npm run build:desktop before packaging.' >&2
  exit 1
}

work="$(mktemp -d "$PWD/.desktop/mac.XXXXXXXX")"
volume="$work/mounted"
mounted=false
cleanup() {
  if [[ "$mounted" == true ]]; then hdiutil detach "$volume" || return 1; fi
  rm -rf -- "$work"
}
trap cleanup EXIT

# Reuse the runtime pin from the command-line installer. The Electron checksum
# comes from the exact npm package verified by npm ci against package-lock.json.
. scripts/install-mac.sh
version="$(node -p "require('./node_modules/electron/package.json').version")"
archive="electron-v$version-darwin-arm64.zip"
checksum="$(node -p "require('./node_modules/electron/checksums.json')[process.argv[1]]" "$archive")"
fetch_archive() {
  curl -q -fsSL --proto '=https' --proto-redir '=https' --retry 3 -o "$work/$1" "$2"
  check_sha "$work/$1" "$3"
}
fetch_archive "$archive" "https://github.com/electron/electron/releases/download/v$version/$archive" "$checksum"
fetch_archive runtime.tar.gz \
  "https://github.com/ggml-org/llama.cpp/releases/download/${llama_release#llama-}/$llama_release-bin-macos-arm64.tar.gz" \
  "$llama_sha"
tar -xzf "$work/runtime.tar.gz" -C "$work"

mkdir "$work/Flow.iconset"
xcrun swift scripts/mac-icon.swift "$work/Flow.iconset"
iconutil -c icns -o "$work/Flow.icns" "$work/Flow.iconset"
node scripts/mac-packager.mjs "$work"
out="$work/Flow-darwin-arm64"
app="$out/Flow.app"
resources="$app/Contents/Resources"
runtime="$resources/llama"
# Electron's stock declarations include hardware Flow does not request.
for capability in AudioCapture BluetoothAlways BluetoothPeripheral Camera; do
  plutil -remove "NS${capability}UsageDescription" "$app/Contents/Info.plist"
done
mkdir "$runtime" "$resources/Licenses"
cp "$out/LICENSE" "$resources/Licenses/Electron.txt"
cp "$out/LICENSES.chromium.html" LICENSE docs/THIRD-PARTY.txt "$resources/Licenses/"
cp "$work/$llama_release/LICENSE" "$runtime/"

# The pinned server resolves these exact install names via @loader_path.
# Dereference version symlinks, leaving out the CLI tools and model files.
for binary in libggml{,-base,-blas,-cpu,-metal,-rpc}.1.dylib \
    libllama{,-common}.1.dylib libmtmd.1.dylib libllama-server-impl.dylib llama-server; do
  cp -L "$work/$llama_release/$binary" "$runtime/$binary"
  codesign --force --sign - "$runtime/$binary"
done
# The Electron framework's integrity digest and fuses changed after unpacking.
# Seal nested code before signing the enclosing bundle.
for bundle in "$app/Contents/Frameworks/"*.framework "$app/Contents/Frameworks/"*.app "$app"; do
  codesign --force --sign - "$bundle"
done
codesign --verify --strict --deep "$app"
"$runtime/llama-server" --version

mkdir "$work/image" "$volume"
mv "$app" "$work/image/Flow.app"
ln -s /Applications "$work/image/Applications"
dmg=Flow-Apple-Silicon.dmg
hdiutil create -volname Flow -srcfolder "$work/image" -fs HFS+ -format UDZO "$work/$dmg"
hdiutil verify "$work/$dmg"
hdiutil attach -readonly -nobrowse -mountpoint "$volume" "$work/$dmg"
mounted=true
[[ "$(readlink "$volume/Applications")" == /Applications ]]
codesign --verify --strict --deep "$volume/Flow.app"
hdiutil detach "$volume"
mounted=false

# Publish only verified local build outputs.
if [[ -e .desktop/Flow.app ]]; then mv .desktop/Flow.app "$work/previous.app"; fi
mv "$work/image/Flow.app" .desktop/
mv "$work/$dmg" .desktop/
(cd .desktop && shasum -a 256 "$dmg" > "$dmg.sha256")
