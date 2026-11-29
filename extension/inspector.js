// StyleSnap Pro — On-Page Shadow-DOM HUD (content script, isolated world).
// Injected on demand by background.js after lib/color.js, lib/cssgen.js and lib/tailwind.js.
// Running it a second time on the same page toggles the HUD off.
(() => {
  "use strict";
  if (globalThis.__sspHud) {
    globalThis.__sspHud.destroy();
    return;
  }

  const Color = globalThis.StyleSnapColor;
  const CSSG = globalThis.StyleSnapCSS;
  const TW = globalThis.StyleSnapTailwind;
  const doc = document;
  const win = window;

  // macOS calls the Alt key "Option" (⌥). Show the label people actually see on their keyboard.
  const IS_MAC = (() => {
    try {
      const p = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || navigator.userAgent || "";
      return /mac|iphone|ipad|ipod/i.test(p);
    } catch (e) {
      return false;
    }
  })();
  const ALT_LABEL = IS_MAC ? "⌥ Option" : "Alt";

  // -------------------------------------------------------------------------------------------
  // State
  // -------------------------------------------------------------------------------------------
  const state = {
    pro: false,
    remaining: 5,
    limit: 5,
    previewClasses: 3,
    region: "USD",
    twVersion: "v3",
    hover: null,
    locked: null,
    current: null, // element whose data is shown
    data: null,
    alt: false,
    measure: false, // sticky ruler mode (M key / Measure button), for trackpads and one-handed use
    tab: "css",
    minimized: false,
    cardPos: null, // {x, y} once dragged
    rulerHintShown: false,
    fonts: [],
    destroyed: false
  };
  let frameQueued = false;
  let lastPointer = { x: 0, y: 0 };

  // -------------------------------------------------------------------------------------------
  // Host + closed shadow root (top layer via Popover API so no page z-index / transform can win)
  // -------------------------------------------------------------------------------------------
  const host = doc.createElement("stylesnap-hud");
  const HOST_STYLE = {
    all: "initial",
    position: "fixed",
    inset: "0",
    width: "100vw",
    height: "100vh",
    "max-width": "none",
    "max-height": "none",
    margin: "0",
    padding: "0",
    border: "0",
    background: "transparent",
    overflow: "visible",
    "pointer-events": "none",
    "z-index": "2147483647",
    display: "block",
    contain: "layout style",
    "color-scheme": "dark",
    transform: "none",
    filter: "none",
    opacity: "1",
    visibility: "visible"
  };
  for (const [k, v] of Object.entries(HOST_STYLE)) host.style.setProperty(k, v, "important");
  const supportsPopover = typeof host.showPopover === "function";
  if (supportsPopover) host.setAttribute("popover", "manual");
  const shadow = host.attachShadow({ mode: "closed" });

  function mountHost() {
    if (!host.isConnected) (doc.documentElement || doc.body).appendChild(host);
    if (supportsPopover) {
      try {
        if (host.matches(":popover-open")) host.hidePopover();
        host.showPopover();
      } catch (e) {}
    }
  }

  shadow.innerHTML = `
<style>
  :host { all: initial; }
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  .root {
    --bg: #06050B; --s1: #0B0915; --s2: #120F24; --s3: #1A1533; --line: rgba(124,58,237,.26); --line2: rgba(168,85,247,.45);
    --violet: #7C3AED; --violet2: #A855F7; --pink: #EC4899; --cyan: #06B6D4; --cyan2: #22D3EE;
    --text: #F5F3FF; --muted: #A1A1C2; --dim: #6B6890;
    --ui: "SSP Jakarta", "Plus Jakarta Sans", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    --display: "SSP Grotesk", "Space Grotesk", var(--ui);
    --mono: "SSP Mono", "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-family: var(--ui); font-size: 12px; line-height: 1.4; color: var(--text);
    -webkit-font-smoothing: antialiased; text-align: left; direction: ltr; letter-spacing: 0; text-transform: none;
  }
  .layer { position: fixed; left: 0; top: 0; pointer-events: none; will-change: transform; display: none; }
  .m-box { border-style: solid; border-color: rgba(236,72,153,.20); }
  .p-box { border-style: solid; border-color: rgba(6,182,212,.26); background: rgba(124,58,237,.16); background-clip: padding-box; }
  .outline { border: 1.5px solid var(--violet2); border-radius: 2px; box-shadow: 0 0 0 1px rgba(236,72,153,.35), 0 0 18px rgba(168,85,247,.45); }
  .outline.locked { border-color: var(--cyan2); box-shadow: 0 0 0 1px rgba(6,182,212,.4), 0 0 18px rgba(6,182,212,.45); }
  .ghost { border: 1px dashed rgba(236,72,153,.9); }
  .label {
    font: 600 11px/1 var(--mono); white-space: nowrap; color: #fff; background: rgba(6,5,11,.94);
    border: 1px solid var(--line2); border-radius: 6px; padding: 5px 7px; box-shadow: 0 6px 20px rgba(0,0,0,.45);
  }
  .label b { color: var(--violet2); font-weight: 700; }
  .label i { color: var(--cyan2); font-style: normal; }
  .label.locked { border-color: var(--cyan2); }
  .rule { position: fixed; left: 0; top: 0; background: var(--pink); pointer-events: none; }
  .rule.guide { background: none; border: 0 dashed rgba(236,72,153,.7); }
  .rule-tag { position: fixed; left: 0; top: 0; pointer-events: none; font: 700 10.5px/1 var(--mono); color: #fff; background: var(--pink); padding: 3px 5px; border-radius: 4px; white-space: nowrap; box-shadow: 0 2px 10px rgba(236,72,153,.45); }

  .card {
    position: fixed; left: 0; top: 0; width: 344px; max-height: calc(100vh - 24px); display: flex; flex-direction: column;
    background: linear-gradient(180deg, rgba(18,15,36,.97), rgba(8,7,16,.97)); border: 1px solid var(--line);
    border-radius: 16px; box-shadow: 0 24px 60px rgba(0,0,0,.6), 0 0 0 1px rgba(255,255,255,.03) inset, 0 0 40px rgba(124,58,237,.18);
    pointer-events: auto; overflow: hidden; backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
    transition: transform .18s cubic-bezier(.2,.8,.2,1);
  }
  .card.dragging { transition: none; }
  .hd { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 9px 10px 9px 12px; border-bottom: 1px solid rgba(124,58,237,.18); cursor: grab; user-select: none; }
  .hd:active { cursor: grabbing; }
  .brand { display: flex; align-items: center; gap: 7px; min-width: 0; }
  .logo { width: 16px; height: 16px; border-radius: 5px; background: conic-gradient(from 200deg, var(--violet), var(--pink), var(--cyan), var(--violet)); box-shadow: 0 0 12px rgba(168,85,247,.6); position: relative; flex: none; }
  .logo::after { content: ""; position: absolute; inset: 4px; border-radius: 50%; background: var(--bg); }
  .brand b { font: 700 13px/1 var(--display); letter-spacing: -.2px; }
  .pill { font: 700 9.5px/1 var(--mono); letter-spacing: .5px; padding: 4px 6px; border-radius: 99px; border: 1px solid; white-space: nowrap; }
  .pill.live { color: #D8B4FE; border-color: rgba(168,85,247,.45); background: rgba(124,58,237,.16); }
  .pill.locked { color: var(--cyan2); border-color: rgba(6,182,212,.5); background: rgba(6,182,212,.12); }
  .pill.plan-pro { color: #F0ABFC; border-color: rgba(236,72,153,.45); background: linear-gradient(90deg, rgba(124,58,237,.22), rgba(236,72,153,.22)); }
  .pill.plan-free { color: var(--muted); border-color: rgba(161,161,194,.25); background: rgba(255,255,255,.03); }
  .hd-r { display: flex; align-items: center; gap: 5px; }
  .ic { all: unset; width: 22px; height: 22px; display: grid; place-items: center; border-radius: 7px; color: var(--muted); cursor: pointer; font: 600 12px/1 var(--ui); }
  .ic:hover { background: rgba(255,255,255,.07); color: #fff; }
  .ic.x:hover { background: rgba(236,72,153,.2); color: #fff; }
  .bd { overflow-y: auto; padding: 10px 12px 12px; display: flex; flex-direction: column; gap: 9px; scrollbar-width: thin; scrollbar-color: #2A2350 transparent; }
  .card.min .bd { display: none; }
  .el { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .el-tag { all: unset; font: 600 11.5px/1.2 var(--mono); color: #E9D5FF; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; min-width: 0; }
  .el-tag:hover { color: #fff; text-decoration: underline dotted rgba(168,85,247,.8); }
  .el-dims { font: 600 11px/1 var(--mono); color: var(--cyan2); white-space: nowrap; }
  .note { font-size: 11px; color: #FBCFE8; background: rgba(236,72,153,.1); border: 1px solid rgba(236,72,153,.3); padding: 6px 8px; border-radius: 8px; }
  .hidden { display: none !important; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; }
  .cell { background: rgba(255,255,255,.025); border: 1px solid rgba(124,58,237,.14); border-radius: 9px; padding: 6px 8px; min-width: 0; }
  .cell.wide { grid-column: span 2; }
  .k { font: 700 9px/1 var(--ui); letter-spacing: .7px; text-transform: uppercase; color: var(--dim); margin-bottom: 4px; }
  .v { font: 600 11.5px/1.25 var(--mono); color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .v small { color: var(--muted); font-weight: 500; }
  .sw { display: flex; align-items: center; gap: 6px; min-width: 0; cursor: pointer; }
  .dot { width: 14px; height: 14px; border-radius: 4px; flex: none; border: 1px solid rgba(255,255,255,.22); background-image: linear-gradient(45deg,#333 25%,transparent 25%),linear-gradient(-45deg,#333 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#333 75%),linear-gradient(-45deg,transparent 75%,#333 75%); background-size: 6px 6px; position: relative; overflow: hidden; }
  .dot i { position: absolute; inset: 0; }
  .bm { font: 600 10px/1 var(--mono); color: var(--muted); text-align: center; }
  .bm-m, .bm-b, .bm-p, .bm-c { position: relative; border-radius: 6px; padding: 14px 18px; }
  .bm-m { background: rgba(236,72,153,.10); border: 1px dashed rgba(236,72,153,.45); }
  .bm-b { background: rgba(250,204,21,.06); border: 1px solid rgba(250,204,21,.35); padding: 13px 16px; }
  .bm-p { background: rgba(6,182,212,.11); border: 1px dashed rgba(6,182,212,.5); padding: 13px 16px; }
  .bm-c { background: rgba(124,58,237,.28); border: 1px solid rgba(168,85,247,.55); padding: 6px; color: #fff; }
  .bm-l { position: absolute; left: 6px; top: 3px; font-size: 8.5px; letter-spacing: .5px; text-transform: uppercase; color: var(--dim); }
  .bm span.t, .bm span.r, .bm span.b, .bm span.l { position: absolute; color: var(--text); }
  .bm span.t { top: 3px; left: 50%; transform: translateX(-50%); }
  .bm span.b { bottom: 2px; left: 50%; transform: translateX(-50%); }
  .bm span.l { left: 4px; top: 50%; transform: translateY(-50%); }
  .bm span.r { right: 4px; top: 50%; transform: translateY(-50%); }
  .tabs { display: flex; align-items: center; gap: 4px; background: rgba(0,0,0,.28); border: 1px solid rgba(124,58,237,.16); padding: 3px; border-radius: 10px; }
  .tab { all: unset; flex: 1; text-align: center; font: 700 11px/1 var(--ui); color: var(--muted); padding: 7px 6px; border-radius: 7px; cursor: pointer; white-space: nowrap; }
  .tab:hover { color: #fff; }
  .tab.on { background: linear-gradient(180deg, #221B45, #1A1533); color: #fff; box-shadow: 0 1px 0 rgba(255,255,255,.06) inset; }
  .tab .lk { font-size: 9px; color: var(--pink); margin-left: 3px; }
  .ver { display: flex; gap: 2px; }
  .ver button { all: unset; font: 700 9.5px/1 var(--mono); color: var(--dim); padding: 4px 5px; border-radius: 5px; cursor: pointer; }
  .ver button.on { color: var(--cyan2); background: rgba(6,182,212,.12); }
  .code { font: 500 11px/1.55 var(--mono); color: #DDD6FE; background: #05040A; border: 1px solid rgba(124,58,237,.18); border-radius: 10px; padding: 9px 10px; max-height: 168px; overflow: auto; white-space: pre-wrap; word-break: break-word; tab-size: 2; user-select: text; scrollbar-width: thin; scrollbar-color: #2A2350 transparent; }
  .code .p { color: #67E8F9; } .code .c { color: var(--dim); }
  .tw-lock { display: inline-flex; align-items: center; gap: 4px; margin-left: 6px; font: 700 10px/1 var(--ui); color: #fff; background: linear-gradient(90deg, var(--violet), var(--pink)); padding: 3px 7px; border-radius: 99px; vertical-align: middle; cursor: pointer; }
  .notes { font-size: 10.5px; color: var(--muted); }
  .assets { display: flex; flex-direction: column; gap: 6px; max-height: 200px; overflow: auto; }
  .asset { display: flex; align-items: center; gap: 8px; background: rgba(255,255,255,.025); border: 1px solid rgba(124,58,237,.16); border-radius: 9px; padding: 6px; }
  .thumb { width: 38px; height: 38px; border-radius: 7px; flex: none; display: grid; place-items: center; overflow: hidden; background: repeating-conic-gradient(#1A1533 0 25%, #120F24 0 50%) 0 0/10px 10px; }
  .thumb > * { max-width: 34px; max-height: 34px; width: auto; height: auto; display: block; }
  .a-meta { flex: 1; min-width: 0; }
  .a-meta .v { font-size: 11px; }
  .a-meta .k { margin: 3px 0 0; text-transform: none; letter-spacing: 0; font-weight: 600; }
  .mini { all: unset; font: 700 10px/1 var(--ui); color: #E9D5FF; background: rgba(124,58,237,.18); border: 1px solid rgba(124,58,237,.35); padding: 5px 7px; border-radius: 6px; cursor: pointer; white-space: nowrap; }
  .mini:hover { background: var(--violet); color: #fff; }
  .lockpanel { text-align: center; padding: 14px 10px; border: 1px dashed rgba(236,72,153,.4); border-radius: 10px; background: rgba(236,72,153,.05); }
  .lockpanel b { display: block; font: 700 13px/1.2 var(--display); margin-bottom: 4px; }
  .lockpanel p { color: var(--muted); font-size: 11px; margin-bottom: 9px; }
  .actions { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  .btn { all: unset; display: flex; align-items: center; justify-content: center; gap: 6px; text-align: center; font: 800 11.5px/1 var(--ui); padding: 10px 8px; border-radius: 10px; cursor: pointer; color: #fff; white-space: nowrap; transition: filter .12s, transform .12s; }
  .btn:hover { filter: brightness(1.12); }
  .btn:active { transform: translateY(1px); }
  .btn kbd { font: 700 9.5px/1 var(--mono); padding: 2px 4px; border-radius: 4px; background: rgba(0,0,0,.25); color: rgba(255,255,255,.85); }
  .btn.css { background: linear-gradient(135deg, #7C3AED, #6D28D9); box-shadow: 0 6px 18px rgba(124,58,237,.35); }
  .btn.tw { background: linear-gradient(135deg, #06B6D4, #0E7490); box-shadow: 0 6px 18px rgba(6,182,212,.28); }
  .btn.tw.locked, .btn.css.spent { background: #1A1533; color: #F9A8D4; box-shadow: inset 0 0 0 1px rgba(236,72,153,.4); }
  .btn.cta { grid-column: span 2; background: linear-gradient(90deg, var(--violet), var(--pink)); box-shadow: 0 8px 22px rgba(236,72,153,.3); }
  .quota { display: flex; align-items: center; gap: 8px; font-size: 10.5px; color: var(--muted); }
  .bar { flex: 1; height: 4px; border-radius: 99px; background: rgba(255,255,255,.06); overflow: hidden; }
  .bar i { display: block; height: 100%; background: linear-gradient(90deg, var(--violet), var(--pink)); border-radius: 99px; }
  .keys { display: flex; flex-wrap: wrap; gap: 4px 9px; font-size: 10px; color: var(--dim); border-top: 1px solid rgba(124,58,237,.12); padding-top: 8px; }
  .keys .mtoggle { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 0; font: inherit; color: var(--muted); border-radius: 5px; padding: 0 3px 0 0; }
  .keys .mtoggle:hover { color: #fff; }
  .keys .mtoggle.on { color: #fff; background: rgba(124,58,237,.28); box-shadow: inset 0 0 0 1px rgba(168,85,247,.6); }
  .keys .mtoggle.on kbd { color: #fff; border-color: rgba(168,85,247,.7); }
  .keys kbd { font: 700 9.5px/1 var(--mono); color: var(--muted); border: 1px solid rgba(161,161,194,.25); border-bottom-width: 2px; padding: 2px 4px; border-radius: 4px; margin-right: 3px; }
  .toast { position: absolute; left: 50%; bottom: 12px; transform: translate(-50%, 8px); opacity: 0; pointer-events: none; font: 700 11.5px/1.2 var(--ui); color: #fff; background: #1A1533; border: 1px solid var(--line2); padding: 8px 11px; border-radius: 10px; box-shadow: 0 10px 30px rgba(0,0,0,.5); transition: opacity .16s, transform .16s; white-space: nowrap; max-width: 92%; overflow: hidden; text-overflow: ellipsis; }
  .toast.on { opacity: 1; transform: translate(-50%, 0); }
  .toast.ok { border-color: rgba(6,182,212,.6); }
  .toast.warn { border-color: rgba(236,72,153,.6); }
  @media (prefers-reduced-motion: reduce) { .card, .toast, .btn { transition: none !important; } }
</style>
<div class="root">
  <div class="layer m-box" data-r="mbox"></div>
  <div class="layer p-box" data-r="pbox"></div>
  <div class="layer outline" data-r="outline"></div>
  <div class="layer ghost" data-r="ghost"></div>
  <div class="layer label" data-r="label"></div>
  <div data-r="rulers"></div>
  <section class="card" data-r="card" role="dialog" aria-label="StyleSnap inspector">
    <header class="hd" data-r="hd">
      <div class="brand"><span class="logo"></span><b>StyleSnap</b><span class="pill live" data-r="mode">LIVE</span></div>
      <div class="hd-r">
        <span class="pill plan-free" data-r="plan">FREE</span>
        <button class="ic" data-r="minBtn" title="Minimize">–</button>
        <button class="ic x" data-r="closeBtn" title="Close (Esc)">✕</button>
      </div>
    </header>
    <div class="bd" data-r="bd">
      <div class="el"><button class="el-tag" data-r="elTag" title="Copy CSS selector">Hover any element…</button><span class="el-dims" data-r="elDims"></span></div>
      <div class="note hidden" data-r="note"></div>
      <div class="grid">
        <div class="cell wide"><div class="k">Typography</div><div class="v" data-r="vFont">—</div></div>
        <div class="cell"><div class="k">Text</div><div class="sw" data-r="swText"><span class="dot"><i data-r="dText"></i></span><span class="v" data-r="vText">—</span></div></div>
        <div class="cell"><div class="k">Fill</div><div class="sw" data-r="swBg"><span class="dot"><i data-r="dBg"></i></span><span class="v" data-r="vBg">—</span></div></div>
        <div class="cell"><div class="k">Radius</div><div class="v" data-r="vRadius">—</div></div>
        <div class="cell"><div class="k">Layout</div><div class="v" data-r="vLayout">—</div></div>
      </div>
      <div class="bm" data-r="bm">
        <div class="bm-m"><span class="bm-l">margin</span><span class="t" data-r="mt">0</span><span class="r" data-r="mr">0</span><span class="b" data-r="mb">0</span><span class="l" data-r="ml">0</span>
          <div class="bm-b"><span class="bm-l">border</span><span class="t" data-r="bt">0</span><span class="r" data-r="br">0</span><span class="b" data-r="bb">0</span><span class="l" data-r="bl">0</span>
            <div class="bm-p"><span class="bm-l">padding</span><span class="t" data-r="pt">0</span><span class="r" data-r="pr">0</span><span class="b" data-r="pb">0</span><span class="l" data-r="pl">0</span>
              <div class="bm-c" data-r="bmc">0 × 0</div>
            </div>
          </div>
        </div>
      </div>
      <div class="tabs">
        <button class="tab on" data-tab="css">CSS</button>
        <button class="tab" data-tab="tw">Tailwind<span class="lk" data-r="twLk">PRO</span></button>
        <button class="tab" data-tab="assets">Assets<span class="lk" data-r="asLk">PRO</span></button>
        <div class="ver" data-r="ver"><button data-v="v3">v3</button><button data-v="v4">v4</button></div>
      </div>
      <pre class="code" data-r="code">/* Hover an element to read its computed styles */</pre>
      <div class="notes hidden" data-r="notes"></div>
      <div class="assets hidden" data-r="assets"></div>
      <div class="quota" data-r="quota"><span data-r="quotaTxt"></span><span class="bar"><i data-r="quotaBar"></i></span></div>
      <div class="actions" data-r="actions">
        <button class="btn css" data-r="copyCss">Copy CSS <kbd>C</kbd></button>
        <button class="btn tw" data-r="copyTw">Copy Tailwind <kbd>T</kbd></button>
        <button class="btn cta hidden" data-r="cta">Unlock StyleSnap Pro</button>
      </div>
      <div class="keys">
        <span><kbd>Space</kbd>lock</span><span><kbd>↑</kbd><kbd>↓</kbd>parent / child</span><button class="mtoggle" data-r="measureBtn" aria-pressed="false" title="Toggle distance rulers (M), or hold ${ALT_LABEL}"><kbd>M</kbd>📏 measure</button><span><kbd>${ALT_LABEL}</kbd>hold to measure</span><span><kbd>Esc</kbd>close</span>
      </div>
    </div>
    <div class="toast" data-r="toast"></div>
  </section>
</div>`;

  const R = {};
  shadow.querySelectorAll("[data-r]").forEach((n) => (R[n.dataset.r] = n));
  const tabs = Array.from(shadow.querySelectorAll(".tab"));

  // -------------------------------------------------------------------------------------------
  // Messaging
  // -------------------------------------------------------------------------------------------
  function send(msg) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (res) => {
          if (chrome.runtime.lastError) resolve(null);
          else resolve(res);
        });
      } catch (e) {
        resolve(null); // extension reloaded/updated: context invalidated
      }
    });
  }

  async function refreshState() {
    const s = await send({ type: "GET_STATE" });
    if (!s) return;
    const proChanged = s.pro !== state.pro;
    state.pro = !!s.pro;
    state.remaining = s.remaining;
    state.limit = s.limit;
    state.previewClasses = s.previewClasses || 3;
    state.region = s.region;
    state.twVersion = (s.prefs && s.prefs.twVersion) || "v3";
    if (proChanged && state.current) inspect(state.current, true);
    renderChrome();
  }

  async function loadFonts() {
    try {
      const fonts = await send({ type: "GET_FONTS" });
      if (!Array.isArray(fonts) || state.destroyed) return;
      for (const f of fonts) {
        const bin = atob(f.b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const face = new FontFace(f.family, bytes.buffer, { weight: f.weight, display: "swap" });
        await face.load();
        if (state.destroyed) return;
        doc.fonts.add(face);
        state.fonts.push(face);
      }
    } catch (e) {
      // System font stack fallback is fine.
    }
  }

  // -------------------------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------------------------
  const px = CSSG.px;
  const r1 = (n) => {
    const v = Math.round(n * 10) / 10;
    return Number.isInteger(v) ? String(v) : v.toFixed(1);
  };

  function vw() {
    return doc.documentElement.clientWidth || win.innerWidth;
  }
  function vh() {
    return doc.documentElement.clientHeight || win.innerHeight;
  }

  function isOurs(e) {
    return e.composedPath().includes(host);
  }

  // Deepest element under the pointer, piercing open AND closed shadow roots of the page
  // (chrome.dom.openOrClosedShadowRoot is available to content scripts without any permission).
  function deepTarget(e) {
    const path = e.composedPath();
    let t = null;
    for (const n of path) {
      if (n === host) return null;
      if (n instanceof Element) {
        t = n;
        break;
      }
    }
    if (!t || e.clientX == null) return t;
    for (let depth = 0; depth < 8; depth++) {
      let sr = null;
      try {
        sr = chrome.dom && chrome.dom.openOrClosedShadowRoot ? chrome.dom.openOrClosedShadowRoot(t) : t.shadowRoot;
      } catch (err) {
        sr = null;
      }
      if (!sr || typeof sr.elementFromPoint !== "function") break;
      const inner = sr.elementFromPoint(e.clientX, e.clientY);
      if (!inner || inner === t || !sr.contains(inner)) break;
      t = inner;
    }
    return t;
  }

  function isEditable(el) {
    if (!el || !(el instanceof Element)) return false;
    if (el.isContentEditable) return true;
    const t = el.tagName;
    if (t === "TEXTAREA" || t === "SELECT") return true;
    if (t === "INPUT") return !/^(button|checkbox|radio|submit|reset|range|color|file|image)$/i.test(el.type);
    return false;
  }

  function classList(el) {
    const raw = typeof el.className === "string" ? el.className : el.getAttribute("class") || "";
    return raw.trim().split(/\s+/).filter(Boolean);
  }

  function describe(el) {
    const tag = el.tagName.toLowerCase();
    const id = el.id ? "#" + el.id : "";
    const cls = classList(el).slice(0, 2).map((c) => "." + c).join("");
    return { tag, id, cls };
  }

  function cssEscape(s) {
    return win.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/[^a-zA-Z0-9_-]/g, "\\$&");
  }

  function selectorFor(el) {
    const parts = [];
    let node = el;
    while (node && node.nodeType === 1 && parts.length < 5) {
      if (node.id && doc.querySelectorAll("#" + cssEscape(node.id)).length === 1) {
        parts.unshift("#" + cssEscape(node.id));
        break;
      }
      let part = node.tagName.toLowerCase();
      const stable = classList(node).filter((c) => !/^(css-|sc-|jsx-|_|ng-|svelte-)|\d{3,}|[[\]:\/]/.test(c)).slice(0, 2);
      if (stable.length) part += stable.map((c) => "." + cssEscape(c)).join("");
      const parent = node.parentElement;
      if (parent) {
        const same = Array.from(parent.children).filter((c) => c.tagName === node.tagName);
        if (same.length > 1) part += `:nth-of-type(${same.indexOf(node) + 1})`;
      }
      parts.unshift(part);
      if (parent && parent.tagName === "BODY") break;
      node = parent;
    }
    return parts.join(" > ");
  }

  let toastTimer = 0;
  function toast(msg, kind = "") {
    R.toast.textContent = msg;
    R.toast.className = "toast on " + kind;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (R.toast.className = "toast"), 2200);
  }

  async function writeClipboard(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      try {
        const ta = doc.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0;pointer-events:none;";
        shadow.appendChild(ta);
        ta.select();
        const ok = doc.execCommand("copy");
        ta.remove();
        return ok;
      } catch (e2) {
        return false;
      }
    }
  }

  function priceLabel() {
    return state.region === "INR" ? "₹299" : "$19";
  }

  // -------------------------------------------------------------------------------------------
  // Inspection
  // -------------------------------------------------------------------------------------------
  function inspect(el, force = false) {
    if (!el || !el.isConnected) return;
    if (!force && el === state.current && state.data) return;
    state.current = el;
    let snap;
    try {
      snap = CSSG.snapshot(el);
    } catch (e) {
      return;
    }
    const s = snap.style;
    const css = CSSG.toCleanCss(snap);
    const tw = TW.toTailwind(snap, { version: state.twVersion, limit: state.pro ? Infinity : state.previewClasses });
    const fg = Color.parse(s.color);
    const bg = Color.parse(s.backgroundColor);
    const d = describe(el);
    const fam = CSSG.firstFamily(s.fontFamily);
    state.data = {
      el,
      snap,
      css,
      twClasses: tw.classes, // free tier: never more than previewClasses entries
      twTotal: tw.total,
      twNotes: tw.notes,
      desc: d,
      fg,
      bg,
      font: `${fam} · ${r1(px(s.fontSize))}px / ${s.lineHeight === "normal" ? "normal" : r1(px(s.lineHeight)) + "px"} · ${s.fontWeight}`,
      selector: null
    };
    renderData();
  }

  function colorCellText(c) {
    if (!c || c.a === 0) return "transparent";
    const n = Color.nearestTailwind(c);
    const alpha = c.a < 1 ? ` ${Math.round(c.a * 100)}%` : "";
    return `${Color.hex(c)}${alpha}` + (n && n.exact ? `  ${n.name}` : "");
  }

  function renderData() {
    const D = state.data;
    if (!D) return;
    const s = D.snap.style;
    R.elTag.textContent = `<${D.desc.tag}${D.desc.id}${D.desc.cls}>`;
    R.elDims.textContent = `${r1(D.snap.rect.w)} × ${r1(D.snap.rect.h)}`;
    R.vFont.textContent = D.font;
    R.vText.textContent = colorCellText(D.fg);
    R.dText.style.background = D.fg ? Color.css(D.fg) : "transparent";
    const bgImg = s.backgroundImage !== "none" && /gradient/.test(s.backgroundImage);
    R.vBg.textContent = bgImg ? "gradient" : colorCellText(D.bg);
    R.dBg.style.background = bgImg ? Color.normalizeInValue(s.backgroundImage) : D.bg ? Color.css(D.bg) : "transparent";
    const radii = [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius];
    R.vRadius.textContent = CSSG.shorthand(radii);
    const layout = [s.display];
    if (/flex/.test(s.display)) layout.push(s.flexDirection === "column" ? "col" : "row");
    const gap = s.rowGap === "normal" ? 0 : px(s.rowGap);
    if (gap) layout.push("gap " + r1(gap));
    R.vLayout.textContent = layout.join(" · ");
    for (const [k, prop] of [["mt", "marginTop"], ["mr", "marginRight"], ["mb", "marginBottom"], ["ml", "marginLeft"], ["pt", "paddingTop"], ["pr", "paddingRight"], ["pb", "paddingBottom"], ["pl", "paddingLeft"], ["bt", "borderTopWidth"], ["br", "borderRightWidth"], ["bb", "borderBottomWidth"], ["bl", "borderLeftWidth"]]) {
      R[k].textContent = r1(px(s[prop]));
    }
    const cw = D.snap.rect.w - px(s.paddingLeft) - px(s.paddingRight) - px(s.borderLeftWidth) - px(s.borderRightWidth);
    const ch = D.snap.rect.h - px(s.paddingTop) - px(s.paddingBottom) - px(s.borderTopWidth) - px(s.borderBottomWidth);
    R.bmc.textContent = `${r1(Math.max(0, cw))} × ${r1(Math.max(0, ch))}`;
    let note = "";
    if (D.desc.tag === "iframe") note = "This is an iframe. Cross-origin frame content can't be inspected; open the frame in its own tab to inspect inside it.";
    R.note.textContent = note;
    R.note.classList.toggle("hidden", !note);
    renderPanel();
  }

  function renderPanel() {
    tabs.forEach((t) => t.classList.toggle("on", t.dataset.tab === state.tab));
    const D = state.data;
    R.code.classList.toggle("hidden", state.tab === "assets");
    R.assets.classList.toggle("hidden", state.tab !== "assets");
    R.notes.classList.add("hidden");
    R.ver.classList.toggle("hidden", state.tab !== "tw");
    R.ver.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === state.twVersion));
    if (state.tab === "css") {
      R.code.textContent = D ? D.css : "/* Hover an element to read its computed styles */";
    } else if (state.tab === "tw") {
      R.code.textContent = "";
      if (!D) {
        R.code.textContent = "Hover an element to convert it to Tailwind";
      } else if (state.pro) {
        R.code.textContent = D.twClasses.join(" ") || "/* no utilities needed */";
        if (D.twNotes.length) {
          R.notes.textContent = D.twNotes.join(" ");
          R.notes.classList.remove("hidden");
        }
      } else {
        // Free tier: only the 3-class teaser exists; the rest was never generated into memory or DOM.
        R.code.append(doc.createTextNode(D.twClasses.join(" ")));
        const more = D.twTotal - D.twClasses.length;
        if (more > 0) {
          const chip = doc.createElement("span");
          chip.className = "tw-lock";
          chip.textContent = `🔒 +${more} more · Pro`;
          chip.addEventListener("click", openPricing);
          R.code.append(doc.createTextNode(" "), chip);
        }
      }
    } else if (state.tab === "assets") {
      renderAssets();
    }
  }

  function renderChrome() {
    R.plan.textContent = state.pro ? "PRO" : "FREE";
    R.plan.className = "pill " + (state.pro ? "plan-pro" : "plan-free");
    R.twLk.classList.toggle("hidden", state.pro);
    R.asLk.classList.toggle("hidden", state.pro);
    R.quota.classList.toggle("hidden", state.pro);
    if (!state.pro) {
      const used = state.limit - Math.max(0, state.remaining);
      R.quotaTxt.textContent = `${Math.max(0, state.remaining)} of ${state.limit} free CSS copies left today`;
      R.quotaBar.style.width = Math.min(100, (used / state.limit) * 100) + "%";
    }
    const spent = !state.pro && state.remaining <= 0;
    R.copyCss.className = "btn css" + (spent ? " spent" : "");
    R.copyCss.innerHTML = spent ? "Limit reached · resets tonight" : "Copy CSS <kbd>C</kbd>";
    R.copyTw.className = "btn tw" + (state.pro ? "" : " locked");
    R.copyTw.innerHTML = state.pro ? "Copy Tailwind <kbd>T</kbd>" : "🔒 Tailwind · Pro";
    R.cta.classList.toggle("hidden", state.pro);
    R.cta.textContent = `Unlock Pro · ${priceLabel()} lifetime`;
    R.mode.textContent = state.locked ? "LOCKED ★" : "LIVE";
    R.mode.className = "pill " + (state.locked ? "locked" : "live");
    renderPanel();
  }

  // -------------------------------------------------------------------------------------------
  // Overlay drawing (runs in requestAnimationFrame)
  // -------------------------------------------------------------------------------------------
  function place(node, x, y, w, h) {
    node.style.display = "block";
    node.style.transform = `translate(${x}px, ${y}px)`;
    if (w != null) node.style.width = Math.max(0, w) + "px";
    if (h != null) node.style.height = Math.max(0, h) + "px";
  }
  function hide(node) {
    node.style.display = "none";
  }

  function drawBox(el) {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const m = [px(cs.marginTop), px(cs.marginRight), px(cs.marginBottom), px(cs.marginLeft)].map((v) => Math.max(0, v));
    const b = [px(cs.borderTopWidth), px(cs.borderRightWidth), px(cs.borderBottomWidth), px(cs.borderLeftWidth)];
    const p = [px(cs.paddingTop), px(cs.paddingRight), px(cs.paddingBottom), px(cs.paddingLeft)];
    place(R.mbox, r.left - m[3], r.top - m[0], r.width + m[1] + m[3], r.height + m[0] + m[2]);
    R.mbox.style.borderWidth = `${m[0]}px ${m[1]}px ${m[2]}px ${m[3]}px`;
    place(R.pbox, r.left + b[3], r.top + b[0], r.width - b[1] - b[3], r.height - b[0] - b[2]);
    R.pbox.style.borderWidth = `${p[0]}px ${p[1]}px ${p[2]}px ${p[3]}px`;
    place(R.outline, r.left - 1, r.top - 1, r.width + 2, r.height + 2);
    R.outline.classList.toggle("locked", !!state.locked);
    return r;
  }

  function drawLabel(el, r) {
    const d = describe(el);
    R.label.textContent = "";
    const b = doc.createElement("b");
    b.textContent = d.tag;
    const i = doc.createElement("i");
    i.textContent = ` ${r1(r.width)} × ${r1(r.height)}`;
    R.label.append(b, doc.createTextNode(d.id + d.cls), i);
    R.label.classList.toggle("locked", !!state.locked);
    R.label.style.display = "block";
    const lw = R.label.offsetWidth;
    const lh = R.label.offsetHeight;
    let y = r.top - lh - 6;
    if (y < 4) y = r.bottom + 6; // flip below
    if (y + lh > vh() - 4) y = Math.max(4, Math.min(r.top + 4, vh() - lh - 4)); // pin inside
    const x = Math.max(4, Math.min(r.left, vw() - lw - 4));
    place(R.label, x, y);
  }

  function placeCard(activeRect) {
    const card = R.card;
    const cw = card.offsetWidth;
    const ch = card.offsetHeight;
    const W = vw();
    const H = vh();
    let x, y;
    if (state.cardPos) {
      x = Math.max(8, Math.min(state.cardPos.x, W - cw - 8));
      y = Math.max(8, Math.min(state.cardPos.y, H - Math.min(ch, 60) - 8));
    } else {
      const spots = [[W - cw - 16, 16], [16, 16], [W - cw - 16, H - ch - 16], [16, H - ch - 16]];
      const overlap = ([sx, sy]) => {
        if (!activeRect) return 0;
        const ox = Math.max(0, Math.min(sx + cw, activeRect.right + 8) - Math.max(sx, activeRect.left - 8));
        const oy = Math.max(0, Math.min(sy + ch, activeRect.bottom + 8) - Math.max(sy, activeRect.top - 8));
        return ox * oy;
      };
      let best = spots[0];
      let bestO = overlap(best);
      for (const sp of spots.slice(1)) {
        const o = overlap(sp);
        if (o < bestO - 1) {
          best = sp;
          bestO = o;
        }
      }
      // Hysteresis: only move if the current spot actually collides
      if (state._spot && overlap(state._spot) <= bestO + 1) best = state._spot;
      state._spot = best;
      [x, y] = best;
      x = Math.max(8, x);
      y = Math.max(8, y);
    }
    card.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  // ---- Figma-style distance rulers ----------------------------------------------------------
  function clearRulers() {
    R.rulers.textContent = "";
    hide(R.ghost);
  }

  function rule(x1, y1, x2, y2, value, guide = false) {
    const horiz = Math.abs(y1 - y2) < 0.5;
    const line = doc.createElement("div");
    line.className = "rule" + (guide ? " guide" : "");
    const len = horiz ? Math.abs(x2 - x1) : Math.abs(y2 - y1);
    if (len < 0.5) return;
    const x = Math.min(x1, x2);
    const y = Math.min(y1, y2);
    if (guide) {
      line.style.borderWidth = horiz ? "1px 0 0 0" : "0 0 0 1px";
      place(line, x, y, horiz ? len : 1, horiz ? 1 : len);
    } else {
      place(line, x, y, horiz ? len : 1, horiz ? 1 : len);
    }
    R.rulers.appendChild(line);
    if (value != null) {
      const tag = doc.createElement("div");
      tag.className = "rule-tag";
      tag.textContent = r1(value);
      R.rulers.appendChild(tag);
      const tw = tag.offsetWidth || 24;
      const th = tag.offsetHeight || 16;
      if (horiz) place(tag, x + len / 2 - tw / 2, y + 4);
      else place(tag, x + 5, y + len / 2 - th / 2);
    }
  }

  function drawRulers(a, b) {
    clearRulers();
    place(R.ghost, b.left, b.top, b.width, b.height);
    const contains = (o, i) => o.left <= i.left && o.right >= i.right && o.top <= i.top && o.bottom >= i.bottom;
    if (contains(a, b) || contains(b, a)) {
      const outer = contains(a, b) ? a : b;
      const inner = outer === a ? b : a;
      const cx = inner.left + inner.width / 2;
      const cy = inner.top + inner.height / 2;
      rule(cx, outer.top, cx, inner.top, inner.top - outer.top);
      rule(cx, inner.bottom, cx, outer.bottom, outer.bottom - inner.bottom);
      rule(outer.left, cy, inner.left, cy, inner.left - outer.left);
      rule(inner.right, cy, outer.right, cy, outer.right - inner.right);
      return;
    }
    // Horizontal gap
    let hx1 = null, hx2 = null;
    if (a.right <= b.left) [hx1, hx2] = [a.right, b.left];
    else if (b.right <= a.left) [hx1, hx2] = [b.right, a.left];
    if (hx1 !== null) {
      const top = Math.max(a.top, b.top), bottom = Math.min(a.bottom, b.bottom);
      const y = top < bottom ? (top + bottom) / 2 : a.top + a.height / 2;
      rule(hx1, y, hx2, y, hx2 - hx1);
      if (!(top < bottom)) {
        const tx = hx2 === b.left ? b.left : b.right;
        const ty = y < b.top ? b.top : b.bottom;
        rule(tx, Math.min(y, ty), tx, Math.max(y, ty), null, true);
      }
    }
    // Vertical gap
    let vy1 = null, vy2 = null;
    if (a.bottom <= b.top) [vy1, vy2] = [a.bottom, b.top];
    else if (b.bottom <= a.top) [vy1, vy2] = [b.bottom, a.top];
    if (vy1 !== null) {
      const left = Math.max(a.left, b.left), right = Math.min(a.right, b.right);
      const x = left < right ? (left + right) / 2 : a.left + a.width / 2;
      rule(x, vy1, x, vy2, vy2 - vy1);
      if (!(left < right)) {
        const ty = vy2 === b.top ? b.top : b.bottom;
        const tx = x < b.left ? b.left : b.right;
        rule(Math.min(x, tx), ty, Math.max(x, tx), ty, null, true);
      }
    }
    if (hx1 === null && vy1 === null) {
      // Overlapping boxes: edge-to-edge offsets
      const y = Math.max(a.top, b.top) + 6;
      const x = Math.max(a.left, b.left) + 6;
      if (Math.abs(a.left - b.left) > 0.5) rule(Math.min(a.left, b.left), y, Math.max(a.left, b.left), y, Math.abs(a.left - b.left));
      if (Math.abs(a.top - b.top) > 0.5) rule(x, Math.min(a.top, b.top), x, Math.max(a.top, b.top), Math.abs(a.top - b.top));
    }
  }

  function frame() {
    frameQueued = false;
    if (state.destroyed) return;
    if (!host.isConnected) mountHost();
    if (state.locked && !state.locked.isConnected) {
      state.locked = null;
      toast("Locked element left the page", "warn");
      renderChrome();
    }
    const active = state.locked || state.hover;
    let rect = null;
    if (active && active.isConnected) {
      inspect(active);
      rect = drawBox(active);
      drawLabel(active, rect);
    } else {
      [R.mbox, R.pbox, R.outline, R.label].forEach(hide);
    }
    if (state.locked && (state.alt || state.measure) && state.pro && state.hover && state.hover !== state.locked && state.hover.isConnected) {
      drawRulers(state.locked.getBoundingClientRect(), state.hover.getBoundingClientRect());
    } else {
      clearRulers();
    }
    placeCard(rect);
  }

  function requestFrame() {
    if (!frameQueued) {
      frameQueued = true;
      requestAnimationFrame(frame);
    }
  }

  // -------------------------------------------------------------------------------------------
  // Actions
  // -------------------------------------------------------------------------------------------
  function lock(el) {
    state.locked = el;
    if (el) {
      inspect(el, true);
      saveLast();
    }
    renderChrome();
    requestFrame();
  }

  function saveLast() {
    const D = state.data;
    if (!D) return;
    const s = D.snap.style;
    send({
      type: "SAVE_LAST_ELEMENT",
      payload: {
        tag: D.desc.tag,
        classes: D.desc.id + D.desc.cls,
        dims: `${r1(D.snap.rect.w)} × ${r1(D.snap.rect.h)}`,
        font: D.font,
        spacing: `p ${CSSG.shorthand(CSSG.boxSides(s, "padding"))} · m ${CSSG.shorthand(CSSG.boxSides(s, "margin"))}`,
        radius: CSSG.shorthand([s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius]),
        color: D.fg ? Color.css(D.fg) : "",
        colorName: D.fg ? (Color.nearestTailwind(D.fg).exact ? Color.nearestTailwind(D.fg).name : "") : "",
        bg: D.bg && D.bg.a > 0 ? Color.css(D.bg) : "transparent",
        bgName: D.bg && D.bg.a > 0 && Color.nearestTailwind(D.bg).exact ? Color.nearestTailwind(D.bg).name : "",
        css: D.css,
        tailwind: D.twClasses.join(" "),
        tailwindTotal: D.twTotal,
        twVersion: state.twVersion,
        url: location.href
      }
    });
  }

  function openPricing() {
    send({ type: "OPEN_PRICING" });
  }

  let copying = false;
  async function copyCss() {
    const D = state.data;
    if (!D) return toast("Hover or lock an element first");
    if (copying) return;
    copying = true;
    try {
      const res = await send({ type: "CONSUME_CSS_COPY" });
      if (!res) return toast("StyleSnap was updated. Reload the page.", "warn");
      if (!res.allowed) {
        state.remaining = 0;
        renderChrome();
        toast(`All ${state.limit} free copies used today. Pro is unlimited.`, "warn");
        return;
      }
      const ok = await writeClipboard(D.css);
      if (!ok) {
        if (res.ticket) await send({ type: "REFUND_CSS_COPY", ticket: res.ticket });
        toast("Clipboard blocked by this page. Your copy wasn't counted.", "warn");
        return;
      }
      if (!res.pro) state.remaining = res.remaining;
      renderChrome();
      saveLast();
      toast(res.pro ? "Clean CSS copied" : `Clean CSS copied · ${res.remaining} left today`, "ok");
    } finally {
      copying = false;
    }
  }

  async function copyTailwind() {
    const D = state.data;
    if (!D) return toast("Hover or lock an element first");
    if (!state.pro) {
      state.tab = "tw";
      renderPanel();
      toast(`1-click Tailwind is a Pro feature · ${priceLabel()} lifetime`, "warn");
      return;
    }
    const gate = await send({ type: "PRO_GATE", feature: "tailwind" });
    if (!gate || !gate.allowed) {
      state.pro = false;
      renderChrome();
      return toast("Pro license not active on this computer", "warn");
    }
    const text = D.twClasses.join(" ");
    if (await writeClipboard(text)) toast(`Tailwind ${state.twVersion} copied · ${D.twClasses.length} classes`, "ok");
    else toast("Clipboard blocked by this page", "warn");
  }

  async function copySelector() {
    if (!state.data) return;
    const sel = selectorFor(state.data.el);
    if (await writeClipboard(sel)) toast("Selector copied", "ok");
  }

  async function copyColor(which) {
    const D = state.data;
    if (!D) return;
    const c = which === "fg" ? D.fg : D.bg;
    if (!c || c.a === 0) return;
    if (await writeClipboard(Color.css(c))) toast(`${Color.css(c)} copied`, "ok");
  }

  async function setVersion(v) {
    if (v !== "v3" && v !== "v4") return;
    state.twVersion = v;
    send({ type: "SET_PREF", key: "twVersion", value: v });
    if (state.current) inspect(state.current, true);
  }

  // ---- SVG / asset grabber (Pro) ------------------------------------------------------------
  function outermostSvg(el) {
    let svg = el instanceof SVGSVGElement ? el : el.ownerSVGElement;
    while (svg && svg.ownerSVGElement) svg = svg.ownerSVGElement;
    return svg;
  }

  function serializeSvg(svg) {
    const clone = svg.cloneNode(true);
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    if (clone.querySelector("[*|href]")) clone.setAttribute("xmlns:xlink", "http://www.w3.org/1999/xlink");
    const r = svg.getBoundingClientRect();
    if (!clone.getAttribute("width") && r.width) clone.setAttribute("width", r1(r.width));
    if (!clone.getAttribute("height") && r.height) clone.setAttribute("height", r1(r.height));
    const color = Color.parse(getComputedStyle(svg).color);
    if (color) clone.style.color = Color.css(color);
    // Inline <use href="#id"> targets that live elsewhere in the page (icon sprites)
    const defs = doc.createElementNS("http://www.w3.org/2000/svg", "defs");
    const added = new Set();
    clone.querySelectorAll("use").forEach((u) => {
      const href = u.getAttribute("href") || u.getAttributeNS("http://www.w3.org/1999/xlink", "href") || "";
      if (!href.startsWith("#")) return;
      const id = href.slice(1);
      if (added.has(id) || clone.querySelector("#" + cssEscape(id))) return;
      const ref = doc.getElementById(id);
      if (ref) {
        defs.appendChild(ref.cloneNode(true));
        added.add(id);
      }
    });
    if (defs.childNodes.length) clone.insertBefore(defs, clone.firstChild);
    return new XMLSerializer().serializeToString(clone);
  }

  function collectAssets(el) {
    const out = [];
    const seen = new Set();
    const push = (a) => {
      if (seen.has(a.key) || out.length >= 24) return;
      seen.add(a.key);
      out.push(a);
    };
    const svgs = [];
    const own = outermostSvg(el);
    if (own) svgs.push(own);
    el.querySelectorAll("svg").forEach((s) => {
      if (!s.ownerSVGElement) svgs.push(s);
    });
    svgs.forEach((svg, i) => push({ kind: "svg", key: svg, node: svg, label: svg.getAttribute("aria-label") || (svg.id ? "#" + svg.id : `svg ${i + 1}`) }));
    const imgs = el instanceof HTMLImageElement ? [el] : [];
    el.querySelectorAll("img").forEach((im) => imgs.push(im));
    imgs.forEach((im) => {
      const src = im.currentSrc || im.src;
      if (src) push({ kind: "img", key: src, url: src, label: `${im.naturalWidth || "?"}×${im.naturalHeight || "?"} ${im.alt ? "· " + im.alt : ""}`.trim() });
    });
    if (el instanceof HTMLVideoElement && el.poster) push({ kind: "img", key: el.poster, url: el.poster, label: "video poster" });
    const nodes = [el, ...Array.from(el.querySelectorAll("*")).slice(0, 300)];
    for (const n of nodes) {
      const bg = getComputedStyle(n).backgroundImage;
      if (!bg || bg === "none") continue;
      const re = /url\(["']?([^"')]+)["']?\)/g;
      let m;
      while ((m = re.exec(bg))) push({ kind: "img", key: m[1], url: m[1], label: "background-image" });
    }
    return out;
  }

  function fileNameFor(a, i) {
    if (a.kind === "svg") return `stylesnap-icon-${i + 1}.svg`;
    try {
      if (a.url.startsWith("data:")) {
        const ext = (/^data:image\/([a-z0-9+]+)/i.exec(a.url) || [, "png"])[1].replace("svg+xml", "svg").replace("jpeg", "jpg");
        return `stylesnap-asset-${i + 1}.${ext}`;
      }
      const name = new URL(a.url, location.href).pathname.split("/").pop();
      return name && /\.[a-z0-9]{2,5}$/i.test(name) ? decodeURIComponent(name) : `stylesnap-asset-${i + 1}.png`;
    } catch (e) {
      return `stylesnap-asset-${i + 1}.png`;
    }
  }

  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = doc.createElement("a");
    a.href = url;
    a.download = name;
    a.rel = "noopener";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async function downloadAsset(a, i) {
    const ok = await send({ type: "PRO_GATE", feature: "assets" });
    if (!ok || !ok.allowed) return toast("Asset grabber is a Pro feature", "warn");
    const name = fileNameFor(a, i);
    if (a.kind === "svg") {
      downloadBlob(new Blob([serializeSvg(a.node)], { type: "image/svg+xml" }), name);
      return toast("SVG downloaded", "ok");
    }
    try {
      const abs = new URL(a.url, location.href).href;
      const res = await fetch(abs, { mode: "cors", credentials: "omit" });
      if (!res.ok) throw new Error("http");
      downloadBlob(await res.blob(), name);
      toast("Image downloaded", "ok");
    } catch (e) {
      send({ type: "OPEN_URL", url: new URL(a.url, location.href).href });
      toast("Cross-origin image opened in a new tab to save", "warn");
    }
  }

  async function copyAsset(a) {
    const ok = await send({ type: "PRO_GATE", feature: "assets" });
    if (!ok || !ok.allowed) return toast("Asset grabber is a Pro feature", "warn");
    const text = a.kind === "svg" ? serializeSvg(a.node) : new URL(a.url, location.href).href;
    if (await writeClipboard(text)) toast(a.kind === "svg" ? "SVG markup copied" : "Image URL copied", "ok");
  }

  function renderAssets() {
    R.assets.textContent = "";
    if (!state.pro) {
      const p = doc.createElement("div");
      p.className = "lockpanel";
      const b = doc.createElement("b");
      b.textContent = "SVG & asset grabber";
      const t = doc.createElement("p");
      t.textContent = "Download any icon as clean SVG (sprites inlined), and grab images and background images from the locked element.";
      const btn = doc.createElement("button");
      btn.className = "mini";
      btn.textContent = `Unlock Pro · ${priceLabel()} lifetime`;
      btn.addEventListener("click", openPricing);
      p.append(b, t, btn);
      R.assets.appendChild(p);
      return;
    }
    const D = state.data;
    if (!D) {
      R.assets.textContent = "Lock an element to list its icons and images.";
      return;
    }
    const list = collectAssets(D.el);
    if (!list.length) {
      const e = doc.createElement("div");
      e.className = "notes";
      e.textContent = "No SVGs or images inside this element. Press ↑ to try its parent.";
      R.assets.appendChild(e);
      return;
    }
    list.forEach((a, i) => {
      const row = doc.createElement("div");
      row.className = "asset";
      const th = doc.createElement("div");
      th.className = "thumb";
      if (a.kind === "svg") {
        const c = a.node.cloneNode(true);
        c.removeAttribute("id");
        c.setAttribute("width", "30");
        c.setAttribute("height", "30");
        c.style.color = Color.css(Color.parse(getComputedStyle(a.node).color) || { r: 255, g: 255, b: 255, a: 1 });
        th.appendChild(c);
      } else {
        const im = doc.createElement("img");
        im.src = a.url;
        im.alt = "";
        im.referrerPolicy = "no-referrer";
        th.appendChild(im);
      }
      const meta = doc.createElement("div");
      meta.className = "a-meta";
      const v = doc.createElement("div");
      v.className = "v";
      v.textContent = a.kind === "svg" ? "SVG · " + a.label : a.label;
      const k = doc.createElement("div");
      k.className = "k";
      k.textContent = fileNameFor(a, i);
      meta.append(v, k);
      const cp = doc.createElement("button");
      cp.className = "mini";
      cp.textContent = a.kind === "svg" ? "Copy" : "URL";
      cp.addEventListener("click", () => copyAsset(a));
      const dl = doc.createElement("button");
      dl.className = "mini";
      dl.textContent = "Save";
      dl.addEventListener("click", () => downloadAsset(a, i));
      row.append(th, meta, cp, dl);
      R.assets.appendChild(row);
    });
  }

  // -------------------------------------------------------------------------------------------
  // Event handling
  // -------------------------------------------------------------------------------------------
  function onPointerMove(e) {
    lastPointer = { x: e.clientX, y: e.clientY };
    if (isOurs(e) || inCard(e)) return; // keep showing the last element while the cursor is over the HUD
    const t = deepTarget(e);
    if (t && t !== state.hover) {
      state.hover = t;
      requestFrame();
    } else if (state.alt || state.measure) requestFrame();
  }

  const BLOCKED = ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "dblclick", "auxclick", "touchstart"];
  // When the page has a modal <dialog> open, everything outside it (including our top-layer
  // card) is inert and clicks land on the dialog instead. Route clicks inside the card manually.
  function inCard(e) {
    if (e.clientX == null) return false;
    const r = R.card.getBoundingClientRect();
    return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  }
  function routeInertClick(e) {
    const hits = Array.from(R.card.querySelectorAll("button, .sw, .tw-lock")).filter((n) => {
      const r = n.getBoundingClientRect();
      return r.width && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    });
    const target = hits[hits.length - 1];
    if (target) target.click();
  }

  function onPointerBlock(e) {
    if (isOurs(e)) return;
    if (e.type === "auxclick" || (e.button != null && e.button !== 0 && e.type !== "touchstart")) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (inCard(e)) {
      if (e.type === "click") routeInertClick(e);
      return;
    }
    if (e.type === "click") {
      const t = deepTarget(e);
      if (!t) return;
      if (state.locked === t) {
        lock(null);
        state.hover = t;
      } else lock(t);
    }
  }

  function onKeyDown(e) {
    if (e.key === "Alt") {
      if (!state.alt) {
        state.alt = true;
        if (state.locked && !state.pro && !state.rulerHintShown) {
          state.rulerHintShown = true;
          toast(`${ALT_LABEL} distance rulers are a Pro feature`, "warn");
        }
        requestFrame();
      }
      if (state.locked) e.preventDefault();
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopImmediatePropagation();
      destroy();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const path = e.composedPath();
    const target = path[0];
    if (isEditable(target) && !path.includes(host)) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    let handled = true;
    switch (k) {
      case " ":
        if (state.locked) {
          const was = state.locked;
          lock(null);
          state.hover = was;
        } else if (state.hover) lock(state.hover);
        break;
      case "c":
        copyCss();
        break;
      case "t":
        copyTailwind();
        break;
      case "m":
        toggleMeasure();
        break;
      case "ArrowUp": {
        const base = state.locked || state.hover;
        const p = base && (base.parentElement || (base.getRootNode() instanceof ShadowRoot ? base.getRootNode().host : null));
        if (p && p !== doc.documentElement) lock(p);
        break;
      }
      case "ArrowDown": {
        const base = state.locked || state.hover;
        const c = base && base.firstElementChild;
        if (c) lock(c);
        break;
      }
      case "ArrowLeft": {
        const base = state.locked;
        if (base && base.previousElementSibling) lock(base.previousElementSibling);
        break;
      }
      case "ArrowRight": {
        const base = state.locked;
        if (base && base.nextElementSibling) lock(base.nextElementSibling);
        break;
      }
      default:
        handled = false;
    }
    if (handled) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }

  function toggleMeasure(force) {
    state.measure = typeof force === "boolean" ? force : !state.measure;
    R.measureBtn.classList.toggle("on", state.measure);
    R.measureBtn.setAttribute("aria-pressed", String(state.measure));
    if (state.measure) {
      if (!state.pro) toast("Distance rulers are a Pro feature", "warn");
      else if (!state.locked) toast("Measure on · lock an element, then hover another", "ok");
      else toast("Measure on · hover another element", "ok");
    } else toast("Measure off");
    requestFrame();
  }

  function onKeyUp(e) {
    if (e.key === "Alt") {
      state.alt = false;
      e.preventDefault();
      requestFrame();
    }
  }

  function onBlur() {
    state.alt = false;
    requestFrame();
  }

  function onStorage(changes, area) {
    if (area === "local" && (changes.ssp_ent || changes.ssp_prefs)) refreshState();
  }

  function onTopLayerChange(e) {
    if (e && e.target === host) return;
    // A page dialog/popover/fullscreen element was shown above us: re-raise the HUD.
    if (supportsPopover) setTimeout(mountHost, 0);
  }

  // Drag the card by its header
  let drag = null;
  R.hd.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.target.closest("button")) return;
    const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(R.card.style.transform) || [0, 16, 16];
    drag = { dx: e.clientX - parseFloat(m[1]), dy: e.clientY - parseFloat(m[2]), id: e.pointerId };
    R.hd.setPointerCapture(e.pointerId);
    R.card.classList.add("dragging");
  });
  R.hd.addEventListener("pointermove", (e) => {
    if (!drag) return;
    state.cardPos = { x: e.clientX - drag.dx, y: e.clientY - drag.dy };
    requestFrame();
  });
  const endDrag = () => {
    if (!drag) return;
    try {
      R.hd.releasePointerCapture(drag.id);
    } catch (e) {}
    drag = null;
    R.card.classList.remove("dragging");
  };
  R.hd.addEventListener("pointerup", endDrag);
  R.hd.addEventListener("pointercancel", endDrag);
  R.hd.addEventListener("dblclick", () => {
    state.cardPos = null;
    requestFrame();
  });

  R.closeBtn.addEventListener("click", () => destroy());
  R.minBtn.addEventListener("click", () => {
    state.minimized = !state.minimized;
    R.card.classList.toggle("min", state.minimized);
    R.minBtn.textContent = state.minimized ? "+" : "–";
    requestFrame();
  });
  R.copyCss.addEventListener("click", copyCss);
  R.copyTw.addEventListener("click", copyTailwind);
  R.measureBtn.addEventListener("click", () => toggleMeasure());
  R.cta.addEventListener("click", openPricing);
  R.elTag.addEventListener("click", copySelector);
  R.swText.addEventListener("click", () => copyColor("fg"));
  R.swBg.addEventListener("click", () => copyColor("bg"));
  tabs.forEach((t) =>
    t.addEventListener("click", () => {
      state.tab = t.dataset.tab;
      renderPanel();
      requestFrame();
    })
  );
  R.ver.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => setVersion(b.dataset.v)));

  const listeners = [
    [win, "pointermove", onPointerMove, { capture: true, passive: true }],
    [win, "keydown", onKeyDown, { capture: true }],
    [win, "keyup", onKeyUp, { capture: true }],
    [win, "blur", onBlur, false],
    [win, "scroll", requestFrame, { capture: true, passive: true }],
    [win, "resize", requestFrame, { passive: true }],
    [doc, "fullscreenchange", onTopLayerChange, false],
    [doc, "toggle", onTopLayerChange, { capture: true }]
  ];
  BLOCKED.forEach((type) => listeners.push([win, type, onPointerBlock, { capture: true, passive: false }]));

  function destroy() {
    if (state.destroyed) return;
    state.destroyed = true;
    listeners.forEach(([t, type, fn, opt]) => t.removeEventListener(type, fn, opt));
    try {
      chrome.storage.onChanged.removeListener(onStorage);
    } catch (e) {}
    try {
      if (supportsPopover && host.matches(":popover-open")) host.hidePopover();
    } catch (e) {}
    host.remove();
    state.fonts.forEach((f) => {
      try {
        doc.fonts.delete(f);
      } catch (e) {}
    });
    delete globalThis.__sspHud;
  }

  // -------------------------------------------------------------------------------------------
  // Boot
  // -------------------------------------------------------------------------------------------
  globalThis.__sspHud = { destroy };
  mountHost();
  listeners.forEach(([t, type, fn, opt]) => t.addEventListener(type, fn, opt));
  try {
    chrome.storage.onChanged.addListener(onStorage);
  } catch (e) {}
  renderChrome();
  requestFrame();
  refreshState().then(() => {
    toast(state.pro ? "StyleSnap Pro ready · click to lock" : "Hover to inspect · click or Space to lock", "ok");
  });
  loadFonts();
})();
