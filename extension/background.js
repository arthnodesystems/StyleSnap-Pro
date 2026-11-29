// StyleSnap Pro — MV3 service worker.
// Single source of truth for: Pro entitlement, the daily free-copy quota (atomic across every
// tab), license activation, website sync, last-inspected element, and HUD injection.

import {
  EXT_VERSION,
  SITE_ORIGIN,
  CHECKOUT_URL,
  DAILY_FREE_CSS_COPIES,
  FREE_TAILWIND_PREVIEW_CLASSES,
  SERVER_VERIFICATION,
  detectRegion
} from "./config.js";
import {
  classifyReceipt,
  isValidEmail,
  sealLicense,
  checkStoredLicense,
  verifyLicenseWithServer,
  integrityTag
} from "./lib/license.js";

const K = {
  device: "ssp_device_id",
  license: "ssp_license",
  quota: "ssp_quota",
  last: "ssp_last_element",
  prefs: "ssp_prefs",
  ent: "ssp_ent",
  // v2.x keys (migrated, then removed)
  v2License: "stylesnap_license_data",
  v2Quota: "stylesnap_daily_quota",
  v2Last: "stylesnap_last_element",
  v2Device: "stylesnap_device_id"
};

const HUD_FILES = ["lib/color.js", "lib/cssgen.js", "lib/tailwind.js", "inspector.js"];
const RESTRICTED_URL = /^(chrome|chrome-extension|chrome-search|chrome-untrusted|devtools|edge|brave|opera|vivaldi|about|view-source|data|javascript):/i;
const STORE_URL = /^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore|microsoftedge\.microsoft\.com\/addons)/i;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
function todayLocal(d = new Date()) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

function randomHex(bytes) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return Array.from(a).map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}

async function getAll(keys) {
  const [local, sync, session] = await Promise.all([
    chrome.storage.local.get(keys),
    chrome.storage.sync.get(keys).catch(() => ({})),
    chrome.storage.session ? chrome.storage.session.get(keys).catch(() => ({})) : Promise.resolve({})
  ]);
  return { local, sync, session };
}

async function setEverywhere(obj, { session = false } = {}) {
  const jobs = [chrome.storage.local.set(obj), chrome.storage.sync.set(obj).catch(() => {})];
  if (session && chrome.storage.session) jobs.push(chrome.storage.session.set(obj).catch(() => {}));
  await Promise.all(jobs);
}

// Serialize every quota/license mutation so concurrent tabs cannot race the counter.
let chain = Promise.resolve();
function serialized(fn) {
  const run = chain.then(fn, fn);
  chain = run.catch(() => {});
  return run;
}

function maskEmail(email) {
  const [u, d] = String(email || "").split("@");
  if (!d) return "";
  return (u.length <= 2 ? u[0] + "•" : u.slice(0, 2) + "•••") + "@" + d;
}

