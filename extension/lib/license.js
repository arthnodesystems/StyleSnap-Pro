// StyleSnap Pro — license verification layer (ES module, used by background.js only).
//
// Honest threat model:
//   * Everything in this file ships to the user's machine. Format checks, checksums and the
//     storage integrity tag stop casual tampering (pasting a fake object into chrome.storage,
//     typing pay_ + random letters, editing the quota counter) but cannot stop someone who
//     edits the extension source itself.
//   * The real fix is verifyLicenseWithServer(): /api/verify-payment confirms the payment with
//     Razorpay server-side and returns an HMAC-SHA256 token signed with LICENSE_SIGNING_SECRET,
//     which never leaves Vercel. Pro is only granted from a live server answer; stored records
//     are re-confirmed every few days, so refunded or hand-made records are removed.

import { SERVER_VERIFICATION, EXT_VERSION } from "../config.js";

// ---------------------------------------------------------------------------
// Shared v2-compatible primitives (must match the website's script byte-for-byte)
// ---------------------------------------------------------------------------
export function djb2Base36(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) + h) + str.charCodeAt(i);
    h = h & 0xffffffff;
  }
  return Math.abs(h).toString(36).toUpperCase().padStart(4, "0").slice(0, 4);
}

// Founder / promo keys: SSPRO-XXXX-XXXX-CCCC, CCCC = djb2Base36("XXXX-XXXX-STYLESNAP_INDIA_2026")
export function verifyFounderKey(key) {
  const cleaned = String(key || "").trim().toUpperCase();
  const m = /^SSPRO-([A-Z0-9]{4})-([A-Z0-9]{4})-([A-Z0-9]{4})$/.exec(cleaned);
  if (!m) return false;
  return m[3] === djb2Base36(m[1] + "-" + m[2] + "-STYLESNAP_INDIA_2026");
}

const BLOCKED_PREFIX = /^(1234|abcd|0000|9999|test|fake|demo|pass|free|hack)/i;
const BLOCKED_ANYWHERE = /(test|fake|demo|hack|crack|free|1234|abcd|qwer|asdf|aaaa|xxxx)/i;

// Razorpay payment IDs: "pay_" + 14 base62 chars. Format + entropy only; NOT proof of payment.
export function verifyRazorpayPaymentId(payId) {
  const id = String(payId || "").trim();
  if (!/^pay_[A-Za-z0-9]{14}$/.test(id)) return false;
  const token = id.slice(4);
  if (!(/[A-Z]/.test(token) && /[a-z]/.test(token) && /[0-9]/.test(token))) return false;
  if (new Set(token).size < 7) return false;
  if (BLOCKED_PREFIX.test(token) || BLOCKED_ANYWHERE.test(token)) return false;
  // Reject long runs (aaaa, 1111) and straight sequences (abcde, 12345)
  let run = 1;
  let seq = 1;
  for (let i = 1; i < token.length; i++) {
    run = token[i] === token[i - 1] ? run + 1 : 1;
    seq = token.charCodeAt(i) - token.charCodeAt(i - 1) === 1 ? seq + 1 : 1;
    if (run >= 4 || seq >= 5) return false;
  }
  return true;
}

export function isValidEmail(email) {
  return /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/.test(String(email || "").trim());
}

// Website v2 signature (kept so licenses activated on the website keep syncing).
export function computeLegacySignature(email, paymentId, deviceId) {
  return "SSPRO-" + djb2Base36(
    String(email || "").trim().toLowerCase() + "|" +
    String(paymentId || "").trim() + "|" +
    (deviceId || "DEV") + "|STYLESNAP_LOCK_2026"
  );
}

// ---------------------------------------------------------------------------
// Storage integrity tag (SHA-256). Detects hand-edited storage objects.
// ---------------------------------------------------------------------------
const TAG_SALT = "ssp3::" + "a7f1c9e2" + "::" + "obsidian-violet" + "::lock";

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function integrityTag(parts) {
  return (await sha256Hex(TAG_SALT + "|" + parts.map((p) => String(p)).join("|"))).slice(0, 32);
}

// ---------------------------------------------------------------------------
// License records
// ---------------------------------------------------------------------------
// Stored shape (chrome.storage.local + chrome.storage.sync, key "ssp_license"):
// { v: 3, email, paymentId, kind: "razorpay"|"founder", deviceId, source: "local"|"server",
//   serverToken: string|null, activatedAt, lastVerifiedAt, tag }

function licenseTagParts(lic) {
  return [lic.v, lic.email, lic.paymentId, lic.kind, lic.deviceId, lic.source, lic.serverToken || "", lic.activatedAt, lic.lastVerifiedAt || ""];
}

export async function sealLicense(lic) {
  const sealed = { ...lic, v: 3 };
  sealed.tag = await integrityTag(licenseTagParts(sealed));
  return sealed;
}

const FOUNDER_FORMAT = /^SSPRO-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

