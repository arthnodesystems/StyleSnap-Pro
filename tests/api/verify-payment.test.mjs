// Unit tests for the Vercel function. Run: node tests/api/verify-payment.test.mjs
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { installRazorpayMock, ENV } from "../helpers/razorpay-mock.mjs";

const require = createRequire(import.meta.url);
const mock = installRazorpayMock();
const handler = require("../../api/verify-payment.js");
const checkout = require("../../api/checkout.js");
const DEV = "SSP-A5F8-73EA-FD21";
let n = 0;

function call(body, { method = "POST", origin = "", ip = "1.1.1." + n } = {}) {
  return new Promise((resolve) => {
    const headers = {};
    const res = {
      statusCode: 200,
      setHeader: (k, v) => (headers[k.toLowerCase()] = v),
      end: (b) => resolve({ status: res.statusCode, headers, body: b ? JSON.parse(b) : null })
    };
    handler({ method, body, headers: { origin, "x-forwarded-for": ip } }, res);
  });
}
async function t(name, fn) {
  n++;
  await fn();
  console.log("  ✓ " + name);
}

console.log("api/verify-payment");
await t("captured ₹299 payment → 200 + HMAC token bound to payment and device", async () => {
  const r = await call({ paymentId: "pay_Nq8Zt2LmXv4RcW", email: "Buyer@Example.com", deviceId: DEV });
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  const payload = handler.verifyToken(r.body.token, ENV.LICENSE_SIGNING_SECRET);
  assert.equal(payload.pid, "pay_Nq8Zt2LmXv4RcW");
  assert.equal(payload.dev, DEV);
  assert.equal(payload.prod, "stylesnap-pro");
  assert.equal(handler.verifyToken(r.body.token, "another-secret-another-secret-123"), null, "wrong secret fails");
  const [p, s] = r.body.token.split(".");
  const forged = Buffer.from(JSON.stringify({ ...payload, pid: "pay_Other00000000" })).toString("base64url") + "." + s;
  assert.equal(handler.verifyToken(forged, ENV.LICENSE_SIGNING_SECRET), null, "edited payload fails");
  assert.equal(r.headers["cache-control"], "no-store");
});
await t("captured $19 and authorized ₹299 → 200", async () => {
  assert.equal((await call({ paymentId: "pay_Us4Kd9QwEr2TyU", email: "world@example.com", deviceId: DEV })).status, 200);
  assert.equal((await call({ paymentId: "pay_Au3Hn5BvCx7ZpQ", email: "auth@example.com", deviceId: DEV })).status, 200);
});
for (const [id, email, status, error] of [
  ["pay_Zq8Zt2LmXv4RcW", "x@y.com", 404, "not_found"],
  ["pay_Rf6Gt8YhUj2KmN", "refund@example.com", 403, "refunded"],
  ["pay_Lw2Ab4Cd6Ef8Gh", "cheap@example.com", 403, "amount_mismatch"],
  ["pay_Eu8Rp4Wq6Zx2Cv", "eur@example.com", 403, "amount_mismatch"],
  ["pay_Fl9Ed3Cb5Az7Yx", "fail@example.com", 402, "not_captured"],
  ["pay_Nq8Zt2LmXv4RcW", "thief@example.com", 403, "email_mismatch"],
  ["pay_short", "x@y.com", 400, "bad_request"],
  ["SSPRO-AAAA-BBBB-0000", "x@y.com", 404, "not_found"],
  ["TSPRO-IND1-2026-1AFB", "x@y.com", 400, "bad_request"]
]) {
  await t(`${id} (${email}) → ${status} ${error}`, async () => {
    const r = await call({ paymentId: id, email, deviceId: DEV });
    assert.equal(r.status, status);
    assert.equal(r.body.error, error);
  });
}
await t("bad email / device → 400 without calling Razorpay", async () => {
  const before = mock.calls.length;
  assert.equal((await call({ paymentId: "pay_Nq8Zt2LmXv4RcW", email: "nope", deviceId: DEV })).status, 400);
  assert.equal((await call({ paymentId: "pay_Nq8Zt2LmXv4RcW", email: "a@b.co", deviceId: "x" })).status, 400);
  assert.equal(mock.calls.length, before);
});
await t("FOUNDER_KEYS key → 200 (case-insensitive), unlisted key → 404", async () => {
  const r = await call({ paymentId: "sspro-revw-2026-ab12", email: "reviewer@store.com", deviceId: DEV });
  assert.equal(r.status, 200);
  assert.equal(r.body.kind, "founder");
});
await t("PRODUCT_CHECK=strict refuses other products' receipts (e.g. TableSnap)", async () => {
  assert.equal((await call({ paymentId: "pay_Ts5Nm7Kl9Jh3Gf", email: "table@example.com", deviceId: DEV })).status, 200, "log mode allows");
  process.env.PRODUCT_CHECK = "strict";
  const r = await call({ paymentId: "pay_Ts5Nm7Kl9Jh3Gf", email: "table@example.com", deviceId: DEV });
  assert.equal(r.status, 403);
  assert.equal(r.body.error, "wrong_product");
  assert.equal((await call({ paymentId: "pay_Nq8Zt2LmXv4RcW", email: "buyer@example.com", deviceId: DEV })).status, 200);
  delete process.env.PRODUCT_CHECK;
});
await t("wrong Razorpay keys or missing signing secret → 500 (clients keep existing licenses)", async () => {
  process.env.RAZORPAY_KEY_SECRET = "wrong";
  assert.equal((await call({ paymentId: "pay_Nq8Zt2LmXv4RcW", email: "buyer@example.com", deviceId: DEV })).body.error, "server_misconfigured");
  process.env.RAZORPAY_KEY_SECRET = ENV.RAZORPAY_KEY_SECRET;
  process.env.LICENSE_SIGNING_SECRET = "short";
  assert.equal((await call({ paymentId: "pay_Nq8Zt2LmXv4RcW", email: "buyer@example.com", deviceId: DEV })).status, 500);
  process.env.LICENSE_SIGNING_SECRET = ENV.LICENSE_SIGNING_SECRET;
});
await t("CORS: extension + site origins allowed, others get no allow-origin; OPTIONS → 204", async () => {
  const ext = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";
  let r = await call(null, { method: "OPTIONS", origin: ext });
  assert.equal(r.status, 204);
  assert.equal(r.headers["access-control-allow-origin"], ext);
  r = await call(null, { method: "OPTIONS", origin: "https://evil.example" });
  assert.equal(r.headers["access-control-allow-origin"], undefined);
  process.env.ALLOWED_EXTENSION_IDS = "pppppppppppppppppppppppppppppppp";
  r = await call(null, { method: "OPTIONS", origin: ext });
  assert.equal(r.headers["access-control-allow-origin"], undefined, "pinned to published ID");
  delete process.env.ALLOWED_EXTENSION_IDS;
  assert.equal((await call(null, { method: "GET" })).status, 405);
});
await t("rate limit: 31st request from one IP in 10 min → 429", async () => {
  let last;
  for (let i = 0; i < 31; i++) last = await call({ paymentId: "pay_x", email: "a@b.co", deviceId: DEV }, { ip: "9.9.9.9" });
  assert.equal(last.status, 429);
});
await t("/buy/inr|usd with placeholder links → back to pricing", async () => {
  for (const cur of ["inr", "usd", "eur"]) {
    const headers = {};
    await new Promise((resolve) => checkout({ query: { cur } }, { statusCode: 0, setHeader: (k, v) => (headers[k] = v), end: resolve }));
    assert.equal(headers.Location, "/?checkout=soon#pricing");
  }
});
console.log(`\n${n} passed`);
