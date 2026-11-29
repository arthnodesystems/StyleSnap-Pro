// StyleSnap Pro: server-side product + price config. The ONLY place prices are defined for checkout.
// Amounts are in the smallest currency unit (paise / cents). The client never sends an amount.
const SITE_ORIGIN = "https://stylesnappro.vercel.app";
const PRODUCT = "stylesnap-pro";
const PRICES = { INR: 29900, USD: 1900 };
const CHECKOUT_NAME = "Arthnode Systems";
const CHECKOUT_DESCRIPTION = "StyleSnap Pro Lifetime Pass";

module.exports = { SITE_ORIGIN, PRODUCT, PRICES, CHECKOUT_NAME, CHECKOUT_DESCRIPTION };
