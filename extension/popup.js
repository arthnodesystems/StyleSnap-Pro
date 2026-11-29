// StyleSnap Pro — popup (ES module). All entitlement decisions are made by background.js;
// this page only renders state and asks the service worker before any gated action.
import { CHECKOUT, CHECKOUT_URL, detectRegion } from "./config.js";

const $ = (id) => document.getElementById(id);
let state = null;
let scan = null;

function send(msg) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(msg, (res) => resolve(chrome.runtime.lastError ? null : res));
  });
}

let toastTimer = 0;
function toast(text, kind = "") {
  const t = $("toast");
  t.textContent = text;
  t.className = "toast on " + kind;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.className = "toast"), 2000);
}

function banner(text, kind = "") {
  const b = $("banner");
  if (!text) return b.classList.add("hidden");
  b.textContent = text;
  b.className = "banner " + kind;
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

function switchTab(name) {
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("on", t.dataset.tab === name));
  for (const p of ["inspect", "system", "pro"]) $("panel-" + p).classList.toggle("hidden", p !== name);
  if (name === "system" && !scan) runScan();
}

function openPricing() {
  chrome.tabs.create({ url: CHECKOUT_URL });
}

// ---------------------------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------------------------
function renderPlan() {
  const pro = state.pro;
  $("planChip").textContent = pro ? "PRO" : "FREE";
  $("planChip").className = "chip " + (pro ? "chip-pro" : "chip-free");
  $("proTabBtn").textContent = pro ? "License" : "Go Pro";
  $("proTabBtn").classList.toggle("is-pro", pro);
  $("upgradeCard").classList.toggle("hidden", pro);
  $("licenseCard").classList.toggle("hidden", !pro);
  $("activateBox").classList.toggle("hidden", pro);
  $("twLock").classList.toggle("hidden", pro);
  $("exportLock").classList.toggle("hidden", pro);
  document.querySelectorAll(".btn-export").forEach((b) => b.classList.toggle("locked", !pro));
  $("copyTwBtn").textContent = pro ? "Copy Tailwind" : "🔒 Unlock";
  $("copyTwBtn").classList.toggle("locked", !pro);

  // Silent regional pricing: exactly one price is ever shown.
  const region = state.region || detectRegion();
  $("priceLabel").textContent = CHECKOUT[region].label;
  $("priceNote").textContent = CHECKOUT[region].note;

  $("quotaRow").classList.toggle("hidden", pro);
  if (!pro) {
    const rem = Math.max(0, state.remaining);
    $("quotaText").textContent = `${rem} of ${state.limit} free copies left today`;
    $("quotaBar").style.width = ((state.limit - rem) / state.limit) * 100 + "%";
    $("copyCssBtn").textContent = rem > 0 ? "Copy CSS" : "Limit reached";
    $("copyCssBtn").classList.toggle("locked", rem <= 0);
  } else {
    $("copyCssBtn").textContent = "Copy CSS";
    $("copyCssBtn").classList.remove("locked");
  }

  if (pro && state.license) {
    $("licEmail").textContent = state.license.email;
    $("licKind").textContent = state.license.kind === "founder" ? "Founder key" : "Razorpay payment";
    $("licDate").textContent = new Date(state.license.activatedAt).toLocaleDateString();
    $("licSource").textContent = state.license.source === "server" ? "Verified by server" : state.serverVerification ? "Pending server check" : "Verified on this device";
  }
  $("deviceLabel").textContent = pro ? `✓ Lifetime Pro · ${state.deviceId}` : `100% local · ${state.deviceId}`;
}

function setDot(el, color) {
  el.style.background = color && color !== "transparent" ? color : "repeating-conic-gradient(#333 0 25%, #1a1a1a 0 50%) 0 0/6px 6px";
}

