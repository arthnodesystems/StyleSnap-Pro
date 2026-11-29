# StyleSnap Pro v2.1.0 — Code, Security & UX Audit

Scope: every file in the v2.1.0 Chrome Web Store package (`manifest.json`, `popup.html`, `popup.css`, `popup.js`, `sync.js`, `icons/`) and the rules in `stylesnap_pro_claude_handoff.md`. The website (`index.html`) was read only to check that license logic matches; it is not changed in Phase 1.

**Note on `inspector.js`:** the handoff lists it as a separate file, but it is not in the upload or the GitHub repo. In v2.1.0 the whole HUD lives inside `popup.js` as `injectShadowHudInspector()` and is injected with `chrome.scripting.executeScript({ func })`. Everything below that mentions the HUD refers to that function. v3.0.0 moves it into a real `inspector.js`.

Severity: **Critical** = lets anyone get Pro or unlimited copies for free, or breaks a core feature. **High** = wrong output or a broken flow users will hit. **Medium** = edge cases and polish. **Low** = cleanup.

---

## 0. The honest bottom line on "bypass-proof"

No check that runs only on the user's computer can be made bypass-proof. The extension's source ships to every user and can be read in `chrome://extensions` → *Inspect views*, edited as an unpacked copy, or stepped through in DevTools. A determined person can always patch out a client-side check.

What we *can* do, and what v3.0.0 does:

1. **Remove every trivial bypass** (the ones below that take one line in DevTools).
2. **Make casual tampering fail closed** (hand-edited storage is detected and treated as "no license / quota spent").
3. **Move the real decision to the server.** In Phase 3, Razorpay confirms the payment on Vercel and the server returns a token signed with a private key only Vercel has. The extension can verify that signature but cannot forge it, so a typed-in fake receipt stops working, and one receipt can be limited to N computers. v3.0.0 ships the `verifyLicenseWithServer()` hook and token verification already wired; Phase 3 only has to build the endpoint and flip `SERVER_VERIFICATION.enabled`.

Even after Phase 3, someone who edits the extension code can still unlock their own copy. That is true of every paid browser extension; the goal is to make paying the easiest path, not to make cracking impossible.

---

## 1. Paywall bypass & quota-reset vectors

