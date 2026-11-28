// Run: node tests/unit/tailwind.test.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import assertBase from "node:assert/strict";
const assert = Object.assign((...a) => assertBase(...a), assertBase, { deepEqual: (a, b, m) => assertBase.deepEqual(JSON.parse(JSON.stringify(a)), b, m) });

const here = fileURLToPath(new URL("../../extension/", import.meta.url));
const ctx = vm.createContext({ console });
for (const f of ["lib/color.js", "lib/cssgen.js", "lib/tailwind.js"]) vm.runInContext(readFileSync(here + f, "utf8"), ctx);
const TW = ctx.StyleSnapTailwind;
const CSS = ctx.StyleSnapCSS;

const BASE = {
  display: "block", position: "static", top: "auto", right: "auto", bottom: "auto", left: "auto", zIndex: "auto",
  flexDirection: "row", flexWrap: "nowrap", justifyContent: "normal", alignItems: "normal", alignSelf: "auto",
  rowGap: "normal", columnGap: "normal", gridTemplateColumns: "none", gridTemplateRows: "none",
  flexGrow: "0", flexShrink: "1", flexBasis: "auto", width: "100px", height: "40px", minWidth: "auto", minHeight: "auto",
  maxWidth: "none", maxHeight: "none", marginTop: "0px", marginRight: "0px", marginBottom: "0px", marginLeft: "0px",
  paddingTop: "0px", paddingRight: "0px", paddingBottom: "0px", paddingLeft: "0px",
  borderTopWidth: "0px", borderRightWidth: "0px", borderBottomWidth: "0px", borderLeftWidth: "0px",
  borderTopStyle: "none", borderRightStyle: "none", borderBottomStyle: "none", borderLeftStyle: "none",
  borderTopColor: "rgb(0, 0, 0)", borderRightColor: "rgb(0, 0, 0)", borderBottomColor: "rgb(0, 0, 0)", borderLeftColor: "rgb(0, 0, 0)",
  borderTopLeftRadius: "0px", borderTopRightRadius: "0px", borderBottomRightRadius: "0px", borderBottomLeftRadius: "0px",
  outlineStyle: "none", outlineWidth: "0px", outlineColor: "rgb(0,0,0)", boxShadow: "none",
  backgroundColor: "rgba(0, 0, 0, 0)", backgroundImage: "none", backgroundSize: "auto", backgroundPosition: "0% 0%", backgroundRepeat: "repeat", backgroundClip: "border-box",
  color: "rgb(15, 23, 42)", fontFamily: "Inter, sans-serif", fontSize: "16px", fontWeight: "400", fontStyle: "normal", lineHeight: "24px", letterSpacing: "normal",
  textAlign: "start", textTransform: "none", textDecorationLine: "none", whiteSpace: "normal", textOverflow: "clip",
  overflowX: "visible", overflowY: "visible", opacity: "1", transform: "none", transitionProperty: "all", transitionDuration: "0s", transitionTimingFunction: "ease",
  cursor: "auto", backdropFilter: "none", filter: "none", aspectRatio: "auto", objectFit: "fill", fill: "rgb(0, 0, 0)", stroke: "none", mixBlendMode: "normal"
};
const snap = (style, extra = {}) => ({ tag: "div", isSvg: false, isReplaced: false, isInlineTag: false, rect: { w: 184, h: 44 }, parentDisplay: "block", parentInnerWidth: 800, bodyFont: "Inter, sans-serif", hasText: true, style: { ...BASE, ...style }, ...extra });

let pass = 0;
function t(name, fn) { fn(); pass++; console.log("  ✓", name); }

