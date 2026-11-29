#!/usr/bin/env bash
# Copies the extension's shared inspection engine (colour, clean CSS, Tailwind, scanner) and fonts
# into the website, so the Live HUD Studio runs exactly the same code as the extension.
# Run after changing anything in extension/lib/, extension/scanner.js or extension/fonts/.
# `node tests/website/engine-sync.test.mjs` fails if the copies drift.
set -euo pipefail
cd "$(dirname "$0")/.."
cp extension/lib/color.js extension/lib/cssgen.js extension/lib/tailwind.js extension/scanner.js assets/js/engine/
cp extension/fonts/*.woff2 assets/fonts/
echo "Website engine synced from extension/ (v$(node -p "require('./extension/manifest.json').version"))"
