# StyleSnap Pro v3.0.0 — Testing & Chrome Web Store Publishing Checklist

## 0. Before you start (2 minutes)

- [ ] Website address: the extension uses the confirmed live domain `https://stylesnappro.vercel.app`. If it ever changes, edit **both** `SITE_ORIGIN` in `extension/config.js` and `content_scripts.matches` in `extension/manifest.json`.
- [ ] Use Chrome 116 or newer (`chrome://settings/help`).

## 1. Load the unpacked extension

1. Download the repo (or the `stylesnap_chrome_webstore_v3/` folder from the project files).
2. Open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. If v2.1.0 is loaded, **don't remove it yet**: click **Load unpacked** on top of it only if it's the same folder; otherwise remove v2 first (see test U3 below to verify the upgrade path separately).
5. Click **Load unpacked** and pick the `extension/` folder (the one that contains `manifest.json`).
6. Pin StyleSnap Pro from the puzzle-piece menu.
7. Check the card shows **3.0.0** and no red **Errors** button. Click **Service worker** → Console should be empty.

> After editing any file, press the ↻ reload icon on the card, then **reload the web page** you're testing (old HUD scripts keep running in already-open tabs).

## 2. Automated tests (optional, for developers)

```bash
node tests/unit/tailwind.test.mjs          # 17 converter + colour tests
node tests/e2e/e2e.mjs                      # 14 HUD + paywall checks in real Chromium (needs playwright)
cd tests/accuracy && npm install && npm test  # Tailwind v3/v4 accuracy benchmark
```

## 3. Manual feature tests

Use a few real sites: a Tailwind site (tailwindcss.com), a big app (github.com), a site with dialogs/fullscreen video (youtube.com), and a site with `<iframe>`s.

