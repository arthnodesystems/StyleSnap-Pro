// Shared helpers for the Vercel functions (files under api/_lib are not deployed as endpoints).
const crypto = require("crypto");
const { SITE_ORIGIN, EXTENSION_IDS } = require("./config");

const env = (k) => String(process.env[k] || "").trim();
const list = (k) => env(k).split(",").map((s) => s.trim()).filter(Boolean);

// CORS for the website and the Chrome extension. CORS is not the security boundary; the checks are.
function applyCors(req, res) {
  const origin = String(req.headers.origin || "");
  const fromEnv = list("ALLOWED_EXTENSION_IDS");
  const ids = fromEnv.length ? fromEnv : EXTENSION_IDS;
  const m = /^chrome-extension:\/\/([a-p]{32})$/.exec(origin);
  if (origin === SITE_ORIGIN || (m && ids.includes(m[1]))) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Max-Age", "600");
  }
  res.setHeader("Vary", "Origin");
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

// Handles OPTIONS / non-POST. Returns true when the request was answered.
function preflight(req, res) {
  applyCors(req, res);
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return true;
  }
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, OPTIONS");
    send(res, 405, { ok: false, error: "method_not_allowed" });
    return true;
  }
  return false;
}

async function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body || "{}");
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 4096) throw new Error("too_large");
    chunks.push(c);
  }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
}

// Best-effort per-instance limiter (each serverless instance has its own memory).
function makeLimiter(max, windowMs) {
  const hits = new Map();
  const fn = (req) => {
    const ip = String(req.headers["x-forwarded-for"] || (req.socket && req.socket.remoteAddress) || "?").split(",")[0].trim();
    const now = Date.now();
    const h = hits.get(ip) || { n: 0, reset: now + windowMs };
    if (now > h.reset) {
      h.n = 0;
      h.reset = now + windowMs;
    }
    h.n += 1;
    hits.set(ip, h);
    if (hits.size > 5000) for (const [k, v] of hits) if (now > v.reset) hits.delete(k);
    return h.n > max;
  };
  fn.hits = hits;
  return fn;
}

const sha256Hex = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
function safeEqual(a, b) {
  return crypto.timingSafeEqual(Buffer.from(sha256Hex(a)), Buffer.from(sha256Hex(b)));
}

function razorpayKeys() {
  const keyId = env("RAZORPAY_KEY_ID");
  const keySecret = env("RAZORPAY_KEY_SECRET");
  return keyId && keySecret ? { keyId, keySecret } : null;
}

// Calls the Razorpay REST API. Returns { status, body }; throws on network error / timeout.
async function razorpay(method, path, keys, payload) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 7000);
  try {
    const r = await fetch("https://api.razorpay.com/v1" + path, {
      method,
      headers: {
        Authorization: "Basic " + Buffer.from(keys.keyId + ":" + keys.keySecret).toString("base64"),
        ...(payload ? { "Content-Type": "application/json" } : {})
      },
      body: payload ? JSON.stringify(payload) : undefined,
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

module.exports = { env, list, applyCors, send, preflight, readBody, makeLimiter, sha256Hex, safeEqual, razorpayKeys, razorpay };
