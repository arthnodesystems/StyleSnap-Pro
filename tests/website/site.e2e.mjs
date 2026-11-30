// Website end-to-end checks in Chromium. Run from repo root: node tests/website/site.e2e.mjs
// Serves the site exactly as Vercel would (vercel.json headers incl. CSP, .vercelignore'd paths 404).
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { serve } from "./serve.mjs";
import { installRazorpayMock, payOrder, ORDERS } from "../helpers/razorpay-mock.mjs";

installRazorpayMock(); // /api/verify-payment runs in-process against a mocked Razorpay

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const server = await serve(0);
const BASE = "http://localhost:" + server.address().port;
const browser = await chromium.launch();
const VALID_PAY = "pay_Nq8Zt2LmXv4RcW";
let passed = 0;
const failures = [];

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log("  ✓ " + name);
  } catch (e) {
    failures.push(name);
    console.log("  ✗ " + name + "\n    " + (e && e.message ? e.message.split("\n").slice(0, 4).join("\n    ") : e));
  }
}

async function open(opts = {}, path = "/") {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 900 }, timezoneId: opts.tz || "America/New_York", hasTouch: !!opts.touch, isMobile: !!opts.touch });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
  // Stand-in for https://checkout.razorpay.com/v1/checkout.js: records options, opens nothing.
  await ctx.route("https://checkout.razorpay.com/v1/checkout.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: "window.Razorpay=function(o){this.opts=o;this.ev={};window.__rzp=this;};Razorpay.prototype.on=function(e,f){this.ev[e]=f};Razorpay.prototype.open=function(){window.__rzpOpened=(window.__rzpOpened||0)+1};"
    })
  );
  const page = await ctx.newPage();
  page.errors = [];
  page.on("console", (m) => (m.type() === "error" || m.type() === "warning") && page.errors.push(m.text()));
  page.on("pageerror", (e) => page.errors.push(e.message));
  if (opts.init) await page.addInitScript(opts.init);
  await page.goto(BASE + path);
  await page.waitForFunction(() => document.body.dataset.ready === "1" || document.querySelector("#hudTag").textContent.includes("<"));
  return { ctx, page };
}
const hover = (page, sel, position) => page.hover(sel, position ? { position } : undefined);
const settle = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const pro = (page) => page.evaluate(() => document.body.classList.contains("is-pro"));

console.log("Website e2e");