| # | Severity | Vector | Where | How it works today | v3.0.0 fix |
|---|---|---|---|---|---|
| P1 | **Critical** | Any object unlocks Pro | `popup.js` `isStoredLicenseValid()` | Ends with `lic.signature === expected \|\| lic.signature.startsWith("SSPRO-")`. In the popup's DevTools: `chrome.storage.local.set({stylesnap_license_data:{unlocked:true,signature:"SSPRO-"}})` → Pro forever. | Signature shortcut removed. A license must have a valid email, a valid receipt and a SHA-256 integrity tag; anything else is deleted on read. Tested. |
| P2 | **Critical** | Any `*.vercel.app` site can grant Pro | `manifest.json` + `sync.js` | `sync.js` runs on **every** `*.vercel.app` site (anyone can deploy one for free) and copies `localStorage.stylesnap_pro_license` into extension storage if the signature starts with `SSPRO-`. | `sync.js` only runs on the StyleSnap site origin. It forwards just email + payment ID; the service worker checks the sender origin and re-validates everything (server-verified in Phase 3). |
| P3 | **Critical** | Leaked master keys | `popup.js` `verifyFounderKey()` | `TSPRO-IND1-2026-1AFB` and `TSPRO-PRO9-8842-1145` are hard-coded and always accepted; the `TSPRO-` (TableSnap) prefix is also accepted. Anyone reading the source has two working keys. | Hard-coded keys and the `TSPRO-` prefix removed. Tested. **Treat both keys as public** and do not reuse them in TableSnap either. |
| P4 | **Critical** | Any random-looking `pay_` ID unlocks Pro | `verifyRazorpayPaymentId()` (popup + website) | The check is format + entropy only. `pay_` + 14 random mixed-case letters/digits passes, so the receipt field accepts made-up IDs. | v3 tightens the check (runs, sequences, more blocked words) but **this cannot be fixed on the client**. Phase 3 server verification is the fix: Razorpay must confirm the ID was captured for the right amount. |
| P5 | **Critical** | Founder key checksum is public and tiny | `verifyFounderKey()` | The algorithm and salt are in the source; the checksum is 4 characters (≈1.7M combinations for base-36), brute-forceable in milliseconds even without reading the code. | Kept for v2 compatibility (so keys you already issued keep working) but flagged. In Phase 3, founder keys should be issued and checked by the server like payments. |
| P6 | **High** | Extension and website disagree on the math | `popup.js` vs `index.html` | Founder checksum: popup uses base-16, website uses base-36. License signature: popup 6 hex chars, website 4 base-36 chars. So a key valid on the website fails in the extension, and website-synced licenses only worked *because of* bypass P1. | One shared implementation in `lib/license.js`, matching the website byte-for-byte. Website-synced licenses are re-validated, not trusted. |
| P7 | **High** | Quota reset by editing storage | `popup.js`, HUD | `chrome.storage.local.set({stylesnap_daily_quota:{date:…,used:0}})` + the same for `sync` resets the 5/day counter. | Quota records carry an integrity tag; a hand-edited record counts as **spent** for the day. Tested. (A user who also reads the source can recompute the tag; see §0.) |
| P8 | **High** | Multi-tab abuse | HUD | Each HUD gets a *snapshot* of `copiesUsed` at launch and counts locally. Open the HUD in 5 tabs → 5 × 5 = 25 copies; tabs overwrite each other's counter. | The service worker owns the counter. Every copy asks it first; requests are serialized, so 8 attempts across 2 tabs yield exactly 5 copies. Tested. |
| P9 | **High** | Popup reset bug | `popup.js` DOMContentLoaded | Reads `sync \|\| local`; if the sync record is from yesterday it resets to 0 **even when local has today's count**. | All three stores (local, sync, session) are read and the max for today wins. |
| P10 | **Medium** | Reinstall reset | storage | `chrome.storage.sync` survives uninstall only when the user is signed in to Chrome with sync on. Without Chrome sync, sync storage is local and is wiped on uninstall. | Same limitation remains (no way around it without a server). Documented. Tested that clearing `local` keeps the count via `sync`. |
| P11 | **Medium** | Clock rollback / UTC drift | `todayKey()` | Uses `toISOString()` (UTC), so in India the "day" resets at 5:30 AM, and the website uses local dates. Moving the clock back to yesterday-then-today yields fresh quotas. | Local calendar date (`YYYY-MM-DD`) everywhere. The latest date ever seen is stored; moving the clock backwards keeps using that day's count. Moving it *forward* still grants a new day (needs server time to stop). |
| P12 | **High** | Full Tailwind leaks to free users | HUD + popup | The HUD computes the full class string, keeps it in `lastPayload.tailwind`, and **saves it to `chrome.storage.local.stylesnap_last_element`**. The popup also holds it in memory. Free users can read it from storage in DevTools. | Free tier: the converter stops at 3 classes and only counts the rest. The full string is never assembled, never in the DOM, never in storage (the service worker also truncates before saving). Tested. |
| P13 | **Medium** | Shadow DOM is `open` | HUD | `document.querySelector('#__stylesnap_shadow_host').shadowRoot` gives page scripts full read access to the HUD (including copied CSS). | `closed` shadow root on a custom element. DevTools can still see it, which is why P12 matters more. |
| P14 | **Medium** | Pro is a JS argument | `launchOnPageHud()` | `isPro` is passed as an argument into the page; Pro actions don't re-check. | Every Pro action (Tailwind copy, asset save, token export) asks the service worker at the moment of use. |
| P15 | **Low** | URL auto-unlock | website | `?razorpay_payment_id=pay_…` with any well-formed ID unlocks the website and, via sync, the extension. | Extension no longer trusts what the website stores (P2). The website side is Phase 2/3. |

---

## 2. Functional bugs

