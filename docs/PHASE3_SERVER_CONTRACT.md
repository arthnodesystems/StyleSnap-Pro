# Phase 3: live payment verification (`/api/verify-payment`)

Status: **live code**. `SERVER_VERIFICATION.enabled = true` in `extension/config.js` and `SITE.serverVerification.enabled = true` in `assets/js/site.js`. It starts working the moment the Vercel environment variables below are set.

## Where things live

| What | File |
|---|---|
| Razorpay Payment Page links (`INR_LINK`, `USD_LINK`) | `api/_lib/config.js` (**the only place**) |
| `/buy/inr`, `/buy/usd` → Razorpay redirect | `api/checkout.js` + `rewrites` in `vercel.json` |
| Verification endpoint | `api/verify-payment.js` |
| Extension client | `extension/lib/license.js` → `verifyLicenseWithServer()`; `extension/background.js` |
| Website client | `assets/js/site.js` → `verifyWithServer()` |
| Tests | `tests/api/verify-payment.test.mjs`, `tests/e2e/e2e.mjs`, `tests/website/site.e2e.mjs` (all use `tests/helpers/razorpay-mock.mjs`) |

## Environment variables (Vercel only, never in client code)

| Name | Required | Notes |
|---|---|---|
| `RAZORPAY_KEY_ID` | yes | `rzp_live_…` from Razorpay → Account & Settings → API Keys |
| `RAZORPAY_KEY_SECRET` | yes | shown once when the key is generated |
| `LICENSE_SIGNING_SECRET` | yes | ≥ 32 chars. `node tools/generate-license-keys.mjs` |
| `FOUNDER_KEYS` | no | comma-separated `SSPRO-XXXX-XXXX-XXXX` promo / reviewer keys. `node tools/generate-license-keys.mjs 3` |
| `PRODUCT_CHECK` | no | `log` (default), `strict` or `off`. In `strict`, the payment's description or notes must contain `PRODUCT_TAG`, so receipts for other products on the same Razorpay account (TableSnap) can't unlock StyleSnap. Switch to `strict` after the first real StyleSnap payment's log line shows the tag is present. |
| `PRODUCT_TAG` | no | default `stylesnap` |
| `ALLOWED_EXTENSION_IDS` | no | the published Chrome extension ID, to pin CORS. Empty = any `chrome-extension://` origin (safe: CORS isn't the security boundary). |

## Request

`POST https://stylesnappro.vercel.app/api/verify-payment`

```json
{ "paymentId": "pay_Nq8Zt2LmXv4RcW", "email": "buyer@example.com", "deviceId": "SSP-A5F8-73EA-FD21", "product": "stylesnap-pro", "client": "extension", "version": "3.0.0" }
```

`paymentId` may also be a founder key. Only keys listed in `FOUNDER_KEYS` work; the old public checksum no longer unlocks anything.

## Server checks

1. Input shape (email, `SSP-…` device ID, `pay_` + 14 chars or founder format). Bad input never reaches Razorpay.
2. `GET https://api.razorpay.com/v1/payments/{paymentId}` with Basic auth.
3. Not refunded (`status`, `amount_refunded`, `refund_status`).
4. `status` is `captured` or `authorized`.
5. Currency INR with `amount ≥ 29900`, or USD with `amount ≥ 1900`. Anything else is `amount_mismatch`.
6. Email matches the payment's email (case-insensitive) when Razorpay has one.
7. Optional product tag check (`PRODUCT_CHECK`).
8. Returns a token signed with HMAC-SHA256.

## Responses

| Status | Body | Client behaviour |
|---|---|---|
| 200 | `{ ok: true, token, plan: "lifetime", kind }` | Unlock, store token |
| 400 | `bad_request` | Activation error |
| 402 | `not_captured` | "Payment hasn't completed yet" |
| 403 | `refunded` / `amount_mismatch` / `email_mismatch` / `wrong_product` | Activation error; on a re-check the license is removed |
| 404 | `not_found` | Activation error; on a re-check the license is removed |
| 429 / 5xx | `rate_limited` / `server_misconfigured` / `razorpay_unavailable` | "Try again"; existing licenses keep working for 21 days |

## Token

`base64url(JSON payload) + "." + base64url(HMAC-SHA256(LICENSE_SIGNING_SECRET, first segment))`

Payload: `{ v: 1, prod: "stylesnap-pro", pid, dev, plan: "lifetime", kind, cur?, st?, iat, ehash }` (`ehash` = sha256 of the email, so no email is stored in the token).

The secret never ships, so clients only check the token's shape and that it names their payment and device. Authority comes from the live HTTPS answer. The extension re-confirms with the server every 3 days (`recheckAfterDays`), so a payment refunded later, or a hand-made storage record, loses Pro automatically. If the server is unreachable a verified license keeps working for 21 days (`offlineGraceDays`).

## Known limits (honest)

- Anyone can share their payment ID **and** email with a friend. Stopping that needs a per-payment device counter in a database (Vercel KV / Upstash). The token already carries the device ID, so adding it later only touches the server.
- Anyone who edits the extension's own source can bypass any client check. That's true of every client-side paywall; the server check is what keeps the honest majority honest and fake receipts out.

## CORS

`OPTIONS` and `POST` answer `Access-Control-Allow-Origin` for `https://stylesnappro.vercel.app` and `chrome-extension://<id>` (optionally pinned with `ALLOWED_EXTENSION_IDS`). The extension also has `host_permissions` for `https://stylesnappro.vercel.app/*`, so its service worker can call the API regardless.
