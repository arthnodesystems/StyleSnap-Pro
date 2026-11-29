# StyleSnap Pro (by Arthnode Systems)

On-page CSS, Tailwind & design-token inspector for Chrome (Manifest V3), plus its companion website.

| Path | What it is |
|---|---|
| `extension/` | Chrome extension v3.0.0. Load this folder unpacked, or zip its contents for the Web Store. |
| `index.html` | Companion website (Phase 2 will rebuild it). |
| `docs/AUDIT.md` | Phase 1 audit of v2.1.0: bugs, paywall bypasses, security, UX. |
| `docs/TESTING_AND_PUBLISHING.md` | Load-unpacked steps, manual test checklist, packaging and Chrome Web Store submission. |
| `docs/PHASE3_SERVER_CONTRACT.md` | The `/api/verify-payment` contract the extension already calls. |
| `tests/` | Unit tests, end-to-end paywall/HUD tests, Tailwind accuracy benchmark. |
| `tools/` | `package-extension.sh` (Web Store zip), `generate-license-keys.mjs` (Phase 3 signing keys). |

## Extension layout

```
extension/
  manifest.json      MV3: activeTab, scripting, storage only; Alt+Shift+S command
  config.js          every URL, price label, limit and the Phase 3 server switch
  background.js      service worker: entitlement, atomic daily quota, activation, HUD injection
  inspector.js       Shadow-DOM HUD (closed root, top layer, rAF overlay, rulers, assets)
  scanner.js         full-page design-system scanner
  popup.html/css/js  popup: last element, design system + token export, Pro/license
  sync.js            website → extension license bridge (StyleSnap origin only)
  lib/color.js       colour parsing (rgb/hex/oklch/oklab/color()), OKLab, Tailwind v3+v4 palettes
  lib/cssgen.js      computed-style snapshot + clean CSS
  lib/tailwind.js    CSS → Tailwind v3/v4 standard-scale converter
  lib/license.js     receipt checks, storage integrity tags, verifyLicenseWithServer()
  fonts/             Space Grotesk, Plus Jakarta Sans, JetBrains Mono (SIL OFL)
```

## Quick commands

```bash
node tests/unit/tailwind.test.mjs
node tests/e2e/e2e.mjs
./tools/package-extension.sh
```
