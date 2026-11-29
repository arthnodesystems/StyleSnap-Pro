// StyleSnap Pro — computed CSS → Tailwind v3 / v4 standard-scale converter (classic script).
//
// Strategy: prefer an exact standard utility (p-4, rounded-xl, text-sm, shadow-lg, violet-600),
// fall back to a clean arbitrary value (p-[13px], bg-[#1a1a2e]) only when no standard one exists.
// Output order: layout → flex/grid → sizing → spacing → borders → background → typography → effects.
//
// toTailwind(snapshot, { version: "v3" | "v4", limit }) → { classes: string[], total, notes: string[] }
// With `limit` set (free tier), classes past the limit are counted but never assembled or returned.
(function (root) {
  "use strict";
  if (root.StyleSnapTailwind) return;
  const Color = root.StyleSnapColor;

  const V3_SPACING = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 20, 24, 28, 32, 36, 40, 44, 48, 52, 56, 60, 64, 72, 80, 96];
  const V3_SPACING_SET = new Set(V3_SPACING);
  const FONT_SIZES = [[12, "xs", 16], [14, "sm", 20], [16, "base", 24], [18, "lg", 28], [20, "xl", 28], [24, "2xl", 32], [30, "3xl", 36], [36, "4xl", 40], [48, "5xl", 48], [60, "6xl", 60], [72, "7xl", 72], [96, "8xl", 96], [128, "9xl", 128]];
  const WEIGHTS = { 100: "thin", 200: "extralight", 300: "light", 400: "normal", 500: "medium", 600: "semibold", 700: "bold", 800: "extrabold", 900: "black" };
  const LEADING_RATIOS = [[1, "none"], [1.25, "tight"], [1.375, "snug"], [1.5, "normal"], [1.625, "relaxed"], [2, "loose"]];
  const TRACKING = [[-0.05, "tighter"], [-0.025, "tight"], [0.025, "wide"], [0.05, "wider"], [0.1, "widest"]];
  const RADIUS = {
    v3: [[2, "sm"], [4, ""], [6, "md"], [8, "lg"], [12, "xl"], [16, "2xl"], [24, "3xl"]],
    v4: [[2, "xs"], [4, "sm"], [6, "md"], [8, "lg"], [12, "xl"], [16, "2xl"], [24, "3xl"], [32, "4xl"]]
  };
  const BLUR = {
    v3: [[4, "sm"], [8, ""], [12, "md"], [16, "lg"], [24, "xl"], [40, "2xl"], [64, "3xl"]],
    v4: [[4, "xs"], [8, "sm"], [12, "md"], [16, "lg"], [24, "xl"], [40, "2xl"], [64, "3xl"]]
  };
  const MAX_W = [[320, "xs"], [384, "sm"], [448, "md"], [512, "lg"], [576, "xl"], [672, "2xl"], [768, "3xl"], [896, "4xl"], [1024, "5xl"], [1152, "6xl"], [1280, "7xl"], [1536, "screen-2xl"]];
  const DURATIONS = [75, 100, 150, 200, 300, 500, 700, 1000];
  // Box-shadow presets: geometry [x, y, blur, spread] + black alpha per layer.
  const SHADOWS = [
    { v3: "shadow-sm", v4: "shadow-xs", layers: [[0, 1, 2, 0, 0.05]] },
    { v3: "shadow", v4: "shadow-sm", layers: [[0, 1, 3, 0, 0.1], [0, 1, 2, -1, 0.1]] },
    { v3: "shadow-md", v4: "shadow-md", layers: [[0, 4, 6, -1, 0.1], [0, 2, 4, -2, 0.1]] },
    { v3: "shadow-lg", v4: "shadow-lg", layers: [[0, 10, 15, -3, 0.1], [0, 4, 6, -4, 0.1]] },
    { v3: "shadow-xl", v4: "shadow-xl", layers: [[0, 20, 25, -5, 0.1], [0, 8, 10, -6, 0.1]] },
    { v3: "shadow-2xl", v4: "shadow-2xl", layers: [[0, 25, 50, -12, 0.25]] },
    { v3: "shadow-inner", v4: "inset-shadow-sm", inset: true, layers: [[0, 2, 4, 0, 0.05]] }
  ];
  const GRADIENT_DIRS = { 0: "t", 45: "tr", 90: "r", 135: "br", 180: "b", 225: "bl", 270: "l", 315: "tl" };
  const KEYWORD_DIRS = { "to top": 0, "to right": 90, "to bottom": 180, "to left": 270, "to top right": 45, "to right top": 45, "to bottom right": 135, "to right bottom": 135, "to bottom left": 225, "to left bottom": 225, "to top left": 315, "to left top": 315 };

  const near = (a, b, eps = 0.5) => Math.abs(a - b) <= eps;
  const px = (v) => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : 0;
  };
  const trim = (n) => String(Math.round(n * 100) / 100);

  function arb(v) {
    return "[" + String(v).trim().replace(/\s+/g, "_") + "]";
  }

  // 16px → "4", 13px → "[13px]" (v3) ; v4 accepts any multiple of 0.5 on the spacing scale.
  function spacingToken(value, version) {
    const n = Math.abs(value);
    if (n === 0) return "0";
    if (near(n, 1, 0.05)) return "px";
    const units = n / 4;
    const r2 = Math.round(units * 2) / 2;
    if (Math.abs(units - r2) < 0.02) {
      if (version === "v4" ? r2 <= 400 : V3_SPACING_SET.has(r2)) return trim(r2);
    }
    return arb(trim(n) + "px");
  }

  function spacingClass(prefix, value, version) {
    if (value === 0) return null;
    const neg = value < 0;
    const tok = spacingToken(value, version);
    if (neg && tok.startsWith("[")) return `${prefix}-[-${trim(Math.abs(value))}px]`;
    return (neg ? "-" : "") + prefix + "-" + tok;
  }

  // Four-sided shorthand compression: p-4 | px-4 py-2 | pt-2 px-4 pb-3 ...
  function sides(prefix, [t, r, b, l], version, out) {
    if (t === r && r === b && b === l) return out(spacingClass(prefix, t, version));
    if (l === r) out(spacingClass(prefix + "x", l, version));
    else {
      out(spacingClass(prefix + "l", l, version));
      out(spacingClass(prefix + "r", r, version));
    }
    if (t === b) out(spacingClass(prefix + "y", t, version));
    else {
      out(spacingClass(prefix + "t", t, version));
      out(spacingClass(prefix + "b", b, version));
    }
  }

  function alphaSuffix(a) {
    if (a >= 0.999) return "";
    const pct = Math.round(a * 100);
    if (Math.abs(a * 100 - pct) < 0.6 && pct % 5 === 0) return "/" + pct;
    return "/[" + Number(a.toFixed(2)) + "]";
  }

  function colorToken(c) {
    if (!c) return null;
    if (c.a <= 0) return "transparent";
    const n = Color.nearestTailwind(c);
    const base = n && n.exact ? n.name : arb(Color.hex(c).toLowerCase());
    return base + alphaSuffix(c.a);
  }

  function colorClass(prefix, value) {
    const c = typeof value === "string" ? Color.parse(value) : value;
    if (!c) return null;
    const tok = colorToken(c);
    return tok ? prefix + "-" + tok : null;
  }

  function scaleName(value, table, eps = 0.5) {
    for (const [v, name] of table) if (near(value, v, eps)) return name;
    return null;
  }

  function withName(prefix, name) {
    return name === "" ? prefix : prefix + "-" + name;
  }

  // ---- box-shadow parsing ----------------------------------------------------------------------
  function splitTopLevel(value) {
    const out = [];
    let depth = 0;
    let cur = "";
    for (const ch of String(value)) {
      if (ch === "(") depth++;
      if (ch === ")") depth--;
      if (ch === "," && depth === 0) {
        out.push(cur.trim());
        cur = "";
      } else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }

  function parseShadow(value) {
    if (!value || value === "none") return [];
    return splitTopLevel(value).map((layer) => {
      const colorMatch = /(rgba?|color|oklch|oklab|lab|lch|hsla?)\([^)]*\)|#[0-9a-f]{3,8}\b/i.exec(layer);
      const color = colorMatch ? Color.parse(colorMatch[0]) : { r: 0, g: 0, b: 0, a: 1 };
      const rest = colorMatch ? layer.replace(colorMatch[0], " ") : layer;
      const nums = (rest.match(/-?[\d.]+px|\b0\b/g) || []).map(px);
      while (nums.length < 4) nums.push(0);
      return { inset: /\binset\b/.test(layer), x: nums[0], y: nums[1], blur: nums[2], spread: nums[3], color };
    });
  }

  function shadowClasses(value, version) {
    const layers = parseShadow(root.StyleSnapCSS ? root.StyleSnapCSS.cleanShadow(value) : value);
    if (!layers.length) return [];
    for (const preset of SHADOWS) {
      if (preset.layers.length !== layers.length) continue;
      if (layers.some((l) => !!l.inset !== !!preset.inset)) continue;
      const geo = preset.layers.every((p, i) => near(layers[i].x, p[0]) && near(layers[i].y, p[1]) && near(layers[i].blur, p[2]) && near(layers[i].spread, p[3]));
      if (!geo) continue;
      const name = preset[version];
      const isBlack = layers.every((l, i) => l.color && l.color.r < 3 && l.color.g < 3 && l.color.b < 3 && Math.abs(l.color.a - preset.layers[i][4]) < 0.015);
      if (isBlack) return [name];
      const c0 = layers[0].color;
      const sameColor = layers.every((l) => l.color && Color.hex(l.color) === Color.hex(c0));
      if (sameColor && c0) {
        const tok = colorToken(c0);
        return [name, (preset.inset && version === "v4" ? "inset-shadow-" : "shadow-") + tok];
      }
    }
    const arbitrary = layers
      .map((l) => `${l.inset ? "inset_" : ""}${trim(l.x)}px_${trim(l.y)}px_${trim(l.blur)}px_${trim(l.spread)}px_${Color.css(l.color).replace(/\s+/g, "")}`)
      .join(",");
    return [`shadow-[${arbitrary}]`];
  }

  // ---- gradients ---------------------------------------------------------------------------------
  function gradientClasses(value, version) {
    const m = /^linear-gradient\((.*)\)$/i.exec(String(value).trim());
    if (!m) return null;
    const parts = splitTopLevel(m[1]);
    let angle = 180;
    if (/^-?[\d.]+deg$/.test(parts[0])) angle = ((px(parts.shift()) % 360) + 360) % 360;
    else if (/^-?[\d.]+turn$/.test(parts[0])) angle = ((parseFloat(parts.shift()) * 360) % 360 + 360) % 360;
    else if (/^to /.test(parts[0])) {
      const key = parts.shift().replace(/\s+/g, " ");
      if (!(key in KEYWORD_DIRS)) return null;
      angle = KEYWORD_DIRS[key];
    }
    const stops = parts.map((p) => {
      const cm = /(rgba?|color|oklch|oklab|lab|lch|hsla?)\([^)]*\)|#[0-9a-f]{3,8}\b|transparent/i.exec(p);
      return cm ? Color.parse(cm[0]) : null;
    });
    if (stops.some((s) => !s) || stops.length < 2 || stops.length > 3) return null;
    const out = [];
    const dir = GRADIENT_DIRS[Math.round(angle)];
    if (dir) out.push((version === "v4" ? "bg-linear-to-" : "bg-gradient-to-") + dir);
    else if (version === "v4" && Number.isInteger(angle)) out.push("bg-linear-" + angle);
    else return null;
    out.push("from-" + colorToken(stops[0]));
    if (stops.length === 3) out.push("via-" + colorToken(stops[1]));
    out.push("to-" + colorToken(stops[stops.length - 1]));
    return out;
  }

  function radiusToken(v, version, minSide) {
    const raw = String(v || "0px").trim().split(/\s+/)[0];
    if (raw.endsWith("%")) return parseFloat(raw) >= 50 ? "full" : arb(raw);
    const n = px(raw);
    if (n === 0) return null;
    if (n >= 9999 || (minSide > 0 && n >= minSide / 2 - 0.5 && minSide < 2000)) return "full";
    const name = scaleName(n, RADIUS[version]);
    return name !== null ? name : arb(trim(n) + "px");
  }

  function fontFamilyClass(stack, bodyStack) {
    const first = String(stack || "").split(",")[0].replace(/["']/g, "").trim();
    const bodyFirst = String(bodyStack || "").split(",")[0].replace(/["']/g, "").trim();
    if (!first || first.toLowerCase() === bodyFirst.toLowerCase()) return null;
    if (/^(ui-sans-serif|system-ui|-apple-system|BlinkMacSystemFont|sans-serif|Segoe UI|Helvetica|Arial)$/i.test(first)) return "font-sans";
    if (/^(ui-serif|serif|Georgia|Times New Roman|Cambria)$/i.test(first)) return "font-serif";
    if (/^(ui-monospace|monospace|SFMono-Regular|Menlo|Monaco|Consolas|Courier New)$/i.test(first)) return "font-mono";
    return `font-['${first.replace(/\s+/g, "_").replace(/'/g, "")}']`;
  }

  // ---- main ---------------------------------------------------------------------------------------
  function toTailwind(snap, opts = {}) {
    const version = opts.version === "v4" ? "v4" : "v3";
    const limit = Number.isFinite(opts.limit) ? opts.limit : Infinity;
    const s = snap.style;
    const classes = [];
    const notes = [];
    let total = 0;
    const seen = new Set();
    const out = (c) => {
      if (!c || seen.has(c)) return;
      seen.add(c);
      total++;
      if (classes.length < limit) classes.push(c);
    };

    const flexLike = /flex/.test(s.display);
    const gridLike = /grid/.test(s.display);
    const align = (v) => String(v || "").replace(/^flow-start$/, "flex-start").replace(/^flow-end$/, "flex-end");
    const parentIsFlexOrGrid = /flex|grid/.test(snap.parentDisplay);
    const ps = snap.parentStyle || {};
    const parentIsRoot = !snap.parentTag || snap.parentTag === "body" || snap.parentTag === "html";
    // Idiomatic Tailwind: an inherited value equal to the parent's is set on the parent, not here.
    const inherited = (prop) => !parentIsRoot && ps[prop] !== undefined && ps[prop] === s[prop];

    // ---- layout
    const DISPLAY = { flex: "flex", "inline-flex": "inline-flex", grid: "grid", "inline-grid": "inline-grid", "inline-block": "inline-block", none: "hidden", contents: "contents", table: "table", "flow-root": "flow-root", "list-item": null };
    if (s.display in DISPLAY) out(DISPLAY[s.display]);
    else if (s.display === "block" && snap.isInlineTag && !parentIsFlexOrGrid) out("block"); // flex/grid items are blockified
    else if (s.display === "inline" && !snap.isInlineTag) out("inline");

    let insetZero = false;
    if (/^(relative|absolute|fixed|sticky)$/.test(s.position)) {
      out(s.position);
    }
    if (/^(absolute|fixed|sticky)$/.test(s.position)) {
      const zeros = ["top", "right", "bottom", "left"].filter((k) => s[k] !== "auto" && px(s[k]) === 0);
      if (zeros.length === 4) {
        out("inset-0");
        insetZero = true;
      }
      else if (s.position === "sticky" && s.top !== "auto") out(spacingClass("top", px(s.top), version) || "top-0");
      else zeros.forEach((k) => out(k + "-0"));
    }
    if (s.zIndex !== "auto") {
      const z = parseInt(s.zIndex, 10);
      out([0, 10, 20, 30, 40, 50].includes(Math.abs(z)) ? (z < 0 ? "-z-" : "z-") + Math.abs(z) : `z-[${z}]`);
    }

    // ---- flex & grid
    if (flexLike) {
      out({ column: "flex-col", "row-reverse": "flex-row-reverse", "column-reverse": "flex-col-reverse" }[s.flexDirection]);
      out({ wrap: "flex-wrap", "wrap-reverse": "flex-wrap-reverse" }[s.flexWrap]);
    }
    if (gridLike && s.gridTemplateColumns && s.gridTemplateColumns !== "none") {
      const tracks = s.gridTemplateColumns.split(/\s+(?![^(\[]*[)\]])/).filter((t) => !/^\[/.test(t));
      const allEqual = tracks.every((t) => near(px(t), px(tracks[0]), 1));
      if (allEqual && tracks.length <= 12) out("grid-cols-" + tracks.length);
      else if (version === "v4" && allEqual) out("grid-cols-" + tracks.length);
      else out(`grid-cols-[${tracks.map((t) => (/px$/.test(t) ? trim(px(t)) + "px" : t)).join("_")}]`);
    }
    if (flexLike || gridLike) {
      out({ "flex-start": "items-start", start: "items-start", "flex-end": "items-end", end: "items-end", center: "items-center", baseline: "items-baseline" }[align(s.alignItems)]);
      out({ "flex-end": "justify-end", end: "justify-end", center: "justify-center", "space-between": "justify-between", "space-around": "justify-around", "space-evenly": "justify-evenly", stretch: "justify-stretch" }[align(s.justifyContent)]);
      const rg = s.rowGap === "normal" ? 0 : px(s.rowGap);
      const cg = s.columnGap === "normal" ? 0 : px(s.columnGap);
      if (rg === cg) out(spacingClass("gap", rg, version));
      else {
        out(spacingClass("gap-x", cg, version));
        out(spacingClass("gap-y", rg, version));
      }
    }
    if (/flex/.test(snap.parentDisplay)) {
      const grow = s.flexGrow, shrink = s.flexShrink, basis = s.flexBasis;
      if (grow === "1" && shrink === "1" && (basis === "0%" || basis === "0px")) out("flex-1");
      else {
        if (grow === "1") out("grow");
        else if (grow !== "0") out(`grow-[${grow}]`);
        if (shrink === "0") out("shrink-0");
        if (basis !== "auto" && basis !== "0%" && px(basis) > 0) {
          out(basis.endsWith("%") ? (basis === "100%" ? "basis-full" : `basis-[${basis}]`) : "basis-" + spacingToken(px(basis), version));
        }
      }
    }
    out({ center: "self-center", "flex-start": "self-start", start: "self-start", "flex-end": "self-end", end: "self-end", stretch: "self-stretch", baseline: "self-baseline" }[align(s.alignSelf)]);

    // ---- sizing
    const w = Math.round(snap.rect.w * 100) / 100;
    const h = Math.round(snap.rect.h * 100) / 100;
    const ml = px(s.marginLeft), mr = px(s.marginRight);
    const explicitBox = snap.isReplaced || snap.isSvg || snap.isEmpty;
    // A block box narrower than its container must have an explicit width.
    const narrowBlock = /^(block|flex|grid|table|flow-root)$/.test(s.display) && !parentIsFlexOrGrid && snap.parentInnerWidth > 0 &&
      w + ml + mr < snap.parentInnerWidth - 1 && (s.maxWidth === "none" || px(s.maxWidth) > w + 1) && !/^(absolute|fixed)$/.test(s.position);
    if (explicitBox && w > 0 && h > 0 && !insetZero) {
      if (near(w, h, 0.5)) out("size-" + spacingToken(w, version));
      else {
        out("w-" + spacingToken(w, version));
        out("h-" + spacingToken(h, version));
      }
    } else if (narrowBlock && w > 0) {
      out("w-" + spacingToken(w, version));
    }
    if (s.maxWidth && s.maxWidth !== "none" && !(snap.isReplaced && s.maxWidth === "100%")) {
      if (s.maxWidth === "100%") out("max-w-full");
      else if (/^[\d.]+px$/.test(s.maxWidth)) {
        const name = scaleName(px(s.maxWidth), MAX_W, 1);
        out(name ? "max-w-" + name : `max-w-[${trim(px(s.maxWidth))}px]`);
      }
    }
    if (s.aspectRatio && s.aspectRatio !== "auto") {
      const ar = s.aspectRatio.replace(/\s/g, "").replace(/^auto/, "");
      out(ar === "1/1" || ar === "1" ? "aspect-square" : ar === "16/9" ? "aspect-video" : `aspect-[${ar}]`);
    }
    if (snap.isReplaced && s.objectFit && s.objectFit !== "fill") out("object-" + s.objectFit);

    // ---- spacing
    const m = [px(s.marginTop), px(s.marginRight), px(s.marginBottom), px(s.marginLeft)];
    let mxAuto = false;
    if (m[1] > 0 && near(m[1], m[3], 1) && snap.parentInnerWidth > 0 && near(m[1] + m[3] + snap.rect.w, snap.parentInnerWidth, 2) && !parentIsFlexOrGrid) {
      mxAuto = true;
      m[1] = m[3] = 0;
    }
    if (mxAuto) out("mx-auto");
    if (m.some((v) => v !== 0)) sides("m", m, version, out);
    const p = [px(s.paddingTop), px(s.paddingRight), px(s.paddingBottom), px(s.paddingLeft)];
    if (p.some((v) => v !== 0)) sides("p", p, version, out);

    // ---- borders
    const bw = [px(s.borderTopWidth), px(s.borderRightWidth), px(s.borderBottomWidth), px(s.borderLeftWidth)];
    if (bw.some((v) => v > 0)) {
      const bwTok = (n) => (near(n, 1, 0.01) ? "" : [0, 2, 4, 8].includes(Math.round(n)) && near(n, Math.round(n), 0.01) ? String(Math.round(n)) : arb(trim(n) + "px"));
      if (bw.every((v) => v === bw[0])) out(withName("border", bwTok(bw[0])));
      else {
        ["t", "r", "b", "l"].forEach((side, i) => {
          if (bw[i] > 0) out(withName("border-" + side, bwTok(bw[i])));
        });
      }
      const styles = [s.borderTopStyle, s.borderRightStyle, s.borderBottomStyle, s.borderLeftStyle].filter((st, i) => bw[i] > 0);
      if (styles[0] && styles[0] !== "solid") out("border-" + styles[0]);
      const colors = [s.borderTopColor, s.borderRightColor, s.borderBottomColor, s.borderLeftColor].filter((c, i) => bw[i] > 0).map((c) => Color.parse(c));
      if (colors.length && colors.every((c) => c && Color.hex(c) === Color.hex(colors[0]) && c.a === colors[0].a)) out(colorClass("border", colors[0]));
    }
    const minSide = Math.min(snap.rect.w, snap.rect.h);
    const rads = [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius].map((r) => radiusToken(r, version, minSide));
    const rc = (prefix, tok) => (tok === null ? null : tok === "" ? prefix : prefix + "-" + tok);
    if (rads.some((r) => r !== null)) {
      const [tl, tr, br, bl] = rads;
      if (tl === tr && tr === br && br === bl) out(rc("rounded", tl));
      else if (tl === tr && bl === br) {
        out(rc("rounded-t", tl));
        out(rc("rounded-b", bl));
      } else if (tl === bl && tr === br) {
        out(rc("rounded-l", tl));
        out(rc("rounded-r", tr));
      } else {
        out(rc("rounded-tl", tl));
        out(rc("rounded-tr", tr));
        out(rc("rounded-br", br));
        out(rc("rounded-bl", bl));
      }
    }
    if (s.outlineStyle && s.outlineStyle !== "none" && px(s.outlineWidth) > 0) {
      const ow = px(s.outlineWidth);
      out([1, 2, 4, 8].includes(ow) ? (ow === 1 ? "outline" : "outline-" + ow) : `outline-[${trim(ow)}px]`);
      out(colorClass("outline", s.outlineColor));
    }

    // ---- background
    const bg = Color.parse(s.backgroundColor);
    if (bg && bg.a > 0) out(colorClass("bg", bg));
    if (s.backgroundImage && s.backgroundImage !== "none") {
      const grad = gradientClasses(s.backgroundImage, version);
      if (grad) grad.forEach(out);
      else if (/^url\(/.test(s.backgroundImage) && s.backgroundImage.length <= 300 && !/,/.test(s.backgroundImage)) {
        out(`bg-[${s.backgroundImage.replace(/"/g, "'").replace(/\s+/g, "_")}]`);
      } else {
        notes.push("background-image is too complex for a utility class; see the CSS tab.");
      }
      if (/cover|contain/.test(s.backgroundSize)) out("bg-" + s.backgroundSize.match(/cover|contain/)[0]);
      if (s.backgroundPosition === "50% 50%") out("bg-center");
      if (s.backgroundRepeat === "no-repeat") out("bg-no-repeat");
      if (s.backgroundClip === "text") out("bg-clip-text");
    }

    // ---- typography
    if (snap.hasText || snap.isFormControl) {
      if (!inherited("fontFamily")) out(fontFamilyClass(s.fontFamily, snap.bodyFont));
      const fs = px(s.fontSize);
      const sizeEntry = FONT_SIZES.find(([v]) => near(fs, v, 0.25));
      if (!inherited("fontSize")) out(sizeEntry ? "text-" + sizeEntry[1] : `text-[${trim(fs)}px]`);
      const fw = parseInt(s.fontWeight, 10);
      if (!inherited("fontWeight")) {
        if (fw !== 400 && WEIGHTS[fw]) out("font-" + WEIGHTS[fw]);
        else if (fw !== 400 && fw) out(`font-[${fw}]`);
      }
      // text-* utilities also set line-height, so leading is only "inherited" when the size is too.
      if (s.lineHeight && s.lineHeight !== "normal" && !(inherited("lineHeight") && inherited("fontSize"))) {
        const lh = px(s.lineHeight);
        const isDefault = sizeEntry && near(lh, sizeEntry[2], 0.3);
        if (!isDefault) {
          const units = lh / 4;
          const ratio = fs ? lh / fs : 0;
          const ratioName = LEADING_RATIOS.find(([r]) => Math.abs(ratio - r) < 0.01);
          if (Number.isInteger(Math.round(units * 100) / 100) && (version === "v4" ? units > 0 : units >= 3 && units <= 10)) out("leading-" + units);
          else if (ratioName) out("leading-" + ratioName[1]);
          else out(`leading-[${trim(lh)}px]`);
        }
      }
      if (s.letterSpacing && s.letterSpacing !== "normal" && px(s.letterSpacing) !== 0 && fs && !inherited("letterSpacing")) {
        const em = px(s.letterSpacing) / fs;
        const t = TRACKING.find(([v]) => Math.abs(em - v) < 0.004);
        out(t ? "tracking-" + t[1] : `tracking-[${Number(em.toFixed(3))}em]`);
      }
      const fg = Color.parse(s.color);
      if (fg && !inherited("color")) out(colorClass("text", fg));
      const uaCentered = snap.tag === "button" || (snap.tag === "input" && /center/.test(s.textAlign) && snap.isFormControl);
      if (!inherited("textAlign") && !uaCentered) out({ center: "text-center", right: "text-right", justify: "text-justify", end: "text-end" }[s.textAlign]);
      if (!inherited("textTransform")) out({ uppercase: "uppercase", lowercase: "lowercase", capitalize: "capitalize" }[s.textTransform]);
      if ((s.fontStyle === "italic" || /^oblique/.test(s.fontStyle)) && !inherited("fontStyle")) out("italic");
      if (snap.tag !== "a" || s.textDecorationLine !== "underline") {
        out({ underline: "underline", "line-through": "line-through", overline: "overline" }[s.textDecorationLine]);
      }
      const truncate = s.overflowX === "hidden" && s.textOverflow === "ellipsis" && s.whiteSpace === "nowrap";
      if (truncate) out("truncate");
      else if (!inherited("whiteSpace")) {
        out({ nowrap: "whitespace-nowrap", pre: "whitespace-pre", "pre-wrap": "whitespace-pre-wrap", "pre-line": "whitespace-pre-line", "break-spaces": "whitespace-break-spaces" }[s.whiteSpace]);
        if (s.textOverflow === "ellipsis") out("text-ellipsis");
      }
    }

    // ---- effects
    const truncated = s.overflowX === "hidden" && s.textOverflow === "ellipsis" && s.whiteSpace === "nowrap";
    if (!truncated && !snap.isReplaced) {
      if (s.overflowX === s.overflowY && s.overflowX !== "visible") out("overflow-" + s.overflowX);
      else {
        if (s.overflowX !== "visible") out("overflow-x-" + s.overflowX);
        if (s.overflowY !== "visible") out("overflow-y-" + s.overflowY);
      }
    }
    shadowClasses(s.boxShadow, version).forEach(out);
    const op = parseFloat(s.opacity);
    if (op < 1) {
      const pct = Math.round(op * 100);
      out(Math.abs(op * 100 - pct) < 0.6 && pct % 5 === 0 ? "opacity-" + pct : `opacity-[${Number(op.toFixed(2))}]`);
    }
    const blurOf = (v) => {
      const mm = /blur\(([\d.]+)px\)/.exec(v || "");
      return mm ? parseFloat(mm[1]) : null;
    };
    const bb = blurOf(s.backdropFilter);
    if (bb) {
      const name = scaleName(bb, BLUR[version]);
      out(name !== null ? withName("backdrop-blur", name) : `backdrop-blur-[${trim(bb)}px]`);
    }
    const fb = blurOf(s.filter);
    if (fb) {
      const name = scaleName(fb, BLUR[version]);
      out(name !== null ? withName("blur", name) : `blur-[${trim(fb)}px]`);
    }
    if (s.transform && s.transform !== "none") notes.push("transform is a resolved matrix(); copy it from the CSS tab.");
    const dur = String(s.transitionDuration || "0s").split(",")[0].trim();
    if (dur !== "0s") {
      const prop = String(s.transitionProperty || "all").split(",")[0].trim();
      out({ all: "transition-all", opacity: "transition-opacity", transform: "transition-transform", "box-shadow": "transition-shadow", color: "transition-colors", "background-color": "transition-colors", "border-color": "transition-colors" }[prop] || "transition");
      const ms = dur.endsWith("ms") ? parseFloat(dur) : parseFloat(dur) * 1000;
      if (ms !== 150) out(DURATIONS.includes(ms) ? "duration-" + ms : `duration-[${ms}ms]`);
    }
    // v3 preflight already gives buttons cursor:pointer; v4 preflight does not.
    if (!(version === "v3" && snap.tag === "button" && s.cursor === "pointer")) out({ pointer: "cursor-pointer", "not-allowed": "cursor-not-allowed", grab: "cursor-grab", move: "cursor-move", help: "cursor-help", "zoom-in": "cursor-zoom-in" }[s.cursor]);
    if (snap.isSvg) {
      const fill = Color.parse(s.fill);
      if (fill && fill.a > 0 && !(snap.tag === "svg" && Color.hex(fill) === "#000000")) {
        const fg = Color.parse(s.color);
        out(fg && Color.hex(fg) === Color.hex(fill) ? "fill-current" : colorClass("fill", fill));
      }
      const stroke = Color.parse(s.stroke);
      if (stroke && stroke.a > 0) out(colorClass("stroke", stroke));
    }

    return { classes, total, notes: limit === Infinity ? notes : [] };
  }

  root.StyleSnapTailwind = { toTailwind, spacingToken, colorToken, shadowClasses, gradientClasses, parseShadow };
})(typeof globalThis !== "undefined" ? globalThis : this);
