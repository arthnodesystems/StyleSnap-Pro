// POST /api/verify-payment: confirms a StyleSnap Pro purchase with Razorpay and returns a signed license.
//
// Two ways in:
//  (a) Checkout (website popup, right after paying):
//      { razorpay_order_id, razorpay_payment_id, razorpay_signature, deviceId }
//      Checks Razorpay's signature HMAC_SHA256(order_id + "|" + payment_id, RAZORPAY_KEY_SECRET),
//      then fetches the payment. The buyer's email comes from Razorpay, so nothing is typed.
//  (b) Restore (second computer, extension popup, license sync from the website):
//      { paymentId: "pay_…" | founder key, email, deviceId }
//
// 200      { ok: true, token, plan: "lifetime", kind: "razorpay" | "founder", paymentId, email }
// 4xx      { ok: false, error: "bad_request" | "bad_signature" | "not_found" | "not_captured" |
//                              "refunded" | "amount_mismatch" | "email_mismatch" | "wrong_product" }
// 5xx/429  { ok: false, error: "server_misconfigured" | "razorpay_unavailable" | "rate_limited" }
//          Clients treat these as "try again later" and never remove an existing license for them.
//
// Environment variables (Vercel only, never in client code):
//   RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET   live API key pair
//   LICENSE_SIGNING_SECRET                 ≥ 32 random chars; signs license tokens (HMAC-SHA256)
//   FOUNDER_KEYS                           optional, comma-separated SSPRO-XXXX-XXXX-XXXX keys
//   PRODUCT_CHECK                          optional: "strict" (default) | "log" | "off"
//   ALLOWED_EXTENSION_IDS                  optional; overrides the CORS pin in _lib/config.js (EXTENSION_IDS)

const crypto = require("crypto");
const { PRODUCT, PRICES } = require("./_lib/config");
const { env, list, preflight, send, readBody, makeLimiter, sha256Hex, safeEqual, razorpayKeys, razorpay } = require("./_lib/http");

const RE = {
  pay: /^pay_[A-Za-z0-9]{14}$/,
  order: /^order_[A-Za-z0-9]{10,24}$/,
  sig: /^[0-9a-f]{64}$/,
  founder: /^SSPRO-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/,
  device: /^SSP-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/,
  email: /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/
};

const limited = makeLimiter(30, 10 * 60 * 1000);

function signToken(payload, secret) {
  const p = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return p + "." + crypto.createHmac("sha256", secret).update(p).digest("base64url");
}

// Exported for tests and any future server-side re-check.
function verifyToken(token, secret) {
  const [p, s] = String(token || "").split(".");
  if (!p || !s || !secret) return null;
  if (!safeEqual(s, crypto.createHmac("sha256", secret).update(p).digest("base64url"))) return null;
  try {
    const payload = JSON.parse(Buffer.from(p, "base64url").toString("utf8"));
    return payload && payload.prod === PRODUCT ? payload : null;
  } catch (e) {
    return null;
  }
}

const realEmail = (e) => {
  const v = String(e || "").trim().toLowerCase();
  return v && v !== "void@razorpay.com" && RE.email.test(v) ? v : "";
};

// Shared payment checks. Returns { error, status } on failure or { payment, order } on success.
async function checkPayment(keys, paymentId, { expectOrderId } = {}) {
  let r;
  try {
    r = await razorpay("GET", "/payments/" + encodeURIComponent(paymentId), keys);
  } catch (e) {
    console.error("[verify-payment] Razorpay request failed:", e && e.name);
    return { status: 502, error: "razorpay_unavailable" };
  }
  if (r.status === 401) {
    console.error("[verify-payment] Razorpay rejected the API keys (401). Check RAZORPAY_KEY_ID / SECRET and live vs test mode.");
    return { status: 500, error: "server_misconfigured" };
  }
  if (r.status === 400 || r.status === 404) return { status: 404, error: "not_found" };
  if (r.status !== 200 || !r.body || r.body.id !== paymentId) {
    console.error("[verify-payment] unexpected Razorpay status", r.status);
    return { status: 502, error: "razorpay_unavailable" };
  }
  const p = r.body;
  if (expectOrderId && p.order_id !== expectOrderId) return { status: 400, error: "bad_signature" };
  if (p.status === "refunded" || Number(p.amount_refunded) > 0 || p.refund_status) return { status: 403, error: "refunded" };
  if (p.status !== "captured" && p.status !== "authorized") return { status: 402, error: "not_captured" };
  const cur = String(p.currency || "").toUpperCase();
  if (!Object.prototype.hasOwnProperty.call(PRICES, cur) || !(Number(p.amount) >= PRICES[cur])) {
    return { status: 403, error: "amount_mismatch" };
  }

  // Product check: our own checkout tags every order with notes.product = "stylesnap-pro".
  // This keeps receipts for other products on the same Razorpay account (e.g. TableSnap) out.
  const mode = (env("PRODUCT_CHECK") || "strict").toLowerCase();
  let order = null;
  if (mode !== "off") {
    let tagged = false;
    if (p.order_id) {
      try {
        const o = await razorpay("GET", "/orders/" + encodeURIComponent(p.order_id), keys);
        if (o.status === 200 && o.body) order = o.body;
        else if (o.status >= 500) return { status: 502, error: "razorpay_unavailable" };
      } catch (e) {
        return { status: 502, error: "razorpay_unavailable" };
      }
      tagged = !!(order && order.notes && order.notes.product === PRODUCT);
    }
    if (!tagged) {
      const notes = p.notes && typeof p.notes === "object" ? p.notes : {};
      tagged = notes.product === PRODUCT;
    }
    if (!tagged) {
      console.warn("[verify-payment] payment is not tagged as StyleSnap Pro", JSON.stringify({ id: p.id, mode, order: p.order_id || null }));
      if (mode === "strict") return { status: 403, error: "wrong_product" };
    }
  }
  return { payment: p, order, cur };
}

