// POST /api/verify-payment: confirms a StyleSnap Pro purchase with Razorpay and returns a signed license.
//
// Request  { paymentId: "pay_…" | founder key, email, deviceId, product?, client?, version? }
// 200      { ok: true, token, plan: "lifetime", kind: "razorpay" | "founder" }
// 4xx      { ok: false, error: "bad_request" | "not_found" | "not_captured" | "refunded" |
//                              "amount_mismatch" | "email_mismatch" | "wrong_product" }
// 5xx/429  { ok: false, error: "server_misconfigured" | "razorpay_unavailable" | "rate_limited" }
//          Clients treat these as "try again later" and never remove an existing license for them.
//
// Environment variables (Vercel → Project → Settings → Environment Variables). Never in client code.
//   RAZORPAY_KEY_ID          rzp_live_…  (read-only use: GET /v1/payments/:id)
//   RAZORPAY_KEY_SECRET      matching secret
//   LICENSE_SIGNING_SECRET   ≥ 32 random chars; signs tokens with HMAC-SHA256
//   FOUNDER_KEYS             optional, comma-separated promo/review keys (SSPRO-XXXX-XXXX-XXXX)
//   PRODUCT_CHECK            optional: "log" (default) | "strict" | "off". In strict mode the payment's
//                            description/notes must contain PRODUCT_TAG, so receipts for other products
//                            sold on the same Razorpay account (e.g. TableSnap) can't unlock StyleSnap.
//   PRODUCT_TAG              optional, default "stylesnap" (case-insensitive)
//   ALLOWED_EXTENSION_IDS    optional, comma-separated Chrome extension IDs for CORS. Empty = any.

const crypto = require("crypto");
const { PRODUCT, MIN_AMOUNT, SITE_ORIGIN } = require("./_lib/config");

const RE = {
  pay: /^pay_[A-Za-z0-9]{14}$/,
  founder: /^SSPRO-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/,
  device: /^SSP-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/,
  email: /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/,
  extOrigin: /^chrome-extension:\/\/([a-p]{32})$/
};

const env = (k) => String(process.env[k] || "").trim();
const list = (k) => env(k).split(",").map((s) => s.trim()).filter(Boolean);

// ------------------------------------------------------------------------------------- CORS
function applyCors(req, res) {
  const origin = String(req.headers.origin || "");
  const ids = list("ALLOWED_EXTENSION_IDS");
  const m = RE.extOrigin.exec(origin);
  const allowed = origin === SITE_ORIGIN || (m && (ids.length === 0 || ids.includes(m[1])));
  if (allowed) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Max-Age", "600");
  }
  res.setHeader("Vary", "Origin");
}

// ------------------------------------------------------------------- per-instance rate limit
// Best effort (each serverless instance has its own memory). Stops casual ID-guessing loops;
// guessing a real 14-char Razorpay ID is infeasible anyway.
const hits = new Map();
function rateLimited(req) {
  const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "?").split(",")[0].trim();
  const now = Date.now();
  const h = hits.get(ip) || { n: 0, reset: now + 10 * 60 * 1000 };
  if (now > h.reset) {
    h.n = 0;
    h.reset = now + 10 * 60 * 1000;
  }
  h.n += 1;
  hits.set(ip, h);
  if (hits.size > 5000) for (const [k, v] of hits) if (now > v.reset) hits.delete(k);
  return h.n > 30;
}

// ------------------------------------------------------------------------------- helpers
function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body);
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 4096) throw new Error("too_large");
    chunks.push(c);
  }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
}

const sha256Hex = (s) => crypto.createHash("sha256").update(s).digest("hex");

function safeEqual(a, b) {
  const x = Buffer.from(sha256Hex(String(a)));
  const y = Buffer.from(sha256Hex(String(b)));
  return crypto.timingSafeEqual(x, y);
}

function signToken(payload, secret) {
  const p = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const s = crypto.createHmac("sha256", secret).update(p).digest("base64url");
  return p + "." + s;
}

// Exported for tests and for any future server-side re-check.
function verifyToken(token, secret) {
  const [p, s] = String(token || "").split(".");
  if (!p || !s || !secret) return null;
  const expect = crypto.createHmac("sha256", secret).update(p).digest("base64url");
  if (!safeEqual(s, expect)) return null;
  try {
    const payload = JSON.parse(Buffer.from(p, "base64url").toString("utf8"));
    return payload && payload.prod === PRODUCT ? payload : null;
  } catch (e) {
    return null;
  }
}

async function fetchPayment(id, keyId, keySecret) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 7000);
  try {
    const r = await fetch("https://api.razorpay.com/v1/payments/" + encodeURIComponent(id), {
      headers: { Authorization: "Basic " + Buffer.from(keyId + ":" + keySecret).toString("base64") },
      signal: ctrl.signal
    });
    let body = null;
    try {
      body = await r.json();
    } catch (e) {
      body = null;
    }
    return { status: r.status, body };
  } finally {
    clearTimeout(timer);
  }
}

