# Phase 3: Razorpay Checkout + server verification

Buyers pay in an in-page Razorpay Checkout popup on https://stylesnappro.vercel.app and Pro unlocks automatically. A **Restore purchase** form (email + `pay_…`) covers second computers and the extension popup.

## Flow

```
Buy button / extension Upgrade (/?checkout=1)
  → POST /api/create-order { currency: "INR" | "USD" }      price fixed on the server
  ← { orderId, amount, currency, keyId, name, description }
  → Razorpay Checkout popup (checkout.js) → buyer pays
  ← handler { razorpay_order_id, razorpay_payment_id, razorpay_signature }
  → POST /api/verify-payment { …those three, deviceId }
  ← { ok, token, paymentId, email }  → license saved → STYLESNAP_PRO_SYNC → extension unlocks
```

## Files

| What | File |
|---|---|
| Prices (INR 29900 paise, USD 1900 cents) and checkout branding | `api/_lib/config.js` (the only place) |
| Order creation | `api/create-order.js` |
| Verification (checkout + restore) | `api/verify-payment.js` |
| Shared helpers (CORS, Razorpay client, rate limit) | `api/_lib/http.js` |
| Website checkout + restore | `assets/js/site.js` (`startCheckout`, `finishCheckout`, `activate`) |
| Extension | `extension/config.js` (`CHECKOUT_URL`, `SERVER_VERIFICATION`), `extension/lib/license.js` |
| Tests | `tests/api/verify-payment.test.mjs`, `tests/e2e/e2e.mjs`, `tests/website/site.e2e.mjs`, mock in `tests/helpers/razorpay-mock.mjs` |

## Environment variables (Vercel only)

| Name | Required | Notes |
|---|---|---|
| `RAZORPAY_KEY_ID` | yes | `rzp_live_…`. Also sent to the browser by `/api/create-order` (Razorpay requires the key id client-side; it is not secret). |
| `RAZORPAY_KEY_SECRET` | yes | Never leaves the server. Used for the API and for checking checkout signatures. |
| `LICENSE_SIGNING_SECRET` | yes | ≥ 32 random chars, signs license tokens (HMAC-SHA256). |
| `FOUNDER_KEYS` | no | Comma-separated `SSPRO-XXXX-XXXX-XXXX` promo/reviewer keys. Only listed keys work. |
| `PRODUCT_CHECK` | no | `strict` (default), `log` or `off`. Strict requires the payment's order to carry `notes.product = "stylesnap-pro"`, which only `/api/create-order` sets, so TableSnap or other receipts can't unlock StyleSnap. |
| `ALLOWED_EXTENSION_IDS` | no | Overrides the CORS pin. By default CORS allows only the published extension `hnmmlbbgiadmemodiikfmjikkelgdedj` (`api/_lib/config.js`). |

## `/api/verify-payment`

(a) Checkout: `{ razorpay_order_id, razorpay_payment_id, razorpay_signature, deviceId }`. The server checks `HMAC_SHA256(order_id + "|" + payment_id, RAZORPAY_KEY_SECRET)`, then fetches the payment (must belong to that order).

(b) Restore: `{ paymentId: "pay_…" | founder key, email, deviceId }`. The email must match the payment's email when Razorpay has one.

Both then require: not refunded; status `captured` or `authorized`; INR ≥ 29900 or USD ≥ 1900; StyleSnap-tagged order (strict mode).

| Status | `error` | Client behaviour |
|---|---|---|
| 200 | — | `{ ok, token, kind, plan, paymentId, email }`: unlock |
| 400 | `bad_request`, `bad_signature` | Show error |
| 402 | `not_captured` | "Payment hasn't completed" |
| 403 | `refunded`, `amount_mismatch`, `email_mismatch`, `wrong_product` | Show error; on a re-check the license is removed |
| 404 | `not_found` | Same as 403 |
| 429 / 5xx | `rate_limited`, `server_misconfigured`, `razorpay_unavailable` | Retry; existing licenses keep working for 21 days |

## Token

`base64url(payload) + "." + base64url(HMAC-SHA256(LICENSE_SIGNING_SECRET, payload segment))`, payload `{ v, prod, pid, dev, plan, kind, cur, st, iat, ehash }`. Clients can't check the HMAC (the secret never ships); they check shape plus payment/device match, and the extension re-confirms with the server every 3 days, so refunds and hand-made storage records drop off.

## Known limit

Someone who shares their payment ID **and** checkout email can unlock another browser through Restore. Capping devices per payment needs a small KV store (Vercel KV / Upstash); the token already carries the device ID, so only the server changes.
