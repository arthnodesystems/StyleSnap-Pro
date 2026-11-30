// Unit tests for the Vercel function. Run: node tests/api/verify-payment.test.mjs
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { installRazorpayMock, ENV, ORDERS, PAYMENTS, payOrder, checkoutSignature } from "../helpers/razorpay-mock.mjs";

const require = createRequire(import.meta.url);
const mock = installRazorpayMock();
const handler = require("../../api/verify-payment.js");
const createOrder = require("../../api/create-order.js");
const DEV = "SSP-A5F8-73EA-FD21";
let n = 0;

function call(body, opts = {}) {
  return invoke(handler, body, opts);
}
function invoke(fn, body, { method = "POST", origin = "", ip = "1.1.1." + n } = {}) {
  return new Promise((resolve) => {
    const headers = {};
    const res = {
      statusCode: 200,
      setHeader: (k, v) => (headers[k.toLowerCase()] = v),
      end: (b) => resolve({ status: res.statusCode, headers, body: b ? JSON.parse(b) : null })
    };
    fn({ method, body, headers: { origin, "x-forwarded-for": ip } }, res);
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
await t("product check (strict by default) refuses receipts not from a StyleSnap order, e.g. TableSnap", async () => {
  const r = await call({ paymentId: "pay_Ts5Nm7Kl9Jh3Gf", email: "table@example.com", deviceId: DEV });
  assert.equal(r.status, 403);
  assert.equal(r.body.error, "wrong_product");
  process.env.PRODUCT_CHECK = "off";
  assert.equal((await call({ paymentId: "pay_Ts5Nm7Kl9Jh3Gf", email: "table@example.com", deviceId: DEV })).status, 200, "off mode allows");
  delete process.env.PRODUCT_CHECK;
});

// ------------------------------------------------------------------ create-order + checkout flow
await t("create-order: price is fixed on the server (INR 29900, USD 1900), tagged stylesnap-pro", async () => {
  for (const [cur, amt] of [["INR", 29900], ["usd", 1900]]) {
    const r = await invoke(createOrder, { currency: cur, amount: 1 });
    assert.equal(r.status, 200);
    assert.equal(r.body.amount, amt, "client amount ignored");
    assert.equal(r.body.currency, cur.toUpperCase());
    assert.equal(r.body.keyId, ENV.RAZORPAY_KEY_ID);
    assert.match(r.body.orderId, /^order_/);
    assert.equal(ORDERS[r.body.orderId].notes.product, "stylesnap-pro");
    assert.equal(r.body.name, "Arthnode Systems");
    assert.equal(r.body.description, "Lifetime Studio Pass");
  }
  for (const bad of ["EUR", "", "inr; drop"]) assert.equal((await invoke(createOrder, { currency: bad })).body.error, "bad_currency");
  assert.equal((await invoke(createOrder, null, { method: "GET" })).status, 405);
});
await t("checkout: valid signature → 200 with token + buyer email from Razorpay (no typing)", async () => {
  const o = await invoke(createOrder, { currency: "INR" });
  const resp = payOrder(o.body.orderId, { email: "Popup@Example.com" });
  const r = await call({ ...resp, deviceId: DEV });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.email, "popup@example.com");
  assert.equal(r.body.paymentId, resp.razorpay_payment_id);
  const payload = handler.verifyToken(r.body.token, ENV.LICENSE_SIGNING_SECRET);
  assert.equal(payload.pid, resp.razorpay_payment_id);
  assert.equal(payload.dev, DEV);
  // The same payment restores on a second computer with the email
  assert.equal((await call({ paymentId: resp.razorpay_payment_id, email: "popup@example.com", deviceId: "SSP-0000-1111-2222" })).status, 200);
});
await t("checkout: forged / swapped signatures and unpaid orders are refused", async () => {
  const o = await invoke(createOrder, { currency: "USD" });
  const resp = payOrder(o.body.orderId);
  assert.equal((await call({ ...resp, razorpay_signature: "0".repeat(64), deviceId: DEV })).body.error, "bad_signature");
  assert.equal((await call({ ...resp, razorpay_signature: checkoutSignature(resp.razorpay_order_id, resp.razorpay_payment_id, "guessed-secret"), deviceId: DEV })).body.error, "bad_signature");
  // valid signature over a different order id than the payment's real order
  const other = (await invoke(createOrder, { currency: "USD" })).body.orderId;
  const swapped = { razorpay_order_id: other, razorpay_payment_id: resp.razorpay_payment_id, razorpay_signature: checkoutSignature(other, resp.razorpay_payment_id) };
  assert.equal((await call({ ...swapped, deviceId: DEV })).body.error, "bad_signature");
  // a made-up payment id with a correct-looking signature (attacker can't sign without the secret, but check anyway)
  const ghost = { razorpay_order_id: other, razorpay_payment_id: "pay_GhostGhost1234", razorpay_signature: checkoutSignature(other, "pay_GhostGhost1234") };
  assert.equal((await call({ ...ghost, deviceId: DEV })).body.error, "not_found");
  // failed payment on a real order
  const o2 = await invoke(createOrder, { currency: "INR" });
  const failed = payOrder(o2.body.orderId, { status: "failed" });
  assert.equal((await call({ ...failed, deviceId: DEV })).body.error, "not_captured");
  assert.equal((await call({ razorpay_order_id: "x", razorpay_payment_id: "y", razorpay_signature: "z", deviceId: DEV })).body.error, "bad_request");
});
await t("checkout: buyer with no email on Razorpay still gets a token (email: null)", async () => {
  const o = await invoke(createOrder, { currency: "INR" });
  const resp = payOrder(o.body.orderId, { email: "void@razorpay.com" });
  const r = await call({ ...resp, deviceId: DEV });
  assert.equal(r.status, 200);
  assert.equal(r.body.email, null);
});
await t("wrong Razorpay keys or missing signing secret → 500 (clients keep existing licenses)", async () => {
  process.env.RAZORPAY_KEY_SECRET = "wrong";
  assert.equal((await call({ paymentId: "pay_Nq8Zt2LmXv4RcW", email: "buyer@example.com", deviceId: DEV })).body.error, "server_misconfigured");
  process.env.RAZORPAY_KEY_SECRET = ENV.RAZORPAY_KEY_SECRET;
  process.env.LICENSE_SIGNING_SECRET = "short";
  assert.equal((await call({ paymentId: "pay_Nq8Zt2LmXv4RcW", email: "buyer@example.com", deviceId: DEV })).status, 500);
  process.env.LICENSE_SIGNING_SECRET = ENV.LICENSE_SIGNING_SECRET;
});
await t("CORS: site + published extension allowed, others get no allow-origin; OPTIONS → 204", async () => {
  const published = "chrome-extension://hnmmlbbgiadmemodiikfmjikkelgdedj";
  const other = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";
  let r = await call(null, { method: "OPTIONS", origin: published });
  assert.equal(r.status, 204);
  assert.equal(r.headers["access-control-allow-origin"], published);
  r = await call(null, { method: "OPTIONS", origin: "https://stylesnappro.vercel.app" });
  assert.equal(r.headers["access-control-allow-origin"], "https://stylesnappro.vercel.app");
  r = await call(null, { method: "OPTIONS", origin: other });
  assert.equal(r.headers["access-control-allow-origin"], undefined, "pinned to the published ID by default");
  r = await call(null, { method: "OPTIONS", origin: "https://evil.example" });
  assert.equal(r.headers["access-control-allow-origin"], undefined);
  process.env.ALLOWED_EXTENSION_IDS = "abcdefghijklmnopabcdefghijklmnop";
  r = await call(null, { method: "OPTIONS", origin: other });
  assert.equal(r.headers["access-control-allow-origin"], other, "env var overrides the pin");
  delete process.env.ALLOWED_EXTENSION_IDS;
  assert.equal((await call(null, { method: "GET" })).status, 405);
});
await t("rate limits: verify 30 / create-order 20 per IP per 10 min → 429", async () => {
  let last;
  for (let i = 0; i < 31; i++) last = await call({ paymentId: "pay_x", email: "a@b.co", deviceId: DEV }, { ip: "9.9.9.9" });
  assert.equal(last.status, 429);
  for (let i = 0; i < 21; i++) last = await invoke(createOrder, { currency: "INR" }, { ip: "8.8.8.8" });
  assert.equal(last.status, 429);
});
await t("create-order without Razorpay keys → 500 server_misconfigured", async () => {
  delete process.env.RAZORPAY_KEY_SECRET;
  assert.equal((await invoke(createOrder, { currency: "INR" })).body.error, "server_misconfigured");
  process.env.RAZORPAY_KEY_SECRET = ENV.RAZORPAY_KEY_SECRET;
});
console.log(`\n${n} passed`);