async function handler(req, res) {
  if (preflight(req, res)) return;
  if (limited(req)) return send(res, 429, { ok: false, error: "rate_limited" });

  let body;
  try {
    body = await readBody(req);
  } catch (e) {
    return send(res, 400, { ok: false, error: "bad_request" });
  }
  const deviceId = String(body.deviceId || "").trim().toUpperCase();
  if (!RE.device.test(deviceId)) return send(res, 400, { ok: false, error: "bad_request" });

  const secret = env("LICENSE_SIGNING_SECRET");
  if (secret.length < 32) {
    console.error("[verify-payment] LICENSE_SIGNING_SECRET missing or shorter than 32 characters");
    return send(res, 500, { ok: false, error: "server_misconfigured" });
  }
  const base = { v: 1, prod: PRODUCT, dev: deviceId, plan: "lifetime", iat: Date.now() };

  // ---------------------------------------------------------------- (a) checkout verification
  if (body.razorpay_order_id || body.razorpay_signature) {
    const orderId = String(body.razorpay_order_id || "").trim();
    const paymentId = String(body.razorpay_payment_id || "").trim();
    const signature = String(body.razorpay_signature || "").trim().toLowerCase();
    if (!RE.order.test(orderId) || !RE.pay.test(paymentId) || !RE.sig.test(signature)) {
      return send(res, 400, { ok: false, error: "bad_request" });
    }
    const keys = razorpayKeys();
    if (!keys) return send(res, 500, { ok: false, error: "server_misconfigured" });
    const expected = crypto.createHmac("sha256", keys.keySecret).update(orderId + "|" + paymentId).digest("hex");
    if (!safeEqual(expected, signature)) return send(res, 400, { ok: false, error: "bad_signature" });

    const c = await checkPayment(keys, paymentId, { expectOrderId: orderId });
    if (c.error) return send(res, c.status, { ok: false, error: c.error });
    const email = realEmail(c.payment.email);
    const token = signToken({ ...base, pid: paymentId, kind: "razorpay", cur: c.cur, st: c.payment.status, ehash: email ? sha256Hex(email) : null }, secret);
    // The email is the buyer's own (from Razorpay); the page needs it to store and restore the license.
    return send(res, 200, { ok: true, kind: "razorpay", plan: "lifetime", paymentId, email: email || null, token });
  }

  // ---------------------------------------------------------------- (b) restore purchase
  const paymentId = String(body.paymentId || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  if (!RE.email.test(email) || (!RE.pay.test(paymentId) && !RE.founder.test(paymentId.toUpperCase()))) {
    return send(res, 400, { ok: false, error: "bad_request" });
  }

  if (RE.founder.test(paymentId.toUpperCase())) {
    const key = paymentId.toUpperCase();
    if (!list("FOUNDER_KEYS").some((k) => safeEqual(k.toUpperCase(), key))) return send(res, 404, { ok: false, error: "not_found" });
    return send(res, 200, { ok: true, kind: "founder", plan: "lifetime", paymentId: key, email, token: signToken({ ...base, pid: key, kind: "founder", ehash: sha256Hex(email) }, secret) });
  }

  const keys = razorpayKeys();
  if (!keys) {
    console.error("[verify-payment] RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET not set");
    return send(res, 500, { ok: false, error: "server_misconfigured" });
  }
  const c = await checkPayment(keys, paymentId);
  if (c.error) return send(res, c.status, { ok: false, error: c.error });
  const payEmail = realEmail(c.payment.email);
  if (payEmail && payEmail !== email) return send(res, 403, { ok: false, error: "email_mismatch" });

  const token = signToken({ ...base, pid: paymentId, kind: "razorpay", cur: c.cur, st: c.payment.status, ehash: sha256Hex(email) }, secret);
  return send(res, 200, { ok: true, kind: "razorpay", plan: "lifetime", paymentId, email, token });
}

module.exports = handler;
module.exports.verifyToken = verifyToken;
module.exports._limiter = limited;