| # | Severity | Bug | Fix in v3.0.0 |
|---|---|---|---|
| B1 | **Critical** | Upgrade button, quota-reached redirect and `buyLink` all point to `tablesnap-lyart.vercel.app` (the TableSnap site). The handoff's Razorpay links are also TableSnap's. | Every URL lives in `config.js`. Unlock opens the StyleSnap pricing page; the dedicated Razorpay pages come in Phase 3. |
| B2 | **High** | Copy is counted **before** the clipboard write, with no error handling. If the page blocks the clipboard (iframes, permissions policy, unfocused tab) the user loses a free copy and sees "Copied". | Clipboard API with `execCommand` fallback; if both fail the copy is refunded (one-time ticket, 15 s window, same tab). |
| B3 | **High** | Click blocking only intercepts `click`. `pointerdown`/`mousedown`/`mouseup` still reach the page, so React/Vue handlers, dropdowns, drag-and-drop and focus changes fire while "inspecting". | All pointer/mouse/click/touch events are stopped in the capture phase. Tested: links don't navigate, page handlers don't fire. |
| B4 | **High** | Overlay doesn't follow scroll or resize. A pinned element scrolls away and the laser box stays put. | Overlay is redrawn in `requestAnimationFrame` on scroll (capture phase, so nested scrollers count), resize and pointer moves. |
| B5 | **High** | Colours in modern syntax break. `rgbToHex()` only understands `rgb()`. Sites using `oklch()`, `color(srgb …)`, `lab()` (all Tailwind v4 sites) report `#000000`. | New colour engine parses rgb/rgba/hex/`color(srgb)`/oklab/oklch directly and falls back to canvas for anything else. Tested with Tailwind v4 output. |
| B6 | **High** | Fixed-position offset bug. The host is `position:fixed` inside `<html>`. If the page puts `transform`, `filter`, `perspective` or `contain` on `html`/`body`, fixed children are positioned relative to that box and the overlay lands in the wrong place. | HUD is placed in the browser's top layer with the Popover API, which ignores ancestor transforms. |
| B7 | **High** | z-index collisions. `z-index: 2147483647` loses to page elements with the same value that come later in the DOM, and to anything in the top layer (`<dialog>.showModal()`, popovers, fullscreen video). | Top layer + re-raise when the page opens a dialog/popover or goes fullscreen. |
| B8 | **High** | Style leaks **into** the HUD. Inherited properties (font, color, line-height, letter-spacing, direction, text-transform) cross the shadow boundary, and the host is a `<div>` that site rules like `div { display:none !important }` can hit. | Host is a custom element with `all: initial` and every property set `!important` inline; the shadow root resets inheritance. |
| B9 | **High** | Not 60 fps. `getComputedStyle` + string building run on **every** `mousemove` (hundreds per second), plus a 40 ms CSS transition on the box. | Heavy work runs once per *new* element; drawing runs once per animation frame with `transform` only. |
| B10 | **High** | Tailwind output is mostly arbitrary values: `text-[14px]`, `p-[12px_24px]`, `text-[#ffffff]`, `rounded-[12px]`. No gap, flex-direction, borders, shadows, gradients, grid, sizing or typography scale. | New engine (see §4). Measured against real Tailwind: 95.7% of authored v3 classes and 95.2% of v4 classes reproduced exactly, with 2–3 extra classes across the whole fixture. |
| B11 | **Medium** | `className` on SVG elements is an `SVGAnimatedString`; the label code handles it but class lists elsewhere don't. Hovering icons shows no classes. | `getAttribute("class")` fallback everywhere. |
| B12 | **Medium** | Web components: hovering inside a shadow root only ever reports the host element. | `composedPath()` for open roots and `chrome.dom.openOrClosedShadowRoot()` for **closed** roots. Tested on a closed-shadow custom element. |
| B13 | **Medium** | iframes: hovering one just reports `<iframe>` with no explanation. | HUD says cross-origin frames can't be inspected and suggests opening the frame in its own tab. |
| B14 | **Medium** | `Esc` is the only shortcut; any letter key you press still goes to the page (YouTube `c` = captions, GitHub `t` = file finder). | Space / C / T / ↑ ↓ ← → / Alt / Esc, all swallowed in the capture phase so the page never sees them; ignored while typing in a page input or when Ctrl/Cmd is held (so Cmd+C still works). Tested. |
| B15 | **Medium** | Restricted pages: only `chrome://` is checked. `chrome-extension://`, `edge://`, `about:`, `view-source:`, the Web Store, PDFs and `file://` throw a generic error. | Specific message per case, including how to enable file URLs. |
| B16 | **Medium** | Palette scanner reads only the first 250 elements (mostly header), ignores black and white (often the real brand colours), counts by frequency not area, and doesn't merge near-duplicates. | TreeWalker over up to 4,000 visible elements, weighted by painted area and text length, OKLab clustering, role detection (background / foreground / primary / accent / border). |
| B17 | **Medium** | `:root` export is just `--brand-color-1..n` copied to the clipboard; no fonts, sizes, radii or shadows, no file download, no JSON. Free users fall back to fake demo colours (`#7C3AED, #EC4899, #38BDF8`). | `:root` CSS download, W3C Design Tokens JSON download, Tailwind v4 `@theme` block. Real scan data only. |
| B18 | **Medium** | `navigator.clipboard.writeText` promises are not awaited in the HUD; failures are silent. | Awaited everywhere with fallback and user feedback. |
| B19 | **Low** | Device ID is 4 hex chars from `Math.random()` (65k values; collisions likely across a user base) and is copied into `sync`, so every computer on the profile shares one ID. | 48-bit ID from `crypto.getRandomValues`, stored per install in `local` only. |
| B20 | **Low** | `showToast` timers stack, so rapid copies flicker the toast off early. | Each new toast cancels the previous timer. |

