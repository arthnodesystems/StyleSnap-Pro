# Phase 3 — `/api/verify-payment` contract

The extension already calls this endpoint through `verifyLicenseWithServer()` in `extension/lib/license.js`. It is switched off until `SERVER_VERIFICATION.enabled = true` in `extension/config.js`.

## Request

`POST {SITE_ORIGIN}/api/verify-payment`

```json
{
  "paymentId": "pay_Nq8Zt2LmXv4RcW",
  "email": "buyer@example.com",
  "deviceId": "SSP-A5F8-73EA-FD21",
  "product": "stylesnap-pro",
  "client": "extension",
  "version": "3.0.0"
}
```

`paymentId` may also be a founder key (`SSPRO-XXXX-XXXX-CCCC`); the server decides whether it is valid.

## Responses

| Status | Body | Extension behaviour |
|---|---|---|
| 200 | `{ "ok": true, "token": "<payload>.<signature>", "plan": "lifetime" }` | Verifies the signature with the public key, stores the token, unlocks Pro. |
| 4xx | `{ "ok": false, "error": "not_found" \| "not_captured" \| "amount_mismatch" \| "refunded" \| "device_limit" \| "bad_request" }` | Shows a specific message; on a re-check, removes the license. |
| 5xx / 429 / timeout | anything | Treated as "server unavailable": activation asks the user to retry; an existing verified license keeps working for `offlineGraceDays` (21). |

## Server checks (Vercel function)

1. Fetch `GET https://api.razorpay.com/v1/payments/{paymentId}` with Basic auth `RAZORPAY_KEY_ID:RAZORPAY_KEY_SECRET`.
2. Require `status === "captured"`, and `amount`/`currency` equal to `29900 INR` or `1900 USD`.
3. Require the payment to belong to a StyleSnap Pro payment page (check `notes` or the payment page ID), so TableSnap receipts can't unlock StyleSnap.
4. Compare `email` with the payment's `email` (case-insensitive). Recommended: accept on mismatch only if the payment has no email.
5. Bind devices: store `paymentId → [deviceId…]` (Vercel KV / Upstash / Postgres). Allow up to N devices (suggest 3); return `device_limit` beyond that.
6. Sign the token (below) and return it.

## Token format

`base64url(JSON payload) + "." + base64url(ECDSA P-256 / SHA-256 signature over the first segment)`

Payload:

```json
{ "v": 1, "prod": "stylesnap-pro", "pid": "pay_…", "dev": "SSP-…", "plan": "lifetime", "iat": 1764350000000, "ehash": "<sha256(email) hex>" }
```

WebCrypto ECDSA signatures are raw `r||s` (64 bytes), which is what the extension expects. If you sign with Node's `crypto.sign`, pass `dsaEncoding: "ieee-p1363"`.

## Keys

Run `node tools/generate-license-keys.mjs`:

- `PUBLIC_JWK` → paste into `SERVER_VERIFICATION.publicKeyJwk` in `extension/config.js` (safe to ship).
- `LICENSE_SIGNING_KEY` → Vercel environment variable only. Never commit it.

## CORS

The extension calls from `chrome-extension://<extension-id>`. Respond to `OPTIONS` and `POST` with:

```
Access-Control-Allow-Origin: chrome-extension://<published extension id>
Access-Control-Allow-Methods: POST, OPTIONS
Access-Control-Allow-Headers: Content-Type
```

Because the server allows the origin, the extension needs **no** `host_permissions`, so the permission list stays `activeTab`, `scripting`, `storage`.

## Website sync

When the website activates a license it should also store the server token in `localStorage.stylesnap_pro_license.serverToken`. `sync.js` forwards `{ email, paymentId, token }`; the service worker verifies the token's signature and then re-verifies with the server using its own device ID.
