// StyleSnap Pro website v3.0.0: regional pricing, license activation, Live HUD Studio,
// CSS → Tailwind converter and design-token scanner.
//
// The studio runs the extension's own engine (assets/js/engine/*, copied from extension/ by
// tools/sync-website-engine.sh), so what visitors see here is exactly what the extension does.
//
// Honest note on the paywall: everything on a public website runs on the visitor's machine, so the
// Pro locks on this page are a demo of the extension's behaviour, not the security boundary. The
// boundary is the extension's service worker plus (Phase 3) server-side Razorpay verification.
(function () {
  "use strict";

  // ===================================================================== config
  const SITE = {
    version: "3.0.0",
    origin: "https://stylesnappro.vercel.app",
    // Buy buttons open Razorpay Checkout right on this page. The amount is fixed on the server
    // (api/_lib/config.js); these labels are display only. Exactly one price is ever shown.
    checkout: {
      INR: { price: "₹299", zero: "₹0" },
      USD: { price: "$19", zero: "$0" }
    },
    razorpay: {
      script: "https://checkout.razorpay.com/v1/checkout.js",
      createOrder: "/api/create-order",
      // Embedded as a data URI so the logo always renders inside Razorpay's iframe (7 KB).
      logo: "data:image/png;base64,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"
    },
    // Live Chrome Web Store listing (approved 2026-11-30).
    chromeWebStoreUrl: "https://chromewebstore.google.com/detail/hnmmlbbgiadmemodiikfmjikkelgdedj",
    supportEmail: "arthnodesystems@gmail.com",
    dailyFreeCssCopies: 5,
    freeTailwindPreview: 3,
    // Phase 3 (live): activation is confirmed by /api/verify-payment against Razorpay.
    serverVerification: {
      enabled: true,
      endpoint: "/api/verify-payment",
      timeoutMs: 10000,
      recheckAfterDays: 3
    }
  };
  const INDIA_TIMEZONES = ["Asia/Kolkata", "Asia/Calcutta", "Asia/Colombo"];
  // macOS calls Alt "Option" (⌥): show the key people actually have.
  const IS_MAC = (() => {
    try {
      return /mac|iphone|ipad|ipod/i.test((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || navigator.userAgent || "");
    } catch (e) {
      return false;
    }
  })();
  const ALT_LABEL = IS_MAC ? "⌥ Option" : "Alt";
  const ALT_KBD = "<kbd>" + ALT_LABEL + "</kbd>";
  function applyPlatformLabels() {
    if (!IS_MAC) return;
    document.querySelectorAll("kbd").forEach((k) => {
      if (k.textContent.trim() === "Alt") k.textContent = ALT_LABEL;
    });
    document.querySelectorAll("[data-alt-text]").forEach((n) => (n.textContent = n.textContent.replace(/\bAlt\b/g, "⌥ Option")));
  }
  const KEYS = {
    license: "stylesnap_pro_license", // read by the extension's sync.js: keep { unlocked, email, paymentId, serverToken }
    device: "stylesnap_device_id",
    quota: "stylesnap_web_daily_quota",
    tw: "stylesnap_web_tw_version",
    checked: "stylesnap_license_checked_at"
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} }
  };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ===================================================================== toast / clipboard
  let toastTimer = 0;
  function toast(msg, kind = "") {
    const t = $("#toast");
    t.textContent = msg;
    t.className = "toast " + kind;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), 2600);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand("copy"); } catch (e2) { ok = false; }
      ta.remove();
      return ok;
    }
  }

  function download(name, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  // ===================================================================== regional pricing
  function detectRegion() {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
      return INDIA_TIMEZONES.includes(tz) ? "INR" : "USD";
    } catch (e) {
      return "USD";
    }
  }
  const REGION = detectRegion();
  const OFFER = SITE.checkout[REGION];

  function applyPricing() {
    $$("[data-price]").forEach((el) => (el.textContent = OFFER.price));
    $$("[data-zero-price]").forEach((el) => (el.textContent = OFFER.zero));
    $$("[data-buy]").forEach((a) => {
      a.href = "/?checkout=1"; // works without JS too: the page starts checkout on load
      a.removeAttribute("target");
      a.addEventListener("click", (e) => {
        e.preventDefault();
        startCheckout();
      });
      // Warm up checkout.js as soon as someone shows intent.
      ["pointerenter", "focus", "touchstart"].forEach((ev) => a.addEventListener(ev, () => loadRazorpay().catch(() => {}), { once: true, passive: true }));
    });
    document.documentElement.dataset.region = REGION;
  }

  function applyStoreLinks() {
    const url = SITE.chromeWebStoreUrl;
    $$("[data-store-link]").forEach((a) => {
      if (url) {
        a.href = url;
        a.target = "_blank";
        a.rel = "noopener";
      } else {
        a.href = "#install";
      }
    });
    if (!url) {
      const note = $("#storeNote");
      if (note) note.textContent = "The Chrome Web Store listing goes live shortly. Try the full inspector in the studio above today.";
      const btn = $("#storeBtn");
      if (btn) {
        btn.textContent = "Chrome Web Store listing coming soon";
        btn.setAttribute("aria-disabled", "true");
        btn.addEventListener("click", (e) => e.preventDefault());
      }
    }
  }

  // ===================================================================== license
  // Mirrors extension/lib/license.js (receipt rules, founder-key checksum, legacy signature).
  function djb2Base36(str) {
    let h = 5381;
    for (let i = 0; i < str.length; i++) {
      h = ((h << 5) + h) + str.charCodeAt(i);
      h = h & 0xffffffff;
    }
    return Math.abs(h).toString(36).toUpperCase().padStart(4, "0").slice(0, 4);
  }
  function verifyFounderKey(key) {
    const m = /^SSPRO-([A-Z0-9]{4})-([A-Z0-9]{4})-([A-Z0-9]{4})$/.exec(String(key || "").trim().toUpperCase());
    return !!m && m[3] === djb2Base36(m[1] + "-" + m[2] + "-STYLESNAP_INDIA_2026");
  }
  const BLOCKED_PREFIX = /^(1234|abcd|0000|9999|test|fake|demo|pass|free|hack)/i;
  const BLOCKED_ANYWHERE = /(test|fake|demo|hack|crack|free|1234|abcd|qwer|asdf|aaaa|xxxx)/i;
  function verifyRazorpayPaymentId(payId) {
    const id = String(payId || "").trim();
    if (!/^pay_[A-Za-z0-9]{14}$/.test(id)) return false;
    const token = id.slice(4);
    if (!(/[A-Z]/.test(token) && /[a-z]/.test(token) && /[0-9]/.test(token))) return false;
    if (new Set(token).size < 7) return false;
    if (BLOCKED_PREFIX.test(token) || BLOCKED_ANYWHERE.test(token)) return false;
    let run = 1;
    let seq = 1;
    for (let i = 1; i < token.length; i++) {
      run = token[i] === token[i - 1] ? run + 1 : 1;
      seq = token.charCodeAt(i) - token.charCodeAt(i - 1) === 1 ? seq + 1 : 1;
      if (run >= 4 || seq >= 5) return false;
    }
    return true;
  }
  function isValidEmail(email) {
    return /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/.test(String(email || "").trim());
  }
  function classifyReceipt(input) {
    const raw = String(input || "").trim();
    // Server mode: Razorpay is the judge, so only the format is checked here.
    if (SITE.serverVerification.enabled ? /^pay_[A-Za-z0-9]{14}$/.test(raw) : verifyRazorpayPaymentId(raw)) return { kind: "razorpay", id: raw };
    // Server mode: FOUNDER_KEYS on Vercel decides; offline mode keeps the v2 checksum rule.
    const up = raw.toUpperCase();
    if (SITE.serverVerification.enabled ? /^SSPRO-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(up) : verifyFounderKey(up)) return { kind: "founder", id: up };
    return null;
  }
  function legacySignature(email, paymentId, deviceId) {
    return "SSPRO-" + djb2Base36(String(email || "").trim().toLowerCase() + "|" + String(paymentId || "").trim() + "|" + (deviceId || "DEV") + "|STYLESNAP_LOCK_2026");
  }

  async function sha256Hex(text) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  const TAG_SALT = "ssp3-web::" + "c41e" + "::obsidian";
  const tagParts = (l) => [l.v, l.email, l.paymentId, l.kind, l.deviceId, l.source, l.serverToken || "", l.activatedAt];
  async function sealLicense(l) {
    return { ...l, tag: (await sha256Hex(TAG_SALT + "|" + tagParts(l).join("|"))).slice(0, 32) };
  }

  function deviceId() {
    let id = store.get(KEYS.device);
    if (id && /^SSP-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/.test(id)) return id;
    const legacy = id; // v2 used "DEV-SS-XXXX"; keep it around only for migrating old licenses
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    const hex = Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
    id = `SSP-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
    store.set(KEYS.device, id);
    if (legacy) store.set("stylesnap_device_id_v2", legacy);
    return id;
  }
  const DEVICE = deviceId();

  // ---- Phase 3 server hook (same contract as extension/lib/license.js verifyLicenseWithServer)
  // Returns { status: "verified" | "rejected" | "unavailable" | "disabled", token?, error? }
  async function verifyWithServer({ paymentId, email }) {
    const cfg = SITE.serverVerification;
    if (!cfg.enabled) return { status: "disabled" };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), cfg.timeoutMs);
    try {
      const res = await fetch(cfg.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentId: String(paymentId).trim(), email: String(email).trim().toLowerCase(), deviceId: DEVICE, product: "stylesnap-pro", client: "website", version: SITE.version }),
        signal: ctrl.signal,
        credentials: "omit",
        cache: "no-store"
      });
      let body = null;
      try { body = await res.json(); } catch (e) { body = null; }
      if (res.status >= 500 || res.status === 429) return { status: "unavailable", error: "server_" + res.status };
      if (!res.ok || !body || body.ok !== true || typeof body.token !== "string") return { status: "rejected", error: (body && body.error) || "rejected_" + res.status };
      const check = await verifyServerToken(body.token, paymentId);
      if (!check.valid) return { status: "rejected", error: "invalid_signature" };
      return { status: "verified", token: body.token };
    } catch (e) {
      return { status: "unavailable", error: e && e.name === "AbortError" ? "timeout" : "network" };
    } finally {
      clearTimeout(timer);
    }
  }

  function b64urlToBytes(s) {
    const pad = "=".repeat((4 - (s.length % 4)) % 4);
    const bin = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  // Shape check only: the HMAC secret lives on the server. Same rules as extension/lib/license.js.
  async function verifyServerToken(token, paymentId) {
    try {
      const [p, s] = String(token || "").split(".");
      if (!p || !s || p.length > 2048 || !/^[A-Za-z0-9_-]{43}$/.test(s)) return { valid: false };
      const payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(p)));
      if (payload.prod !== "stylesnap-pro") return { valid: false };
      if (String(payload.pid).toUpperCase() !== String(paymentId).trim().toUpperCase()) return { valid: false };
      return { valid: true, payload };
    } catch (e) {
      return { valid: false };
    }
  }

  const license = { pro: false, record: null };

  async function loadLicense() {
    let raw = store.get(KEYS.license);
    let lic = null;
    try { lic = raw && raw.length < 8192 ? JSON.parse(raw) : null; } catch (e) { lic = null; }
    if (!lic) return setPro(false, null);

    // v2 record → migrate if its legacy signature checks out against the device it was made on.
    if (lic.v !== 3 && lic.signature) {
      const legacyDevice = lic.deviceId || store.get("stylesnap_device_id_v2") || "DEV";
      const receipt = classifyReceipt(lic.paymentId);
      if (lic.unlocked === true && receipt && isValidEmail(lic.email) && lic.signature === legacySignature(lic.email, lic.paymentId, legacyDevice)) {
        lic = await sealLicense({ v: 3, unlocked: true, email: String(lic.email).trim().toLowerCase(), paymentId: receipt.id, kind: receipt.kind, deviceId: DEVICE, source: "local", serverToken: null, activatedAt: lic.activatedAt || new Date().toISOString() });
        store.set(KEYS.license, JSON.stringify(lic));
      } else {
        store.del(KEYS.license);
        return setPro(false, null);
      }
    }

    const receipt = classifyReceipt(lic.paymentId);
    const tagOk = lic.v === 3 && lic.tag === (await sealLicense(lic)).tag;
    if (lic.unlocked !== true || !receipt || receipt.kind !== lic.kind || !isValidEmail(lic.email) || !tagOk) {
      store.del(KEYS.license);
      return setPro(false, null);
    }

    if (SITE.serverVerification.enabled) {
      const checkedAt = Number(store.get(KEYS.checked)) || 0;
      const fresh = Date.now() - checkedAt < SITE.serverVerification.recheckAfterDays * 86400000 && checkedAt <= Date.now();
      if (lic.serverToken && fresh && (await verifyServerToken(lic.serverToken, lic.paymentId)).valid) return setPro(true, lic);
      // Local-only record from before Phase 3: upgrade it silently, drop it if Razorpay says no.
      const res = await verifyWithServer({ paymentId: lic.paymentId, email: lic.email });
      if (res.status === "verified") {
        lic = await sealLicense({ ...lic, source: "server", serverToken: res.token });
        store.set(KEYS.license, JSON.stringify(lic));
        store.set(KEYS.checked, String(Date.now()));
        return setPro(true, lic);
      }
      if (res.status === "rejected") {
        store.del(KEYS.license);
        return setPro(false, null);
      }
      return setPro(true, lic); // server unreachable: keep working, re-check next visit
    }
    return setPro(true, lic);
  }

  // Never unlocks by itself. Returns { ok, error? }.
  async function activate(email, receiptInput) {
    const cleanEmail = String(email || "").trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) return { ok: false, error: "Enter the email address you used at checkout." };
    const receipt = classifyReceipt(receiptInput);
    if (!receipt) return { ok: false, error: "That doesn't look like a Razorpay payment ID. It starts with pay_ and has 14 more letters and numbers. Find it in your Razorpay receipt email." };

    let source = "local";
    let token = null;
    if (SITE.serverVerification.enabled) {
      const res = await verifyWithServer({ paymentId: receipt.id, email: cleanEmail });
      if (res.status === "unavailable") return { ok: false, error: "We couldn't reach the verification server. Check your connection and try again." };
      if (res.status !== "verified") {
        const map = {
          not_found: "We couldn't find that payment. Check the ID in your Razorpay receipt.",
          not_captured: "That payment hasn't completed yet. Try again in a minute.",
          amount_mismatch: "That payment isn't for StyleSnap Pro.",
          wrong_product: "That payment isn't for StyleSnap Pro.",
          bad_request: "Check the email and payment ID and try again.",
          rate_limited: "Too many attempts. Wait a few minutes and try again.",
          refunded: "That payment was refunded.",
          device_limit: "This license is already active on the maximum number of computers. Email " + SITE.supportEmail + " for help.",
          email_mismatch: "That email doesn't match the payment. Use the email you entered at checkout."
        };
        return { ok: false, error: map[res.error] || "We couldn't verify that payment. Email " + SITE.supportEmail + " with your payment ID." };
      }
      source = "server";
      token = res.token;
    }

    await saveLicense({ email: cleanEmail, paymentId: receipt.id, kind: receipt.kind, token, source });
    return { ok: true };
  }

  async function saveLicense({ email, paymentId, kind, token, source = "server" }) {
    const lic = await sealLicense({ v: 3, unlocked: true, email: String(email).trim().toLowerCase(), paymentId, kind, deviceId: DEVICE, source, serverToken: token || null, activatedAt: new Date().toISOString() });
    store.set(KEYS.license, JSON.stringify(lic));
    if (source === "server") store.set(KEYS.checked, String(Date.now()));
    store.del("stylesnap_pending_checkout");
    setPro(true, lic);
    return lic;
  }

  function deactivate() {
    store.del(KEYS.license);
    setPro(false, null);
  }

  function setPro(pro, record) {
    license.pro = !!pro;
    license.record = pro ? record : null;
    document.body.classList.toggle("is-pro", license.pro);
    $("#planPillText").textContent = license.pro ? "Lifetime Pro" : "Free";
    if (license.pro) {
      // Let the extension's sync.js (same Chrome profile) pick the license up.
      window.dispatchEvent(new Event("STYLESNAP_PRO_SYNC"));
    }
    renderQuota();
    if (studio.ready) studio.refresh();
    if (tokens.scan) tokens.render();
    if (conv.ready) conv.run();
    return license.pro;
  }

  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || e.data.source !== "stylesnap-extension") return;
    if (e.data.type === "STYLESNAP_EXTENSION_SYNCED") {
      const n = $("#extSyncNote");
      if (n) n.textContent = "The StyleSnap Pro extension in this Chrome profile is unlocked too.";
      toast("Extension unlocked too ✦", "ok");
    }
  });

  // ===================================================================== dialogs
  const activateDialog = () => $("#activateDialog");
  function openActivate(prefill = {}) {
    const dlg = activateDialog();
    const done = license.pro;
    $("#activateForm").hidden = done;
    $("#activateDone").hidden = !done;
    if (done && license.record) {
      $("#activeLede").textContent = `Unlocked for ${license.record.email}. Tailwind, token export, rulers and unlimited copies are on.`;
    }
    if (!done) {
      if (prefill.paymentId) $("#actReceipt").value = prefill.paymentId;
      $("#activateLede").innerHTML = prefill.paymentId
        ? "<b>Payment received, thank you!</b> Enter the email you paid with to activate Pro on this computer."
        : prefill.returned
        ? "<b>Thank you for buying StyleSnap Pro!</b> Enter the email you paid with and the payment ID (<code>pay_…</code>) from your Razorpay receipt email."
        : "Enter the email you paid with and your Razorpay payment ID (<code>pay_…</code> from your receipt).";
      $("#actErr").hidden = true;
    }
    $("#deviceId").textContent = DEVICE;
    if (!dlg.open) dlg.showModal();
    setTimeout(() => {
      const f = done ? null : prefill.paymentId ? $("#actEmail") : $("#actEmail").value ? $("#actReceipt") : $("#actEmail");
      if (f) f.focus();
    }, 30);
  }

  function openUpgrade(what) {
    const labels = {
      tailwind: ["Tailwind", "Copy every Tailwind class in one click, in v3 or v4. Plus token export, Alt rulers, the asset grabber and unlimited CSS copies."],
      tokens: [":root, JSON & @theme export", "Export the full design system as :root variables, JSON tokens or a Tailwind v4 @theme block. Plus 1-click Tailwind and unlimited copies."],
      quota: ["unlimited CSS copies", "You've used today's 5 free CSS copies. Lifetime Pro removes the limit and adds 1-click Tailwind and token export."],
      assets: ["the asset grabber", "Download any SVG or image inside an element, with colours resolved. Plus 1-click Tailwind and token export."],
      rulers: ["Alt distance rulers", "Measure the gap between any two elements. Plus 1-click Tailwind and token export."]
    };
    const [w, l] = labels[what] || labels.tailwind;
    $("#upgradeWhat").textContent = w;
    $("#upgradeLede").textContent = l;
    $("#upgradeDialog").showModal();
  }

  function initDialogs() {
    $("#planPill").addEventListener("click", () => (license.pro ? openActivate() : $("#pricing").scrollIntoView()));
    $$("[data-open-activate]").forEach((b) =>
      b.addEventListener("click", () => {
        if ($("#upgradeDialog").open) $("#upgradeDialog").close();
        openActivate();
      })
    );
    document.addEventListener("click", (e) => {
      const up = e.target.closest("[data-upgrade]");
      if (up) openUpgrade(up.dataset.upgrade);
    });
    $$(".dialog").forEach((d) =>
      d.addEventListener("click", (e) => {
        if (e.target === d) d.close(); // backdrop click
      })
    );

    $("#activateFormEl").addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = $("#actSubmit");
      const err = $("#actErr");
      btn.disabled = true;
      btn.textContent = "Verifying…";
      const res = await activate($("#actEmail").value, $("#actReceipt").value);
      btn.disabled = false;
      btn.textContent = "Restore Pro on this computer";
      if (!res.ok) {
        err.textContent = res.error;
        err.hidden = false;
        return;
      }
      err.hidden = true;
      openActivate();
      toast("Lifetime Pro activated ✦", "ok");
    });
    $("#deactivateBtn").addEventListener("click", () => {
      if (!confirm("Remove the Pro license from this browser? You can activate again with your payment ID.")) return;
      deactivate();
      activateDialog().close();
      toast("License removed from this browser");
    });
  }

  // ===================================================================== Razorpay Checkout (in-page)
  // 1. /api/create-order makes a price-locked order on the server.
  // 2. Razorpay Checkout opens as an overlay on this page.
  // 3. Its handler hands { order_id, payment_id, signature } to /api/verify-payment, which checks the
  //    signature and the payment with Razorpay and returns the license. No typing, no copy-paste.
  let rzpLoading = null;
  function loadRazorpay() {
    if (window.Razorpay) return Promise.resolve(window.Razorpay);
    if (rzpLoading) return rzpLoading;
    rzpLoading = new Promise((resolve, reject) => {
      const sc = document.createElement("script");
      sc.src = SITE.razorpay.script;
      sc.async = true;
      sc.onload = () => (window.Razorpay ? resolve(window.Razorpay) : reject(new Error("no_razorpay")));
      sc.onerror = () => {
        rzpLoading = null;
        sc.remove();
        reject(new Error("load_failed"));
      };
      document.head.appendChild(sc);
    });
    return rzpLoading;
  }

  async function postJson(url, payload, timeoutMs = SITE.serverVerification.timeoutMs) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), signal: ctrl.signal, credentials: "omit", cache: "no-store" });
      let body = null;
      try { body = await res.json(); } catch (e) { body = null; }
      return { status: res.status, body };
    } catch (e) {
      return { status: 0, body: null };
    } finally {
      clearTimeout(timer);
    }
  }

  let checkoutBusy = false;
  function setBuyBusy(busy, label) {
    checkoutBusy = busy;
    $$("[data-buy]").forEach((a) => {
      a.classList.toggle("is-busy", busy);
      a.setAttribute("aria-busy", String(busy));
      if (busy) {
        if (!a.dataset.label) a.dataset.label = a.innerHTML;
        a.textContent = label || "Opening secure checkout…";
      } else if (a.dataset.label) {
        a.innerHTML = a.dataset.label;
        delete a.dataset.label;
      }
    });
  }

  async function startCheckout() {
    if (license.pro) {
      openActivate();
      return toast("Lifetime Pro is already active here ✦", "ok");
    }
    if (checkoutBusy) return;
    if ($("#upgradeDialog").open) $("#upgradeDialog").close();
    setBuyBusy(true);
    try {
      const [Rzp, order] = await Promise.all([loadRazorpay(), postJson(SITE.razorpay.createOrder, { currency: REGION })]);
      if (order.status !== 200 || !order.body || !order.body.ok) {
        setBuyBusy(false);
        return toast(order.status === 429 ? "Too many attempts. Try again in a few minutes." : "Checkout is unavailable right now. Please try again in a minute.", "warn");
      }
      const o = order.body;
      const remembered = (license.record && license.record.email) || store.get("stylesnap_checkout_email") || "";
      const rzp = new Rzp({
        key: o.keyId,
        order_id: o.orderId,
        amount: o.amount,
        currency: o.currency,
        name: o.name || "Arthnode Systems",
        description: o.description || "Lifetime Studio Pass",
        image: SITE.razorpay.logo,
        prefill: remembered ? { email: remembered } : {},
        notes: { product: "stylesnap-pro" },
        theme: { color: "#090D16", backdrop_color: "#06050B" },
        retry: { enabled: true },
        modal: {
          ondismiss: () => setBuyBusy(false),
          confirm_close: true
        },
        handler: (resp) => finishCheckout(resp)
      });
      rzp.on("payment.failed", (r) => {
        const why = r && r.error && r.error.description;
        toast(why ? "Payment failed: " + why : "Payment failed. No money was taken; you can try again.", "warn");
      });
      rzp.open();
    } catch (e) {
      setBuyBusy(false);
      toast("Couldn't load Razorpay Checkout. Check your connection or ad blocker and try again.", "warn");
    }
  }

  // Called by Razorpay after a successful payment.
  async function finishCheckout(resp) {
    setBuyBusy(true, "Unlocking Pro…");
    const payload = {
      razorpay_order_id: resp && resp.razorpay_order_id,
      razorpay_payment_id: resp && resp.razorpay_payment_id,
      razorpay_signature: resp && resp.razorpay_signature,
      deviceId: DEVICE,
      client: "website",
      version: SITE.version
    };
    // Keep the receipt locally until verified, so a reload mid-way can't lose it.
    store.set("stylesnap_pending_checkout", JSON.stringify(payload));
    let r = null;
    for (let i = 0; i < 4; i++) {
      r = await postJson(SITE.serverVerification.endpoint, payload);
      if (r.status && r.status < 500 && r.status !== 429) break;
      await new Promise((res) => setTimeout(res, 1200 * (i + 1)));
    }
    setBuyBusy(false);
    const b = r && r.body;
    if (b && b.ok && typeof b.token === "string" && (await verifyServerToken(b.token, b.paymentId)).valid) {
      store.del("stylesnap_pending_checkout");
      if (b.email) {
        store.set("stylesnap_checkout_email", b.email);
        await saveLicense({ email: b.email, paymentId: b.paymentId, kind: "razorpay", token: b.token });
        openActivate();
        toast("Payment received. Lifetime Pro unlocked ✦", "ok");
        return;
      }
      // Razorpay didn't record an email: ask for one so the license can be restored later.
      openActivate({ paymentId: b.paymentId, returned: true });
      return;
    }
    // Paid but not verified yet (server hiccup): the receipt is saved; the restore form is prefilled.
    openActivate({ paymentId: payload.razorpay_payment_id || "", returned: true });
    const err = $("#actErr");
    err.textContent = b && b.error && b.error !== "rate_limited"
      ? "We couldn't confirm this payment automatically (" + b.error + "). Enter your checkout email to retry, or email " + SITE.supportEmail + "."
      : "Payment received. Our server is slow to confirm it; enter your checkout email and press Activate to retry.";
    err.hidden = false;
  }

  // ?checkout=1 (the extension's Upgrade button) opens checkout straight away.
  function handleCheckoutParam() {
    const params = new URLSearchParams(location.search);
    if (params.get("checkout") !== "1") return false;
    params.delete("checkout");
    const q = params.toString();
    history.replaceState(null, "", location.pathname + (q ? "?" + q : "") + "#pricing");
    const pricing = $("#pricing");
    if (pricing) pricing.scrollIntoView({ block: "start" });
    startCheckout();
    return true;
  }

  // A payment that went through while the tab was closing: finish verifying it on the next visit.
  function resumePendingCheckout() {
    let p = null;
    try { p = JSON.parse(store.get("stylesnap_pending_checkout") || "null"); } catch (e) { p = null; }
    if (!p || !p.razorpay_payment_id || license.pro) return false;
    finishCheckout(p);
    return true;
  }

  // Returning from Razorpay: prefill the payment ID, ask for the email. No auto-unlock.
  function handleCheckoutReturn() {
    const params = new URLSearchParams(location.search);
    const pid = (params.get("razorpay_payment_id") || params.get("payment_id") || "").trim();
    // Razorpay Payment Page redirect URL: https://stylesnappro.vercel.app/?checkout=done
    const returned = params.get("checkout") === "done";
    const RZP = ["razorpay_payment_id", "payment_id", "razorpay_payment_link_id", "razorpay_payment_link_reference_id", "razorpay_payment_link_status", "razorpay_signature", "razorpay_order_id", "razorpay_invoice_id", "razorpay_invoice_status", "razorpay_invoice_receipt"];
    const hadParams = returned || RZP.some((k) => params.has(k));
    if (hadParams) {
      params.delete("checkout");
      RZP.forEach((k) => params.delete(k));
      const q = params.toString();
      history.replaceState(null, "", location.pathname + (q ? "?" + q : "") + location.hash);
    }
    if ((pid || returned) && !license.pro) {
      openActivate({ paymentId: /^pay_[A-Za-z0-9]{14}$/.test(pid) ? pid : "", returned: true });
      return true;
    }
    return false;
  }

  function handleHash() {
    if (location.hash === "#activate") openActivate();
  }

  // ===================================================================== daily quota
  function today() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function quotaUsed() {
    try {
      const q = JSON.parse(store.get(KEYS.quota) || "null");
      if (q && q.date === today()) return Math.min(SITE.dailyFreeCssCopies, Math.max(0, parseInt(q.used, 10) || 0));
    } catch (e) {}
    return 0;
  }
  function quotaLeft() {
    return Math.max(0, SITE.dailyFreeCssCopies - quotaUsed());
  }
  function consumeQuota() {
    const used = quotaUsed() + 1;
    store.set(KEYS.quota, JSON.stringify({ date: today(), used }));
    renderQuota();
  }
  function renderQuota() {
    const pill = $("#quotaPill");
    if (!pill) return;
    if (license.pro) {
      pill.innerHTML = "<b>∞</b> Pro · unlimited copies";
      pill.classList.remove("is-empty");
      return;
    }
    const left = quotaLeft();
    pill.innerHTML = `<b>${left}</b>/${SITE.dailyFreeCssCopies} CSS copies today`;
    pill.classList.toggle("is-empty", left === 0);
  }

  // ===================================================================== CSS syntax highlight
  function highlightCss(selector, body) {
    const lines = body.split("\n").filter(Boolean).map((l) => {
      const i = l.indexOf(":");
      if (i < 0) return "  " + esc(l);
      return `  <span class="c-prop">${esc(l.slice(0, i))}</span><span class="c-punc">:</span><span class="c-val">${esc(l.slice(i + 1).replace(/;$/, ""))}</span><span class="c-punc">;</span>`;
    });
    return `<span class="c-sel">${esc(selector)}</span> <span class="c-punc">{</span>\n${lines.join("\n")}\n<span class="c-punc">}</span>`;
  }

  function twChipsHtml(res, pro) {
    const chips = res.classes.map((c) => `<span class="tw-cls${/\[/.test(c) ? " arb" : ""}">${esc(c)}</span>`).join("");
    const hidden = res.total - res.classes.length;
    const lock = !pro && hidden > 0 ? `<button type="button" class="tw-lock" data-upgrade="tailwind">🔒 +${hidden} more · PRO</button>` : "";
    return chips + lock;
  }

  // ===================================================================== studio (live HUD)
  const studio = {
    ready: false,
    hover: null,
    locked: null,
    measure: null,
    alt: false,
    rulers: false,
    active: false,
    tab: "css",
    tw: "v3",
    pointer: { x: 0, y: 0 },
    frame: 0,
    lastEl: null,
    lastSnap: null
  };

  function inspectTarget(node) {
    const canvas = $("#canvas");
    if (!node || !(node instanceof Element) || !canvas.contains(node)) return null;
    // Inner SVG parts (path, circle…) resolve to the outermost <svg>, like the extension's asset grabber.
    if (node instanceof SVGElement && !(node instanceof SVGSVGElement)) {
      let svg = node.ownerSVGElement;
      while (svg && svg.ownerSVGElement) svg = svg.ownerSVGElement;
      return svg || node;
    }
    return node;
  }

  function label(el) {
    const tag = el.tagName.toLowerCase();
    const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2) : (el.getAttribute("class") || "").trim().split(/\s+/).filter(Boolean).slice(0, 2);
    return tag + (cls.length ? "." + cls.join(".") : "");
  }

  function effectiveBg(el) {
    let n = el;
    while (n && n.nodeType === 1) {
      const c = StyleSnapColor.parse(getComputedStyle(n).backgroundColor);
      if (c && c.a >= 0.99) return c;
      n = n.parentElement;
    }
    return StyleSnapColor.parse("#06050B");
  }

  function colorFact(c) {
    if (!c || c.a <= 0) return '<span class="tw">transparent</span>';
    const n = StyleSnapColor.nearestTailwind(c);
    const a = c.a < 1 ? ` <span class="tw">${Math.round(c.a * 100)}%</span>` : "";
    return `<span class="sw" style="background:${StyleSnapColor.css(c)}"></span>${StyleSnapColor.hex(c)}${a}${n && n.exact ? ` <span class="tw">${esc(n.name)}</span>` : ""}`;
  }

  function relRect(el) {
    const w = $("#canvasWrap").getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return { x: r.left - w.left, y: r.top - w.top, w: r.width, h: r.height, r: r.right - w.left, b: r.bottom - w.top };
  }

  function place(node, x, y, w, h) {
    node.style.transform = `translate(${x}px, ${y}px)`;
    node.style.width = Math.max(0, w) + "px";
    node.style.height = Math.max(0, h) + "px";
  }

  function drawBoxModel(el) {
    const ov = $("#overlay");
    if (!el) {
      ov.classList.remove("on");
      return;
    }
    const cs = getComputedStyle(el);
    const p = (k) => parseFloat(cs[k]) || 0;
    const r = relRect(el);
    const m = [p("marginTop"), p("marginRight"), p("marginBottom"), p("marginLeft")];
    const b = [p("borderTopWidth"), p("borderRightWidth"), p("borderBottomWidth"), p("borderLeftWidth")];
    const pd = [p("paddingTop"), p("paddingRight"), p("paddingBottom"), p("paddingLeft")];
    const mp = m.map((v) => Math.max(0, v));
    const band = (node, widths) => (node.style.borderWidth = widths.map((v) => v + "px").join(" "));
    const mNode = $(".ov-margin");
    place(mNode, r.x - mp[3], r.y - mp[0], r.w + mp[1] + mp[3], r.h + mp[0] + mp[2]);
    band(mNode, mp);
    place($(".ov-border"), r.x, r.y, r.w, r.h);
    band($(".ov-border"), b);
    place($(".ov-padding"), r.x + b[3], r.y + b[0], r.w - b[1] - b[3], r.h - b[0] - b[2]);
    band($(".ov-padding"), pd);
    place($(".ov-content"), r.x + b[3] + pd[3], r.y + b[0] + pd[0], r.w - b[1] - b[3] - pd[1] - pd[3], r.h - b[0] - b[2] - pd[0] - pd[2]);
    ov.classList.add("on");
  }

  function drawLock() {
    const ov = $("#overlay");
    if (!studio.locked || !studio.locked.isConnected) {
      ov.classList.remove("locked");
      return;
    }
    const r = relRect(studio.locked);
    place($(".ov-lock"), r.x - 3, r.y - 3, r.w + 6, r.h + 6);
    ov.classList.add("locked");
  }

  // Figma-style distance rulers between the locked element (A) and the target (B).
  function drawRulers() {
    const svg = $("#rulers");
    const target = studio.hover && studio.hover !== studio.locked ? studio.hover : studio.measure;
    const on = (studio.alt || studio.rulers) && studio.locked && target && target !== studio.locked;
    if (!on) {
      svg.innerHTML = "";
      return;
    }
    const A = relRect(studio.locked);
    const B = relRect(target);
    const parts = [`<rect class="tgt" x="${B.x}" y="${B.y}" width="${B.w}" height="${B.h}"/>`];
    const lbl = (x, y, n) => {
      const t = String(Math.round(n * 10) / 10);
      const w = t.length * 6.6 + 10;
      parts.push(`<rect class="lbl" x="${x - w / 2}" y="${y - 9}" width="${w}" height="18" rx="4"/><text x="${x}" y="${y + 4}" text-anchor="middle">${t}</text>`);
    };
    const line = (x1, y1, x2, y2, cls = "") => parts.push(`<line class="${cls}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`);
    const contains = (o, i) => i.x >= o.x - 0.5 && i.y >= o.y - 0.5 && i.r <= o.r + 0.5 && i.b <= o.b + 0.5;

    if (contains(A, B) || contains(B, A)) {
      const outer = contains(A, B) ? A : B;
      const inner = outer === A ? B : A;
      const cx = inner.x + inner.w / 2;
      const cy = inner.y + inner.h / 2;
      [[cx, outer.y, cx, inner.y, inner.y - outer.y], [cx, inner.b, cx, outer.b, outer.b - inner.b], [outer.x, cy, inner.x, cy, inner.x - outer.x], [inner.r, cy, outer.r, cy, outer.r - inner.r]].forEach(([x1, y1, x2, y2, d]) => {
        if (d > 0.5) {
          line(x1, y1, x2, y2);
          lbl((x1 + x2) / 2, (y1 + y2) / 2, d);
        }
      });
    } else {
      // horizontal gap
      const hGap = B.x >= A.r ? [A.r, B.x] : B.r <= A.x ? [B.r, A.x] : null;
      if (hGap) {
        const top = Math.max(A.y, B.y);
        const bot = Math.min(A.b, B.b);
        const y = top < bot ? (top + bot) / 2 : A.y + A.h / 2;
        line(hGap[0], y, hGap[1], y);
        if (!(top < bot)) {
          const bx = B.x >= A.r ? B.x : B.r;
          line(bx, y, bx, y < B.y ? B.y : B.b, "ext");
        }
        lbl((hGap[0] + hGap[1]) / 2, y - (top < bot ? 0 : 0), hGap[1] - hGap[0]);
      }
      // vertical gap
      const vGap = B.y >= A.b ? [A.b, B.y] : B.b <= A.y ? [B.b, A.y] : null;
      if (vGap) {
        const left = Math.max(A.x, B.x);
        const right = Math.min(A.r, B.r);
        const x = left < right ? (left + right) / 2 : A.x + A.w / 2;
        line(x, vGap[0], x, vGap[1]);
        if (!(left < right)) {
          const by = B.y >= A.b ? B.y : B.b;
          line(x, by, x < B.x ? B.x : B.r, by, "ext");
        }
        lbl(x, (vGap[0] + vGap[1]) / 2, vGap[1] - vGap[0]);
      }
      if (!hGap && !vGap) {
        // Overlapping boxes: offsets between matching edges.
        const dx = B.x - A.x;
        const dy = B.y - A.y;
        if (Math.abs(dy) > 0.5) {
          line(B.x + 6, Math.min(A.y, B.y), B.x + 6, Math.max(A.y, B.y));
          lbl(B.x + 6, (A.y + B.y) / 2, Math.abs(dy));
        }
        if (Math.abs(dx) > 0.5) {
          line(Math.min(A.x, B.x), B.y + 6, Math.max(A.x, B.x), B.y + 6);
          lbl((A.x + B.x) / 2, B.y + 6, Math.abs(dx));
        }
      }
    }
    svg.innerHTML = parts.join("");
  }

  function drawTip() {
    const tip = $("#tip");
    const el = studio.hover;
    if (!el || !studio.active || studio.pointerType !== "mouse") {
      tip.hidden = true;
      return;
    }
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const c = StyleSnapColor.parse(cs.color);
    const fam = (cs.fontFamily.split(",")[0] || "").replace(/["']/g, "");
    tip.innerHTML = `<span class="tt-tag">${esc(label(el))}</span> <span class="tt-dim">${Math.round(r.width)}×${Math.round(r.height)}</span><br><span class="tt-sw" style="background:${c ? StyleSnapColor.css(c) : "transparent"}"></span>${esc(fam)} ${esc(cs.fontSize)} · ${esc(cs.fontWeight)}`;
    tip.hidden = false;
    const wrap = $("#canvasWrap").getBoundingClientRect();
    const tw = tip.offsetWidth;
    const th = tip.offsetHeight;
    let x = studio.pointer.x - wrap.left + 16;
    let y = studio.pointer.y - wrap.top + 18;
    if (x + tw > wrap.width - 6) x = studio.pointer.x - wrap.left - tw - 12;
    if (y + th > wrap.height - 6) y = studio.pointer.y - wrap.top - th - 12;
    tip.style.transform = `translate(${Math.max(4, x)}px, ${Math.max(4, y)}px)`;
  }

  function renderHud(force) {
    const el = studio.locked || studio.hover;
    $("#hudState").textContent = studio.locked ? "LOCKED ★" : "HOVER";
    $("#hudState").classList.toggle("locked", !!studio.locked);
    if (!el) return;
    if (!force && el === studio.lastEl) return;
    studio.lastEl = el;
    const snap = StyleSnapCSS.snapshot(el);
    studio.lastSnap = snap;
    const s = snap.style;
    const r = el.getBoundingClientRect();
    $("#hudTag").textContent = "<" + label(el) + ">";
    $("#hudMeta").textContent = `${Math.round(r.width * 10) / 10} × ${Math.round(r.height * 10) / 10} · ${s.display}${s.position !== "static" ? " · " + s.position : ""}`;

    const fg = StyleSnapColor.parse(s.color);
    const bgOwn = StyleSnapColor.parse(s.backgroundColor);
    const bgEff = effectiveBg(el);
    $("#fText").innerHTML = colorFact(fg);
    $("#fBg").innerHTML = bgOwn && bgOwn.a > 0 ? colorFact(bgOwn) : /gradient/.test(s.backgroundImage) ? "gradient" : `<span class="tw">inherits</span> ${StyleSnapColor.hex(bgEff)}`;
    const fam = StyleSnapCSS.firstFamily(s.fontFamily);
    $("#fFont").textContent = `${fam} ${Math.round(parseFloat(s.fontSize))}/${s.lineHeight === "normal" ? "n" : Math.round(parseFloat(s.lineHeight))} · ${s.fontWeight}`;
    if (fg && bgEff) {
      const solidFg = fg.a < 1 ? { r: Math.round(fg.r * fg.a + bgEff.r * (1 - fg.a)), g: Math.round(fg.g * fg.a + bgEff.g * (1 - fg.a)), b: Math.round(fg.b * fg.a + bgEff.b * (1 - fg.a)), a: 1 } : fg;
      const ratio = StyleSnapColor.contrast(solidFg, bgEff);
      const grade = ratio >= 7 ? ["AAA", "ok"] : ratio >= 4.5 ? ["AA", "ok"] : ratio >= 3 ? ["AA large", "warn"] : ["Fail", "bad"];
      $("#fContrast").innerHTML = `${ratio.toFixed(2)}:1 <span class="${grade[1]}">${grade[0]}</span>`;
    }
    renderTab();
  }

  function renderTab() {
    const el = studio.locked || studio.hover;
    const code = $("#hudCode");
    const box = $("#hudBox");
    const assets = $("#hudAssets");
    code.hidden = studio.tab === "box" || studio.tab === "assets";
    box.hidden = studio.tab !== "box";
    assets.hidden = studio.tab !== "assets";
    if (!el || !studio.lastSnap) return;
    const snap = studio.lastSnap;
    if (studio.tab === "css") {
      const body = StyleSnapCSS.toCleanCss(snap);
      code.innerHTML = body ? highlightCss("." + (label(el).split(".")[1] || label(el)), body) : '<span class="c-dim">/* No non-default styles */</span>';
    } else if (studio.tab === "tw") {
      const res = StyleSnapTailwind.toTailwind(snap, { version: studio.tw, limit: license.pro ? undefined : SITE.freeTailwindPreview });
      code.innerHTML = `<div>${twChipsHtml(res, license.pro) || '<span class="c-dim">No classes needed</span>'}</div><span class="tw-note">${res.total} classes · Tailwind ${studio.tw}${license.pro ? "" : " · free preview shows " + SITE.freeTailwindPreview}</span>`;
    } else if (studio.tab === "box") {
      renderBox(el, snap);
    } else if (studio.tab === "assets") {
      renderAssets(el);
    }
  }

  function renderBox(el, snap) {
    const s = snap.style;
    const n = (v) => Math.round((parseFloat(v) || 0) * 10) / 10;
    const r = el.getBoundingClientRect();
    const bw = [n(s.borderTopWidth), n(s.borderRightWidth), n(s.borderBottomWidth), n(s.borderLeftWidth)];
    const pd = [n(s.paddingTop), n(s.paddingRight), n(s.paddingBottom), n(s.paddingLeft)];
    const cw = Math.round((r.width - bw[1] - bw[3] - pd[1] - pd[3]) * 10) / 10;
    const ch = Math.round((r.height - bw[0] - bw[2] - pd[0] - pd[2]) * 10) / 10;
    const ring = (cls, name, v, inner) =>
      `<div class="bm ${cls}"><span class="bm-lbl">${name}</span><span class="bm-t">${v[0] || "–"}</span><span class="bm-r">${v[1] || "–"}</span><span class="bm-bt">${v[2] || "–"}</span><span class="bm-l">${v[3] || "–"}</span>${inner}</div>`;
    const html = ring("bm-m", "margin", [n(s.marginTop), n(s.marginRight), n(s.marginBottom), n(s.marginLeft)], ring("bm-b", "border", bw, ring("bm-p", "padding", pd, `<div class="bm-c">${cw} × ${ch}</div>`)));
    const radius = [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius].map(n);
    const gap = /flex|grid/.test(s.display) ? `${n(s.rowGap)} / ${n(s.columnGap)}` : "–";
    $("#hudBox").innerHTML = html + `<div class="bm-extra"><div><span>radius</span>${radius.every((x) => x === radius[0]) ? radius[0] : radius.join(" ")}</div><div><span>gap (row / col)</span>${gap}</div><div><span>box-sizing</span>${esc(s.boxSizing)}</div><div><span>z-index</span>${esc(s.zIndex)}</div></div>`;
  }

  function outermostSvg(el) {
    let svg = el instanceof SVGSVGElement ? el : el.ownerSVGElement;
    while (svg && svg.ownerSVGElement) svg = svg.ownerSVGElement;
    return svg;
  }
  function serializeSvg(svg) {
    const clone = svg.cloneNode(true);
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    const r = svg.getBoundingClientRect();
    if (!clone.getAttribute("width") && r.width) clone.setAttribute("width", Math.round(r.width));
    if (!clone.getAttribute("height") && r.height) clone.setAttribute("height", Math.round(r.height));
    const color = StyleSnapColor.parse(getComputedStyle(svg).color);
    if (color) clone.style.color = StyleSnapColor.css(color);
    return new XMLSerializer().serializeToString(clone);
  }
  function collectAssets(el) {
    const out = [];
    const svgs = [];
    const own = outermostSvg(el);
    if (own) svgs.push(own);
    el.querySelectorAll("svg").forEach((s) => !s.ownerSVGElement && !svgs.includes(s) && svgs.push(s));
    svgs.forEach((svg, i) => out.push({ kind: "svg", node: svg, label: svg.getAttribute("aria-label") || `svg ${i + 1}` }));
    const imgs = el instanceof HTMLImageElement ? [el] : Array.from(el.querySelectorAll("img"));
    imgs.forEach((im) => out.push({ kind: "img", node: im, url: im.currentSrc || im.src, label: `${im.naturalWidth || "?"}×${im.naturalHeight || "?"}${im.alt ? " · " + im.alt : ""}` }));
    return out.slice(0, 12);
  }
  let currentAssets = [];
  function renderAssets(el) {
    const box = $("#hudAssets");
    currentAssets = collectAssets(el);
    if (!currentAssets.length) {
      box.innerHTML = '<p class="empty-note">No icons or images in this element. Try the Nebula logo, the avatar or the "New project" button.</p>';
      return;
    }
    box.innerHTML = currentAssets
      .map((a, i) => {
        const prev = a.kind === "svg" ? serializeSvg(a.node) : `<img src="${esc(a.url)}" alt="">`;
        const size = a.kind === "svg" ? `${Math.round(a.node.getBoundingClientRect().width)}×${Math.round(a.node.getBoundingClientRect().height)} · SVG` : a.label;
        return `<div class="asset"><div class="asset-prev">${prev}</div><div class="asset-info"><b>${esc(a.kind === "svg" ? a.label : "image")}</b>${esc(size)}</div><button type="button" class="btn btn-soft btn-sm" data-asset="${i}">${license.pro ? "Download" : "Download <span class='lk'>PRO</span>"}</button></div>`;
      })
      .join("");
  }

  function onAssetClick(e) {
    const b = e.target.closest("[data-asset]");
    if (!b) return;
    if (!license.pro) return openUpgrade("assets");
    const a = currentAssets[+b.dataset.asset];
    if (!a) return;
    if (a.kind === "svg") download(`nebula-icon-${+b.dataset.asset + 1}.svg`, serializeSvg(a.node), "image/svg+xml");
    else {
      const link = document.createElement("a");
      link.href = a.url;
      link.download = "nebula-asset.svg";
      link.click();
    }
    toast("Asset downloaded", "ok");
  }

  function frame() {
    studio.frame = 0;
    const el = studio.locked || studio.hover;
    drawBoxModel(el && el.isConnected ? el : null);
    drawLock();
    drawRulers();
    drawTip();
    renderHud(false);
  }
  function requestFrame() {
    if (!studio.frame) studio.frame = requestAnimationFrame(frame);
  }
  studio.refresh = () => {
    studio.lastEl = null;
    renderHud(true);
    requestFrame();
  };

  function lock(el) {
    studio.locked = el;
    studio.measure = null;
    studio.lastEl = null;
    if (el) $("#canvasHint").innerHTML = studio.pointerType === "mouse" ? "Locked · hold " + ALT_KBD + " (or press <kbd>M</kbd>) and hover another element to measure · <kbd>Esc</kbd> to unlock" : "Locked · turn on 📏 Rulers and tap another element to measure";
    else $("#canvasHint").innerHTML = studio.pointerType === "mouse" || !studio.pointerType ? "Hover to inspect · Click to lock · " + ALT_KBD + " or <kbd>M</kbd> to measure" : "Tap to lock · turn on 📏 Rulers, then tap another element to measure";
    requestFrame();
  }

  async function copyCss() {
    const el = studio.locked || studio.hover;
    if (!el || !studio.lastSnap) return toast("Hover or lock an element first", "warn");
    if (!license.pro && quotaLeft() <= 0) return openUpgrade("quota");
    const body = StyleSnapCSS.toCleanCss(studio.lastSnap);
    const css = `.${label(el).split(".")[1] || label(el)} {\n${body.split("\n").filter(Boolean).map((l) => "  " + l).join("\n")}\n}\n`;
    if (!(await copyText(css))) return toast("Clipboard blocked by the browser", "warn");
    if (!license.pro) consumeQuota();
    toast(license.pro ? "Clean CSS copied" : `Clean CSS copied · ${quotaLeft()} free left today`, "ok");
  }

  async function copyTailwind() {
    if (!license.pro) return openUpgrade("tailwind");
    if (!studio.lastSnap) return toast("Hover or lock an element first", "warn");
    const res = StyleSnapTailwind.toTailwind(studio.lastSnap, { version: studio.tw });
    if (await copyText(res.classes.join(" "))) toast(`${res.classes.length} Tailwind ${studio.tw} classes copied`, "ok");
  }

  function setTab(tab) {
    studio.tab = tab;
    $$(".hud .hud-tab").forEach((b) => {
      const on = b.dataset.tab === tab;
      b.classList.toggle("is-on", on);
      b.setAttribute("aria-selected", String(on));
    });
    renderTab();
  }

  function setTw(v, persist = true) {
    studio.tw = v;
    conv.tw = v;
    $$("[data-tw]").forEach((b) => {
      b.classList.toggle("is-on", b.dataset.tw === v);
      b.setAttribute("aria-pressed", String(b.dataset.tw === v));
    });
    $$("[data-conv-tw]").forEach((b) => {
      b.classList.toggle("is-on", b.dataset.convTw === v);
      b.setAttribute("aria-pressed", String(b.dataset.convTw === v));
    });
    $("#convVer").textContent = v;
    if (persist) store.set(KEYS.tw, v);
    renderTab();
    conv.run();
  }

  function initStudio() {
    const canvas = $("#canvas");
    const app = $("#studioApp");
    const wrap = $("#canvasWrap");

    wrap.addEventListener("pointermove", (e) => {
      studio.pointerType = e.pointerType;
      studio.pointer.x = e.clientX;
      studio.pointer.y = e.clientY;
      if (e.pointerType !== "mouse") return;
      studio.alt = e.altKey;
      const el = inspectTarget(e.target);
      if (el !== studio.hover) {
        studio.hover = el;
      }
      requestFrame();
    });
    wrap.addEventListener("pointerleave", () => {
      studio.hover = null;
      requestFrame();
    });
    canvas.addEventListener("click", (e) => {
      e.preventDefault();
      const el = inspectTarget(e.target);
      if (!el) return;
      if (studio.locked && el !== studio.locked && (studio.alt || studio.rulers)) {
        studio.measure = el;
        if (!studio.alt && studio.pointerType !== "mouse") studio.hover = null;
        requestFrame();
        return;
      }
      lock(studio.locked === el ? null : el);
      if (studio.pointerType !== "mouse") studio.hover = null;
    });

    app.addEventListener("pointerenter", () => (studio.active = true));
    app.addEventListener("pointerleave", () => {
      studio.active = false;
      requestFrame();
    });
    app.addEventListener("focusin", () => (studio.active = true));

    document.addEventListener("keydown", (e) => {
      if (!studio.active || document.querySelector("dialog[open]")) return;
      const t = e.target;
      if (t && (t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && !canvas.contains(t)) || t.isContentEditable)) return;
      if (e.key === "Alt") {
        studio.alt = true;
        e.preventDefault();
        requestFrame();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const base = studio.locked || studio.hover;
      const inCanvas = (n) => n && canvas.contains(n) ? n : null;
      let handled = true;
      switch (k) {
        case " ":
          if (studio.locked) lock(null);
          else if (studio.hover) lock(studio.hover);
          else handled = false;
          break;
        case "Escape":
          if (studio.locked) lock(null);
          else handled = false;
          break;
        case "c": copyCss(); break;
        case "t": copyTailwind(); break;
        case "m": $("#rulerToggle").click(); break;
        case "ArrowUp": {
          const p = base && base.parentElement;
          if (p && canvas.contains(p)) lock(p);
          else if (base === canvas) handled = true;
          else handled = !!base;
          break;
        }
        case "ArrowDown": {
          const c = inspectTarget(base && base.firstElementChild);
          if (c) lock(c);
          else handled = !!base;
          break;
        }
        case "ArrowLeft": {
          const s = inspectTarget(studio.locked && studio.locked.previousElementSibling);
          if (inCanvas(s)) lock(s);
          else handled = !!studio.locked;
          break;
        }
        case "ArrowRight": {
          const s = inspectTarget(studio.locked && studio.locked.nextElementSibling);
          if (inCanvas(s)) lock(s);
          else handled = !!studio.locked;
          break;
        }
        default:
          handled = false;
      }
      if (handled) e.preventDefault();
    });
    document.addEventListener("keyup", (e) => {
      if (e.key === "Alt") {
        studio.alt = false;
        requestFrame();
      }
    });
    window.addEventListener("blur", () => {
      studio.alt = false;
      requestFrame();
    });
    window.addEventListener("resize", requestFrame, { passive: true });
    window.addEventListener("scroll", () => studio.active && requestFrame(), { passive: true });

    $("#rulerToggle").addEventListener("click", (e) => {
      studio.rulers = !studio.rulers;
      e.currentTarget.setAttribute("aria-pressed", String(studio.rulers));
      e.currentTarget.classList.toggle("is-on", studio.rulers);
      if (studio.rulers && !studio.locked) toast("Measure on · lock an element first, then point at another");
      else if (studio.rulers) toast("Measure on · point at another element");
      else toast("Measure off");
      if (!studio.rulers) studio.measure = null;
      requestFrame();
    });

    $$(".hud .hud-tab").forEach((b) => b.addEventListener("click", () => setTab(b.dataset.tab)));
    $$("[data-tw]").forEach((b) => b.addEventListener("click", () => setTw(b.dataset.tw)));
    $("#copyCssBtn").addEventListener("click", copyCss);
    $("#copyTwBtn").addEventListener("click", copyTailwind);
    $("#hudAssets").addEventListener("click", onAssetClick);

    if (window.matchMedia && matchMedia("(hover: none)").matches) {
      studio.pointerType = "touch";
      $("#canvasHint").textContent = "Tap to lock · turn on 📏 Rulers, then tap another element to measure";
    }
    // Start with something on screen: the primary button, unlocked.
    studio.ready = true;
    studio.hover = $(".nb-btn");
    renderHud(true);
    studio.hover = null;
    studio.lastEl = $(".nb-btn");
  }

  // ===================================================================== converter
  const PRESETS = {
    button: "display: inline-flex;\nalign-items: center;\ngap: 8px;\npadding: 12px 24px;\nbackground-color: #7c3aed;\ncolor: #ffffff;\nfont-size: 14px;\nline-height: 20px;\nfont-weight: 600;\nborder-radius: 12px;\nbox-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1);",
    card: "padding: 24px;\nborder-radius: 16px;\nbackground-color: rgba(255, 255, 255, 0.05);\nborder: 1px solid rgba(255, 255, 255, 0.1);\nbackdrop-filter: blur(16px);\ncolor: #f1f5f9;\nmax-width: 448px;",
    flex: "display: flex;\nflex-direction: row;\njustify-content: space-between;\nalign-items: center;\ngap: 16px;\npadding: 16px 32px;\nborder-bottom: 1px solid #e5e7eb;\nbackground-color: #ffffff;",
    grid: "display: grid;\ngrid-template-columns: repeat(3, minmax(0, 1fr));\ngap: 24px;\npadding: 40px;\nmargin: 0 auto;\nmax-width: 1152px;",
    type: "font-size: 48px;\nline-height: 1;\nfont-weight: 800;\nletter-spacing: -0.025em;\ncolor: #0f172a;\ntext-align: center;\nmargin-bottom: 24px;\ntext-transform: uppercase;"
  };
  const conv = { ready: false, tw: "v3", timer: 0, last: null };

  conv.run = function () {
    if (!conv.ready) return;
    const input = $("#convInput").value;
    const target = $("#convTarget");
    // Strip comments, selectors and braces so "button { … }" pastes work too.
    let decls = input.replace(/\/\*[\s\S]*?\*\//g, "");
    const inner = /\{([\s\S]*)\}/.exec(decls);
    if (inner) decls = inner[1];
    target.removeAttribute("style");
    target.style.cssText = decls;
    const applied = target.style.length;
    const out = $("#convOut");
    if (!applied) {
      out.innerHTML = '<span class="c-dim">Paste CSS declarations like <code>padding: 16px;</code></span>';
      $("#convStats").textContent = "";
      conv.last = null;
      return;
    }
    const snap = StyleSnapCSS.snapshot(target);
    const full = StyleSnapTailwind.toTailwind(snap, { version: conv.tw });
    conv.last = full.classes;
    const shown = license.pro ? full : StyleSnapTailwind.toTailwind(snap, { version: conv.tw, limit: SITE.freeTailwindPreview });
    out.innerHTML = twChipsHtml(shown, license.pro);
    const arb = full.classes.filter((c) => /\[/.test(c)).length;
    $("#convStats").textContent = `${full.total} classes · ${full.total - arb} standard · ${arb} arbitrary`;
  };

  function initConverter() {
    const ta = $("#convInput");
    ta.value = PRESETS.button;
    ta.addEventListener("input", () => {
      clearTimeout(conv.timer);
      conv.timer = setTimeout(conv.run, 120);
    });
    $$("[data-preset]").forEach((b) =>
      b.addEventListener("click", () => {
        ta.value = PRESETS[b.dataset.preset];
        $$("[data-preset]").forEach((x) => x.classList.toggle("is-on", x === b));
        conv.run();
      })
    );
    $$("[data-conv-tw]").forEach((b) => b.addEventListener("click", () => setTw(b.dataset.convTw)));
    $("#convCopy").addEventListener("click", async () => {
      if (!license.pro) return openUpgrade("tailwind");
      if (!conv.last || !conv.last.length) return toast("Nothing to copy yet", "warn");
      if (await copyText(conv.last.join(" "))) toast(`${conv.last.length} classes copied`, "ok");
    });
    $('[data-preset="button"]').classList.add("is-on");
    conv.ready = true;
    conv.run();
  }

  // ===================================================================== design tokens
  const tokens = { scan: null, fmt: "root" };

  function slug(s) {
    return String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "font";
  }
  function quoteStack(stack) {
    return String(stack || "")
      .split(",")
      .map((f) => f.trim().replace(/^["']|["']$/g, ""))
      .filter(Boolean)
      .map((f) => (/^(serif|sans-serif|monospace|system-ui|cursive|fantasy|ui-[a-z-]+|-apple-system|BlinkMacSystemFont)$/i.test(f) ? f : `"${f}"`))
      .join(", ");
  }
  // Same output format as the extension popup (extension/popup.js tokensModel/buildRootCss/buildJson/buildTheme).
  function tokensModel(scan) {
    return {
      colors: scan.colors.map((c) => ({ name: c.name, hex: c.hex.toLowerCase(), tailwind: c.tailwind })),
      fonts: scan.fonts.slice(0, 3).map((f, i) => ({ name: i === 0 ? "sans" : i === 1 ? "display" : slug(f.name), family: f.name, stack: quoteStack(f.stack) })),
      sizes: scan.typeScale,
      radii: scan.radii,
      spacing: scan.spacing,
      shadows: scan.shadows
    };
  }
  function buildRootCss(m, src) {
    const L = [`/* Design tokens extracted by StyleSnap Pro from ${src} */`, ":root {"];
    m.colors.forEach((c) => L.push(`  --color-${c.name}: ${c.hex};${c.tailwind ? ` /* ${c.tailwind} */` : ""}`));
    m.fonts.forEach((f) => L.push(`  --font-${f.name}: ${f.stack};`));
    m.sizes.forEach((s) => L.push(`  --text-${String(s).replace(".", "_")}: ${s / 16}rem; /* ${s}px */`));
    m.radii.forEach((r, i) => L.push(`  --radius-${i + 1}: ${r}px;`));
    m.spacing.forEach((s) => L.push(`  --space-${s}: ${s}px;`));
    m.shadows.forEach((s, i) => L.push(`  --shadow-${i + 1}: ${s};`));
    L.push("}");
    return L.join("\n") + "\n";
  }
  function buildJson(m, src) {
    const out = { $description: `Design tokens extracted by StyleSnap Pro from ${src}`, color: {}, fontFamily: {}, fontSize: {}, radius: {}, spacing: {}, shadow: {} };
    m.colors.forEach((c) => (out.color[c.name] = { $type: "color", $value: c.hex, ...(c.tailwind ? { $extensions: { tailwind: c.tailwind } } : {}) }));
    m.fonts.forEach((f) => (out.fontFamily[f.name] = { $type: "fontFamily", $value: f.stack.split(",").map((x) => x.trim().replace(/"/g, "")) }));
    m.sizes.forEach((s) => (out.fontSize[String(s)] = { $type: "dimension", $value: `${s}px` }));
    m.radii.forEach((r, i) => (out.radius[String(i + 1)] = { $type: "dimension", $value: `${r}px` }));
    m.spacing.forEach((s) => (out.spacing[String(s)] = { $type: "dimension", $value: `${s}px` }));
    m.shadows.forEach((s, i) => (out.shadow[String(i + 1)] = { $type: "shadow", $value: s }));
    return JSON.stringify(out, null, 2) + "\n";
  }
  function buildTheme(m, src) {
    const L = [`/* Tailwind CSS v4 theme extracted by StyleSnap Pro from ${src} */`, '@import "tailwindcss";', "", "@theme {"];
    m.colors.forEach((c) => L.push(`  --color-${c.name}: ${c.hex};`));
    m.fonts.forEach((f) => L.push(`  --font-${f.name}: ${f.stack};`));
    m.radii.forEach((r, i) => L.push(`  --radius-brand-${i + 1}: ${r}px;`));
    m.shadows.forEach((s, i) => L.push(`  --shadow-brand-${i + 1}: ${s};`));
    L.push("}");
    return L.join("\n") + "\n";
  }
  const SRC = "nebula.app (StyleSnap sample)";
  function tokenText() {
    const m = tokensModel(tokens.scan);
    return tokens.fmt === "json" ? buildJson(m, SRC) : tokens.fmt === "theme" ? buildTheme(m, SRC) : buildRootCss(m, SRC);
  }

  tokens.render = function () {
    const scan = tokens.scan;
    if (!scan) return;
    $("#palette").innerHTML = scan.colors
      .slice(0, 12)
      .map((c) => `<div class="pal"><i style="--c:${esc(c.hex)}"></i><span>${esc(c.hex.toUpperCase())}<small>${esc(c.tailwind || c.name)}</small></span></div>`)
      .join("");
    const text = tokenText();
    const lines = text.split("\n");
    const code = $("#tokenCode");
    if (license.pro) {
      code.textContent = text;
      $("#tokenVeil").hidden = true;
    } else {
      code.textContent = lines.slice(0, 7).join("\n") + "\n";
      $("#tokenVeil").hidden = false;
    }
    $("#scanMeta").textContent = `${scan.scanned} elements scanned in ${scan.ms} ms · ${scan.colors.length} colours · ${scan.fonts.length} font families · ${scan.typeScale.length} type sizes`;
  };

  function initTokens() {
    $("#scanBtn").addEventListener("click", () => {
      tokens.scan = StyleSnapScanner.scan({ root: $("#canvas"), maxNodes: 2000 });
      tokens.render();
      $("#scanBtn").textContent = "Scan again";
    });
    $$("[data-fmt]").forEach((b) =>
      b.addEventListener("click", () => {
        tokens.fmt = b.dataset.fmt;
        $$("[data-fmt]").forEach((x) => {
          x.classList.toggle("is-on", x === b);
          x.setAttribute("aria-selected", String(x === b));
        });
        tokens.render();
      })
    );
    $("#tokCopy").addEventListener("click", async () => {
      if (!tokens.scan) return toast("Scan the sample app first", "warn");
      if (!license.pro) return openUpgrade("tokens");
      if (await copyText(tokenText())) toast("Tokens copied", "ok");
    });
    $("#tokDownload").addEventListener("click", () => {
      if (!tokens.scan) return toast("Scan the sample app first", "warn");
      if (!license.pro) return openUpgrade("tokens");
      const ext = tokens.fmt === "json" ? ["nebula-tokens.json", "application/json"] : tokens.fmt === "theme" ? ["nebula-theme.css", "text/css"] : ["nebula-tokens.css", "text/css"];
      download(ext[0], tokenText(), ext[1]);
      toast("Downloaded " + ext[0], "ok");
    });
  }

  // ===================================================================== legal tabs
  function setLegal(which) {
    $$("[data-legal]").forEach((b) => {
      const on = b.dataset.legal === which;
      b.classList.toggle("is-on", on);
      b.setAttribute("aria-selected", String(on));
    });
    ["terms", "privacy", "refund"].forEach((k) => ($("#legal-" + k).hidden = k !== which));
  }
  function initLegal() {
    $$("[data-legal]").forEach((b) => b.addEventListener("click", () => setLegal(b.dataset.legal)));
    $$("[data-legal-link]").forEach((a) => a.addEventListener("click", () => setLegal(a.dataset.legalLink)));
  }

  // ===================================================================== boot
  async function boot() {
    $("#year").textContent = String(new Date().getFullYear());
    applyPlatformLabels();
    applyPricing();
    applyStoreLinks();
    initDialogs();
    initLegal();
    const engineOk = window.StyleSnapCSS && window.StyleSnapTailwind && window.StyleSnapColor && window.StyleSnapScanner;
    if (engineOk) {
      const savedTw = store.get(KEYS.tw);
      initStudio();
      initConverter();
      initTokens();
      if (savedTw === "v4") setTw("v4", false);
    } else {
      $("#hudCode").textContent = "The inspector engine failed to load. Reload the page to try again.";
    }
    renderQuota();
    await loadLicense();
    if (!handleCheckoutParam() && !resumePendingCheckout() && !handleCheckoutReturn()) handleHash();
    window.addEventListener("hashchange", handleHash);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
