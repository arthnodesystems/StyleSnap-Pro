#!/usr/bin/env bash
# Builds the Chrome Web Store upload: dist/stylesnap-pro-v<version>.zip (manifest.json at zip root).
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$(node -p "require('./extension/manifest.json').version")
CFG=$(node -p "require('fs').readFileSync('./extension/config.js','utf8').match(/EXT_VERSION = \"([^\"]+)\"/)[1]")
if [ "$VERSION" != "$CFG" ]; then echo "manifest.json ($VERSION) and config.js ($CFG) versions differ" >&2; exit 1; fi
if grep -q '"host_permissions"' extension/manifest.json; then echo "host_permissions must not ship" >&2; exit 1; fi
mkdir -p dist
OUT="dist/stylesnap-pro-v$VERSION.zip"
rm -f "$OUT"
(cd extension && zip -qr -X "../$OUT" . -x '.*' -x '__MACOSX/*')
echo "Built $OUT ($(du -h "$OUT" | cut -f1))"
unzip -l "$OUT" | tail -n +1 | head -40
