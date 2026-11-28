// StyleSnap Pro — central configuration (ES module).
// Every URL, limit and verification switch lives here so Phase 2 (website) and
// Phase 3 (Razorpay + Vercel verification) only need to edit this one file.

export const EXT_VERSION = "3.0.0";

// Companion website (Vercel). Must match the origin in manifest.json -> content_scripts.matches.
export const SITE_ORIGIN = "https://stylesnap-pro.vercel.app";
export const PRICING_URL = SITE_ORIGIN + "/#pricing";
export const ACTIVATE_HELP_URL = SITE_ORIGIN + "/#activate";
export const SUPPORT_EMAIL = "arthnodesystems@gmail.com";

// Dedicated StyleSnap Pro Razorpay Payment Pages (created in Phase 3).
// The extension never shows both prices: it opens exactly one link based on timezone.
export const CHECKOUT = {
  INR: { url: "https://rzp.io/rzp/stylesnap-pro", label: "₹299", note: "one-time · lifetime" },
  USD: { url: "https://rzp.io/rzp/stylesnap-pro-usd", label: "$19", note: "one-time · lifetime" }
};

// Free tier
export const DAILY_FREE_CSS_COPIES = 5;
export const FREE_TAILWIND_PREVIEW_CLASSES = 3;

// Server-side license verification (Phase 3).
// While `enabled` is false the extension validates receipts on-device only (v2-compatible).
// When Phase 3 ships: set enabled = true and paste the ECDSA P-256 public JWK produced by
// tools/generate-license-keys.mjs. The private key stays only in Vercel env vars.
export const SERVER_VERIFICATION = {
  enabled: false,
  endpoint: SITE_ORIGIN + "/api/verify-payment",
  timeoutMs: 8000,
  // How long a server-verified license stays valid offline before a silent re-check is required.
  recheckAfterDays: 7,
  // If the server cannot be reached, keep Pro working this many days past the last successful check.
  offlineGraceDays: 21,
  publicKeyJwk: null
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
