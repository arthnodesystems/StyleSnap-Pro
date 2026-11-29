// StyleSnap Pro — computed-style snapshot + "Clean CSS" generator (classic script).
// snapshot(el) reads getComputedStyle once into a plain object; every converter works on that
// object, so the expensive style read happens once per hovered element.
(function (root) {
  "use strict";
  if (root.StyleSnapCSS) return;
  const Color = root.StyleSnapColor;

  const PROPS = [
    "display", "position", "top", "right", "bottom", "left", "zIndex",
    "flexDirection", "flexWrap", "justifyContent", "alignItems", "alignSelf", "alignContent",
    "rowGap", "columnGap", "gridTemplateColumns", "gridTemplateRows", "gridColumnStart", "gridColumnEnd",
    "flexGrow", "flexShrink", "flexBasis", "order",
    "width", "height", "minWidth", "minHeight", "maxWidth", "maxHeight", "boxSizing",
    "marginTop", "marginRight", "marginBottom", "marginLeft",
    "paddingTop", "paddingRight", "paddingBottom", "paddingLeft",
    "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth",
    "borderTopStyle", "borderRightStyle", "borderBottomStyle", "borderLeftStyle",
    "borderTopColor", "borderRightColor", "borderBottomColor", "borderLeftColor",
    "borderTopLeftRadius", "borderTopRightRadius", "borderBottomRightRadius", "borderBottomLeftRadius",
    "outlineStyle", "outlineWidth", "outlineColor", "outlineOffset",
    "boxShadow", "backgroundColor", "backgroundImage", "backgroundSize", "backgroundPosition", "backgroundRepeat", "backgroundClip",
    "color", "fontFamily", "fontSize", "fontWeight", "fontStyle", "lineHeight", "letterSpacing",
    "textAlign", "textTransform", "textDecorationLine", "textDecorationColor", "whiteSpace", "textOverflow", "wordBreak",
    "overflowX", "overflowY", "opacity", "transform", "transitionProperty", "transitionDuration", "transitionTimingFunction",
    "cursor", "backdropFilter", "filter", "aspectRatio", "objectFit", "objectPosition", "fill", "stroke", "visibility",
    "listStyleType", "verticalAlign", "mixBlendMode", "pointerEvents", "userSelect"
  ];

  const REPLACED = new Set(["img", "svg", "video", "canvas", "iframe", "input", "select", "textarea", "picture", "embed", "object", "progress", "meter"]);
  const INLINE_TAGS = new Set(["span", "a", "strong", "b", "em", "i", "code", "label", "small", "abbr", "sub", "sup", "mark", "kbd", "q", "s", "u", "time", "cite", "var", "samp", "bdi", "bdo", "data", "dfn"]);

  const INHERITED = ["color", "fontFamily", "fontSize", "fontWeight", "fontStyle", "lineHeight", "letterSpacing", "textAlign", "textTransform", "whiteSpace"];
  const FORM_CONTROLS = new Set(["input", "textarea", "select", "button"]);

  // Newer Chrome serializes flex-start/flex-end as flow-start/flow-end in some contexts.
  function alignValue(v) {
    return String(v || "").replace(/^flow-start$/, "flex-start").replace(/^flow-end$/, "flex-end");
  }

  // Tailwind composes ring + shadow layers; drop the empty transparent ones.
  function cleanShadow(v) {
    if (!v || v === "none") return "none";
    const layers = [];
    let depth = 0, cur = "";
    for (const ch of String(v)) {
      if (ch === "(") depth++;
      if (ch === ")") depth--;
      if (ch === "," && depth === 0) { layers.push(cur.trim()); cur = ""; } else cur += ch;
    }
    if (cur.trim()) layers.push(cur.trim());
    const kept = layers.filter((l) => {
      const transparent = /rgba\([^)]*,\s*0\)|transparent/.test(l);
      const zero = (l.replace(/rgba?\([^)]*\)/g, "").match(/-?[\d.]+px/g) || []).every((n) => parseFloat(n) === 0);
      return !(transparent || zero);
    });
    return kept.length ? kept.join(", ") : "none";
  }

  function px(v) {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : 0;
  }

  function round(n, d = 2) {
    const f = Math.pow(10, d);
    return Math.round(n * f) / f;
  }

  function fmtPx(n) {
    return round(n) + "px";
  }

  function snapshot(el) {
    const cs = getComputedStyle(el);
    const s = {};
    for (const p of PROPS) s[p] = cs[p];
    const rect = el.getBoundingClientRect();
    const tag = (el.tagName || "").toLowerCase();
    const parent = el.parentElement;
    let parentDisplay = "block";
    let parentInnerWidth = 0;
    const parentStyle = {};
    if (parent) {
      const pcs = getComputedStyle(parent);
      parentDisplay = pcs.display;
      parentInnerWidth = parent.clientWidth - px(pcs.paddingLeft) - px(pcs.paddingRight);
      for (const p of INHERITED) parentStyle[p] = pcs[p];
    }
    let bodyFont = "";
    let bodyColor = "";
    try {
      const bcs = getComputedStyle(document.body || document.documentElement);
      bodyFont = bcs.fontFamily;
      bodyColor = bcs.color;
    } catch (e) {}
    let hasText = false;
    for (const n of el.childNodes) {
      if (n.nodeType === 3 && n.nodeValue.trim()) {
        hasText = true;
        break;
      }
    }
    return {
      tag,
      parentTag: parent ? parent.tagName.toLowerCase() : "",
      parentStyle,
      isFormControl: FORM_CONTROLS.has(tag),
      isEmpty: !el.firstElementChild && !hasText && !REPLACED.has(tag),
      isSvg: el instanceof SVGElement,
      isReplaced: REPLACED.has(tag),
      isInlineTag: INLINE_TAGS.has(tag),
      rect: { w: rect.width, h: rect.height },
      parentDisplay,
      parentInnerWidth,
      bodyFont,
      bodyColor,
      hasText,
      style: s
    };
  }

  // ----- helpers shared with the Tailwind engine --------------------------------------------
  function boxSides(s, prefix, suffix = "") {
    return [s[prefix + "Top" + suffix], s[prefix + "Right" + suffix], s[prefix + "Bottom" + suffix], s[prefix + "Left" + suffix]];
  }

  function shorthand(values) {
    const [t, r, b, l] = values;
    if (t === r && r === b && b === l) return t;
    if (t === b && r === l) return `${t} ${r}`;
    if (r === l) return `${t} ${r} ${b}`;
    return `${t} ${r} ${b} ${l}`;
  }

  function firstFamily(stack) {
    return String(stack || "").split(",")[0].replace(/["']/g, "").trim();
  }

  function cleanFontStack(stack) {
    return String(stack || "")
      .split(",")
      .map((f) => f.trim().replace(/^["']|["']$/g, ""))
      .filter(Boolean)
      .slice(0, 4)
      .map((f) => (/^[a-z-]+$/i.test(f) && !/\s/.test(f) && /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-[a-z-]+|-apple-system|BlinkMacSystemFont)$/i.test(f) ? f : `'${f}'`))
      .join(", ");
  }

  function colorOf(v) {
    return Color.parse(v);
  }

  function isZero(v) {
    return v == null || v === "" || px(v) === 0;
  }

  // ----- Clean CSS -----------------------------------------------------------------------------
  function toCleanCss(snap) {
    const s = snap.style;
    const L = [];
    const add = (prop, val) => {
      if (val !== undefined && val !== null && val !== "") L.push(`${prop}: ${val};`);
    };
    const flexLike = /flex/.test(s.display);
    const gridLike = /grid/.test(s.display);

    // Layout
    if (s.display !== "block" || snap.isInlineTag) {
      if (!(s.display === "inline" && snap.isInlineTag)) add("display", s.display);
    }
    if (s.position !== "static") {
      add("position", s.position);
      for (const side of ["top", "right", "bottom", "left"]) if (s[side] !== "auto" && px(s[side]) === 0) add(side, "0");
    }
    if (s.zIndex !== "auto") add("z-index", s.zIndex);
    if (flexLike) {
      if (s.flexDirection !== "row") add("flex-direction", s.flexDirection);
      if (s.flexWrap !== "nowrap") add("flex-wrap", s.flexWrap);
    }
    if (gridLike) {
      if (s.gridTemplateColumns !== "none") add("grid-template-columns", s.gridTemplateColumns);
    }
    if (flexLike || gridLike) {
      const jc = alignValue(s.justifyContent);
      const ai = alignValue(s.alignItems);
      if (!/^(normal|flex-start|start)$/.test(jc)) add("justify-content", jc);
      if (!/^(normal|stretch)$/.test(ai)) add("align-items", ai);
      const rg = s.rowGap === "normal" ? "0px" : s.rowGap;
      const cg = s.columnGap === "normal" ? "0px" : s.columnGap;
      if (!isZero(rg) || !isZero(cg)) add("gap", rg === cg ? rg : `${rg} ${cg}`);
    }
    if (/flex/.test(snap.parentDisplay)) {
      if (s.flexGrow !== "0" || s.flexShrink !== "1" || s.flexBasis !== "auto") add("flex", `${s.flexGrow} ${s.flexShrink} ${s.flexBasis}`);
    }
    if (s.alignSelf !== "auto" && s.alignSelf !== "normal") add("align-self", alignValue(s.alignSelf));

    // Sizing
    if (snap.isReplaced || snap.isSvg || s.display === "inline-block" || /^(absolute|fixed)$/.test(s.position)) {
      add("width", fmtPx(snap.rect.w));
      add("height", fmtPx(snap.rect.h));
    }
    if (s.maxWidth !== "none") add("max-width", s.maxWidth);
    if (s.minHeight !== "auto" && !isZero(s.minHeight)) add("min-height", s.minHeight);
    if (s.aspectRatio && s.aspectRatio !== "auto") add("aspect-ratio", s.aspectRatio);
    if (snap.isReplaced && s.objectFit !== "fill") add("object-fit", s.objectFit);

    // Box
    const margin = boxSides(s, "margin");
    if (margin.some((v) => !isZero(v))) add("margin", shorthand(margin));
    const padding = boxSides(s, "padding");
    if (padding.some((v) => !isZero(v))) add("padding", shorthand(padding));

    const bw = boxSides(s, "border", "Width");
    const bs = boxSides(s, "border", "Style");
    const bc = boxSides(s, "border", "Color").map((c) => Color.css(colorOf(c)));
    if (bw.some((v) => !isZero(v))) {
      if (bw.every((v) => v === bw[0]) && bs.every((v) => v === bs[0]) && bc.every((v) => v === bc[0])) {
        add("border", `${bw[0]} ${bs[0]} ${bc[0]}`);
      } else {
        ["top", "right", "bottom", "left"].forEach((side, i) => {
          if (!isZero(bw[i]) && bs[i] !== "none") add(`border-${side}`, `${bw[i]} ${bs[i]} ${bc[i]}`);
        });
      }
    }
    const radii = [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius];
    if (radii.some((v) => !isZero(v))) add("border-radius", shorthand(radii));
    if (s.outlineStyle !== "none" && !isZero(s.outlineWidth)) add("outline", `${s.outlineWidth} ${s.outlineStyle} ${Color.css(colorOf(s.outlineColor))}`);
    const shadow = cleanShadow(s.boxShadow);
    if (shadow !== "none") add("box-shadow", Color.normalizeInValue(shadow));

    // Background
    const bg = colorOf(s.backgroundColor);
    if (bg && bg.a > 0) add("background-color", Color.css(bg));
    if (s.backgroundImage !== "none") {
      add("background-image", Color.normalizeInValue(s.backgroundImage));
      if (/url\(/.test(s.backgroundImage)) {
        if (s.backgroundSize !== "auto") add("background-size", s.backgroundSize);
        if (s.backgroundPosition !== "0% 0%") add("background-position", s.backgroundPosition);
        if (s.backgroundRepeat !== "repeat") add("background-repeat", s.backgroundRepeat);
      }
      if (s.backgroundClip === "text") add("background-clip", "text");
    }

    // Typography
    add("color", Color.css(colorOf(s.color)));
    add("font-family", cleanFontStack(s.fontFamily));
    add("font-size", s.fontSize);
    add("font-weight", s.fontWeight);
    if (s.lineHeight !== "normal") add("line-height", s.lineHeight);
    if (s.letterSpacing !== "normal" && !isZero(s.letterSpacing)) add("letter-spacing", s.letterSpacing);
    if (!/^(start|left)$/.test(s.textAlign)) add("text-align", s.textAlign);
    if (s.textTransform !== "none") add("text-transform", s.textTransform);
    if (s.fontStyle !== "normal") add("font-style", s.fontStyle);
    if (s.textDecorationLine !== "none" && !(snap.tag === "a" && s.textDecorationLine === "underline")) add("text-decoration", s.textDecorationLine);
    if (s.whiteSpace !== "normal") add("white-space", s.whiteSpace);
    if (s.textOverflow !== "clip") add("text-overflow", s.textOverflow);

    // Effects
    if (s.overflowX !== "visible" || s.overflowY !== "visible") add("overflow", s.overflowX === s.overflowY ? s.overflowX : `${s.overflowX} ${s.overflowY}`);
    if (s.opacity !== "1") add("opacity", s.opacity);
    if (s.transform !== "none") add("transform", s.transform);
    if (s.filter !== "none") add("filter", Color.normalizeInValue(s.filter));
    if (s.backdropFilter && s.backdropFilter !== "none") add("backdrop-filter", s.backdropFilter);
    if (s.mixBlendMode && s.mixBlendMode !== "normal") add("mix-blend-mode", s.mixBlendMode);
    const dur = String(s.transitionDuration || "0s").split(",")[0].trim();
    if (dur !== "0s") {
      add("transition", `${String(s.transitionProperty).split(",")[0].trim()} ${dur} ${String(s.transitionTimingFunction).split(/,(?![^(]*\))/)[0].trim()}`);
    }
    if (/^(pointer|not-allowed|grab|text|move|help|zoom-in)$/.test(s.cursor) && s.cursor !== "text") add("cursor", s.cursor);
    if (snap.isSvg) {
      const fill = colorOf(s.fill);
      if (fill && fill.a > 0) add("fill", Color.css(fill));
      const stroke = colorOf(s.stroke);
      if (stroke && stroke.a > 0) add("stroke", Color.css(stroke));
    }
    return L.join("\n");
  }

  root.StyleSnapCSS = { PROPS, INHERITED, alignValue, cleanShadow, snapshot, toCleanCss, px, round, boxSides, shorthand, firstFamily, cleanFontStack, fmtPx };
})(typeof globalThis !== "undefined" ? globalThis : this);
