// StyleSnap Pro: server-side product + price config. The ONLY place prices are defined for checkout.
// Amounts are in the smallest currency unit (paise / cents). The client never sends an amount.
const SITE_ORIGIN = "https://stylesnappro.vercel.app";
const PRODUCT = "stylesnap-pro";
const PRICES = { INR: 29900, USD: 1900 };
const CHECKOUT_NAME = "Arthnode Systems";
const CHECKOUT_DESCRIPTION = "Lifetime Studio Pass";
// Published Chrome Web Store extension ID. CORS for chrome-extension:// origins is pinned to it
// unless the ALLOWED_EXTENSION_IDS env var (comma-separated) overrides the list.
const EXTENSION_IDS = ["hnmmlbbgiadmemodiikfmjikkelgdedj"];

module.exports = { SITE_ORIGIN, PRODUCT, PRICES, CHECKOUT_NAME, CHECKOUT_DESCRIPTION, EXTENSION_IDS };