t("button: flex + standard spacing + palette colors + radius", () => {
  const r = TW.toTailwind(snap({ display: "inline-flex", alignItems: "center", justifyContent: "center", rowGap: "8px", columnGap: "8px",
    paddingTop: "12px", paddingBottom: "12px", paddingLeft: "24px", paddingRight: "24px", borderTopLeftRadius: "12px", borderTopRightRadius: "12px", borderBottomLeftRadius: "12px", borderBottomRightRadius: "12px",
    backgroundColor: "rgb(124, 58, 237)", color: "rgb(255, 255, 255)", fontSize: "14px", lineHeight: "20px", fontWeight: "600", cursor: "pointer" }));
  assert.equal(r.classes.join(" "), "inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-violet-600 text-sm font-semibold text-white cursor-pointer");
});
t("free tier limit never returns more than 3 classes but counts total", () => {
  const r = TW.toTailwind(snap({ display: "flex", alignItems: "center", rowGap: "12px", columnGap: "12px", paddingTop: "16px", paddingBottom: "16px", paddingLeft: "16px", paddingRight: "16px" }), { limit: 3 });
  assert.equal(r.classes.length, 3);
  assert.equal(r.classes.join(" "), "flex items-center gap-3");
  assert.ok(r.total > 3);
});
t("off-scale values fall back to clean arbitrary values", () => {
  const r = TW.toTailwind(snap({ paddingTop: "13px", paddingBottom: "13px", paddingLeft: "13px", paddingRight: "13px", backgroundColor: "rgb(26, 26, 46)", fontSize: "13px", lineHeight: "19px" }));
  assert.ok(r.classes.includes("p-[13px]"), r.classes.join(" "));
  assert.ok(r.classes.includes("bg-[#1a1a2e]"));
  assert.ok(r.classes.includes("text-[13px]"));
  assert.ok(r.classes.includes("leading-[19px]"));
});
t("v4 spacing accepts any half-step, v3 does not", () => {
  assert.equal(TW.spacingToken(52, "v4"), "13");
  assert.equal(TW.spacingToken(52, "v3"), "[52px]");
  assert.equal(TW.spacingToken(208, "v3"), "52");
  assert.equal(TW.spacingToken(1, "v3"), "px");
});
t("alpha colors use slash opacity", () => {
  const r = TW.toTailwind(snap({ backgroundColor: "rgba(6, 182, 212, 0.15)", color: "rgb(103, 232, 249)" }));
  assert.ok(r.classes.includes("bg-cyan-500/15"), r.classes.join(" "));
  assert.ok(r.classes.includes("text-cyan-300"));
});
t("shadow presets map per version", () => {
  const sh = "rgba(0, 0, 0, 0.1) 0px 10px 15px -3px, rgba(0, 0, 0, 0.1) 0px 4px 6px -4px";
  assert.deepEqual(TW.shadowClasses(sh, "v3"), ["shadow-lg"]);
  assert.deepEqual(TW.shadowClasses("rgba(0, 0, 0, 0.1) 0px 1px 3px 0px, rgba(0, 0, 0, 0.1) 0px 1px 2px -1px", "v4"), ["shadow-sm"]);
  assert.deepEqual(TW.shadowClasses("rgba(0, 0, 0, 0.1) 0px 1px 3px 0px, rgba(0, 0, 0, 0.1) 0px 1px 2px -1px", "v3"), ["shadow"]);
  const colored = TW.shadowClasses("rgba(124, 58, 237, 0.3) 0px 10px 15px -3px, rgba(124, 58, 237, 0.3) 0px 4px 6px -4px", "v3");
  assert.deepEqual(colored, ["shadow-lg", "shadow-violet-600/30"]);
  assert.match(TW.shadowClasses("rgba(0, 0, 0, 0.5) 0px 4px 12px 0px", "v3")[0], /^shadow-\[0px_4px_12px_0px_rgba\(0,0,0,0\.5\)\]$/);
});
t("gradients", () => {
  assert.deepEqual(TW.gradientClasses("linear-gradient(90deg, rgb(124, 58, 237), rgb(236, 72, 153))", "v3"), ["bg-gradient-to-r", "from-violet-600", "to-pink-500"]);
  assert.deepEqual(TW.gradientClasses("linear-gradient(to right, rgb(124, 58, 237), rgb(236, 72, 153))", "v4"), ["bg-linear-to-r", "from-violet-600", "to-pink-500"]);
  assert.deepEqual(TW.gradientClasses("linear-gradient(rgb(124, 58, 237), rgb(6, 182, 212), rgb(236, 72, 153))", "v3"), ["bg-gradient-to-b", "from-violet-600", "via-cyan-500", "to-pink-500"]);
});
t("radius v3 vs v4 names, pill detection", () => {
  const four = { borderTopLeftRadius: "4px", borderTopRightRadius: "4px", borderBottomLeftRadius: "4px", borderBottomRightRadius: "4px" };
  assert.ok(TW.toTailwind(snap(four)).classes.includes("rounded"));
  assert.ok(TW.toTailwind(snap(four), { version: "v4" }).classes.includes("rounded-sm"));
  const pill = { borderTopLeftRadius: "22px", borderTopRightRadius: "22px", borderBottomLeftRadius: "22px", borderBottomRightRadius: "22px" };
  assert.ok(TW.toTailwind(snap(pill)).classes.includes("rounded-full"));
});
t("margin auto centering + per-side compression", () => {
  const r = TW.toTailwind(snap({ marginLeft: "308px", marginRight: "308px", marginTop: "32px", maxWidth: "1024px" }));
  assert.ok(r.classes.includes("mx-auto"), r.classes.join(" "));
  assert.ok(r.classes.includes("mt-8"));
  assert.ok(r.classes.includes("max-w-5xl"));
});
t("borders, truncate, tracking, grid", () => {
  const r = TW.toTailwind(snap({ display: "grid", gridTemplateColumns: "200px 200px 200px", rowGap: "24px", columnGap: "24px",
    borderTopWidth: "1px", borderRightWidth: "1px", borderBottomWidth: "1px", borderLeftWidth: "1px", borderTopStyle: "solid", borderRightStyle: "solid", borderBottomStyle: "solid", borderLeftStyle: "solid",
    borderTopColor: "rgb(226, 232, 240)", borderRightColor: "rgb(226, 232, 240)", borderBottomColor: "rgb(226, 232, 240)", borderLeftColor: "rgb(226, 232, 240)",
    overflowX: "hidden", overflowY: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", letterSpacing: "0.4px", fontSize: "16px" }));
  const s = r.classes.join(" ");
  for (const c of ["grid", "grid-cols-3", "gap-6", "border", "border-slate-200", "truncate", "tracking-wide"]) assert.ok(r.classes.includes(c), c + " missing in: " + s);
  assert.ok(!r.classes.includes("overflow-hidden"));
});
t("font family: same as body omitted, custom quoted", () => {
  assert.ok(!TW.toTailwind(snap({})).classes.some((c) => c.startsWith("font-[")));
  assert.ok(TW.toTailwind(snap({ fontFamily: '"Space Grotesk", sans-serif' })).classes.includes("font-['Space_Grotesk']"));
});
t("modern color syntaxes parse (oklch / color(srgb))", () => {
  const C = ctx.StyleSnapColor;
  assert.equal(C.hex(C.parse("color(srgb 1 0 0)")), "#FF0000");
  const v = C.parse("oklch(0.541 0.281 293.009)"); // tailwind v4 violet-600
  assert.equal(C.nearestTailwind(v).name, "violet-600");
});
t("clean CSS output", () => {
  const css = CSS.toCleanCss(snap({ display: "flex", alignItems: "center", rowGap: "12px", columnGap: "12px", paddingTop: "12px", paddingBottom: "12px", paddingLeft: "24px", paddingRight: "24px", backgroundColor: "rgb(124, 58, 237)" }));
  assert.match(css, /display: flex;/);
  assert.match(css, /gap: 12px;/);
  assert.match(css, /padding: 12px 24px;/);
  assert.match(css, /background-color: #7C3AED;/);
  assert.match(css, /font-family: 'Inter', sans-serif;/);
});
t("v4 OKLCH palette colors resolve to names (bg-violet-600 on a v4 site)", () => {
  const r = TW.toTailwind(snap({ backgroundColor: "oklch(0.541 0.281 293.009)", color: "rgb(127, 34, 254)" }), { version: "v4" });
  assert.ok(r.classes.includes("bg-violet-600"), r.classes.join(" "));
  assert.ok(r.classes.includes("text-violet-600"), r.classes.join(" "));
});
t("Tailwind ring/shadow composition: transparent zero layers are ignored", () => {
  assert.deepEqual(TW.shadowClasses("rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0.1) 0px 10px 15px -3px, rgba(0, 0, 0, 0.1) 0px 4px 6px -4px", "v3"), ["shadow-lg"]);
});
t("newer Chrome flow-start/flow-end alignment values", () => {
  const r = TW.toTailwind(snap({ display: "flex", justifyContent: "flow-end", alignItems: "flow-start" }));
  assert.ok(r.classes.includes("justify-end") && r.classes.includes("items-start"), r.classes.join(" "));
});
t("inherited typography is left to the parent (idiomatic Tailwind)", () => {
  const parentStyle = { ...BASE, fontSize: "14px", lineHeight: "20px", color: "rgb(148, 163, 184)" };
  const r = TW.toTailwind(snap({ fontSize: "14px", lineHeight: "20px", color: "rgb(148, 163, 184)" }, { parentTag: "div", parentStyle }));
  assert.ok(!r.classes.includes("text-sm") && !r.classes.includes("text-slate-400"), r.classes.join(" "));
});
console.log(`\n${pass} tests passed`);