await test("loads with no console errors or CSP violations", async () => {
  const { ctx, page } = await open();
  await page.waitForTimeout(400);
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

await test("Vercel Web Analytics: inline queue stub and script run under the CSP", async () => {
  const { ctx, page } = await open();
  await page.waitForFunction(() => window.__vaLoaded === true, null, { timeout: 3000 });
  assert.equal(await page.evaluate(() => typeof window.va), "function");
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

await test("engine copies match extension sources", async () => {
  for (const [a, b] of [["assets/js/engine/color.js", "extension/lib/color.js"], ["assets/js/engine/cssgen.js", "extension/lib/cssgen.js"], ["assets/js/engine/tailwind.js", "extension/lib/tailwind.js"], ["assets/js/engine/scanner.js", "extension/scanner.js"]]) {
    assert.equal(readFileSync(join(root, a), "utf8"), readFileSync(join(root, b), "utf8"), a + " drifted: run tools/sync-website-engine.sh");
  }
});

await test("SEO: meta description, OpenGraph, Twitter card, canonical, JSON-LD", async () => {
  const { ctx, page } = await open();
  const seo = await page.evaluate(() => ({
    desc: document.querySelector('meta[name="description"]').content,
    og: document.querySelector('meta[property="og:image"]').content,
    tw: document.querySelector('meta[name="twitter:card"]').content,
    canon: document.querySelector('link[rel="canonical"]').href,
    ld: JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent)
  }));
  assert.ok(seo.desc.length > 70 && seo.desc.length < 300);
  assert.equal(seo.tw, "summary_large_image");
  assert.equal(seo.canon, "https://stylesnappro.vercel.app/");
  assert.ok(seo.og.startsWith("https://stylesnappro.vercel.app/"));
  const types = seo.ld["@graph"].map((n) => n["@type"]);
  assert.ok(types.includes("SoftwareApplication") && types.includes("FAQPage"));
  const faqCount = await page.locator(".faq details").count();
  assert.equal(seo.ld["@graph"].find((n) => n["@type"] === "FAQPage").mainEntity.length, faqCount, "FAQ JSON-LD matches visible FAQ");
  await ctx.close();
});

await test("silent regional pricing: India sees only ₹299", async () => {
  const { ctx, page } = await open({ tz: "Asia/Kolkata" });
  const text = await page.evaluate(() => document.body.innerText);
  assert.ok(text.includes("₹299"));
  assert.ok(!text.includes("$19"), "no USD price visible");
  assert.equal(await page.getAttribute(".plan-pro [data-buy]", "href"), "/?checkout=1");
  await ctx.close();
});

await test("silent regional pricing: rest of world sees only $19", async () => {
  const { ctx, page } = await open({ tz: "Europe/Berlin" });
  const text = await page.evaluate(() => document.body.innerText);
  assert.ok(text.includes("$19"));
  assert.ok(!text.includes("₹"), "no INR visible");
  assert.equal(await page.getAttribute(".plan-pro [data-buy]", "href"), "/?checkout=1");
  assert.ok(await page.locator("#currencySwitch").isHidden());
  await ctx.close();
});

await test("footer keeps attribution", async () => {
  const { ctx, page } = await open();
  const t = await page.textContent("footer");
  assert.ok(t.includes("Made with love ❤️ in India.") && t.includes("Built by Arthnode Systems"));
  await ctx.close();
});

await test("hover inspects real computed styles, tooltip + box model overlay", async () => {
  const { ctx, page } = await open();
  await page.locator("#studio").scrollIntoViewIfNeeded();
  await hover(page, ".nb-stat-value >> nth=0");
  await page.waitForTimeout(80);
  assert.match(await page.textContent("#hudTag"), /<strong\.nb-stat-value>/);
  assert.ok(await page.locator("#tip").isVisible());
  assert.ok(await page.evaluate(() => document.querySelector("#overlay").classList.contains("on")));
  assert.match(await page.textContent("#hudCode"), /font-size: 24px/);
  await ctx.close();
});

await test("click locks, Alt + hover draws distance rulers, Esc unlocks", async () => {
  const { ctx, page } = await open();
  await page.locator("#studio").scrollIntoViewIfNeeded();
  await page.click(".nb-stat >> nth=0", { position: { x: 4, y: 4 } });
  await settle(page);
  assert.match(await page.textContent("#hudTag"), /<div\.nb-stat>/);
  assert.equal(await page.textContent("#hudState"), "LOCKED ★");
  await page.keyboard.down("Alt");
  await hover(page, ".nb-stat >> nth=1", { x: 4, y: 4 });
  await settle(page);
  const labels = await page.$$eval("#rulers text", (ts) => ts.map((t) => t.textContent));
  await page.keyboard.up("Alt");
  assert.ok(labels.includes("12"), "12px gap between stat cards, got " + labels.join(","));
  await page.keyboard.press("Escape");
  await settle(page);
  assert.equal(await page.textContent("#hudState"), "HOVER");
  await ctx.close();
});

await test("keyboard: Space locks, arrows walk the DOM inside the sample only", async () => {
  const { ctx, page } = await open();
  await page.locator("#studio").scrollIntoViewIfNeeded();
  await hover(page, ".nb-stat-label >> nth=0");
  await page.keyboard.press(" ");
  await settle(page);
  assert.match(await page.textContent("#hudTag"), /nb-stat-label/);
  assert.equal(await page.textContent("#hudState"), "LOCKED ★");
  await page.keyboard.press("ArrowUp");
  await settle(page);
  assert.match(await page.textContent("#hudTag"), /div\.nb-stat>/);
  await page.keyboard.press("ArrowRight");
  await settle(page);
  assert.match(await page.textContent("#fText"), /#FFFFFF|#E7E5F4/);
  for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowUp");
  await settle(page);
  assert.match(await page.textContent("#hudTag"), /div\.canvas\.nb>/);
  await ctx.close();
});

await test("free: Tailwind shows 3-class preview and copy opens upgrade", async () => {
  const { ctx, page } = await open();
  await page.locator("#studio").scrollIntoViewIfNeeded();
  await page.click(".nb-btn");
  await page.click('.hud-tab[data-tab="tw"]');
  await settle(page);
  assert.equal(await page.locator("#hudCode .tw-cls").count(), 3);
  assert.match(await page.textContent("#hudCode .tw-lock"), /\+\d+ more/);
  await page.click("#copyTwBtn");
  assert.ok(await page.locator("#upgradeDialog").isVisible());
  await ctx.close();
});

await test("free: 5 clean CSS copies per day, then upgrade", async () => {
  const { ctx, page } = await open();
  await page.locator("#studio").scrollIntoViewIfNeeded();
  await page.click(".nb-btn");
  for (let i = 0; i < 5; i++) await page.click("#copyCssBtn");
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(clip, /^\.nb-btn \{[\s\S]*padding: 12px 24px;/);
  assert.equal(await page.textContent("#quotaLeft").catch(() => null) ?? (await page.textContent("#quotaPill b")), "0");
  await page.click("#copyCssBtn");
  assert.ok(await page.locator("#upgradeDialog").isVisible());
  const q = await page.evaluate(() => JSON.parse(localStorage.getItem("stylesnap_web_daily_quota")));
  assert.equal(q.used, 5);
  await ctx.close();
});

await test("converter maps CSS to standard Tailwind utilities (free preview gated)", async () => {
  const { ctx, page } = await open();
  await page.fill("#convInput", ".x { display: flex; gap: 16px; padding: 16px; border-radius: 12px; }");
  await page.waitForTimeout(250);
  assert.equal(await page.locator("#convOut .tw-cls").count(), 3);
  assert.match(await page.textContent("#convStats"), /4 classes · 4 standard · 0 arbitrary/);
  await page.click("#convCopy");
  assert.ok(await page.locator("#upgradeDialog").isVisible());
  await ctx.close();
});

await test("token scanner runs on the sample; export is Pro-gated", async () => {
  const { ctx, page } = await open();
  await page.click("#scanBtn");
  assert.ok((await page.locator("#palette .pal").count()) >= 5);
  assert.ok(await page.locator("#tokenVeil").isVisible());
  await page.click("#tokDownload");
  assert.ok(await page.locator("#upgradeDialog").isVisible());
  await ctx.close();
});

await test("Razorpay return URL never unlocks; it prefills activation and cleans the URL", async () => {
  const { ctx, page } = await open({}, `/?razorpay_payment_id=${VALID_PAY}&razorpay_payment_link_status=paid`);
  await page.waitForTimeout(200);
  assert.equal(await pro(page), false);
  assert.ok(await page.locator("#activateDialog").isVisible());
  assert.equal(await page.inputValue("#actReceipt"), VALID_PAY);
  assert.ok(!page.url().includes("razorpay"), "query stripped: " + page.url());
  assert.equal(await page.evaluate(() => localStorage.getItem("stylesnap_pro_license")), null);
  await ctx.close();
});

await test("Payment Page redirect ?checkout=done (+ Razorpay params) opens activation, prefilled, URL cleaned", async () => {
  let { ctx, page } = await open({}, "/?checkout=done");
  await page.waitForTimeout(300);
  assert.ok(await page.locator("#activateDialog").isVisible());
  assert.match(await page.textContent("#activateLede"), /Thank you/);
  assert.ok(!page.url().includes("checkout"));
  await ctx.close();
  ({ ctx, page } = await open({}, "/?checkout=done&razorpay_payment_id=" + VALID_PAY));
  await page.waitForTimeout(300);
  assert.equal(await page.inputValue("#actReceipt"), VALID_PAY);
  assert.equal(await pro(page), false, "never unlocks by itself");
  assert.ok(!page.url().includes("razorpay"));
  await ctx.close();
});

await test("#activate opens the activation dialog (extension's ACTIVATE_HELP_URL)", async () => {
  const { ctx, page } = await open({}, "/#activate");
  await page.waitForTimeout(150);
  assert.ok(await page.locator("#activateDialog").isVisible());
  await ctx.close();
});

await test("activation rejects fake IDs and bad emails", async () => {
  const { ctx, page } = await open({}, "/#activate");
  for (const [email, id] of [["a@b.co", "pay_test12345678ab"], ["a@b.co", "pay_aaaaaaaaaaaaaa"], ["nope", VALID_PAY], ["a@b.co", "TSPRO-IND1-2026-1AFB"], ["a@b.co", "SSPRO-AAAA-BBBB-0000"]]) {
    await page.fill("#actEmail", email);
    await page.fill("#actReceipt", id);
    await page.click("#actSubmit");
    await page.waitForFunction(() => !document.querySelector("#actSubmit").disabled);
    assert.ok(await page.locator("#actErr").isVisible(), "rejected " + id);
    assert.equal(await pro(page), false);
  }
  await ctx.close();
});

await test("activation with a valid receipt unlocks Pro, syncs shape for the extension, survives reload", async () => {
  const { ctx, page } = await open({}, "/#activate");
  await page.fill("#actEmail", "Buyer@Example.com");
  await page.fill("#actReceipt", VALID_PAY);
  await page.click("#actSubmit");
  await page.waitForFunction(() => document.body.classList.contains("is-pro"), null, { timeout: 5000 });
  const lic = await page.evaluate(() => JSON.parse(localStorage.getItem("stylesnap_pro_license")));
  assert.equal(lic.unlocked, true);
  assert.equal(lic.email, "buyer@example.com");
  assert.equal(lic.paymentId, VALID_PAY);
  assert.ok("serverToken" in lic);
  await page.goto(BASE + "/");
  await page.waitForTimeout(200);
  assert.ok(await pro(page));
  await page.click(".nb-btn");
  await page.click("#copyTwBtn");
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(clip, /bg-violet-600/);
  assert.ok(clip.split(" ").length > 3);
  // tampering is detected
  await page.evaluate(() => {
    const l = JSON.parse(localStorage.getItem("stylesnap_pro_license"));
    l.paymentId = "pay_Zq8Zt2LmXv4RcW";
    localStorage.setItem("stylesnap_pro_license", JSON.stringify(l));
  });
  await page.reload();
  await page.waitForTimeout(200);
  assert.equal(await pro(page), false);
  await ctx.close();
});

await test("hand-written license objects are rejected", async () => {
  const { ctx, page } = await open({
    init: `localStorage.setItem("stylesnap_pro_license", JSON.stringify({ unlocked: true, email: "x@y.com", paymentId: "${VALID_PAY}" }))`
  });
  await page.waitForTimeout(200);
  assert.equal(await pro(page), false);
  await ctx.close();
});

await test("valid v2 website license is migrated", async () => {
  const init = `(() => {
    function d(s){let h=5381;for(let i=0;i<s.length;i++){h=((h<<5)+h)+s.charCodeAt(i);h=h&0xffffffff;}return Math.abs(h).toString(36).toUpperCase().padStart(4,"0").slice(0,4);}
    if (localStorage.getItem("migr")) return; localStorage.setItem("migr","1");
    localStorage.setItem("stylesnap_device_id", "DEV-SS-AB12");
    localStorage.setItem("stylesnap_pro_license", JSON.stringify({ unlocked: true, email: "old@user.com", paymentId: "pay_Mg7Kp2WxQ9rLsT", deviceId: "DEV-SS-AB12", signature: "SSPRO-" + d("old@user.com|pay_Mg7Kp2WxQ9rLsT|DEV-SS-AB12|STYLESNAP_LOCK_2026") }));
  })()`;
  const { ctx, page } = await open({ init });
  await page.waitForTimeout(200);
  assert.ok(await pro(page));
  const lic = await page.evaluate(() => JSON.parse(localStorage.getItem("stylesnap_pro_license")));
  assert.equal(lic.v, 3);
  assert.equal(lic.source, "server", "migrated license is upgraded with a server token");
  await ctx.close();
});

await test("live verification: well-formed but unpaid, refunded, cheap or wrong-email IDs are refused", async () => {
  const { ctx, page } = await open({}, "/#activate");
  const cases = [
    ["buyer@example.com", "pay_Zq8Zt2LmXv4RcW", /couldn't find that payment/i],
    ["refund@example.com", "pay_Rf6Gt8YhUj2KmN", /refunded/i],
    ["cheap@example.com", "pay_Lw2Ab4Cd6Ef8Gh", /isn't for StyleSnap Pro/i],
    ["fail@example.com", "pay_Fl9Ed3Cb5Az7Yx", /hasn't completed/i],
    ["someone@else.com", VALID_PAY, /doesn't match the payment/i],
    ["a@b.co", "SSPRO-AAAA-BBBB-0000", /.+/]
  ];
  for (const [email, id, re] of cases) {
    await page.fill("#actEmail", email);
    await page.fill("#actReceipt", id);
    await page.click("#actSubmit");
    await page.waitForFunction(() => !document.querySelector("#actSubmit").disabled);
    const err = await page.textContent("#actErr");
    assert.ok(await page.locator("#actErr").isVisible(), "rejected " + id);
    assert.match(err, re, id + ": " + err);
    assert.equal(await pro(page), false);
  }
  await ctx.close();
});

await test("live verification: USD payment and a FOUNDER_KEYS key unlock", async () => {
  for (const [email, id] of [["world@example.com", "pay_Us4Kd9QwEr2TyU"], ["review@store.com", "SSPRO-REVW-2026-AB12"]]) {
    const { ctx, page } = await open({}, "/#activate");
    await page.fill("#actEmail", email);
    await page.fill("#actReceipt", id);
    await page.click("#actSubmit");
    await page.waitForFunction(() => document.body.classList.contains("is-pro"));
    const lic = await page.evaluate(() => JSON.parse(localStorage.getItem("stylesnap_pro_license")));
    assert.equal(lic.source, "server");
    assert.match(lic.serverToken, /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/);
    await ctx.close();
  }
});

await test("Buy opens in-page Razorpay Checkout with a server price-locked order", async () => {
  for (const [tz, cur, amt] of [["Asia/Kolkata", "INR", 29900], ["Europe/Berlin", "USD", 1900]]) {
    const { ctx, page } = await open({ tz });
    await page.click(".plan-pro [data-buy]");
    await page.waitForFunction(() => window.__rzpOpened === 1);
    const o = await page.evaluate(() => { const x = window.__rzp.opts; return { key: x.key, order_id: x.order_id, amount: x.amount, currency: x.currency, name: x.name, description: x.description, image: x.image, theme: x.theme }; });
    assert.equal(o.currency, cur);
    assert.equal(o.amount, amt);
    assert.equal(ORDERS[o.order_id].amount, amt);
    assert.equal(ORDERS[o.order_id].notes.product, "stylesnap-pro");
    assert.equal(o.name, "Arthnode Systems");
    assert.equal(o.description, "Lifetime Studio Pass");
    assert.match(o.image, /^data:image\/png;base64,iVBORw0KGgo/);
    assert.equal(Buffer.from(o.image.split(",")[1], "base64").length, readFileSync(join(root, "arthnode-logo.png")).length, "embedded logo = arthnode-logo.png");
    assert.deepEqual(o.theme, { color: "#090D16", backdrop_color: "#06050B" });
    assert.equal((await fetch(BASE + "/arthnode-logo.png")).status, 200, "logo is served");
    assert.match(o.key, /^rzp_/);
    assert.ok(page.url().endsWith("/"), "stays on the page");
    await ctx.close();
  }
});

await test("Successful payment unlocks Pro automatically (no typing) and syncs to the extension", async () => {
  const { ctx, page } = await open();
  await page.evaluate(() => window.addEventListener("STYLESNAP_PRO_SYNC", () => (window.__synced = true)));
  await page.click(".plan-pro [data-buy]");
  await page.waitForFunction(() => window.__rzpOpened === 1);
  const orderId = await page.evaluate(() => window.__rzp.opts.order_id);
  const resp = payOrder(orderId, { email: "Popup@Example.com" });
  await page.evaluate((r) => window.__rzp.opts.handler(r), resp);
  await page.waitForFunction(() => document.body.classList.contains("is-pro"), null, { timeout: 8000 });
  const lic = await page.evaluate(() => JSON.parse(localStorage.getItem("stylesnap_pro_license")));
  assert.equal(lic.email, "popup@example.com");
  assert.equal(lic.paymentId, resp.razorpay_payment_id);
  assert.equal(lic.source, "server");
  assert.ok(await page.evaluate(() => window.__synced === true), "STYLESNAP_PRO_SYNC fired");
  assert.ok(await page.locator("#activateDone").isVisible());
  assert.equal(await page.evaluate(() => localStorage.getItem("stylesnap_pending_checkout")), null);
  await page.reload();
  await page.waitForTimeout(300);
  assert.ok(await pro(page), "survives reload");
  await ctx.close();
});

await test("A forged checkout response never unlocks", async () => {
  const { ctx, page } = await open();
  await page.click(".plan-pro [data-buy]");
  await page.waitForFunction(() => window.__rzpOpened === 1);
  const orderId = await page.evaluate(() => window.__rzp.opts.order_id);
  await page.evaluate((o) => window.__rzp.opts.handler({ razorpay_order_id: o, razorpay_payment_id: "pay_Nq8Zt2LmXv4RcW", razorpay_signature: "a".repeat(64) }), orderId);
  await page.waitForFunction(() => !document.querySelector("#actErr").hidden, null, { timeout: 8000 });
  assert.equal(await pro(page), false);
  assert.match(await page.textContent("#actErr"), /bad_signature/);
  await ctx.close();
});

await test("?checkout=1 (extension Upgrade) opens checkout on load and cleans the URL; dismiss resets buttons", async () => {
  const { ctx, page } = await open({}, "/?checkout=1");
  await page.waitForFunction(() => window.__rzpOpened === 1);
  assert.ok(!page.url().includes("checkout=1"));
  assert.ok(await page.locator(".plan-pro [data-buy].is-busy").count());
  await page.evaluate(() => window.__rzp.opts.modal.ondismiss());
  assert.equal(await page.locator("[data-buy].is-busy").count(), 0);
  await ctx.close();
});

await test("Restore purchase dialog is reachable from pricing", async () => {
  const { ctx, page } = await open();
  await page.click(".plan-pro [data-open-activate]");
  assert.match(await page.textContent("#activateTitle"), /Restore purchase/);
  await ctx.close();
});

await test("Measure toggle: M key and 📏 button turn rulers on and off", async () => {
  const { ctx, page } = await open();
  assert.match(await page.textContent("#rulerToggle"), /Measure/);
  await page.hover(".nb-btn");
  await page.keyboard.press("m");
  assert.equal(await page.getAttribute("#rulerToggle", "aria-pressed"), "true");
  await page.click("#rulerToggle");
  assert.equal(await page.getAttribute("#rulerToggle", "aria-pressed"), "false");
  await ctx.close();
});

await test("macOS shows ⌥ Option instead of Alt", async () => {
  const ctx = await browser.newContext({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36" });
  const page = await ctx.newPage();
  await page.addInitScript(() => Object.defineProperty(navigator, "platform", { get: () => "MacIntel" }));
  await page.goto(BASE + "/");
  await page.waitForTimeout(300);
  const kbds = await page.$$eval("kbd", (ks) => ks.map((k) => k.textContent.trim()));
  assert.ok(!kbds.includes("Alt"), "no plain Alt kbd on Mac");
  assert.ok(kbds.includes("⌥ Option"));
  assert.match(await page.innerHTML("#canvasHint"), /⌥ Option/);
  await ctx.close();
});

await test("mobile 390px: no horizontal scroll, tap locks an element", async () => {
  const { ctx, page } = await open({ viewport: { width: 390, height: 844 }, touch: true });
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(over <= 0, "horizontal overflow " + over + "px");
  await page.locator(".nb-btn").scrollIntoViewIfNeeded();
  await page.tap(".nb-btn");
  await settle(page);
  assert.equal(await page.textContent("#hudState"), "LOCKED ★");
  await ctx.close();
});

await test("Vercel only serves the website (extension, docs, tests 404)", async () => {
  for (const p of ["/extension/manifest.json", "/docs/AUDIT.md", "/tests/website/serve.mjs", "/tools/sync-website-engine.sh", "/README.md"]) {
    const r = await fetch(BASE + p);
    assert.equal(r.status, 404, p);
  }
  for (const p of ["/", "/robots.txt", "/sitemap.xml", "/assets/img/og.png", "/assets/js/engine/tailwind.js"]) {
    const r = await fetch(BASE + p);
    assert.equal(r.status, 200, p);
  }
});

await browser.close();
server.close();
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
