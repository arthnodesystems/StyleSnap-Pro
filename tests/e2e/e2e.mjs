// End-to-end paywall + HUD checks in real Chromium with the unpacked extension.
// Run from repo root: node tests/e2e/e2e.mjs   (needs the `playwright` package and its Chromium)
// The harness copies extension/ to a temp dir and adds host_permissions <all_urls> ONLY to that
// copy, so it can inject the HUD without a toolbar click. The shipped manifest is untouched.
import { createRequire } from "node:module";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import http from "node:http";
import assert from "node:assert/strict";
import { serve as serveSite } from "../website/serve.mjs";
import { installRazorpayMock } from "../helpers/razorpay-mock.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const here = dirname(fileURLToPath(import.meta.url));
const work = mkdtempSync(join(tmpdir(), "ssp-e2e-"));
const ext = join(work, "ext");
cpSync(join(here, "../../extension"), ext, { recursive: true });
const manifest = JSON.parse(readFileSync(join(ext, "manifest.json"), "utf8"));
manifest.host_permissions = ["<all_urls>"];
writeFileSync(join(ext, "manifest.json"), JSON.stringify(manifest));
// Point the test copy's verification endpoint at a local copy of the real Vercel function
// (api/verify-payment.js running in-process against a mocked Razorpay API).
installRazorpayMock();
const api = await serveSite(0);
const cfgPath = join(ext, "config.js");
const cfg = readFileSync(cfgPath, "utf8");
assert.ok(cfg.includes('endpoint: SITE_ORIGIN + "/api/verify-payment"'));
writeFileSync(cfgPath, cfg.replace('endpoint: SITE_ORIGIN + "/api/verify-payment"', `endpoint: "http://localhost:${api.address().port}/api/verify-payment"`));
const shots = process.env.SHOTS_DIR || work;