function productMatches(payment, tag) {
  const notes = payment.notes && typeof payment.notes === "object" ? payment.notes : {};
  const hay = [payment.description, ...Object.keys(notes), ...Object.values(notes)].map((v) => String(v || "")).join(" ").toLowerCase();
  return hay.includes(tag.toLowerCase());
}

// ------------------------------------------------------------------------------- handler
async function handler(req, res) {
  applyCors(req, res);
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    return res.end();
  }
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, OPTIONS");
    return send(res, 405, { ok: false, error: "method_not_allowed" });
  }
  if (rateLimited(req)) return send(res, 429, { ok: false, error: "rate_limited" });

  let body;
  try {
    body = await readBody(req);
  } catch (e) {
    return send(res, 400, { ok: false, error: "bad_request" });
  }
  const paymentId = String(body.paymentId || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const deviceId = String(body.deviceId || "").trim().toUpperCase();
  if (!RE.email.test(email) || !RE.device.test(deviceId) || (!RE.pay.test(paymentId) && !RE.founder.test(paymentId.toUpperCase()))) {
    return send(res, 400, { ok: false, error: "bad_request" });
  }

  const secret = env("LICENSE_SIGNING_SECRET");
  if (secret.length < 32) {
    console.error("[verify-payment] LICENSE_SIGNING_SECRET missing or shorter than 32 characters");
    return send(res, 500, { ok: false, error: "server_misconfigured" });
  }
  const base = { v: 1, prod: PRODUCT, dev: deviceId, plan: "lifetime", iat: Date.now(), ehash: sha256Hex(email) };

  // ---- Founder / promo / reviewer keys (only the ones listed in FOUNDER_KEYS are valid)
  if (RE.founder.test(paymentId.toUpperCase())) {
    const key = paymentId.toUpperCase();
    const ok = list("FOUNDER_KEYS").some((k) => safeEqual(k.toUpperCase(), key));
    if (!ok) return send(res, 404, { ok: false, error: "not_found" });
    return send(res, 200, { ok: true, kind: "founder", plan: "lifetime", token: signToken({ ...base, pid: key, kind: "founder" }, secret) });
  }

  // ---- Razorpay payment
  const keyId = env("RAZORPAY_KEY_ID");
  const keySecret = env("RAZORPAY_KEY_SECRET");
  if (!keyId || !keySecret) {
    console.error("[verify-payment] RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET not set");
    return send(res, 500, { ok: false, error: "server_misconfigured" });
  }

  let r;
  try {
    r = await fetchPayment(paymentId, keyId, keySecret);
  } catch (e) {
    console.error("[verify-payment] Razorpay request failed:", e && e.name);
    return send(res, 502, { ok: false, error: "razorpay_unavailable" });
  }
  if (r.status === 401) {
    console.error("[verify-payment] Razorpay rejected the API keys (401). Check RAZORPAY_KEY_ID / SECRET and live vs test mode.");
    return send(res, 500, { ok: false, error: "server_misconfigured" });
  }
  if (r.status === 400 || r.status === 404) return send(res, 404, { ok: false, error: "not_found" });
  if (r.status !== 200 || !r.body || r.body.id !== paymentId) {
    console.error("[verify-payment] unexpected Razorpay status", r.status);
    return send(res, 502, { ok: false, error: "razorpay_unavailable" });
  }

  const p = r.body;
  if (p.status === "refunded" || Number(p.amount_refunded) > 0 || p.refund_status) {
    return send(res, 403, { ok: false, error: "refunded" });
  }
  if (p.status !== "captured" && p.status !== "authorized") {
    return send(res, 402, { ok: false, error: "not_captured" });
  }
  const cur = String(p.currency || "").toUpperCase();
  if (!(cur in MIN_AMOUNT) || !(Number(p.amount) >= MIN_AMOUNT[cur])) {
    return send(res, 403, { ok: false, error: "amount_mismatch" });
  }
  const payEmail = String(p.email || "").trim().toLowerCase();
  if (payEmail && payEmail !== "void@razorpay.com" && payEmail !== email) {
    return send(res, 403, { ok: false, error: "email_mismatch" });
  }

  const mode = (env("PRODUCT_CHECK") || "log").toLowerCase();
  if (mode !== "off") {
    const tag = env("PRODUCT_TAG") || "stylesnap";
    const match = productMatches(p, tag);
    if (!match) {
      // Logs only the description and note *names*, never buyer details.
      console.warn("[verify-payment] product tag not found", JSON.stringify({ id: p.id, mode, description: p.description || null, noteKeys: Object.keys(p.notes || {}) }));
      if (mode === "strict") return send(res, 403, { ok: false, error: "wrong_product" });
    }
  }

  const token = signToken({ ...base, pid: paymentId, kind: "razorpay", cur, st: p.status }, secret);
  return send(res, 200, { ok: true, kind: "razorpay", plan: "lifetime", token });
}

module.exports = handler;
module.exports.verifyToken = verifyToken;
module.exports._test = { signToken, productMatches, hits };
