// StyleSnap Pro — central configuration (ES module).
// Every URL, limit and verification switch lives here so Phase 2 (website) and
// Phase 3 (Razorpay + Vercel verification) only need to edit this one file.

export const EXT_VERSION = "3.0.0";

// Companion website (Vercel). Must match the origin in manifest.json -> content_scripts.matches.
export const SITE_ORIGIN = "https://stylesnappro.vercel.app";
export const PRICING_URL = SITE_ORIGIN + "/#pricing";
export const ACTIVATE_HELP_URL = SITE_ORIGIN + "/#activate";
export const SUPPORT_EMAIL = "arthnodesystems@gmail.com";

// Checkout. The real Razorpay Payment Page links live ONLY in api/_lib/config.js on the website
// (INR_LINK / USD_LINK). The extension sends buyers to the website's pricing section or to
// /buy/inr | /buy/usd, so swapping a link never needs a new extension build.
// The extension never shows both prices: it shows exactly one based on timezone.
export const CHECKOUT = {
  INR: { url: SITE_ORIGIN + "/buy/inr", label: "₹299", note: "one-time · lifetime" },
  USD: { url: SITE_ORIGIN + "/buy/usd", label: "$19", note: "one-time · lifetime" }
};

// Free tier
export const DAILY_FREE_CSS_COPIES = 5;
export const FREE_TAILWIND_PREVIEW_CLASSES = 3;

// Server-side license verification (Phase 3, live).
// Every activation is confirmed by POST /api/verify-payment, which checks the payment with
// Razorpay (keys live only in Vercel env vars) and returns an HMAC-SHA256 signed token.
// The signing secret never ships, so the extension can't check the signature itself; instead it
// re-confirms with the server every `recheckAfterDays` (refunds and fake records drop off then).
export const SERVER_VERIFICATION = {
  enabled: true,
  endpoint: SITE_ORIGIN + "/api/verify-payment",
  timeoutMs: 8000,
  // How long a server-verified license stays valid offline before a silent re-check is required.
  recheckAfterDays: 3,
  // If the server cannot be reached, keep Pro working this many days past the last successful check.
  offlineGraceDays: 21
};

// Regional pricing: India timezones get INR, everybody else USD.
export const INDIA_TIMEZONES = ["Asia/Kolkata", "Asia/Calcutta", "Asia/Colombo"];

export function detectRegion() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    return INDIA_TIMEZONES.includes(tz) ? "INR" : "USD";
  } catch (e) {
    return "USD";
  }
}
