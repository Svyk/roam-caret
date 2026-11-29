const MARKER_CHAR = "\u200b";
const INPUT_LINE_EM = 1.5;
const INPUT_TEXT_EM = 1.2;
// Roam Grid keeps the browser caret. A Plexus board (.pxd-root) is measured:
// its transform is the textarea's border box divided by its layout size.
const SKIP_HOST_SELECTOR = ".rg-root";

// One physical pixel, in CSS px. A scaled caret must not vanish under it.
export function deviceMinPx(devicePixelRatio) {
  const dpr = Number(devicePixelRatio);
  return 1 / (dpr > 0 ? dpr : 1);
}

export function scaledCaretWidth(cssPx, scale, devicePixelRatio) {
  const base = Number(cssPx);
  const factor = Number(scale);
  const width = (Number.isFinite(base) ? base : 0) * (Number.isFinite(factor) && factor > 0 ? factor : 1);
  return Math.max(deviceMinPx(devicePixelRatio), width);
}

// Border-box CSS px over layout px. 1 when the field is not transformed.
export function renderedScale(boxSize, offsetSize) {
  const box = Number(boxSize);
  const offset = Number(offsetSize);
  if (!(box > 0) || !(offset > 0) || !Number.isFinite(box) || !Number.isFinite(offset)) return 1;
  return box / offset;
}

// A Plexus page card lays out in world px under the world's scale(). A note
// editor counter-scales, so the world's scale and the editor's scale(1/zoom)
// cancel and the font is already in screen px. The border-box ratio misses
// that: a textarea often reports the same rect and offset under an ancestor
// transform, and a counter-scaled editor can report 1/zoom.
export function caretScale(boxSize, offsetSize, ancestorScale = 1, ancestorKnown = false) {
  const ratio = renderedScale(boxSize, offsetSize);
  if (!ancestorKnown) return ratio;
  const ancestor = Number(ancestorScale);
  const anc = Number.isFinite(ancestor) && ancestor > 0 ? ancestor : 1;
  if (Math.abs(anc - 1) <= 0.02) return 1;
  return anc;
}

