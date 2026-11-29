// GET /buy/inr | /buy/usd  (rewritten to /api/checkout?cur=...) -> 302 to the Razorpay Payment Page.
const { checkoutLink } = require("./_lib/config");

module.exports = function handler(req, res) {
  const cur = String((req.query && req.query.cur) || "").toUpperCase();
  const link = checkoutLink(cur === "INR" ? "INR" : cur === "USD" ? "USD" : "");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  res.statusCode = 302;
  res.setHeader("Location", link || "/?checkout=soon#pricing");
  res.end();
};