function renderLast() {
  const p = state.lastElement;
  $("emptyState").classList.toggle("hidden", !!p);
  $("lastCard").classList.toggle("hidden", !p);
  if (!p) return;
  $("lastTag").textContent = `<${p.tag}${p.classes}>`;
  $("lastDims").textContent = p.dims;
  $("lastFont").textContent = p.font;
  $("lastFg").textContent = p.color + (p.colorName ? ` · ${p.colorName}` : "");
  $("lastBg").textContent = p.bg + (p.bgName ? ` · ${p.bgName}` : "");
  setDot($("lastFgDot"), p.color);
  setDot($("lastBgDot"), p.bg);
  $("lastSpacing").textContent = p.spacing;
  $("lastRadius").textContent = p.radius;
  $("cssBox").textContent = p.css;
  $("twVer").textContent = p.twVersion;
  const box = $("twBox");
  box.textContent = p.tailwind || "/* no utilities needed */";
  if (!state.pro) {
    const more = (p.tailwindTotal || 0) - (p.tailwind ? p.tailwind.split(" ").length : 0);
    if (more > 0) {
      const b = document.createElement("button");
      b.className = "tw-more";
      b.textContent = `🔒 +${more} more · Pro`;
      b.addEventListener("click", () => switchTab("pro"));
      box.append(" ", b);
    }
  }
  let host = "";
  try {
    host = new URL(p.url).host;
  } catch (e) {}
  $("lastSource").textContent = host ? `Locked on ${host} · ${new Date(p.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "";
}

function render() {
  renderPlan();
  renderLast();
  if (scan) renderScan();
}

// ---------------------------------------------------------------------------------------------
// Design-system scan
// ---------------------------------------------------------------------------------------------
async function runScan() {
  $("scanMeta").textContent = "Scanning…";
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || tab.id == null) throw new Error("no tab");
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["lib/color.js", "scanner.js"] });
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => globalThis.StyleSnapScanner.scan() });
    scan = res && res.result;
    if (!scan) throw new Error("empty");
    renderScan();
  } catch (e) {
    scan = null;
    $("scanMeta").textContent = "Can't scan this page. Open any normal website and try again.";
    ["palette", "fontList", "typeScale", "radiusChips", "spacingChips"].forEach((id) => ($(id).textContent = ""));
  }
}

function chip(parent, text, small) {
  const s = document.createElement("span");
  s.textContent = text;
  if (small) {
    const sm = document.createElement("small");
    sm.textContent = small;
    s.appendChild(sm);
  }
  parent.appendChild(s);
}

function renderScan() {
  let host = "";
  try {
    host = new URL(scan.url).host;
  } catch (e) {}
  $("scanMeta").textContent = `${host} · ${scan.scanned} elements · ${scan.ms} ms`;
  const pal = $("palette");
  pal.textContent = "";
  scan.colors.slice(0, 12).forEach((c) => {
    const b = document.createElement("button");
    b.className = "sw";
    b.title = `${c.name} · ${c.share}% of painted area`;
    const col = document.createElement("div");
    col.className = "sw-color";
    col.style.background = c.hex;
    const role = document.createElement("span");
    role.className = "sw-role";
    role.textContent = c.name.startsWith("color-") ? c.role : c.name;
    col.appendChild(role);
    const meta = document.createElement("div");
    meta.className = "sw-meta";
    const hex = document.createElement("div");
    hex.className = "sw-hex";
    hex.textContent = c.hex;
    const tw = document.createElement("div");
    tw.className = "sw-tw";
    tw.textContent = c.tailwind || "≈ " + c.nearest;
    meta.append(hex, tw);
    b.append(col, meta);
    b.addEventListener("click", async () => {
      if (await copy(c.hex)) toast(`${c.hex} copied`);
    });
    pal.appendChild(b);
  });
  if (!scan.colors.length) pal.textContent = "No colors found.";

  const fl = $("fontList");
  fl.textContent = "";
  scan.fonts.forEach((f) => {
    const row = document.createElement("div");
    row.className = "fontrow";
    const name = document.createElement("b");
    name.textContent = f.name; // page-controlled text: always textContent, never innerHTML
    name.style.fontFamily = f.stack;
    const meta = document.createElement("span");
    meta.textContent = `${f.weights.join(" ")} · ${f.count} el`;
    row.append(name, meta);
    fl.appendChild(row);
  });
  const ts = $("typeScale");
  ts.textContent = "";
  scan.typeScale.forEach((s) => chip(ts, s + "px"));
  const rc = $("radiusChips");
  rc.textContent = "";
  scan.radii.forEach((r) => chip(rc, r + "px"));
  if (!scan.radii.length) rc.textContent = "—";
  const sc = $("spacingChips");
  sc.textContent = "";
  scan.spacing.forEach((s) => chip(sc, s + "px", s % 4 === 0 ? `·${s / 4}` : ""));
}

// ---------------------------------------------------------------------------------------------
// Token export (Pro)
// ---------------------------------------------------------------------------------------------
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

function tokensModel() {
  const colors = scan.colors.map((c) => ({ name: c.name, hex: c.hex.toLowerCase(), tailwind: c.tailwind }));
  const fonts = scan.fonts.slice(0, 3).map((f, i) => ({ name: i === 0 ? "sans" : i === 1 ? "display" : slug(f.name), family: f.name, stack: quoteStack(f.stack) }));
  return {
    colors,
    fonts,
    sizes: scan.typeScale,
    radii: scan.radii,
    spacing: scan.spacing,
    shadows: scan.shadows
  };
}

function buildRootCss(m) {
  const L = [`/* Design tokens extracted by StyleSnap Pro from ${scan.url} */`, ":root {"];
  m.colors.forEach((c) => L.push(`  --color-${c.name}: ${c.hex};${c.tailwind ? ` /* ${c.tailwind} */` : ""}`));
  m.fonts.forEach((f) => L.push(`  --font-${f.name}: ${f.stack};`));
  m.sizes.forEach((s) => L.push(`  --text-${String(s).replace(".", "_")}: ${s / 16}rem; /* ${s}px */`));
  m.radii.forEach((r, i) => L.push(`  --radius-${i + 1}: ${r}px;`));
  m.spacing.forEach((s) => L.push(`  --space-${s}: ${s}px;`));
  m.shadows.forEach((s, i) => L.push(`  --shadow-${i + 1}: ${s};`));
  L.push("}");
  return L.join("\n") + "\n";
}

function buildJson(m) {
  const out = { $description: `Design tokens extracted by StyleSnap Pro from ${scan.url}`, color: {}, fontFamily: {}, fontSize: {}, radius: {}, spacing: {}, shadow: {} };
  m.colors.forEach((c) => (out.color[c.name] = { $type: "color", $value: c.hex, ...(c.tailwind ? { $extensions: { tailwind: c.tailwind } } : {}) }));
  m.fonts.forEach((f) => (out.fontFamily[f.name] = { $type: "fontFamily", $value: f.stack.split(",").map((x) => x.trim().replace(/"/g, "")) }));
  m.sizes.forEach((s) => (out.fontSize[String(s)] = { $type: "dimension", $value: `${s}px` }));
  m.radii.forEach((r, i) => (out.radius[String(i + 1)] = { $type: "dimension", $value: `${r}px` }));
  m.spacing.forEach((s) => (out.spacing[String(s)] = { $type: "dimension", $value: `${s}px` }));
  m.shadows.forEach((s, i) => (out.shadow[String(i + 1)] = { $type: "shadow", $value: s }));
  return JSON.stringify(out, null, 2) + "\n";
}

function buildTheme(m) {
  const L = [`/* Tailwind CSS v4 theme extracted by StyleSnap Pro from ${scan.url} */`, '@import "tailwindcss";', "", "@theme {"];
  m.colors.forEach((c) => L.push(`  --color-${c.name}: ${c.hex};`));
  m.fonts.forEach((f) => L.push(`  --font-${f.name}: ${f.stack};`));
  m.radii.forEach((r, i) => L.push(`  --radius-brand-${i + 1}: ${r}px;`));
  m.shadows.forEach((s, i) => L.push(`  --shadow-brand-${i + 1}: ${s};`));
  L.push("}");
  return L.join("\n") + "\n";
}

async function gatedExport(kind) {
  if (!scan) return toast("Scan a page first", "warn");
  const gate = await send({ type: "PRO_GATE", feature: "tokens" });
  if (!gate || !gate.allowed) {
    toast("Token export is a Pro feature", "warn");
    switchTab("pro");
    return;
  }
  const m = tokensModel();
  let host = "site";
  try {
    host = new URL(scan.url).hostname.replace(/^www\./, "");
  } catch (e) {}
  if (kind === "css") {
    download(`${host}-variables.css`, buildRootCss(m), "text/css");
    toast(":root variables downloaded");
  } else if (kind === "json") {
    download(`${host}-tokens.json`, buildJson(m), "application/json");
    toast("Design tokens downloaded");
  } else {
    if (await copy(buildTheme(m))) toast("@theme block copied");
  }
}

// ---------------------------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------------------------
async function copyLastCss() {
  if (!state.lastElement) return;
  const res = await send({ type: "CONSUME_CSS_COPY" });
  if (!res) return toast("Try again", "warn");
  if (!res.allowed) {
    state.remaining = 0;
    renderPlan();
    toast(`All ${state.limit} free copies used today`, "warn");
    return;
  }
  const ok = await copy(state.lastElement.css);
  if (!ok && res.ticket) await send({ type: "REFUND_CSS_COPY", ticket: res.ticket });
  if (!res.pro) state.remaining = res.remaining;
  renderPlan();
  toast(ok ? (res.pro ? "Clean CSS copied" : `Copied · ${res.remaining} left today`) : "Clipboard blocked", ok ? "" : "warn");
}

async function copyLastTw() {
  if (!state.pro) return switchTab("pro");
  const gate = await send({ type: "PRO_GATE", feature: "tailwind" });
  if (!gate || !gate.allowed) return switchTab("pro");
  if (state.lastElement && (await copy(state.lastElement.tailwind))) toast("Tailwind classes copied");
}

async function launch() {
  const res = await send({ type: "LAUNCH_HUD" });
  if (res && res.ok) window.close();
  else banner((res && res.message) || "This page can't be inspected.");
}

const ERR_COPY = {
  bad_email: "Enter the email you used at checkout.",
  bad_receipt: "That isn't a valid Razorpay Payment ID (pay_ + 14 characters) or founder key."
};

async function onActivate(e) {
  e.preventDefault();
  const btn = $("activateBtn");
  const msg = $("activateMsg");
  btn.disabled = true;
  msg.className = "msg";
  msg.textContent = "Verifying…";
  const res = await send({ type: "ACTIVATE", email: $("emailInput").value, receipt: $("receiptInput").value });
  btn.disabled = false;
  if (res && res.ok) {
    msg.className = "msg ok";
    msg.textContent = "✓ Pro unlocked on this computer.";
    state = { ...state, ...res.state };
    render();
    banner("StyleSnap Pro is active. Reopen the HUD on any open tab to use Pro tools.", "ok");
  } else {
    msg.className = "msg err";
    msg.textContent = (res && (res.message || ERR_COPY[res.error])) || "Activation failed. Try again.";
  }
}

let deactivateArmed = 0;
async function onDeactivate() {
  const btn = $("deactivateBtn");
  if (Date.now() - deactivateArmed > 4000) {
    deactivateArmed = Date.now();
    btn.textContent = "Click again to remove the license (you can re-activate with your receipt)";
    setTimeout(() => (btn.textContent = "Remove license from this Chrome profile"), 4000);
    return;
  }
  deactivateArmed = 0;
  btn.textContent = "Remove license from this Chrome profile";
  const s = await send({ type: "DEACTIVATE" });
  if (s) state = { ...state, ...s };
  render();
}

// ---------------------------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------------------------
// macOS labels Alt as Option (⌥).
function applyPlatformLabels() {
  let mac = false;
  try {
    mac = /mac|iphone|ipad/i.test((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || "");
  } catch (e) {}
  if (!mac) return;
  document.querySelectorAll("[data-alt-label]").forEach((n) => (n.textContent = "⌥ Option"));
}

document.addEventListener("DOMContentLoaded", async () => {
  applyPlatformLabels();
  document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => switchTab(t.dataset.tab)));
  $("launchBtn").addEventListener("click", launch);
  $("copyCssBtn").addEventListener("click", copyLastCss);
  $("copyTwBtn").addEventListener("click", copyLastTw);
  $("rescanBtn").addEventListener("click", runScan);
  $("exportCssBtn").addEventListener("click", () => gatedExport("css"));
  $("exportJsonBtn").addEventListener("click", () => gatedExport("json"));
  $("exportThemeBtn").addEventListener("click", () => gatedExport("theme"));
  $("buyBtn").addEventListener("click", openPricing);
  $("activateForm").addEventListener("submit", onActivate);
  $("deactivateBtn").addEventListener("click", onDeactivate);

  state = await send({ type: "GET_STATE", fresh: true });
  if (!state) {
    banner("StyleSnap couldn't start. Reload the extension in chrome://extensions.");
    return;
  }
  render();
  if (!state.lastElement) switchTab("inspect");

  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area === "local" && (changes.ssp_ent || changes.ssp_last_element)) {
      const s = await send({ type: "GET_STATE" });
      if (s) {
        state = s;
        render();
      }
    }
  });
});
