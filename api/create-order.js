// POST /api/create-order  { currency: "INR" | "USD" }
// → 200 { ok: true, orderId, amount, currency, keyId, name, description }
// The amount comes only from api/_lib/config.js (INR 29900 paise, USD 1900 cents); the client
// can't choose it. The order is tagged notes.product = "stylesnap-pro", which /api/verify-payment
// later requires, so receipts for other products can't unlock StyleSnap.
const crypto = require("crypto");
const { PRODUCT, PRICES, CHECKOUT_NAME, CHECKOUT_DESCRIPTION } = require("./_lib/config");
const { preflight, send, readBody, makeLimiter, razorpayKeys, razorpay } = require("./_lib/http");

const limited = makeLimiter(20, 10 * 60 * 1000);

async function handler(req, res) {
  if (preflight(req, res)) return;
  if (limited(req)) return send(res, 429, { ok: false, error: "rate_limited" });
  let body;
  try {
    body = await readBody(req);
  } catch (e) {
    return send(res, 400, { ok: false, error: "bad_request" });
  }
  const currency = String(body.currency || "").toUpperCase();
  if (!Object.prototype.hasOwnProperty.call(PRICES, currency)) return send(res, 400, { ok: false, error: "bad_currency" });

  const keys = razorpayKeys();
  if (!keys) {
    console.error("[create-order] RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET not set");
    return send(res, 500, { ok: false, error: "server_misconfigured" });
  }
  let r;
  try {
    r = await razorpay("POST", "/orders", keys, {
      amount: PRICES[currency],
      currency,
      receipt: "ssp_" + Date.now().toString(36) + "_" + crypto.randomBytes(4).toString("hex"),
      notes: { product: PRODUCT, plan: "lifetime" }
    });
  } catch (e) {
    console.error("[create-order] Razorpay request failed:", e && e.name);
    return send(res, 502, { ok: false, error: "razorpay_unavailable" });
  }
  if (r.status === 401) {
    console.error("[create-order] Razorpay rejected the API keys (401)");
    return send(res, 500, { ok: false, error: "server_misconfigured" });
  }
  if (r.status !== 200 || !r.body || !/^order_[A-Za-z0-9]+$/.test(r.body.id || "")) {
    console.error("[create-order] unexpected Razorpay response", r.status, r.body && r.body.error && r.body.error.description);
    return send(res, 502, { ok: false, error: "razorpay_unavailable" });
  }
  return send(res, 200, {
    ok: true,
    orderId: r.body.id,
    amount: r.body.amount,
    currency: r.body.currency,
    keyId: keys.keyId, // public by design: Razorpay Checkout needs it in the browser
    name: CHECKOUT_NAME,
    description: CHECKOUT_DESCRIPTION
  });
}

module.exports = handler;
module.exports._limiter = limited;