---

## 3. Security & Manifest V3 compliance

| # | Severity | Finding | Status |
|---|---|---|---|
| S1 | **High** | **HTML injection in the popup.** Font names from the inspected page are written with `innerHTML` (`row.innerHTML = '<strong>' + f.name + …`). A page with `font-family: "<a href=…>Activate here</a>"` can inject markup into the extension popup. MV3's CSP blocks scripts, so this is not code execution, but it allows fake UI/phishing links inside a trusted surface. | Fixed: every page-controlled string uses `textContent`. |
| S2 | **High** | **Over-broad host access.** The `*.vercel.app` content script means the install prompt warns "Read and change your data on all vercel.app sites", which hurts installs and review. | Fixed: one exact origin. |
| S3 | **Medium** | No explicit `content_security_policy`. The MV3 default is fine, but stating it documents intent for Web Store review. | Added `script-src 'self'; object-src 'self'; base-uri 'none'; form-action 'none'`. |
| S4 | **Medium** | No message-sender checks (there was no background script). | Service worker checks `sender.id`, distinguishes extension pages from content scripts, and only accepts website sync from the StyleSnap origin. Activation and deactivation are popup-only. |
| S5 | **Low** | Fonts: the HUD claims Space Grotesk / Plus Jakarta / JetBrains Mono but loads none (falls back to system fonts); the popup doesn't load them either. | Fonts bundled locally (SIL OFL, licences included). The popup uses `@font-face`; the HUD gets the bytes from the service worker, so no `web_accessible_resources` (which would let sites detect the extension) and no network requests. |
| S6 | ✅ | Permissions are `activeTab`, `scripting`, `storage` only. No inline scripts, no `eval`, no remote code. | Kept. v3 adds a keyboard **command** (no permission needed). Phase 3 verification uses CORS on the Vercel endpoint, so **no new host permission** is needed. |
| S7 | ✅ | Privacy: all inspection is local. | Kept. The only network call v3 can ever make is the Phase 3 license check (payment ID, email, device ID, version), and it's off until you enable it. Update the privacy policy when Phase 3 ships. |

---

## 4. Tailwind conversion accuracy

v2 output for a typical button: `inline-flex items-center font-semibold text-[14px] text-[#ffffff] bg-[#7c3aed] p-[12px_24px] rounded-[12px]`

v3.0.0 output for the same button: `flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-violet-600 text-sm font-semibold text-white shadow-lg`