export function classifyReceipt(input) {
  const raw = String(input || "").trim();
  // Server mode: Razorpay itself is the judge, so only the format is checked here (the old
  // entropy heuristics could wrongly refuse a real ID that happens to contain e.g. "free").
  if (SERVER_VERIFICATION.enabled ? /^pay_[A-Za-z0-9]{14}$/.test(raw) : verifyRazorpayPaymentId(raw)) return { kind: "razorpay", id: raw };
  // With server verification on, founder keys are whatever FOUNDER_KEYS on Vercel lists (the old
  // public checksum no longer unlocks anything). Offline mode keeps the v2 checksum rule.
  const up = raw.toUpperCase();
  if (SERVER_VERIFICATION.enabled ? FOUNDER_FORMAT.test(up) : verifyFounderKey(up)) return { kind: "founder", id: up };
  return null;
}

// Returns { valid, reason, needsServerCheck }
export async function checkStoredLicense(lic, now = Date.now()) {
  if (!lic || typeof lic !== "object" || lic.v !== 3) return { valid: false, reason: "missing" };
  if (!isValidEmail(lic.email)) return { valid: false, reason: "bad_email" };
  const receipt = classifyReceipt(lic.paymentId);
  if (!receipt || receipt.kind !== lic.kind) return { valid: false, reason: "bad_receipt" };
  if (lic.tag !== (await integrityTag(licenseTagParts(lic)))) return { valid: false, reason: "tampered" };

  if (!SERVER_VERIFICATION.enabled) return { valid: true, reason: "ok_local", needsServerCheck: false };

  // Server mode: a local-only record must be upgraded with a server token.
  if (lic.source !== "server" || !lic.serverToken) {
    return { valid: true, reason: "needs_upgrade", needsServerCheck: true, graceOnly: true };
  }
  const tokenOk = await verifyServerToken(lic.serverToken, { paymentId: lic.paymentId, deviceId: lic.deviceId });
  if (!tokenOk.valid) return { valid: false, reason: "bad_token" };

  const day = 86400000;
  const last = Date.parse(lic.lastVerifiedAt || lic.activatedAt) || 0;
  const age = now - last;
  // A "last verified" date in the future can only come from editing storage.
  if (age < -day) return { valid: true, reason: "clock_skew", needsServerCheck: true, mustRecheck: true };
  if (age > SERVER_VERIFICATION.offlineGraceDays * day) {
    return { valid: true, reason: "grace_expired", needsServerCheck: true, mustRecheck: true };
  }
  return { valid: true, reason: "ok_server", needsServerCheck: age > SERVER_VERIFICATION.recheckAfterDays * day };
}

// ---------------------------------------------------------------------------
// Phase 3 server hook
// ---------------------------------------------------------------------------
// Request:  POST SERVER_VERIFICATION.endpoint
//           { paymentId, email, deviceId, product: "stylesnap-pro", client: "extension", version }
// Response: 200 { ok: true, token: "<b64url(payload)>.<b64url(HMAC-SHA256)>", plan: "lifetime" }
//           4xx { ok: false, error: "not_captured" | "amount_mismatch" | "email_mismatch" |
//                 "wrong_product" | "not_found" | "refunded" | "bad_request" }
//           5xx / 429: server or Razorpay unavailable (never removes an existing license)
// Token payload JSON: { v:1, prod:"stylesnap-pro", pid, dev, plan:"lifetime", kind, iat, ehash }
// manifest.json grants host_permissions for the site origin; the API also answers CORS.
//
// Return value: { status: "verified" | "rejected" | "unavailable" | "disabled", token?, error? }
export async function verifyLicenseWithServer({ paymentId, email, deviceId }) {
  if (!SERVER_VERIFICATION.enabled) return { status: "disabled" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SERVER_VERIFICATION.timeoutMs);
  try {
    const res = await fetch(SERVER_VERIFICATION.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        paymentId: String(paymentId || "").trim(),
        email: String(email || "").trim().toLowerCase(),
        deviceId,
        product: "stylesnap-pro",
        client: "extension",
        version: EXT_VERSION
      }),
      signal: controller.signal,
      credentials: "omit",
      cache: "no-store"
    });
    let body = null;
    try { body = await res.json(); } catch (e) { body = null; }
    if (res.status >= 500 || res.status === 429) return { status: "unavailable", error: "server_" + res.status };
    if (!res.ok || !body || body.ok !== true || typeof body.token !== "string") {
      return { status: "rejected", error: (body && body.error) || "rejected_" + res.status };
    }
    const check = await verifyServerToken(body.token, { paymentId, deviceId });
    if (!check.valid) return { status: "rejected", error: "invalid_signature" };
    return { status: "verified", token: body.token, plan: check.payload.plan || "lifetime" };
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

// Checks a server token's shape and that it belongs to this payment and device.
// The HMAC signature can only be checked on the server (the secret never ships); the token's
// authority comes from having been returned by a live HTTPS call to /api/verify-payment.
export async function verifyServerToken(token, { paymentId, deviceId }) {
  try {
    const [p, s] = String(token || "").split(".");
    if (!p || !s || p.length > 2048 || !/^[A-Za-z0-9_-]{43}$/.test(s)) return { valid: false };
    const payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(p)));
    if (payload.prod !== "stylesnap-pro") return { valid: false };
    if (String(payload.pid).toUpperCase() !== String(paymentId).trim().toUpperCase()) return { valid: false };
    if (payload.dev && deviceId && payload.dev !== deviceId) return { valid: false };
    return { valid: true, payload };
  } catch (e) {
    return { valid: false };
  }
}
