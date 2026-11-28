// StyleSnap Pro — full-page design-system scanner (classic script, injected after lib/color.js).
// Walks visible elements, weights colors by painted area / text length, clusters near-duplicate
// colors in OKLab, and extracts the typography, radius, spacing and shadow scales.
// Everything runs locally in the page; only the summary object is returned to the popup.
(function (root) {
  "use strict";
  const Color = root.StyleSnapColor;

  function px(v) {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : 0;
  }

  function isVisible(el, r, cs) {
    if (r.width < 1 || r.height < 1) return false;
    if (cs.visibility === "hidden" || cs.display === "none" || parseFloat(cs.opacity) === 0) return false;
    return true;
  }

  function scan(opts = {}) {
    const maxNodes = opts.maxNodes || 4000;
    const started = performance.now();
    const colorBuckets = []; // { rgb, lab, weight, roles: {bg, text, border, fill}, count }
    const fonts = new Map(); // family -> { weight, count, sizes:Set, weights:Set }
    const sizes = new Map(); // px -> weight
    const radii = new Map();
    const spacing = new Map();
    const shadows = new Map();
    const headings = {};

    function addColor(c, weight, role) {
      if (!c || c.a < 0.05 || weight <= 0) return;
      const solid = { r: c.r, g: c.g, b: c.b, a: 1 };
      const lab = Color.toOklab(solid);
      for (const b of colorBuckets) {
        const d = Math.sqrt((b.lab.L - lab.L) ** 2 + (b.lab.a - lab.a) ** 2 + (b.lab.b - lab.b) ** 2) * 100;
        if (d < 2.6) {
          b.weight += weight;
          b.count++;
          b.roles[role] = (b.roles[role] || 0) + weight;
          return;
        }
      }
      colorBuckets.push({ rgb: solid, lab, weight, count: 1, roles: { [role]: weight } });
    }

    const vpArea = Math.max(1, innerWidth * innerHeight);
    const walker = document.createTreeWalker(opts.root || document.body || document.documentElement, NodeFilter.SHOW_ELEMENT);
    let node = walker.currentNode;
    let n = 0;
    while (node && n < maxNodes) {
      n++;
      const el = node;
      node = walker.nextNode();
      if (el.tagName === "STYLESNAP-HUD" || el.tagName === "SCRIPT" || el.tagName === "STYLE" || el.tagName === "NOSCRIPT") continue;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (!isVisible(el, r, cs)) continue;
      const area = Math.min(r.width * r.height, vpArea * 2);
      const areaW = Math.sqrt(area) / 10;

      const bg = Color.parse(cs.backgroundColor);
      if (bg && bg.a > 0.05) addColor(bg, areaW * bg.a, "bg");
      if (cs.backgroundImage && cs.backgroundImage !== "none" && /gradient/.test(cs.backgroundImage)) {
        const stops = cs.backgroundImage.match(/(rgba?|color|oklch|oklab|lab|lch)\([^()]*\)/g) || [];
        stops.forEach((s) => addColor(Color.parse(s), areaW / Math.max(1, stops.length), "accent"));
      }

      let textLen = 0;
      for (const c of el.childNodes) if (c.nodeType === 3) textLen += c.nodeValue.trim().length;
      if (textLen > 0) {
        const fg = Color.parse(cs.color);
        addColor(fg, Math.min(textLen, 400) / 8, "text");
        const fam = cs.fontFamily.split(",")[0].replace(/["']/g, "").trim();
        if (fam) {
          const f = fonts.get(fam) || { stack: cs.fontFamily, weight: 0, count: 0, sizes: new Set(), weights: new Set() };
          f.weight += textLen;
          f.count++;
          f.sizes.add(Math.round(px(cs.fontSize)));
          f.weights.add(cs.fontWeight);
          fonts.set(fam, f);
        }
        const fsz = Math.round(px(cs.fontSize) * 2) / 2;
        sizes.set(fsz, (sizes.get(fsz) || 0) + textLen);
        const tag = el.tagName.toLowerCase();
        if (/^h[1-6]$/.test(tag) && !headings[tag]) {
          headings[tag] = { size: px(cs.fontSize), weight: cs.fontWeight, lineHeight: cs.lineHeight, family: fam };
        }
      }

      const bw = px(cs.borderTopWidth) + px(cs.borderBottomWidth) + px(cs.borderLeftWidth) + px(cs.borderRightWidth);
      if (bw > 0) addColor(Color.parse(cs.borderTopColor), Math.sqrt(r.width + r.height) / 4, "border");
      if (el instanceof SVGElement) {
        const fill = Color.parse(cs.fill);
        if (fill && fill.a > 0) addColor(fill, areaW / 2, "accent");
      }

      const rad = Math.round(px(cs.borderTopLeftRadius));
      if (rad > 0 && rad < 9999 && rad < Math.min(r.width, r.height) / 2) radii.set(rad, (radii.get(rad) || 0) + 1);
      for (const prop of ["paddingTop", "paddingLeft", "rowGap", "columnGap", "marginBottom"]) {
        const v = Math.round(px(cs[prop]));
        if (v > 0 && v <= 160) spacing.set(v, (spacing.get(v) || 0) + 1);
      }
      if (cs.boxShadow && cs.boxShadow !== "none") {
        const sh = Color.normalizeInValue(cs.boxShadow);
        shadows.set(sh, (shadows.get(sh) || 0) + 1);
      }
    }

    // ---- rank colors and assign roles
    const total = colorBuckets.reduce((s, b) => s + b.weight, 0) || 1;
    const ranked = colorBuckets
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 16)
      .map((b) => {
        const role = Object.entries(b.roles).sort((x, y) => y[1] - x[1])[0][0];
        const tw = Color.nearestTailwind(b.rgb);
        const lab = b.lab;
        const chroma = Math.sqrt(lab.a * lab.a + lab.b * lab.b);
        return {
          hex: Color.hex(b.rgb),
          role,
          share: Math.round((b.weight / total) * 1000) / 10,
          tailwind: tw.exact ? tw.name : null,
          nearest: tw.name,
          chroma: Math.round(chroma * 1000) / 1000,
          L: Math.round(lab.L * 1000) / 1000
        };
      });

    // ---- name the tokens: background, surface, text, muted, primary, accent, border
    const named = [];
    const used = new Set();
    const pick = (name, pred) => {
      const c = ranked.find((x) => !used.has(x.hex) && pred(x));
      if (c) {
        used.add(c.hex);
        named.push({ name, ...c });
      }
    };
    pick("background", (c) => c.role === "bg");
    pick("surface", (c) => c.role === "bg" && c.chroma < 0.06);
    pick("foreground", (c) => c.role === "text");
    pick("muted", (c) => c.role === "text" && c.chroma < 0.06);
    pick("primary", (c) => c.chroma >= 0.08);
    pick("secondary", (c) => c.chroma >= 0.08);
    pick("accent", (c) => c.chroma >= 0.06);
    pick("border", (c) => c.role === "border");
    ranked.forEach((c, i) => {
      if (!used.has(c.hex) && named.length < 14) {
        used.add(c.hex);
        named.push({ name: "color-" + (i + 1), ...c });
      }
    });

    const topN = (map, k, sortNumeric) => {
      const arr = Array.from(map.entries()).sort((a, b) => b[1] - a[1]).slice(0, k);
      return sortNumeric ? arr.map((e) => e[0]).sort((a, b) => a - b) : arr.map((e) => e[0]);
    };

    const fontList = Array.from(fonts.entries())
      .sort((a, b) => b[1].weight - a[1].weight)
      .slice(0, 5)
      .map(([name, f]) => ({
        name,
        stack: f.stack,
        count: f.count,
        sizes: Array.from(f.sizes).sort((a, b) => a - b).slice(0, 12),
        weights: Array.from(f.weights).sort()
      }));

    return {
      url: location.href,
      title: document.title,
      scanned: n,
      ms: Math.round(performance.now() - started),
      colors: named,
      fonts: fontList,
      typeScale: topN(sizes, 10, true),
      headings,
      radii: topN(radii, 6, true),
      spacing: topN(spacing, 10, true),
      shadows: topN(shadows, 4, false)
    };
  }

  root.StyleSnapScanner = { scan };
})(typeof globalThis !== "undefined" ? globalThis : this);
