// In-process stand-in for https://api.razorpay.com/v1/payments/:id, plus the env vars the
// Vercel function needs. Import before calling api/verify-payment.js.
export const PAYMENTS = {
  pay_Nq8Zt2LmXv4RcW: { status: "captured", amount: 29900, currency: "INR", email: "buyer@example.com", description: "StyleSnap Pro Lifetime Pass (India)", notes: {} },
  pay_Us4Kd9QwEr2TyU: { status: "captured", amount: 1900, currency: "USD", email: "world@example.com", description: "StyleSnap Pro Lifetime Pass", notes: {} },
  pay_Mg7Kp2WxQ9rLsT: { status: "captured", amount: 29900, currency: "INR", email: "old@user.com", description: "StyleSnap Pro", notes: {} },
  pay_Au3Hn5BvCx7ZpQ: { status: "authorized", amount: 29900, currency: "INR", email: "auth@example.com", description: "StyleSnap Pro", notes: {} },
  pay_Rf6Gt8YhUj2KmN: { status: "refunded", amount: 29900, currency: "INR", email: "refund@example.com", description: "StyleSnap Pro", amount_refunded: 29900, refund_status: "full", notes: {} },
  pay_Lw2Ab4Cd6Ef8Gh: { status: "captured", amount: 100, currency: "INR", email: "cheap@example.com", description: "StyleSnap Pro", notes: {} },
  pay_Fl9Ed3Cb5Az7Yx: { status: "failed", amount: 29900, currency: "INR", email: "fail@example.com", description: "StyleSnap Pro", notes: {} },
  pay_Ts5Nm7Kl9Jh3Gf: { status: "captured", amount: 29900, currency: "INR", email: "table@example.com", description: "TableSnap Pro", notes: {} },
  pay_Eu8Rp4Wq6Zx2Cv: { status: "captured", amount: 1900, currency: "EUR", email: "eur@example.com", description: "StyleSnap Pro", notes: {} }
};

export const ENV = {
  RAZORPAY_KEY_ID: "rzp_test_mockKeyId",
  RAZORPAY_KEY_SECRET: "mockSecret",
  LICENSE_SIGNING_SECRET: "test-signing-secret-0123456789abcdef-XYZ",
  FOUNDER_KEYS: "SSPRO-REVW-2026-AB12, SSPRO-PRES-0001-ZZ99"
};

export function installRazorpayMock() {
  Object.assign(process.env, ENV);
  const real = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input && input.url ? input.url : input);
    const m = /^https:\/\/api\.razorpay\.com\/v1\/payments\/([^/?]+)$/.exec(url);
    if (!m) return real(input, init);
    calls.push(url);
    const auth = (init.headers && (init.headers.Authorization || init.headers.authorization)) || "";
    const expect = "Basic " + Buffer.from(ENV.RAZORPAY_KEY_ID + ":" + ENV.RAZORPAY_KEY_SECRET).toString("base64");
    const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    if (auth !== expect) return json(401, { error: { code: "BAD_REQUEST_ERROR", description: "Authentication failed" } });
    const id = decodeURIComponent(m[1]);
    const p = PAYMENTS[id];
    if (!p) return json(400, { error: { code: "BAD_REQUEST_ERROR", description: "The id provided does not exist" } });
    return json(200, { id, entity: "payment", amount_refunded: 0, refund_status: null, ...p });
  };
  return { calls, restore: () => (globalThis.fetch = real) };
}