What the new engine does:
- Standard spacing scale (`p-4`, `px-6 py-3`, `-mt-2`, `mx-auto` detection), v3 fixed scale vs v4 any half-step.
- Full v3 **and** v4 palettes (v4 is OKLCH); nearest colour by perceptual distance (OKLab), opacity modifiers (`bg-cyan-500/15`), clean `bg-[#1a1a2e]` fallback.
- Typography scale with default line-heights (`text-sm` already implies 20px), `leading-*`, `tracking-*`, weights, custom fonts as `font-['Space_Grotesk']`.
- Radius, shadow, blur names that differ between v3 and v4 (`rounded` vs `rounded-sm`, `shadow` vs `shadow-sm`, `shadow-inner` vs `inset-shadow-sm`, `bg-gradient-to-r` vs `bg-linear-to-r`).
- Gradients (`from-/via-/to-`), borders per side, `truncate`, grid columns, flex child (`flex-1`, `shrink-0`), `size-*`, `max-w-*`, transitions, cursor, SVG fill/stroke.
- Idiomatic inheritance: typography equal to the parent is left on the parent, like a human would write it.
- Ignores Tailwind's own transparent ring/shadow layers when matching shadows.

Benchmark (`tests/accuracy`): the fixture page is compiled with real Tailwind 3.4.17 and 4.1.11, rendered in Chromium, and every element is converted back from its computed style.

| | Authored classes reproduced exactly | Extra classes |
|---|---|---|
| Tailwind v3.4 | 220 / 230 (95.7%) | 2 |
| Tailwind v4.1 | 219 / 230 (95.2%) | 3 |

The remaining misses are things computed style cannot reveal: `inline-flex` inside a flex parent is reported by the browser as `flex`, and typography set on a container without its own text.

---

## 5. UI/UX weaknesses (v2.1.0)

**On-page HUD**
- Fixed in the top-right corner; covers whatever you inspect there and can't be moved. → *Draggable, auto-moves to the free corner, double-click header to re-dock, minimizable.*
- Tag label clips off the top/left/right edge. → *Flips below, pins inside, clamps horizontally.*
- No box-model view; "Box Size" is the only geometry. → *Live margin/padding/content overlay on the page plus a DevTools-style box-model diagram in the HUD.*
- Tailwind teaser is a comment inside the CSS box. → *Separate Tailwind tab with v3/v4 switch; free users see 3 real classes plus "+N more · Pro".*
- No feedback when the quota runs out besides a new tab opening unexpectedly. → *Quota bar, clear "resets tonight" state, one-click upgrade showing the single regional price.*
- "PINNED ★" vs spec "LOCKED ★"; unpin only by clicking somewhere random. → *LOCKED ★, Space toggles, click the locked element to release, ↑/↓/←/→ to walk the DOM.*
- No way to copy a selector or a single colour. → *Click the element tag to copy a stable CSS selector; click a swatch to copy its colour.*
- No rulers, no assets. → *Alt rulers and SVG/asset grabber (Pro).*

**Popup**
- Placeholder content (a fake `<button>.hero-cta` and fake CSS) is shown before anything is inspected, which looks like real data. → *Proper empty state with instructions.*
- Paywall card and activation form are always visible, even on the inspect tab, pushing content down. → *Dedicated Go Pro / License tab.*
- Badge text "FREE (5/5 COPIES TODAY)" is long and wraps. → *Short plan chip + quota bar.*
- Colour scanner shows hex only; no Tailwind names, roles or typography sizes. → *Swatches with role + Tailwind name, font list, type scale, radius and spacing scales.*
- No keyboard shortcut to open the HUD. → *Alt+Shift+S (configurable in chrome://extensions/shortcuts).*
- Licence state can't be removed or inspected. → *License tab with masked email, receipt type, activation date, verification source, and remove.*

---

## 6. What still needs you (outside Phase 1)

1. **Website origin.** v3.0.0 uses the confirmed live domain `https://stylesnappro.vercel.app`. If the domain ever changes, change `SITE_ORIGIN` in `extension/config.js` and the `matches` line in `manifest.json` (both must match).
2. **Phase 3** builds `/api/verify-payment`, the dedicated Razorpay pages and the signing key, then sets `SERVER_VERIFICATION.enabled = true`. Contract: `docs/PHASE3_SERVER_CONTRACT.md`.
3. **Revoke** the two leaked `TSPRO-…` keys everywhere they are still honoured (TableSnap).
