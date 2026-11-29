// In-process stand-in for the Razorpay REST API (payments, orders) plus the env vars the Vercel
// functions need. Call installRazorpayMock() before invoking api/*.js.
import crypto from "node:crypto";

const ssp = (id) => ({ order_id: "order_" + id.slice(4) });
export const PAYMENTS = {
  pay_Nq8Zt2LmXv4RcW: { status: "captured", amount: 29900, currency: "INR", email: "buyer@example.com", ...ssp("pay_Nq8Zt2LmXv4RcW") },
  pay_Us4Kd9QwEr2TyU: { status: "captured", amount: 1900, currency: "USD", email: "world@example.com", ...ssp("pay_Us4Kd9QwEr2TyU") },
  pay_Mg7Kp2WxQ9rLsT: { status: "captured", amount: 29900, currency: "INR", email: "old@user.com", ...ssp("pay_Mg7Kp2WxQ9rLsT") },
  pay_Au3Hn5BvCx7ZpQ: { status: "authorized", amount: 29900, currency: "INR", email: "auth@example.com", ...ssp("pay_Au3Hn5BvCx7ZpQ") },
  pay_Rf6Gt8YhUj2KmN: { status: "refunded", amount: 29900, currency: "INR", email: "refund@example.com", amount_refunded: 29900, refund_status: "full", ...ssp("pay_Rf6Gt8YhUj2KmN") },
  pay_Lw2Ab4Cd6Ef8Gh: { status: "captured", amount: 100, currency: "INR", email: "cheap@example.com", ...ssp("pay_Lw2Ab4Cd6Ef8Gh") },
  pay_Fl9Ed3Cb5Az7Yx: { status: "failed", amount: 29900, currency: "INR", email: "fail@example.com", ...ssp("pay_Fl9Ed3Cb5Az7Yx") },
  pay_Eu8Rp4Wq6Zx2Cv: { status: "captured", amount: 1900, currency: "EUR", email: "eur@example.com", ...ssp("pay_Eu8Rp4Wq6Zx2Cv") },
  // A TableSnap sale on the same Razorpay account (Payment Page, untagged order)
  pay_Ts5Nm7Kl9Jh3Gf: { status: "captured", amount: 29900, currency: "INR", email: "table@example.com", description: "TableSnap Pro", order_id: "order_TableSnap0001x" }
};
export const ORDERS = { order_TableSnap0001x: { amount: 29900, currency: "INR", notes: { page: "tablesnap" } } };
for (const [id, p] of Object.entries(PAYMENTS)) {
  if (!ORDERS[p.order_id]) ORDERS[p.order_id] = { amount: p.amount, currency: p.currency, notes: { product: "stylesnap-pro" } };
}

export const ENV = {
  RAZORPAY_KEY_ID: "rzp_test_mockKeyId",
  RAZORPAY_KEY_SECRET: "mockSecret",
  LICENSE_SIGNING_SECRET: "test-signing-secret-0123456789abcdef-XYZ",
  FOUNDER_KEYS: "SSPRO-REVW-2026-AB12, SSPRO-PRES-0001-ZZ99"
};

export const checkoutSignature = (orderId, paymentId, secret = ENV.RAZORPAY_KEY_SECRET) =>
  crypto.createHmac("sha256", secret).update(orderId + "|" + paymentId).digest("hex");

// Simulates a buyer completing Razorpay Checkout for an order created via /v1/orders.
export function payOrder(orderId, { email = "popup@example.com", status = "captured" } = {}) {
  const o = ORDERS[orderId];
  if (!o) throw new Error("unknown order " + orderId);
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const paymentId = "pay_" + Array.from(crypto.randomBytes(14), (b) => A[b % A.length]).join("");
  PAYMENTS[paymentId] = { status, amount: o.amount, currency: o.currency, email, order_id: orderId };
  return { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: checkoutSignature(orderId, paymentId) };
}

export function installRazorpayMock() {
  Object.assign(process.env, ENV);
  const real = globalThis.fetch;
  const calls = [];
  let n = 0;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input && input.url ? input.url : input);
    if (!url.startsWith("https://api.razorpay.com/v1/")) return real(input, init);
    const method = (init.method || "GET").toUpperCase();
    calls.push(method + " " + url);
    const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    const auth = (init.headers && (init.headers.Authorization || init.headers.authorization)) || "";
    if (auth !== "Basic " + Buffer.from(ENV.RAZORPAY_KEY_ID + ":" + ENV.RAZORPAY_KEY_SECRET).toString("base64")) {
      return json(401, { error: { code: "BAD_REQUEST_ERROR", description: "Authentication failed" } });
    }
    const path = url.slice("https://api.razorpay.com/v1".length);
    const notFound = () => json(400, { error: { code: "BAD_REQUEST_ERROR", description: "The id provided does not exist" } });
    if (method === "POST" && path === "/orders") {
      const b = JSON.parse(init.body);
      const id = "order_Mk" + String(++n).padStart(4, "0") + crypto.randomBytes(4).toString("hex").slice(0, 8);
      ORDERS[id] = { amount: b.amount, currency: b.currency, notes: b.notes || {}, receipt: b.receipt };
      return json(200, { id, entity: "order", status: "created", ...ORDERS[id] });
    }
    let m = /^\/payments\/([^/?]+)$/.exec(path);
    if (method === "GET" && m) {
      const id = decodeURIComponent(m[1]);
      return PAYMENTS[id] ? json(200, { id, entity: "payment", amount_refunded: 0, refund_status: null, notes: {}, ...PAYMENTS[id] }) : notFound();
    }
    m = /^\/orders\/([^/?]+)$/.exec(path);
    if (method === "GET" && m) {
      const id = decodeURIComponent(m[1]);
      return ORDERS[id] ? json(200, { id, entity: "order", ...ORDERS[id] }) : notFound();
    }
    return json(404, { error: { code: "NOT_FOUND" } });
  };
  return { calls, restore: () => (globalThis.fetch = real) };
}
