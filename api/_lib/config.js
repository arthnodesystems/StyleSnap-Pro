// =============================================================================================
//  StyleSnap Pro: checkout + pricing config (server side). THE ONE PLACE TO CHANGE PAY LINKS.
// =============================================================================================
//
//  Paste your two StyleSnap Pro Razorpay Payment Page links below and redeploy.
//  Everything else (website buy buttons, the extension's "Unlock Pro" button) goes through
//  /buy/inr and /buy/usd, which redirect here. Changing a link never needs a new extension build.
//
//  In each Payment Page set "Redirect to your website" = https://stylesnappro.vercel.app/?checkout=done
//
//  Until a link is filled in, /buy/... sends visitors back to the pricing section with a
//  "checkout opens soon" note instead of to a wrong product.

const INR_LINK = "PASTE_STYLESNAP_INR_LINK_HERE"; // India, ₹299 one-time.  e.g. https://rzp.io/rzp/AbCdEf12
const USD_LINK = "PASTE_STYLESNAP_USD_LINK_HERE"; // Rest of world, $19 one-time. e.g. https://rzp.io/rzp/GhIjKl34

// ---------------------------------------------------------------------------------------------
// Do not edit below unless prices change. Amounts are in the smallest unit (paise / cents).
// ---------------------------------------------------------------------------------------------
const SITE_ORIGIN = "https://stylesnappro.vercel.app";
const PRODUCT = "stylesnap-pro";
const MIN_AMOUNT = { INR: 29900, USD: 1900 };

function checkoutLink(cur) {
  const url = cur === "INR" ? INR_LINK : cur === "USD" ? USD_LINK : "";
  return /^https:\/\/(rzp\.io|pages\.razorpay\.com|razorpay\.me)\//i.test(url) ? url : null;
}

module.exports = { INR_LINK, USD_LINK, SITE_ORIGIN, PRODUCT, MIN_AMOUNT, checkoutLink };