// scale(n) / scale(x, y) as specified, or the 2×2 part of matrix() / matrix3d().
export function parseTransformScale(transform) {
  if (!transform || transform === "none") return null;
  const text = String(transform);
  const matrix = text.match(/matrix\(\s*([eE0-9.+-]+)[,\s]+([eE0-9.+-]+)[,\s]+([eE0-9.+-]+)[,\s]+([eE0-9.+-]+)/);
  const matrix3d = text.match(/matrix3d\(\s*([eE0-9.+-]+)[,\s]+([eE0-9.+-]+)(?:[,\s]+[eE0-9.+-]+){2}[,\s]+([eE0-9.+-]+)[,\s]+([eE0-9.+-]+)/);
  const hit = matrix || matrix3d;
  if (hit) {
    const a = Number(hit[1]);
    const b = Number(hit[2]);
    const c = Number(hit[3]);
    const d = Number(hit[4]);
    if ([a, b, c, d].every(Number.isFinite)) {
      const sx = Math.hypot(a, b);
      const sy = Math.hypot(c, d);
      if (sx > 0 && sy > 0) return { sx, sy };
    }
  }
  let sx = 1;
  let sy = 1;
  let saw = false;
  const re = /scale\(\s*([eE0-9.+-]+)(?:[,\s]+([eE0-9.+-]+))?\s*\)/g;
  let match;
  while ((match = re.exec(text))) {
    const x = Number(match[1]);
    const y = match[2] == null ? x : Number(match[2]);
    if (!(x > 0) || !(y > 0)) continue;
    sx *= x;
    sy *= y;
    saw = true;
  }
  return saw ? { sx, sy } : null;
}

// The letter in the box is the character after the caret. End of text and
// end of line have none: a width probe must not be drawn as a letter.
export function nextCaretGlyph(value, index) {
  const text = value == null ? "" : String(value);
  const at = Number(index);
  const i = Number.isFinite(at) ? Math.max(0, Math.min(at, text.length)) : text.length;
  if (i >= text.length) return { glyph: "", hasGlyph: false, atEndOfLine: true };
  const ch = text[i];
  if (ch === "\n" || ch === "\r") return { glyph: "", hasGlyph: false, atEndOfLine: true };
  return { glyph: ch, hasGlyph: true, atEndOfLine: false };
}

// A zero-width marker at the end of a full line wraps onto a row the textarea
// does not paint. Pull it back to the end of the previous row.
export function endOfLineMarker({
  markerLeft,
  markerTop,
  lineHeight,
  padLeft,
  padTop,
  contentRight,
  atEndOfLine,
  hasLineText,
  textAlign = "",
  direction = "ltr",
}) {
  const left = Number(markerLeft) || 0;
  const top = Number(markerTop) || 0;
  const line = Number(lineHeight) || 0;
  const start = Number(padLeft) || 0;
  const top0 = Number(padTop) || 0;
  const right = Number(contentRight);
  const align = String(textAlign || "").toLowerCase();
  const rtl = String(direction || "ltr").toLowerCase() === "rtl";
  let atWrappedOrigin;
  if (align === "center") {
    atWrappedOrigin = Number.isFinite(right) && Math.abs(left - (start + right) / 2) <= 0.5;
  } else if (
    (align === "right" && !rtl)
    || (align === "end" && !rtl)
    || (align === "left" && rtl)
    || (align === "start" && rtl)
  ) {
    atWrappedOrigin = Number.isFinite(right) && Math.abs(left - right) <= 0.5;
  } else {
    atWrappedOrigin = left <= start + 0.5;
  }
  if (
    atEndOfLine
    && hasLineText
    && line > 0
    && atWrappedOrigin
    && top >= top0 + line * 0.5
  ) {
    return {
      left: Number.isFinite(right) ? right : left,
      top: Math.max(top0, top - line),
    };
  }
  return { left, top };
}

export const MIRROR_PROPERTIES = Object.freeze([
  "boxSizing",
  "width",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "borderTopWidth",
  "borderRightWidth",
  "borderBottomWidth",
  "borderLeftWidth",
  "fontFamily",
  "fontSize",
  "fontWeight",
  "fontStyle",
  "fontVariant",
  "letterSpacing",
  "wordSpacing",
  "textAlign",
  "textTransform",
  "textIndent",
  "lineHeight",
  "tabSize",
  "direction",
]);

export function isTextTarget(element) {
  if (!element || !element.tagName) return false;
  if (element.readOnly === true || element.disabled === true) return false;
  if (element.tagName === "TEXTAREA") return true;
  if (element.tagName !== "INPUT") return false;
  const raw = element.type || element.getAttribute?.("type") || "text";
  const type = String(raw).toLowerCase();
  return type === "text" || type === "search" || type === "url" || type === "tel";
}

export function isSkippedHost(el) {
  return !!el?.closest?.(SKIP_HOST_SELECTOR);
}

function px(value, fallback = 0) {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function projectCaretRect({
  box,
  offsetW,
  offsetH,
  markerLeft,
  markerTop,
  scrollLeft,
  scrollTop,
  borderLeft,
  borderTop,
  borderRight = borderLeft,
  borderBottom = borderTop,
  padLeft,
  padTop,
  padRight,
  padBottom,
  glyphWidth,
  lineHeightPx,
  hasGlyph,
  glyph,
  devicePixelRatio,
  ancestorScaleX = 1,
  ancestorScaleY = 1,
  ancestorKnown = false,
}) {
  // Ancestor transform (Plexus world scale): the border box is the screen
  // size, offsetWidth/offsetHeight stay layout px. The mirror is layout px.
  // Inside a board, the world's scale (cancelled by a note editor's
  // counter-scale) wins over that ratio.
  const scaleX = caretScale(box.width, offsetW, ancestorScaleX, ancestorKnown);
  const scaleY = caretScale(box.height, offsetH, ancestorScaleY, ancestorKnown);
  const x = box.left + (borderLeft + markerLeft - scrollLeft) * scaleX;
  const y = box.top + (borderTop + markerTop - scrollTop) * scaleY;
  const width = Math.max(deviceMinPx(devicePixelRatio), glyphWidth * scaleX);
  const height = lineHeightPx * scaleY;
  const boxRight = box.right ?? box.left + box.width;
  const boxBottom = box.bottom ?? box.top + box.height;
  const content = {
    left: box.left + (borderLeft + padLeft) * scaleX,
    top: box.top + (borderTop + padTop) * scaleY,
    right: boxRight - (borderRight + padRight) * scaleX,
    bottom: boxBottom - (borderBottom + padBottom) * scaleY,
  };
  const visible =
    x + width >= content.left - 0.5 &&
    x <= content.right + 0.5 &&
    y + height > content.top &&
    y < content.bottom;
  return {
    x,
    y,
    width,
    height,
    glyph: hasGlyph ? glyph : "",
    visible,
    scaleX,
    scaleY,
  };
}

function needsLineSuffix(computed) {
  const align = String(computed?.textAlign || "").toLowerCase();
  const dir = String(computed?.direction || "ltr").toLowerCase();
  if (!align || align === "start") return false;
  if (align === "left" && dir !== "rtl") return false;
  if (align === "right" && dir === "rtl") return false;
  return true;
}

function readMetrics(computed) {
  const fontSizePx = px(computed.fontSize, 16);
  const textAlign = String(computed?.textAlign || "").toLowerCase();
  const direction = String(computed?.direction || "ltr").toLowerCase();
  return {
    borderLeft: px(computed.borderLeftWidth),
    borderRight: px(computed.borderRightWidth),
    borderTop: px(computed.borderTopWidth),
    borderBottom: px(computed.borderBottomWidth),
    padLeft: px(computed.paddingLeft),
    padTop: px(computed.paddingTop),
    padRight: px(computed.paddingRight),
    padBottom: px(computed.paddingBottom),
    lineHeightPx: px(computed.lineHeight) || fontSizePx * 1.2 || 19,
    fontFamily: computed.fontFamily || "",
    fontSize: computed.fontSize || "",
    fontWeight: computed.fontWeight || "",
    fontStyle: computed.fontStyle || "",
    lineHeight: computed.lineHeight || "",
    color: computed.color || "",
    fontSizePx,
    textAlign,
    direction,
    isRtl: direction === "rtl",
    gutter: 0,
    needsSuffix: needsLineSuffix(computed),
  };
}

// Chrome centres an input's one line inside its content box. When the used
// line-height fills that box (Blueprint sets it to the field height), the line
// box is the content box: the caret is a text-high band in its middle. Any
// other input line is capped at 1.5em and centred in the content box.
function caretLine(metrics, offsetH) {
  const lineHeightPx = metrics.lineHeightPx;
  if (!metrics.singleLine) return { top: 0, height: lineHeightPx, css: metrics.lineHeight };
  const contentH = offsetH
    - metrics.borderTop - metrics.borderBottom - metrics.padTop - metrics.padBottom;
  if (offsetH && Math.abs(lineHeightPx - contentH) <= 1) {
    const height = Math.min(lineHeightPx, metrics.fontSizePx * INPUT_TEXT_EM);
    return { top: (lineHeightPx - height) / 2, height, css: `${height}px` };
  }
  const height = Math.min(lineHeightPx, metrics.fontSizePx * INPUT_LINE_EM);
  return { top: offsetH ? (contentH - height) / 2 : 0, height, css: `${height}px` };
}

function inlineProp(el, name) {
  const st = el?.style;
  if (!st) return "";
  if (typeof st.getPropertyValue === "function") {
    const value = st.getPropertyValue(name);
    if (value) return value;
  }
  const camel = name.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  return st[camel] || "";
}

const NO_ANCESTOR_SCALE = Object.freeze({ sx: 1, sy: 1, known: false });

// Inline transforms only: Plexus writes the world and the editor that way.
// No computed style, so a keystroke does not restyle the board.
function plexusScaleFrom(world, editor) {
  if (!world && !editor) return NO_ANCESTOR_SCALE;
  let sx = 1;
  let sy = 1;
  for (const node of [editor, world]) {
    const part = parseTransformScale(inlineProp(node, "transform"));
    if (!part) continue;
    sx *= part.sx;
    sy *= part.sy;
  }
  return { sx, sy, known: true };
}

function rangeRectFor(range, pickLast) {
  if (typeof range.getClientRects === "function") {
    const list = range.getClientRects();
    if (list && list.length > 0) {
      const r = list[pickLast ? list.length - 1 : 0];
      if (r && (r.height > 0 || r.width > 0)) return r;
    }
  }
  if (typeof range.getBoundingClientRect === "function") {
    const r = range.getBoundingClientRect();
    if (r && (r.height > 0 || r.width > 0)) return r;
  }
  return null;
}

function charSpanAt(text, index) {
  const len = text.length;
  const code = text.charCodeAt(index);
  const end = code >= 0xd800 && code <= 0xdbff && index + 1 < len ? index + 2 : index + 1;
  return { start: index, end };
}

function charSpanBefore(text, index) {
  const code = text.charCodeAt(index - 1);
  const start = code >= 0xdc00 && code <= 0xdfff && index >= 2 ? index - 2 : index - 1;
  return { start, end: index };
}

function measureCharRect(range, textNode, start, end, pickLast) {
  range.setStart(textNode, start);
  range.setEnd(textNode, end);
  return rangeRectFor(range, pickLast);
}

// Infer visual direction of [start, end] from its same-line neighbour's Range
// rect (no bidi table). Falls back to the element's direction when isolated.
function isCharRtlFromRange(range, textNode, text, start, end, rect, lineHeightPx, fallbackRtl, knownPrev, knownNext) {
  const len = text.length;
  const tol = (lineHeightPx || 19) * 0.5;
  const rectMid = (rect.left + rect.right) * 0.5;

  if (end < len) {
    let rNext = knownNext;
    if (rNext === undefined) {
      const next = charSpanAt(text, end);
      rNext = measureCharRect(range, textNode, next.start, next.end, false);
    }
    if (rNext && Math.abs(rNext.top - rect.top) < tol) {
      const nextMid = (rNext.left + rNext.right) * 0.5;
      if (Math.abs(nextMid - rectMid) > 0.25) return nextMid < rectMid;
    }
  }
  if (start > 0) {
    let rPrev = knownPrev;
    if (rPrev === undefined) {
      const prev = charSpanBefore(text, start);
      rPrev = measureCharRect(range, textNode, prev.start, prev.end, true);
    }
    if (rPrev && Math.abs(rPrev.top - rect.top) < tol) {
      const prevMid = (rPrev.left + rPrev.right) * 0.5;
      if (Math.abs(rectMid - prevMid) > 0.25) return rectMid < prevMid;
    }
  }
  return fallbackRtl;
}

// Measure a caret index inside an unsplit Text node so paragraphs wrap
// identically to the field without introducing a mid-word break opportunity or
// phantom trailing row. When `checkUpstream` is true and 0 < localPos < len,
// also measures the preceding character so a two-place soft-wrap boundary
// (end of line N vs start of line N+1) exposes both placements.
function measureRangePos(range, textNode, text, localPos, isRtl, lineHeightPx, checkUpstream) {
  const len = text.length;
  const tol = (lineHeightPx || 19) * 0.5;
  if (localPos < len) {
    const nextSpan = charSpanAt(text, localPos);
    const rNext = measureCharRect(range, textNode, nextSpan.start, nextSpan.end, false);
    if (rNext) {
      let rPrev = null;
      let prevSpan = null;
      if (checkUpstream && localPos > 0) {
        prevSpan = charSpanBefore(text, localPos);
        rPrev = measureCharRect(range, textNode, prevSpan.start, prevSpan.end, true);
        if (!rPrev && prevSpan.start > 0) {
          prevSpan = charSpanBefore(text, prevSpan.start);
          rPrev = measureCharRect(range, textNode, prevSpan.start, prevSpan.end, true);
        }
      }
      const nextRtl = isCharRtlFromRange(
        range, textNode, text, nextSpan.start, nextSpan.end, rNext, lineHeightPx, isRtl,
        checkUpstream ? rPrev : undefined, undefined,
      );
      const downstream = {
        left: nextRtl ? rNext.right : rNext.left,
        top: rNext.top,
        height: rNext.height,
      };
      if (rPrev && (rNext.top - rPrev.top) > tol) {
        const prevRtl = isCharRtlFromRange(
          range, textNode, text, prevSpan.start, prevSpan.end, rPrev, lineHeightPx, isRtl,
          undefined, rNext,
        );
        return {
          downstream,
          upstream: {
            left: prevRtl ? rPrev.left : rPrev.right,
            top: rPrev.top,
            height: rPrev.height,
          },
          twoPlace: true,
        };
      }
      return { downstream, upstream: null, twoPlace: false };
    }
  }
  if (localPos > 0) {
    const prevSpan = charSpanBefore(text, localPos);
    const rPrev = measureCharRect(range, textNode, prevSpan.start, prevSpan.end, true);
    if (rPrev) {
      const prevRtl = isCharRtlFromRange(
        range, textNode, text, prevSpan.start, prevSpan.end, rPrev, lineHeightPx, isRtl,
        undefined, undefined,
      );
      return {
        downstream: {
          left: prevRtl ? rPrev.left : rPrev.right,
          top: rPrev.top,
          height: rPrev.height,
        },
        upstream: null,
        twoPlace: false,
      };
    }
  }
  return null;
}

// One Text node per mirror block, edited in place: only the changed tail is
// replaced, so Blink keeps the shaping in front of it.
function editableText(documentRef, element) {
  const node = typeof documentRef.createTextNode === "function" ? documentRef.createTextNode("") : null;
  const canEdit = typeof node?.replaceData === "function";
  if (canEdit) element.appendChild(node);
  let current = "";
  const set = (next) => {
    const prev = current;
    if (next === prev) return;
    current = next;
    if (!canEdit) {
      element.textContent = next;
      return;
    }
    let same;
    if (next.length >= prev.length && next.startsWith(prev)) same = prev.length;
    else if (prev.startsWith(next)) same = next.length;
    else {
      same = 0;
      const limit = Math.min(prev.length, next.length);
      while (same < limit && prev.charCodeAt(same) === next.charCodeAt(same)) same += 1;
    }
    node.replaceData(same, prev.length - same, next.slice(same));
  };
  set.node = canEdit ? node : null;
  return set;
}

export function createCaretMeasurer({ doc, win, lifecycle } = {}) {
  const documentRef = doc || globalThis.document;
  const windowRef = win || documentRef?.defaultView || globalThis;
  const subscribers = new Set();
  let cachedEl = null;
  let cachedFontSize = "";
  let cachedLineHeight = "";
  let cachedOffsetW = -1;
  let cachedClientW = -1;
  let cachedWorld = null;
  let cachedEditor = null;
  let metrics = null;
  let latestRect = null;
  let markerHeight = "";
  let markerHidden = false;
  let caretRange = null;
  let disposed = false;

  const mirror = documentRef.createElement("div");
  const style = mirror.style;
  style.position = "absolute";
  style.top = "0";
  style.left = "-99999px";
  style.visibility = "hidden";
  style.height = "auto";
  style.whiteSpace = "pre-wrap";
  style.overflowWrap = "break-word";
  style.contain = "layout style";
  style.borderStyle = "solid";
  style.borderColor = "transparent";
  style.borderWidth = "0px";
  mirror.setAttribute("aria-hidden", "true");

  // Only the caret's own paragraph is laid out per key. The text before it
  // sits in a block of its own, and Blink reuses that block's last layout
  // while its text and width are unchanged. A 10k-character block cost
  // 1.2 ms per measure when the whole prefix was rewritten.
  const beforeBlock = documentRef.createElement("div");
  const lineBlock = documentRef.createElement("div");
  const prefixNode = documentRef.createElement("span");
  const marker = documentRef.createElement("span");
  const suffixNode = documentRef.createElement("span");
  marker.style.display = "inline-block";
  marker.style.width = "0";
  marker.style.verticalAlign = "top";
  marker.textContent = MARKER_CHAR;
  // A host stylesheet rule on bare divs (Roam's theme sets `div { line-height: 1.5em; font-family: Inter }`)
  // beats inheritance, so the two blocks must take the mirror's font and line-height explicitly. At 13px
  // 1.5em is the 19.5px the field uses; under a Plexus counter-scale it is not, and every line drifted.
  beforeBlock.style.font = "inherit";
  lineBlock.style.font = "inherit";
  const glyphEl = documentRef.createElement("span");
  // Out of flow: a width probe at the end of a full line must not wrap the marker.
  glyphEl.style.position = "absolute";
  glyphEl.style.whiteSpace = "pre";
  glyphEl.style.top = "0";
  glyphEl.style.left = "0";
  lineBlock.appendChild(prefixNode);
  lineBlock.appendChild(marker);
  lineBlock.appendChild(suffixNode);
  lineBlock.appendChild(glyphEl);
  mirror.appendChild(beforeBlock);
  mirror.appendChild(lineBlock);
  const setBefore = editableText(documentRef, beforeBlock);
  const setLine = editableText(documentRef, prefixNode);
  const setSuffix = editableText(documentRef, suffixNode);
  // Edited in place too: a new Text node per key cost a style recalc per key.
  const setGlyph = editableText(documentRef, glyphEl);
  let lineIndent = "";

  const parent = documentRef.body || documentRef.documentElement || globalThis.document?.body;
  if (lifecycle) lifecycle.node(mirror, parent);
  else parent.append(mirror);

  const invalidate = () => {
    cachedEl = null;
    cachedFontSize = "";
    cachedLineHeight = "";
    cachedOffsetW = -1;
    cachedClientW = -1;
    cachedWorld = null;
    cachedEditor = null;
    metrics = null;
  };

  const themeListeners = [];
  const bindThemeListener = (target, type, fn, options) => {
    target?.addEventListener?.(type, fn, options);
    themeListeners.push({ target, type, fn, options });
  };

  if (windowRef?.addEventListener) {
    bindThemeListener(windowRef, "resize", invalidate);
  }

  const colorSchemeMq = windowRef?.matchMedia?.("(prefers-color-scheme: dark)");
  bindThemeListener(colorSchemeMq, "change", invalidate);

  const visualViewport = windowRef.visualViewport;
  bindThemeListener(visualViewport, "resize", invalidate);

  let themeObserver = null;
  if (typeof MutationObserver === "function") {
    themeObserver = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === "attributes" && mutation.attributeName === "class") {
          invalidate();
          return;
        }
      }
    });
    const observeClass = (node) => {
      if (!node) return;
      themeObserver.observe(node, { attributes: true, attributeFilter: ["class"] });
    };
    observeClass(documentRef.documentElement);
    observeClass(documentRef.body);
  }

  const notify = (rect) => {
    for (const fn of subscribers) fn(rect);
  };

  // Copy the host's used style onto the mirror. Page cards wrap with
  // overflow-wrap:anywhere; note cards use word-break. Forcing break-word
  // measured a different line than the textarea.
  const applyHostStyle = (el) => {
    const computedStyle = windowRef.getComputedStyle(el);
    const copied = MIRROR_PROPERTIES.map((name) => computedStyle[name]);
    metrics = readMetrics(computedStyle);
    MIRROR_PROPERTIES.forEach((name, index) => {
      style[name] = copied[index];
    });
    // Keep border-style active so border-box width subtracts borderLeft/borderRight
    // just like the field; otherwise border-style: none zeros the mirror's borders.
    style.borderStyle = "solid";
    style.borderColor = "transparent";
    // Subtract any vertical scrollbar gutter so the mirror's content box equals the field's.
    const rawWidth = px(computedStyle.width);
    const isBorderBox = computedStyle.boxSizing === "border-box";
    const computedContentW = isBorderBox
      ? rawWidth - metrics.borderLeft - metrics.borderRight - metrics.padLeft - metrics.padRight
      : rawWidth;
    const clientW = Number(el.clientWidth) || 0;
    const clientContentW = clientW > 0 ? Math.max(0, clientW - metrics.padLeft - metrics.padRight) : 0;
    const gutter = clientW > 0 && rawWidth > 0 && computedContentW > clientContentW + 1.5
      ? computedContentW - clientContentW
      : 0;
    metrics.gutter = gutter;
    if (gutter > 0 && rawWidth > gutter) {
      style.width = `${rawWidth - gutter}px`;
    }
    if (computedStyle.overflowWrap) style.overflowWrap = computedStyle.overflowWrap;
    if (computedStyle.wordBreak) style.wordBreak = computedStyle.wordBreak;
    metrics.singleLine = el.tagName === "INPUT";
    style.whiteSpace = metrics.singleLine ? "pre" : "pre-wrap";
    // A single-line <input> whose text overflows aligns from the start edge and
    // scrolls, whereas an overflow:visible div shifts overflowing center/right
    // text into negative coordinates. min-width:100% + width:max-content keeps
    // short text aligned inside the box and expands overflowing text to fit.
    lineBlock.style.minWidth = metrics.singleLine ? "100%" : "";
    lineBlock.style.width = metrics.singleLine ? "max-content" : "";
    cachedWorld = el?.closest?.(".pxd-world") || null;
    cachedEditor = el?.closest?.(".pxd-item__editor") || null;
    cachedEl = el;
  };

  const syncMarkerHeight = () => {
    const nextMarkerHeight = `${metrics.lineHeightPx}px`;
    if (nextMarkerHeight === markerHeight) return;
    markerHeight = nextMarkerHeight;
    marker.style.height = nextMarkerHeight;
  };

  const measure = (el, opts) => {
    if (disposed) return null;
    if (!opts?.verified && (!isTextTarget(el) || isSkippedHost(el))) return null;

    // Inline font and line-height are a style-attribute read, not a layout.
    // A counter-scaled card changes them without changing width.
    const fontSizeInline = inlineProp(el, "font-size");
    const lineHeightInline = inlineProp(el, "line-height");
    if (el !== cachedEl || fontSizeInline !== cachedFontSize || lineHeightInline !== cachedLineHeight) {
      applyHostStyle(el);
      cachedFontSize = fontSizeInline;
      cachedLineHeight = lineHeightInline;
      cachedOffsetW = -1;
      cachedClientW = -1;
    }

    const value = el.value ?? "";
    const start = Math.min(el.selectionStart ?? value.length, value.length);
    const glyphInfo = nextCaretGlyph(value, start);

    const split = !metrics.singleLine && start > 0 ? value.lastIndexOf("\n", start - 1) : -1;
    const lineStart = split < 0 ? 0 : split + 1;
    let linePrefix;
    let lineText = "";
    const localPos = start - lineStart;
    const atParagraphEnd = start >= value.length || value.charCodeAt(start) === 10;
    let useRange = false;
    if (split < 0) {
      setBefore("");
      linePrefix = value.slice(0, start);
    } else {
      const before = value.slice(0, split);
      // An empty last paragraph still takes a line in the textarea.
      setBefore(before === "" || before.endsWith("\n") ? before + MARKER_CHAR : before);
      linePrefix = value.slice(split + 1, start);
    }
    // Keep the zero-overhead marker path for start-aligned single-line inputs
    // and start-aligned paragraph boundaries (index 0, after \n, end of paragraph
    // / typing at end). Use the unsplit Text-node Range path for non-start
    // alignments and for mid-paragraph carets in wrapping fields so words never
    // split at the marker and soft-wrap boundaries resolve accurately.
    if (metrics.needsSuffix || (!metrics.singleLine && localPos > 0 && !atParagraphEnd)) {
      const nextNl = metrics.singleLine ? -1 : value.indexOf("\n", start);
      lineText = nextNl < 0 ? value.slice(lineStart) : value.slice(lineStart, nextNl);
      useRange = lineText.length > 0 && !!setLine.node && typeof documentRef.createRange === "function";
      if (useRange) {
        setLine(lineText);
        setSuffix("");
      } else {
        setLine(linePrefix);
        setSuffix(metrics.needsSuffix ? (nextNl < 0 ? value.slice(start) : value.slice(start, nextNl)) : "");
      }
    } else {
      setLine(linePrefix);
      setSuffix("");
    }
    if (markerHidden !== useRange) {
      markerHidden = useRange;
      marker.style.display = useRange ? "none" : "inline-block";
    }
    // text-indent belongs to the first line of the whole value only.
    const indent = split < 0 ? "" : "0px";
    if (indent !== lineIndent) {
      lineIndent = indent;
      lineBlock.style.textIndent = indent;
    }
    syncMarkerHeight();
    // The drawn letter is the next character. End of text still needs a
    // width, and that probe must not be painted.
    setGlyph(glyphInfo.hasGlyph ? glyphInfo.glyph : "0");

    const affinity = opts?.affinity || null;
    const checkUpstream = !metrics.singleLine && !!affinity && !!affinity.mode && affinity.mode !== "downstream";

    const readRangeGeom = () => {
      if (!caretRange) caretRange = documentRef.createRange();
      const mirrorRect = mirror.getBoundingClientRect?.();
      const pos = measureRangePos(
        caretRange, setLine.node, lineText, localPos, metrics.isRtl, metrics.lineHeightPx, checkUpstream,
      );
      if (!mirrorRect || !pos) return null;
      const toLocal = (p) => ({
        rawLeft: p.left - (mirrorRect.left + metrics.borderLeft),
        rawTop: p.top - (mirrorRect.top + metrics.borderTop) + (p.height - metrics.lineHeightPx) / 2,
      });
      return {
        downstream: toLocal(pos.downstream),
        upstream: pos.upstream ? toLocal(pos.upstream) : null,
        twoPlace: !!pos.twoPlace,
      };
    };

    const readGeom = () => {
      const rangeGeom = useRange ? readRangeGeom() : null;
      return {
        box: el.getBoundingClientRect(),
        glyphWidth: glyphEl.offsetWidth || metrics.fontSizePx * 0.6 || 8,
        offsetH: el.offsetHeight || 0,
        offsetW: el.offsetWidth || 0,
        clientW: Number(el.clientWidth) || 0,
        rawLeft: rangeGeom ? rangeGeom.downstream.rawLeft : (marker.offsetLeft || 0),
        rawTop: rangeGeom ? rangeGeom.downstream.rawTop : (marker.offsetTop || 0),
        rangeGeom,
        usedRange: !!rangeGeom,
        scrollLeft: el.scrollLeft || 0,
        scrollTop: el.scrollTop || 0,
        lineClient: Number(lineBlock.clientWidth) || 0,
        lineOrigin: Number(lineBlock.offsetLeft) || 0,
      };
    };

    // Cache hit: one layout. A width or clientWidth (scrollbar) change copies
    // style again and reads the mirror once more, so a resize rewraps in this frame.
    let geom = readGeom();
    // Width or scrollbar gutter rewraps the mirror. Height alone does not.
    const nextOffsetW = Math.round(geom.offsetW);
    const nextClientW = Math.round(geom.clientW);
    if (cachedOffsetW >= 0 && (nextOffsetW !== cachedOffsetW || nextClientW !== cachedClientW)) {
      applyHostStyle(el);
      cachedFontSize = fontSizeInline;
      cachedLineHeight = lineHeightInline;
      syncMarkerHeight();
      geom = readGeom();
    }
    cachedOffsetW = Math.round(geom.offsetW);
    cachedClientW = Math.round(geom.clientW);

    const line = caretLine(metrics, geom.offsetH);
    if ((cachedWorld && cachedWorld.isConnected === false) || (cachedEditor && cachedEditor.isConnected === false)) {
      cachedWorld = el?.closest?.(".pxd-world") || null;
      cachedEditor = el?.closest?.(".pxd-item__editor") || null;
    }
    const ancestor = plexusScaleFrom(cachedWorld, cachedEditor);

    const contentRight = geom.lineClient > 0
      ? geom.lineOrigin + geom.lineClient
      : geom.offsetW - metrics.borderLeft - metrics.borderRight - metrics.padRight - (metrics.gutter || 0);
    let wrapAffinity = null;
    let placed;
    if (geom.usedRange) {
      let chosen = geom.rangeGeom.downstream;
      if (geom.rangeGeom.twoPlace && geom.rangeGeom.upstream && affinity) {
        const up = geom.rangeGeom.upstream;
        const down = geom.rangeGeom.downstream;
        let pickUpstream = false;
        if (affinity.mode === "upstream") {
          pickUpstream = Number.isFinite(affinity.matchTop)
            ? Math.abs(up.rawTop - affinity.matchTop) <= metrics.lineHeightPx * 0.5
            : true;
        } else if (affinity.mode === "pointer" && Number.isFinite(affinity.clientY)) {
          const scaleY = caretScale(geom.box.height, geom.offsetH, ancestor.sy, ancestor.known);
          const halfH = (line.height * scaleY) / 2;
          const upCenterY = geom.box.top + (metrics.borderTop + up.rawTop + line.top - geom.scrollTop) * scaleY + halfH;
          const downCenterY = geom.box.top + (metrics.borderTop + down.rawTop + line.top - geom.scrollTop) * scaleY + halfH;
          pickUpstream = Math.abs(affinity.clientY - upCenterY) < Math.abs(affinity.clientY - downCenterY);
        } else if ((affinity.mode === "up" || affinity.mode === "down") && Number.isFinite(affinity.refTop)) {
          const targetTop = affinity.mode === "up"
            ? affinity.refTop - metrics.lineHeightPx
            : affinity.refTop + metrics.lineHeightPx;
          pickUpstream = Math.abs(up.rawTop - targetTop) < Math.abs(down.rawTop - targetTop);
        }
        if (pickUpstream) {
          chosen = up;
          wrapAffinity = "upstream";
        } else {
          wrapAffinity = "downstream";
        }
      }
      let rangeLeft = chosen.rawLeft;
      if (!metrics.singleLine && Number.isFinite(contentRight)) {
        rangeLeft = Math.min(rangeLeft, contentRight);
        if (metrics.isRtl) rangeLeft = Math.max(rangeLeft, metrics.padLeft);
      }
      placed = { left: rangeLeft, top: chosen.rawTop };
    } else {
      placed = endOfLineMarker({
        markerLeft: geom.rawLeft,
        markerTop: geom.rawTop,
        lineHeight: metrics.lineHeightPx,
        padLeft: metrics.padLeft,
        padTop: metrics.padTop,
        contentRight,
        atEndOfLine: glyphInfo.atEndOfLine,
        hasLineText: linePrefix.length > 0,
        textAlign: metrics.textAlign,
        direction: metrics.direction,
      });
    }
    const rect = {
      ...projectCaretRect({
        box: geom.box,
        offsetW: geom.offsetW,
        offsetH: geom.offsetH,
        markerLeft: placed.left,
        markerTop: placed.top + line.top,
        scrollLeft: geom.scrollLeft,
        scrollTop: geom.scrollTop,
        borderLeft: metrics.borderLeft,
        borderTop: metrics.borderTop,
        borderRight: metrics.borderRight,
        borderBottom: metrics.borderBottom,
        padLeft: metrics.padLeft,
        padTop: metrics.padTop,
        padRight: metrics.padRight,
        padBottom: metrics.padBottom,
        glyphWidth: geom.glyphWidth,
        lineHeightPx: line.height,
        hasGlyph: glyphInfo.hasGlyph,
        glyph: glyphInfo.glyph,
        devicePixelRatio: windowRef.devicePixelRatio,
        ancestorScaleX: ancestor.sx,
        ancestorScaleY: ancestor.sy,
        ancestorKnown: ancestor.known,
      }),
      fontFamily: metrics.fontFamily,
      fontSize: metrics.fontSize,
      fontWeight: metrics.fontWeight,
      fontStyle: metrics.fontStyle,
      lineHeight: line.css,
      color: metrics.color,
      box: geom.box,
      el,
      pos: start,
      markerTop: placed.top,
      wrapAffinity,
    };
    latestRect = rect;
    notify(rect);
    return rect;
  };

  return {
    measure,
    latest() {
      return latestRect;
    },
    // No caret field has focus: the canvas engine stops drawing the last one.
    clear() {
      if (latestRect === null) return;
      latestRect = null;
      notify(null);
    },
    subscribe(fn) {
      subscribers.add(fn);
      return () => subscribers.delete(fn);
    },
    isSkippedHost,
    // Drop the cached style so the next measure copies the host's width again.
    invalidate,
    dispose() {
      if (disposed) return;
      disposed = true;
      subscribers.clear();
      cachedEl = null;
      cachedWorld = null;
      cachedEditor = null;
      metrics = null;
      latestRect = null;
      caretRange = null;
      for (const { target, type, fn, options } of themeListeners) {
        try {
          target?.removeEventListener?.(type, fn, options);
        } catch {
        }
      }
      themeListeners.length = 0;
      try {
        themeObserver?.disconnect();
      } catch {
      }
      themeObserver = null;
      mirror.remove();
    },
  };
}

export function measureCaretRect(element, doc, win) {
  const measurer = createCaretMeasurer({ doc, win });
  try {
    return measurer.measure(element);
  } finally {
    measurer.dispose();
  }
}