const html = readFileSync(join(here, "fixture.html"));
const server = http.createServer((q, r) => { r.setHeader("content-type", "text/html"); r.end(html); }).listen(8765);
const ctx = await chromium.launchPersistentContext(join(work, "profile"), {
  channel: "chromium", headless: true, viewport: { width: 1280, height: 800 },
  args: ["--headless=new", `--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "http://localhost:8765" });
let [sw] = ctx.serviceWorkers();
if (!sw) sw = await ctx.waitForEvent("serviceworker");
const extId = sw.url().split("/")[2];
const errors = [];
let pass = 0;
const ok = (name) => { pass++; console.log("  ✓", name); };

async function openFixture() {
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push("PAGE: " + e.message));
  await p.goto("http://localhost:8765/?t=" + Math.random());
  return p;
}
const inject = (page) => sw.evaluate(async (u) => {
  const [tab] = await chrome.tabs.query({ url: u });
  await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["lib/color.js", "lib/cssgen.js", "lib/tailwind.js", "inspector.js"] });
}, page.url());
const clip = (page) => page.evaluate(() => navigator.clipboard.readText().catch(() => ""));
const quota = () => sw.evaluate(() => chrome.storage.local.get("ssp_quota").then((r) => r.ssp_quota));

const a = await openFixture();
const b = await openFixture();
await inject(a);
await inject(b);
for (const p of [a, b]) {
  await p.bringToFront();
  const r = await p.locator("#b1").boundingBox();
  await p.mouse.move(r.x + 20, r.y + 10);
  await p.mouse.click(r.x + 20, r.y + 10);
  await p.waitForTimeout(250);
}
assert.equal(await a.evaluate(() => window.clicks), 0);
ok("click-to-lock never reaches the page");

// Multi-tab abuse: 4 copies in each of two tabs -> only 5 succeed in total
let copied = 0;
for (let i = 0; i < 4; i++) {
  for (const p of [a, b]) {
    await p.bringToFront();
    await p.evaluate(() => navigator.clipboard.writeText(""));
    await p.keyboard.press("c");
    await p.waitForTimeout(220);
    if ((await clip(p)).includes("padding")) copied++;
  }
}
assert.equal(copied, 5, "copies across tabs");
assert.equal((await quota()).used, 5);
assert.equal(await a.evaluate(() => !!window.pageSawC), false);
ok("5/day quota is enforced atomically across tabs (8 attempts, 5 copies)");
await a.screenshot({ path: join(shots, "hud-free-locked.png") });

// Free users never get more than 3 Tailwind classes, in storage or in the clipboard
const last = await sw.evaluate(() => chrome.storage.local.get("ssp_last_element").then((r) => r.ssp_last_element));
assert.ok(last.tailwind.split(" ").length <= 3 && last.tailwindTotal > 3);
await a.bringToFront();
await a.evaluate(() => navigator.clipboard.writeText("before"));
await a.keyboard.press("t");
await a.waitForTimeout(200);
assert.equal(await clip(a), "before");
ok("free Tailwind: 3-class teaser stored, T does not copy");

// Tampering: hand-edited quota record is treated as spent; clock rollback does not reset
const popup = await ctx.newPage();
popup.on("pageerror", (e) => errors.push("POPUP: " + e.message));
await popup.goto(`chrome-extension://${extId}/popup.html`);
const msg = (m) => popup.evaluate((m) => new Promise((r) => chrome.runtime.sendMessage(m, r)), m);
const today = await sw.evaluate(() => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); });
await sw.evaluate(() => Promise.all([chrome.storage.local.clear(), chrome.storage.session.clear()]));
assert.equal((await msg({ type: "GET_STATE", fresh: true })).remaining, 0);
ok("clearing chrome.storage.local (reinstall) keeps the count via chrome.storage.sync");
await sw.evaluate((t) => Promise.all([chrome.storage.local.set({ ssp_quota: { date: t, used: 0, hi: t, tag: "forged" } }), chrome.storage.sync.remove("ssp_quota"), chrome.storage.session.remove("ssp_quota")]), today);
assert.equal((await msg({ type: "GET_STATE", fresh: true })).remaining, 0);
ok("forged quota record (DevTools edit) counts as spent");
await sw.evaluate(() => Promise.all([chrome.storage.local.clear(), chrome.storage.sync.clear(), chrome.storage.session.clear()]));
assert.equal((await msg({ type: "GET_STATE", fresh: true })).remaining, 5);

// Fake licenses
await sw.evaluate(() => chrome.storage.local.set({ ssp_license: { v: 3, email: "a@b.co", paymentId: "pay_Ab3dE5fG7hJ9kL", kind: "razorpay", deviceId: "x", source: "local", activatedAt: "2026-01-01", tag: "deadbeef" } }));
assert.equal((await msg({ type: "GET_STATE", fresh: true })).pro, false);
assert.equal((await sw.evaluate(() => chrome.storage.local.get("ssp_license"))).ssp_license, undefined);
ok("forged license object is rejected and deleted");
await sw.evaluate(() => chrome.storage.local.set({ stylesnap_license_data: { unlocked: true, signature: "SSPRO-" } }));
assert.equal((await msg({ type: "GET_STATE", fresh: true })).pro, false);
ok("v2 'signature starts with SSPRO-' bypass no longer works");
for (const fake of ["pay_aaaaaaaaaaaaaa", "pay_12345678901234", "pay_TestABCdef1234", "TSPRO-IND1-2026-1AFB", "TSPRO-PRO9-8842-1145"]) {
  assert.equal((await msg({ type: "ACTIVATE", email: "x@y.com", receipt: fake })).ok, false, fake);
}
ok("fake payment IDs and the leaked v2 master keys are rejected");
for (const [email, receipt, err] of [
  ["x@y.com", "pay_Zq8Zt2LmXv4RcW", "not_found"],
  ["refund@example.com", "pay_Rf6Gt8YhUj2KmN", "refunded"],
  ["cheap@example.com", "pay_Lw2Ab4Cd6Ef8Gh", "amount_mismatch"],
  ["eur@example.com", "pay_Eu8Rp4Wq6Zx2Cv", "amount_mismatch"],
  ["fail@example.com", "pay_Fl9Ed3Cb5Az7Yx", "not_captured"],
  ["thief@example.com", "pay_Nq8Zt2LmXv4RcW", "email_mismatch"],
  ["a@b.co", "SSPRO-AAAA-BBBB-0000", "not_found"]
]) {
  const r = await msg({ type: "ACTIVATE", email, receipt });
  assert.equal(r.ok, false, receipt);
  assert.equal(r.error, err, receipt + " → " + r.error);
}
assert.equal((await msg({ type: "GET_STATE", fresh: true })).pro, false);
ok("server: unknown, refunded, underpaid, wrong-currency, failed and wrong-email payments are refused");

// Pro unlock -> open HUDs refresh, Tailwind copies, rulers render
const act = await msg({ type: "ACTIVATE", email: "buyer@example.com", receipt: "pay_Nq8Zt2LmXv4RcW" });
assert.equal(act.ok, true);
const stored = (await sw.evaluate(() => chrome.storage.local.get("ssp_license"))).ssp_license;
assert.equal(stored.source, "server");
assert.match(stored.serverToken, /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/);
ok("server: captured ₹299 payment activates with an HMAC-signed token");
await a.bringToFront();
await a.waitForTimeout(500);
await a.keyboard.press("t");
await a.waitForTimeout(250);
const tw = await clip(a);
assert.match(tw, /^flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-violet-600/);
ok("Pro: full Tailwind copied → " + tw);
const pill = await a.locator("#pill").boundingBox();
await a.mouse.move(pill.x + 10, pill.y + 8);
await a.keyboard.down("Alt");
await a.waitForTimeout(250);
await a.screenshot({ path: join(shots, "hud-pro-rulers.png") });
await a.keyboard.up("Alt");
ok("Alt rulers rendered (see hud-pro-rulers.png)");
await a.keyboard.press("m");
await a.mouse.move(pill.x + 12, pill.y + 9);
await a.waitForTimeout(250);
await a.screenshot({ path: join(shots, "hud-pro-measure-toggle.png") });
await a.keyboard.press("m");
ok("M toggles sticky Measure mode (see hud-pro-measure-toggle.png)");

// Closed shadow root piercing + link navigation blocked + Esc
await a.keyboard.press(" ");
const w = await a.locator("#w").boundingBox();
await a.mouse.move(w.x + 30, w.y + 20);
await a.mouse.click(w.x + 30, w.y + 20);
await a.waitForTimeout(200);
await a.keyboard.press("t");
await a.waitForTimeout(200);
assert.match(await clip(a), /bg-green-500/);
ok("closed shadow-root content is inspectable");
const l = await a.locator("#link").boundingBox();
await a.mouse.click(l.x + 5, l.y + 5);
await a.waitForTimeout(250);
assert.ok(a.url().startsWith("http://localhost:8765/"));
await a.keyboard.press("Escape");
await a.waitForTimeout(150);
assert.equal(await a.evaluate(() => !!document.querySelector("stylesnap-hud")), false);
ok("links don't navigate while inspecting; Esc removes the HUD");

// Popup screenshots incl. design-system scan of the fixture
await popup.setViewportSize({ width: 400, height: 720 });
await popup.reload();
await popup.evaluate(() => { const q = chrome.tabs.query.bind(chrome.tabs); chrome.tabs.query = () => q({ url: "http://localhost:8765/*" }).then((t) => t.slice(0, 1)); });
await popup.screenshot({ path: join(shots, "popup-inspect-pro.png"), fullPage: true });
await popup.click('[data-tab="system"]');
await popup.waitForTimeout(1200);
await popup.screenshot({ path: join(shots, "popup-design-system.png"), fullPage: true });
const pal = await popup.locator(".sw").count();
assert.ok(pal >= 4, "palette swatches: " + pal);
ok(`design-system scan found ${pal} palette colors`);

// Upgrade buttons open the website with ?checkout=1 (in-page Razorpay Checkout)
await msg({ type: "OPEN_PRICING" });
const opened = await sw.evaluate(() => chrome.tabs.query({}).then((ts) => ts.map((t) => t.pendingUrl || t.url)));
assert.ok(opened.includes("https://stylesnappro.vercel.app/?checkout=1"), opened.join(", "));
ok("Upgrade opens https://stylesnappro.vercel.app/?checkout=1");

// Re-check: a stored license whose payment is later refunded is removed on the next server check.
await msg({ type: "DEACTIVATE" });
const r2 = await msg({ type: "ACTIVATE", email: "auth@example.com", receipt: "pay_Au3Hn5BvCx7ZpQ" });
assert.equal(r2.ok, true, "authorized payment accepted");
const { PAYMENTS } = await import("../helpers/razorpay-mock.mjs");
Object.assign(PAYMENTS.pay_Au3Hn5BvCx7ZpQ, { status: "refunded", amount_refunded: 29900, refund_status: "full" });
const { sealLicense } = await import(join(ext, "lib/license.js"));
const cur = (await sw.evaluate(() => chrome.storage.local.get("ssp_license"))).ssp_license;
const aged = await sealLicense({ ...cur, lastVerifiedAt: new Date(Date.now() - 5 * 86400000).toISOString() });
await sw.evaluate((l) => Promise.all([chrome.storage.local.set({ ssp_license: l }), chrome.storage.sync.set({ ssp_license: l })]), aged);
assert.equal((await msg({ type: "GET_STATE", fresh: true })).pro, true, "still Pro until the server answers");
await new Promise((r) => setTimeout(r, 1500));
assert.equal((await msg({ type: "GET_STATE", fresh: true })).pro, false);
assert.equal((await sw.evaluate(() => chrome.storage.local.get("ssp_license"))).ssp_license, undefined);
ok("re-check after 3 days: a payment refunded later loses Pro automatically");

assert.deepEqual(errors, []);
ok("no page / popup errors");
console.log(`\n${pass} checks passed. Screenshots in ${shots}`);
await ctx.close();
server.close();
api.close();
