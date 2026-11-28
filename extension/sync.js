// StyleSnap Pro — website → extension license bridge (content script on the StyleSnap website only).
// v3: the website's localStorage object is NOT trusted. Only the email + payment ID (and, from
// Phase 3, a server-signed token) are forwarded; background.js re-validates everything and, when
// server verification is on, confirms the payment with the Vercel API before unlocking.
(() => {
  "use strict";
  let lastSent = "";

  function readLicense() {
    try {
      const raw = localStorage.getItem("stylesnap_pro_license");
      if (!raw || raw.length > 4096) return null;
      const lic = JSON.parse(raw);
      if (!lic || lic.unlocked !== true) return null;
      const email = String(lic.email || "").trim().toLowerCase();
      const paymentId = String(lic.paymentId || "").trim();
      if (!email || !paymentId || email.length > 254 || paymentId.length > 40) return null;
      const token = typeof lic.serverToken === "string" && lic.serverToken.length < 4096 ? lic.serverToken : null;
      return { email, paymentId, token };
    } catch (e) {
      return null;
    }
  }

  function syncFromWebsite() {
    const lic = readLicense();
    if (!lic) return;
    const key = lic.email + "|" + lic.paymentId;
    if (key === lastSent) return;
    lastSent = key;
    try {
      chrome.runtime.sendMessage({ type: "SITE_LICENSE", email: lic.email, paymentId: lic.paymentId, token: lic.token }, (res) => {
        if (chrome.runtime.lastError) return;
        if (res && res.ok) {
          // Let the website show "extension unlocked" (no license data is sent back to the page).
          window.postMessage({ source: "stylesnap-extension", type: "STYLESNAP_EXTENSION_SYNCED" }, location.origin);
        } else {
          lastSent = "";
        }
      });
    } catch (e) {
      // Extension was reloaded; nothing to do.
    }
  }

  syncFromWebsite();
  window.addEventListener("STYLESNAP_PRO_SYNC", syncFromWebsite);
  window.addEventListener("storage", (e) => {
    if (e.key === "stylesnap_pro_license") syncFromWebsite();
  });
})();