// ---------------------------------------------------------------------------
// Device identity (per install, local only)
// ---------------------------------------------------------------------------
let deviceIdCache = null;
async function getDeviceId() {
  if (deviceIdCache) return deviceIdCache;
  const { [K.device]: id } = await chrome.storage.local.get(K.device);
  if (id && /^SSP-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/.test(id)) {
    deviceIdCache = id;
    return id;
  }
  const hex = randomHex(6);
  deviceIdCache = `SSP-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
  await chrome.storage.local.set({ [K.device]: deviceIdCache });
  return deviceIdCache;
}

// ---------------------------------------------------------------------------
// Quota: { date, used, hi, tag } mirrored in local + sync + session; Math.max wins.
// `hi` is the latest calendar day ever seen, so rolling the clock back never resets.
// ---------------------------------------------------------------------------
async function quotaTag(q) {
  return integrityTag(["quota", q.date, q.used, q.hi]);
}

async function readQuota() {
  const today = todayLocal();
  const { local, sync, session } = await getAll([K.quota, K.v2Quota]);
  const records = [];
  for (const src of [local, sync, session]) {
    const q = src[K.quota];
    if (q && typeof q === "object") {
      const shapeOk = /^\d{4}-\d{2}-\d{2}$/.test(q.date) && Number.isInteger(q.used) && /^\d{4}-\d{2}-\d{2}$/.test(q.hi || "");
      if (shapeOk && q.tag === (await quotaTag(q))) {
        records.push({ date: q.date, used: Math.max(0, q.used), hi: q.hi });
      } else {
        // Hand-edited record: treat today's allowance as spent.
        records.push({ date: today, used: DAILY_FREE_CSS_COPIES, hi: today, tampered: true });
      }
    }
    const v2 = src[K.v2Quota];
    if (v2 && v2.date && Number.isFinite(v2.used)) {
      records.push({ date: v2.date, used: Math.max(0, Math.floor(v2.used)), hi: v2.date });
    }
  }
  let hi = today;
  for (const r of records) {
    if (r.hi > hi) hi = r.hi;
    if (r.date > hi) hi = r.date;
  }
  const effectiveDate = hi; // == today unless the clock was moved backwards
  let used = 0;
  for (const r of records) if (r.date === effectiveDate) used = Math.max(used, r.used);
  return { date: effectiveDate, used: Math.min(used, 999), hi, clockRolledBack: effectiveDate !== today };
}

async function writeQuota(q) {
  const rec = { date: q.date, used: q.used, hi: q.hi };
  rec.tag = await quotaTag(rec);
  await setEverywhere({ [K.quota]: rec }, { session: true });
}

const tickets = new Map(); // ticket -> { ts, tabId }

async function consumeCssCopy(tabId) {
  return serialized(async () => {
    const ent = await getEntitlement();
    if (ent.pro) return { allowed: true, pro: true, remaining: Infinity };
    const q = await readQuota();
    if (q.used >= DAILY_FREE_CSS_COPIES) {
      return { allowed: false, pro: false, remaining: 0, limit: DAILY_FREE_CSS_COPIES };
    }
    q.used += 1;
    await writeQuota(q);
    const ticket = randomHex(8);
    tickets.set(ticket, { ts: Date.now(), tabId });
    await publishEntitlement();
    return { allowed: true, pro: false, remaining: DAILY_FREE_CSS_COPIES - q.used, limit: DAILY_FREE_CSS_COPIES, ticket };
  });
}

// A copy that failed to reach the clipboard gives the credit back (once, within 15 s).
async function refundCssCopy(ticket, tabId) {
  return serialized(async () => {
    const t = tickets.get(ticket);
    tickets.delete(ticket);
    if (!t || Date.now() - t.ts > 15000 || t.tabId !== tabId) return { refunded: false };
    const q = await readQuota();
    q.used = Math.max(0, q.used - 1);
    await writeQuota(q);
    await publishEntitlement();
    return { refunded: true, remaining: DAILY_FREE_CSS_COPIES - q.used };
  });
}

// ---------------------------------------------------------------------------
// Entitlement
// ---------------------------------------------------------------------------
let entCache = null;
let lastServerAttempt = 0;

async function loadLicenseRecord() {
  const { local, sync } = await getAll([K.license]);
  return { local: local[K.license] || null, sync: sync[K.license] || null };
}

async function getEntitlement(force = false) {
  if (entCache && !force && Date.now() - entCache.at < 30000) return entCache;
  const deviceId = await getDeviceId();
  const { local, sync } = await loadLicenseRecord();
  let chosen = null;
  let verdict = { valid: false, reason: "missing" };
  for (const cand of [local, sync]) {
    if (!cand) continue;
    const v = await checkStoredLicense(cand);
    if (v.valid) {
      chosen = cand;
      verdict = v;
      break;
    }
    verdict = v;
  }
  // Remove tampered / invalid records so they cannot linger.
  if (!chosen && (local || sync) && ["tampered", "bad_receipt", "bad_email", "bad_token"].includes(verdict.reason)) {
    if (!(SERVER_VERIFICATION.enabled && verdict.reason === "bad_token")) {
      await chrome.storage.local.remove(K.license);
      await chrome.storage.sync.remove(K.license).catch(() => {});
    }
  }
  // License synced from another computer on the same Chrome profile: mirror locally.
  if (chosen && chosen === sync && !local) await chrome.storage.local.set({ [K.license]: chosen });

  let pro = !!chosen;
  if (chosen && verdict.mustRecheck) pro = false;
  if (chosen && verdict.graceOnly) {
    const day = 86400000;
    pro = Date.now() - (Date.parse(chosen.activatedAt) || 0) < SERVER_VERIFICATION.offlineGraceDays * day;
  }
  if (chosen && verdict.needsServerCheck) scheduleServerRecheck(chosen, deviceId);
  // Device changed (license synced from another computer) in server mode -> re-verify.
  if (SERVER_VERIFICATION.enabled && !chosen && (local || sync) && verdict.reason === "bad_token") {
    scheduleServerRecheck(local || sync, deviceId);
  }

  const q = await readQuota();
  entCache = {
    at: Date.now(),
    pro,
    deviceId,
    license: chosen
      ? { email: maskEmail(chosen.email), kind: chosen.kind, source: chosen.source, activatedAt: chosen.activatedAt, lastVerifiedAt: chosen.lastVerifiedAt || null }
      : null,
    used: q.used,
    remaining: pro ? Infinity : Math.max(0, DAILY_FREE_CSS_COPIES - q.used),
    limit: DAILY_FREE_CSS_COPIES
  };
  return entCache;
}

function scheduleServerRecheck(lic, deviceId) {
  if (Date.now() - lastServerAttempt < 60 * 60 * 1000) return;
  lastServerAttempt = Date.now();
  serialized(async () => {
    const res = await verifyLicenseWithServer({ paymentId: lic.paymentId, email: lic.email, deviceId });
    if (res.status === "verified") {
      const now = new Date().toISOString();
      const sealed = await sealLicense({ ...lic, deviceId, source: "server", serverToken: res.token, lastVerifiedAt: now });
      await setEverywhere({ [K.license]: sealed });
    } else if (res.status === "rejected") {
      await chrome.storage.local.remove(K.license);
      await chrome.storage.sync.remove(K.license).catch(() => {});
    }
    entCache = null;
    await publishEntitlement();
  });
}

// Lightweight broadcast so open HUDs / popups refresh (contains no secrets; not trusted).
async function publishEntitlement() {
  entCache = null;
  const e = await getEntitlement(true);
  await chrome.storage.local.set({ [K.ent]: { pro: e.pro, remaining: e.pro ? -1 : e.remaining, rev: Date.now() } });
  return e;
}

function publicState(e) {
  return {
    pro: e.pro,
    remaining: e.pro ? -1 : e.remaining,
    limit: e.limit,
    deviceId: e.deviceId,
    license: e.license,
    region: detectRegion(),
    serverVerification: SERVER_VERIFICATION.enabled,
    version: EXT_VERSION,
    previewClasses: FREE_TAILWIND_PREVIEW_CLASSES
  };
}

// ---------------------------------------------------------------------------
// Activation
// ---------------------------------------------------------------------------
async function activate(emailRaw, receiptRaw, origin) {
  return serialized(async () => {
    const email = String(emailRaw || "").trim().toLowerCase();
    const receipt = classifyReceipt(receiptRaw);
    if (!isValidEmail(email)) return { ok: false, error: "bad_email", message: "Enter the email you used at checkout." };
    if (!receipt) {
      return {
        ok: false,
        error: "bad_receipt",
        message: "That doesn't look like a Razorpay Payment ID. Copy the exact 18-character ID (pay_…) from your receipt email."
      };
    }
    const deviceId = await getDeviceId();
    const now = new Date().toISOString();
    let source = "local";
    let serverToken = null;
    let lastVerifiedAt = null;

    if (SERVER_VERIFICATION.enabled) {
      const res = await verifyLicenseWithServer({ paymentId: receipt.id, email, deviceId });
      if (res.status === "verified") {
        source = "server";
        serverToken = res.token;
        lastVerifiedAt = now;
      } else if (res.status === "rejected") {
        const msg = {
          not_found: "We couldn't find that payment. Check the ID on your Razorpay receipt.",
          not_captured: "That payment hasn't completed yet. Try again in a minute.",
          amount_mismatch: "That payment isn't for StyleSnap Pro.",
          wrong_product: "That payment isn't for StyleSnap Pro.",
          email_mismatch: "That email doesn't match the payment. Use the email you entered at checkout.",
          bad_request: "Check the email and payment ID and try again.",
          refunded: "That payment was refunded.",
          device_limit: "This license is already active on the maximum number of computers. Email support to move it."
        }[res.error] || "Payment could not be verified.";
        return { ok: false, error: res.error, message: msg };
      } else {
        return { ok: false, error: "unavailable", message: "Verification server unreachable. Check your connection and try again." };
      }
    }

    const sealed = await sealLicense({
      email,
      paymentId: receipt.id,
      kind: receipt.kind,
      deviceId,
      source,
      serverToken,
      activatedAt: now,
      lastVerifiedAt
    });
    await setEverywhere({ [K.license]: sealed });
    const e = await publishEntitlement();
    return { ok: true, origin, state: publicState(e) };
  });
}

async function deactivate() {
  return serialized(async () => {
    await chrome.storage.local.remove(K.license);
    await chrome.storage.sync.remove(K.license).catch(() => {});
    return publicState(await publishEntitlement());
  });
}

// ---------------------------------------------------------------------------
// v2.x migration
// ---------------------------------------------------------------------------
async function migrateV2() {
  const { local, sync } = await getAll([K.v2License, K.v2Last, K.v2Device, K.v2Quota]);
  const old = local[K.v2License] || sync[K.v2License];
  const { [K.license]: existing } = await chrome.storage.local.get(K.license);
  if (old && !existing && old.unlocked) {
    const receipt = classifyReceipt(old.paymentId);
    if (receipt && isValidEmail(old.email)) {
      const sealed = await sealLicense({
        email: String(old.email).trim().toLowerCase(),
        paymentId: receipt.id,
        kind: receipt.kind,
        deviceId: await getDeviceId(),
        source: "local",
        serverToken: null,
        activatedAt: old.activatedAt || new Date().toISOString(),
        lastVerifiedAt: null
      });
      await setEverywhere({ [K.license]: sealed });
    }
  }
  // Fold the v2 quota into v3 before dropping the old keys (so updating never resets the count).
  const q = await readQuota();
  await writeQuota(q);
  await chrome.storage.local.remove([K.v2License, K.v2Last, K.v2Device, K.v2Quota]);
  await chrome.storage.sync.remove([K.v2License, K.v2Device, K.v2Quota]).catch(() => {});
}

// ---------------------------------------------------------------------------
// HUD injection
// ---------------------------------------------------------------------------
function injectableReason(url) {
  if (!url) return "Open a normal website tab, then launch the HUD.";
  if (RESTRICTED_URL.test(url)) return "Chrome blocks extensions on browser pages. Open any normal website.";
  if (STORE_URL.test(url)) return "Chrome blocks extensions on the Web Store. Open any other website.";
  if (/^file:/i.test(url)) return "To inspect local files, enable “Allow access to file URLs” for StyleSnap Pro in chrome://extensions.";
  if (/\.pdf($|[?#])/i.test(url)) return "PDF viewer pages can't be inspected.";
  return null;
}

async function launchHud(tab) {
  if (!tab || tab.id == null) return { ok: false, message: "No active tab." };
  const blocked = injectableReason(tab.url);
  if (blocked && !/^file:/i.test(tab.url || "")) return { ok: false, message: blocked };
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: HUD_FILES });
    return { ok: true };
  } catch (e) {
    return { ok: false, message: blocked || "This page can't be inspected (Chrome blocks scripts here). Try another site." };
  }
}

// ---------------------------------------------------------------------------
// Fonts for the HUD (sent as bytes so no web_accessible_resources are needed)
// ---------------------------------------------------------------------------
let fontCache = null;
async function getFonts() {
  if (fontCache) return fontCache;
  const files = [
    ["SSP Grotesk", "fonts/SpaceGrotesk.woff2", "300 700"],
    ["SSP Jakarta", "fonts/PlusJakartaSans.woff2", "200 800"],
    ["SSP Mono", "fonts/JetBrainsMono.woff2", "100 800"]
  ];
  fontCache = await Promise.all(
    files.map(async ([family, path, weight]) => {
      const buf = await (await fetch(chrome.runtime.getURL(path))).arrayBuffer();
      let bin = "";
      const bytes = new Uint8Array(buf);
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      return { family, weight, b64: btoa(bin) };
    })
  );
  return fontCache;
}

// ---------------------------------------------------------------------------
// Last inspected element (free users only ever get the 3-class teaser stored)
// ---------------------------------------------------------------------------
function clip(s, n) {
  return typeof s === "string" ? s.slice(0, n) : "";
}

async function saveLastElement(p) {
  if (!p || typeof p !== "object") return;
  const e = await getEntitlement();
  const tw = clip(p.tailwind, 4000).split(/\s+/).filter(Boolean);
  const safe = {
    tag: clip(p.tag, 60),
    classes: clip(p.classes, 200),
    dims: clip(p.dims, 40),
    font: clip(p.font, 120),
    spacing: clip(p.spacing, 120),
    radius: clip(p.radius, 60),
    color: clip(p.color, 40),
    colorName: clip(p.colorName, 40),
    bg: clip(p.bg, 40),
    bgName: clip(p.bgName, 40),
    css: clip(p.css, 8000),
    tailwind: (e.pro ? tw : tw.slice(0, FREE_TAILWIND_PREVIEW_CLASSES)).join(" "),
    tailwindTotal: Math.min(Number(p.tailwindTotal) || tw.length, 500),
    twVersion: p.twVersion === "v4" ? "v4" : "v3",
    url: clip(p.url, 300),
    at: Date.now()
  };
  await chrome.storage.local.set({ [K.last]: safe });
}

// ---------------------------------------------------------------------------
// Message router
// ---------------------------------------------------------------------------
function fromSite(sender) {
  try {
    return !!sender.tab && new URL(sender.url).origin === SITE_ORIGIN;
  } catch (e) {
    return false;
  }
}

async function handle(msg, sender) {
  const tabId = sender.tab ? sender.tab.id : null;
  // Extension pages (popup) vs content scripts running inside web pages.
  const isExtPage = typeof sender.url === "string" && sender.url.startsWith(chrome.runtime.getURL(""));
  switch (msg && msg.type) {
    case "GET_STATE": {
      const e = await getEntitlement(!!msg.fresh);
      const { [K.last]: last, [K.prefs]: prefs } = await chrome.storage.local.get([K.last, K.prefs]);
      return { ...publicState(e), lastElement: last || null, prefs: prefs || { twVersion: "v3" } };
    }
    case "CONSUME_CSS_COPY":
      return consumeCssCopy(tabId);
    case "REFUND_CSS_COPY":
      return refundCssCopy(msg.ticket, tabId);
    case "PRO_GATE": {
      const e = await getEntitlement();
      return { allowed: e.pro, feature: msg.feature };
    }
    case "ACTIVATE":
      if (!isExtPage) return { ok: false, error: "forbidden" }; // only from the popup
      return activate(msg.email, msg.receipt, "popup");
    case "DEACTIVATE":
      if (!isExtPage) return { ok: false, error: "forbidden" };
      return deactivate();
    case "SITE_LICENSE": {
      if (!fromSite(sender)) return { ok: false, error: "forbidden" };
      const e = await getEntitlement();
      if (e.pro) return { ok: true, already: true };
      // The website's token is only a hint: activate() always asks the server again with this
      // extension's own device ID before unlocking.
      return activate(msg.email, msg.paymentId, "website");
    }
    case "SAVE_LAST_ELEMENT":
      await saveLastElement(msg.payload);
      return { ok: true };
    case "SET_PREF": {
      const { [K.prefs]: prefs = {} } = await chrome.storage.local.get(K.prefs);
      if (msg.key === "twVersion" && (msg.value === "v3" || msg.value === "v4")) prefs.twVersion = msg.value;
      await chrome.storage.local.set({ [K.prefs]: prefs });
      return { ok: true, prefs };
    }
    case "OPEN_PRICING":
      await chrome.tabs.create({ url: CHECKOUT_URL });
      return { ok: true };
    case "OPEN_URL": {
      let u;
      try {
        u = new URL(String(msg.url));
      } catch (e) {
        return { ok: false };
      }
      if (!/^https?:$/.test(u.protocol)) return { ok: false };
      await chrome.tabs.create({ url: u.href, index: sender.tab ? sender.tab.index + 1 : undefined });
      return { ok: true };
    }
    case "GET_FONTS":
      return getFonts();
    case "LAUNCH_HUD": {
      if (!isExtPage) return { ok: false, error: "forbidden" };
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      return launchHud(tab);
    }
    default:
      return { ok: false, error: "unknown_message" };
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return false;
  handle(msg, sender).then(
    (r) => sendResponse(r === undefined ? { ok: true } : r),
    (err) => sendResponse({ ok: false, error: "internal", message: String((err && err.message) || err) })
  );
  return true;
});

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== "toggle-hud") return;
  const target = tab || (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  await launchHud(target);
});

chrome.runtime.onInstalled.addListener(async () => {
  await getDeviceId();
  await migrateV2();
  await publishEntitlement();
});

chrome.runtime.onStartup.addListener(() => {
  publishEntitlement();
});

chrome.storage.onChanged.addListener((changes) => {
  if (changes[K.license]) entCache = null;
});

// Drop stale refund tickets
setInterval(() => {
  const now = Date.now();
  for (const [t, v] of tickets) if (now - v.ts > 20000) tickets.delete(t);
}, 30000);
