#!/usr/bin/env bash
# Builds the Chrome Web Store upload: dist/stylesnap-pro-v<version>.zip (manifest.json at zip root).
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$(node -p "require('./extension/manifest.json').version")
CFG=$(node -p "require('fs').readFileSync('./extension/config.js','utf8').match(/EXT_VERSION = \"([^\"]+)\"/)[1]")
if [ "$VERSION" != "$CFG" ]; then echo "manifest.json ($VERSION) and config.js ($CFG) versions differ" >&2; exit 1; fi
HP=$(node -p "JSON.stringify(require('./extension/manifest.json').host_permissions || [])")
if [ "$HP" != '["https://stylesnappro.vercel.app/*"]' ]; then echo "host_permissions must be exactly the StyleSnap site (got $HP)" >&2; exit 1; fi
if grep -q 'PASTE_STYLESNAP_' api/_lib/config.js; then echo "note: api/_lib/config.js still has placeholder Razorpay links (website side; the zip itself doesn't contain them)" >&2; fi
mkdir -p dist
OUT="dist/stylesnap-pro-v$VERSION.zip"
rm -f "$OUT"
(cd extension && zip -qr -X "../$OUT" . -x '.*' -x '__MACOSX/*')
echo "Built $OUT ($(du -h "$OUT" | cut -f1))"
unzip -l "$OUT" | tail -n +1 | head -40