### On-page HUD
- [ ] H1. Click the toolbar icon → **Inspect page**. The popup closes and the HUD appears top-right.
- [ ] H2. Press **Alt+Shift+S** on another tab: the HUD toggles on; press again: it toggles off.
- [ ] H3. Hover elements: violet outline, pink margin, cyan padding, violet content area, and a label with tag + size. Moving fast stays smooth.
- [ ] H4. Hover an element at the very top, bottom, left and right edges of the window: the label flips/clamps and never goes off-screen.
- [ ] H5. Hover something under the HUD card: the card jumps to another corner. Drag the card by its header; double-click the header to re-dock. Minimize with `–`.
- [ ] H6. Click an element: pill shows **LOCKED ★**, outline turns cyan. The page does **not** react (links don't open, buttons don't fire, menus don't open).
- [ ] H7. **Space** unlocks/locks. **↑** selects the parent, **↓** the first child, **← →** siblings.
- [ ] H8. Scroll the page while locked: the overlay follows the element (including inside scrollable panels).
- [ ] H9. **Esc** closes the HUD and removes everything from the page.
- [ ] H10. On YouTube, press **C** and **T** while the HUD is open: captions and other site shortcuts must **not** trigger. Cmd/Ctrl+C still copies normally.
- [ ] H11. Open a modal/dialog or a fullscreen video, then launch the HUD: it stays visible above it.
- [ ] H12. Hover an `<iframe>`: the HUD explains frames can't be inspected.
- [ ] H13. Click the element tag line (`<button.btn>`) → selector copied. Click a colour swatch → colour copied.
- [ ] H14. Try a site with `* { font-family: Comic Sans !important }` or heavy global CSS: the HUD still looks correct.

### Popup
- [ ] P1. Fresh install: Inspect tab shows the empty state (no fake data).
- [ ] P2. After locking an element, reopen the popup: the element, specs, CSS and Tailwind show.
- [ ] P3. **Design system** tab: palette with roles and Tailwind names, fonts, type scale, radius and spacing chips. **Rescan** works.
- [ ] P4. On `chrome://extensions` or the Web Store, **Inspect page** shows a clear "can't inspect this page" message.

## 4. Paywall & edge-case tests (free tier)

- [ ] F1. Lock an element, press **C** five times: each copy works and the bar fills: "4 of 5 … 0 of 5 left".
- [ ] F2. 6th copy: blocked with "All 5 free copies used today". Clipboard unchanged.
- [ ] F3. **Multi-tab**: open the HUD in 3 tabs and alternate copies. Total successful copies across all tabs = 5.
- [ ] F4. **Reload/close tabs**: count persists. **Restart Chrome**: count persists.
- [ ] F5. **Reinstall** (signed in to Chrome with sync ON): remove the extension, load it again → still "0 of 5 left" today.
- [ ] F6. **DevTools tamper**: `chrome://extensions` → StyleSnap → *service worker* → Console:
  `chrome.storage.local.set({ssp_quota:{date:"<today>",used:0,hi:"<today>",tag:"x"}})` then reopen the popup → still 0 left (forged record counts as spent).
- [ ] F7. **Clock rollback**: after using copies, set the computer clock to yesterday, then back to today → count does not reset.
- [ ] F8. **Midnight**: next calendar day (local time) → 5 new copies.
- [ ] F9. **Tailwind teaser**: Tailwind tab shows exactly 3 classes + "🔒 +N more · Pro". Press **T** → nothing copied, upsell toast. Inspect the HUD in DevTools (Elements panel, `#shadow-root (closed)`) and `chrome.storage.local.get(null)` → only the 3 classes exist anywhere.
- [ ] F10. **Assets** tab and **Alt** rulers show the Pro lock. **Export** buttons in Design system → Pro tab.
- [ ] F11. **Clipboard blocked** (e.g. inside a sandboxed iframe or a page with a strict permissions policy): message says the copy wasn't counted, and the count is unchanged.
- [ ] F12. Price: with your timezone set to India the Pro tab shows **₹299** only; set timezone to e.g. America/New_York and restart Chrome → **$19** only. Never both.

## 5. License tests

- [ ] L1. Fake IDs are rejected: `pay_aaaaaaaaaaaaaa`, `pay_12345678901234`, `pay_TestABCdef1234`.
- [ ] L2. The leaked v2 keys `TSPRO-IND1-2026-1AFB` and `TSPRO-PRO9-8842-1145` are rejected.
- [ ] L3. Forged storage: service-worker console
  `chrome.storage.local.set({ssp_license:{v:3,email:"a@b.co",paymentId:"pay_Ab3dE5fG7hJ9kL",kind:"razorpay",deviceId:"x",source:"local",activatedAt:"2026-01-01",tag:"x"}})` → popup still FREE, and the object is deleted.
- [ ] L4. Activate with your real Razorpay receipt (email + `pay_…`) → **PRO** chip, License tab shows masked email. Any open HUD switches to PRO within a second without reload.
- [ ] L5. Pro: unlimited **C**, **T** copies full Tailwind, v3/v4 switch changes names (e.g. `shadow` → `shadow-sm`, `bg-gradient-to-r` → `bg-linear-to-r`).
- [ ] L6. Pro: lock an element, hold **Alt**, hover a neighbour → pink distance lines with pixel values; hover a parent → inner distances on 4 sides.
- [ ] L7. Pro: lock an icon → Assets → **Save** downloads an `.svg` that opens correctly in a browser; **Copy** gives SVG markup. Images: **Save** downloads, or opens in a new tab if the server blocks cross-origin download.
- [ ] L8. Pro: Design system → `:root CSS` downloads `<site>-variables.css`, `Tokens JSON` downloads `<site>-tokens.json` (valid JSON), `Tailwind v4` copies an `@theme` block.
- [ ] L9. License tab → **Remove license** (click twice) → back to FREE.
- [ ] L10. Website sync: on the StyleSnap website, activate with the same receipt → the extension unlocks without opening the popup. On any **other** `*.vercel.app` site, a fake `localStorage.stylesnap_pro_license` does nothing.

## 6. Upgrade path from v2.1.0 (U-tests)

- [ ] U1. Load v2.1.0, use 3 copies today, then replace the folder with v3.0.0 and reload → "2 of 5 left" (count carried over).
- [ ] U2. A v2 license with a valid `pay_…` ID and email migrates to v3 Pro.
- [ ] U3. A v2 license with a made-up signature only (`signature:"SSPRO-"`) does **not** migrate.

## 7. Package

```bash
./tools/package-extension.sh
# → dist/stylesnap-pro-v3.0.0.zip  (manifest.json at the zip root)
```

The script refuses to build if `manifest.json` and `config.js` versions differ or if `host_permissions` is anything other than `https://stylesnappro.vercel.app/*` (needed to call `/api/verify-payment`). (Manual alternative: open the `extension/` folder, select all files inside it, and zip them. Don't zip the folder itself.)

## 8. Publish on the Chrome Web Store

1. Go to the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) with the Arthnode Systems Google account. First time: pay the one-time US$5 registration fee and turn on 2-step verification.
2. **Add new item** (or open the existing item → **Package → Upload new package**) and upload `dist/stylesnap-pro-v3.0.0.zip`.
3. **Store listing**
   - Title: *StyleSnap Pro — CSS, Tailwind & Design Token Inspector*
   - Summary (≤132 chars): *Hover any element to inspect CSS, convert to Tailwind v3/v4, measure spacing, and export a page's colors and fonts as tokens.*
   - Category: **Developer Tools**. Language: English.
   - Icon: `extension/icons/icon128.png`.
   - Screenshots: at least 1, up to 5, **1280×800** (HUD locked on a real site, Tailwind tab, Alt rulers, popup Design system, Pro tab). Small promo tile **440×280** (optional, recommended).
   - Description: lead with the free tier (unlimited hover, 5 clean CSS copies a day), then Pro (₹299 / $19 one-time lifetime). Do not show both prices side by side in screenshots.
4. **Privacy practices** tab
   - Single purpose: *Inspect the CSS of web page elements and convert it to Tailwind classes and design tokens.*
   - `activeTab`: *Runs the inspector only on the tab where the user clicks the toolbar button or presses the shortcut.*
   - `scripting`: *Injects the inspector overlay and the page colour/font scanner into that tab.*
   - `storage`: *Saves settings, the last inspected element, the daily free-copy counter and the license status.*
   - Host permission `https://stylesnappro.vercel.app/*`: *Our own website. The extension calls our /api/verify-payment endpoint to confirm a Pro purchase with Razorpay (restore purchase), and reads the license a user activated on our site so the extension unlocks automatically. No other sites are accessed.*
   - Remote code: **No, I am not using remote code.**
   - Data usage: declare **Authentication information** (Razorpay payment ID + checkout email + a random per-install device ID, sent to our own server only to verify the purchase) and certify it isn't sold or used for unrelated purposes. No browsing data or page content is collected.
   - Privacy policy URL: the website's `#legal` privacy section (must be live before submitting).
5. **Distribution**: Public, all regions. Pricing: Free (payments happen on your website via Razorpay).
6. **Submit for review.** Typical review is 1–3 days; first submissions and permission changes can take longer.
7. When approved, copy the store URL and send it to me for Phase 2 (`CHROME_WEBSTORE_URL` on the website), and copy the **extension ID** into the `ALLOWED_EXTENSION_IDS` Vercel env var (optional CORS pinning).

### Later updates
Bump `version` in **both** `manifest.json` and `config.js`, run `./tools/package-extension.sh`, then **Package → Upload new package** → **Submit for review**. Existing users update automatically.
