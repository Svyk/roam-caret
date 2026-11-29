const MARKER_CHAR = "\u200b";
const INPUT_LINE_EM = 1.5;
const INPUT_TEXT_EM = 1.2;
// Roam Grid keeps the browser caret. A Plexus board (.pxd-root) is measured:
// its transform is the textarea's border box divided by its layout size.
const SKIP_HOST_SELECTOR = ".rg-root";
const HAS_RTL_RE = /[\u0590-\u08ff\u200f\ufb1d-\ufdff\ufe70-\ufeff]/;

function isBreakingSpace(code) {
  return code === 32 || code === 9 || code === 10 || code === 13 || code === 12 || code === 11;
}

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

const CLUSTER_SLICE = 64;
let defaultSegmenter = null;
let defaultSegmenterCtor = null;

function createGraphemeSegmenter(win) {
  const Seg = win && "Intl" in win ? win.Intl?.Segmenter : globalThis.Intl?.Segmenter;
  if (typeof Seg !== "function") return null;
  try {
    return new Seg(undefined, { granularity: "grapheme" });
  } catch {
    return null;
  }
}

function getDefaultSegmenter() {
  const Seg = globalThis.Intl?.Segmenter;
  if (typeof Seg !== "function") return null;
  if (!defaultSegmenter || defaultSegmenterCtor !== Seg) {
    defaultSegmenterCtor = Seg;
    try {
      defaultSegmenter = new Seg(undefined, { granularity: "grapheme" });
    } catch {
      defaultSegmenter = null;
    }
  }
  return defaultSegmenter;
}

// The letter in the box is the grapheme cluster after the caret. End of text
// and end of line have none: a width probe must not be drawn as a letter.
export function nextCaretGlyph(value, index, segmenter) {
  const text = value == null ? "" : String(value);
  const at = Number(index);
  const i = Number.isFinite(at) ? Math.max(0, Math.min(at, text.length)) : text.length;
  if (i >= text.length) return { glyph: "", hasGlyph: false, atEndOfLine: true };
  const ch = text[i];
  if (ch === "\n" || ch === "\r") return { glyph: "", hasGlyph: false, atEndOfLine: true };
  const seg = segmenter === undefined ? getDefaultSegmenter() : segmenter;
  const span = charSpanAt(text, i, seg);
  return { glyph: text.slice(span.start, span.end), hasGlyph: true, atEndOfLine: false };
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

function cpEnd(text, i) {
  const c = text.charCodeAt(i);
  if (c >= 0xd800 && c <= 0xdbff && i + 1 < text.length) {
    const lo = text.charCodeAt(i + 1);
    if (lo >= 0xdc00 && lo <= 0xdfff) return i + 2;
  }
  return i + 1;
}

function cpStartBefore(text, i) {
  if (i >= 2) {
    const lo = text.charCodeAt(i - 1);
    if (lo >= 0xdc00 && lo <= 0xdfff) {
      const hi = text.charCodeAt(i - 2);
      if (hi >= 0xd800 && hi <= 0xdbff) return i - 2;
    }
  }
  return i - 1;
}

function isRegionalIndicator(cp) {
  return cp >= 0x1f1e6 && cp <= 0x1f1ff;
}

// Combining marks, variation selectors, Fitzpatrick emoji modifiers, and tag chars.
function isClusterExtend(cp) {
  return (
    (cp >= 0x0300 && cp <= 0x036f)
    || (cp >= 0x0483 && cp <= 0x0489)
    || (cp >= 0x0591 && cp <= 0x05bd)
    || cp === 0x05bf
    || cp === 0x05c1
    || cp === 0x05c2
    || cp === 0x05c4
    || cp === 0x05c5
    || cp === 0x05c7
    || (cp >= 0x0610 && cp <= 0x061a)
    || (cp >= 0x064b && cp <= 0x065f)
    || cp === 0x0670
    || (cp >= 0x1ab0 && cp <= 0x1aff)
    || (cp >= 0x1dc0 && cp <= 0x1dff)
    || (cp >= 0x20d0 && cp <= 0x20ff)
    || (cp >= 0xfe00 && cp <= 0xfe0f)
    || (cp >= 0xfe20 && cp <= 0xfe2f)
    || (cp >= 0x1f3fb && cp <= 0x1f3ff)
    || (cp >= 0xe0020 && cp <= 0xe007f)
    || (cp >= 0xe0100 && cp <= 0xe01ef)
  );
}

// Fallback code-point scan when Intl.Segmenter is unavailable.
function scanCharSpanAt(text, index) {
  const len = text.length;
  if (index >= len) return { start: index, end: index };
  const c0 = text.charCodeAt(index);
  if (c0 < 0xd800 && (index + 1 >= len || text.charCodeAt(index + 1) < 0x0300)) {
    return { start: index, end: index + 1 };
  }
  let end = cpEnd(text, index);
  const firstCp = text.codePointAt(index);
  if (isRegionalIndicator(firstCp) && end < len && isRegionalIndicator(text.codePointAt(end))) {
    end = cpEnd(text, end);
  }
  while (end < len) {
    const nextCode = text.charCodeAt(end);
    if (nextCode < 0x0300) break;
    if (nextCode === 0x200d) {
      end += 1;
      if (end < len) {
        const afterZwj = text.charCodeAt(end);
        if (afterZwj !== 10 && afterZwj !== 13) end = cpEnd(text, end);
      }
      continue;
    }
    const nextCp = text.codePointAt(end);
    if (isClusterExtend(nextCp)) {
      end = cpEnd(text, end);
      continue;
    }
    break;
  }
  return { start: index, end };
}

function scanCharSpanBefore(text, index) {
  if (index <= 0) return { start: 0, end: 0 };
  const c = text.charCodeAt(index - 1);
  if (c < 0x0300) return { start: index - 1, end: index };
  let start = cpStartBefore(text, index);
  let cp = text.codePointAt(start);
  while (start > 0 && isClusterExtend(cp)) {
    start = cpStartBefore(text, start);
    cp = text.codePointAt(start);
  }
  while (start > 0 && text.charCodeAt(start - 1) === 0x200d) {
    start -= 1;
    if (start === 0) break;
    start = cpStartBefore(text, start);
    cp = text.codePointAt(start);
    while (start > 0 && isClusterExtend(cp)) {
      start = cpStartBefore(text, start);
      cp = text.codePointAt(start);
    }
  }
  if (isRegionalIndicator(cp) && start >= 2) {
    const prevStart = cpStartBefore(text, start);
    if (isRegionalIndicator(text.codePointAt(prevStart))) {
      let count = 2;
      let scan = prevStart;
      while (scan >= 2) {
        const s2 = cpStartBefore(text, scan);
        if (isRegionalIndicator(text.codePointAt(s2))) {
          count += 1;
          scan = s2;
        } else {
          break;
        }
      }
      if (count % 2 === 0) start = prevStart;
    }
  }
  return { start, end: index };
}

// Span of one grapheme cluster at `index`. ASCII keeps the zero-call fast path;
// non-ASCII uses the platform's Intl.Segmenter on a short slice around the caret.
function charSpanAt(text, index, segmenter) {
  const len = text.length;
  if (index >= len) return { start: index, end: index };
  const c0 = text.charCodeAt(index);
  if (c0 < 0x80 && (index + 1 >= len || text.charCodeAt(index + 1) < 0x80)) {
    return { start: index, end: index + 1 };
  }
  if (segmenter) {
    let sliceEnd = Math.min(len, index + CLUSTER_SLICE);
    if (sliceEnd < len) {
      const last = text.charCodeAt(sliceEnd - 1);
      if (last >= 0xd800 && last <= 0xdbff) sliceEnd += 1;
    }
    const first = segmenter.segment(text.slice(index, sliceEnd)).containing(0);
    if (first && first.segment.length > 0) {
      return { start: index, end: index + first.segment.length };
    }
  }
  return scanCharSpanAt(text, index);
}

function charSpanBefore(text, index, segmenter) {
  if (index <= 0) return { start: 0, end: 0 };
  const c = text.charCodeAt(index - 1);
  if (c < 0x80) return { start: index - 1, end: index };
  if (segmenter) {
    let sliceStart = Math.max(0, index - CLUSTER_SLICE);
    if (sliceStart > 0) {
      const first = text.charCodeAt(sliceStart);
      if (first >= 0xdc00 && first <= 0xdfff) sliceStart -= 1;
    }
    if (sliceStart > 0 && isRegionalIndicator(text.codePointAt(sliceStart))) {
      let riBefore = 0;
      let scan = sliceStart;
      while (scan >= 2) {
        const prev = cpStartBefore(text, scan);
        if (isRegionalIndicator(text.codePointAt(prev))) {
          riBefore += 1;
          scan = prev;
        } else {
          break;
        }
      }
      if (riBefore % 2 === 1) sliceStart = cpStartBefore(text, sliceStart);
    }
    const slice = text.slice(sliceStart, index);
    const last = segmenter.segment(slice).containing(slice.length - 1);
    if (last && last.segment.length > 0) {
      return { start: sliceStart + last.index, end: index };
    }
  }
  return scanCharSpanBefore(text, index);
}

function measureCharRect(range, textNode, start, end, pickLast) {
  range.setStart(textNode, start);
  range.setEnd(textNode, end);
  return rangeRectFor(range, pickLast);
}

// Infer visual direction of [start, end] from its same-line neighbours' Range
// rects (no bidi table). Falls back to the element's direction when isolated.
// When both neighbours exist on the same line and disagree (a bidi run
// boundary), trust whichever neighbour is physically adjacent.
function isCharRtlFromRange(range, textNode, text, start, end, rect, lineHeightPx, fallbackRtl, knownPrev, knownNext, segmenter) {
  const len = text.length;
  const tol = (lineHeightPx || 19) * 0.5;
  const rectMid = (rect.left + rect.right) * 0.5;

  let nextSame = null;
  let nextSaysRtl = null;
  if (end < len) {
    let rNext = knownNext;
    if (rNext === undefined) {
      const next = charSpanAt(text, end, segmenter);
      rNext = measureCharRect(range, textNode, next.start, next.end, false);
    }
    if (rNext && Math.abs(rNext.top - rect.top) < tol) {
      const nextMid = (rNext.left + rNext.right) * 0.5;
      if (Math.abs(nextMid - rectMid) > 0.25) {
        nextSame = rNext;
        nextSaysRtl = nextMid < rectMid;
      }
    }
  }
  let prevSame = null;
  let prevSaysRtl = null;
  if (start > 0) {
    let rPrev = knownPrev;
    if (rPrev === undefined) {
      const prev = charSpanBefore(text, start, segmenter);
      rPrev = measureCharRect(range, textNode, prev.start, prev.end, true);
    }
    if (rPrev && Math.abs(rPrev.top - rect.top) < tol) {
      const prevMid = (rPrev.left + rPrev.right) * 0.5;
      if (Math.abs(rectMid - prevMid) > 0.25) {
        prevSame = rPrev;
        prevSaysRtl = rectMid < prevMid;
      }
    }
  }
  if (nextSaysRtl !== null && prevSaysRtl !== null) {
    if (nextSaysRtl === prevSaysRtl) return nextSaysRtl;
    const prevGap = Math.min(Math.abs(rect.left - prevSame.right), Math.abs(prevSame.left - rect.right));
    const nextGap = Math.min(Math.abs(nextSame.left - rect.right), Math.abs(rect.left - nextSame.right));
    return prevGap < nextGap ? prevSaysRtl : nextSaysRtl;
  }
  if (nextSaysRtl !== null) return nextSaysRtl;
  if (prevSaysRtl !== null) return prevSaysRtl;
  return fallbackRtl;
}

// Measure a caret index inside an unsplit Text node so paragraphs wrap
// identically to the field without introducing a mid-word break opportunity or
// phantom trailing row. When `checkUpstream` is true and 0 < localPos < len,
// also measures the preceding character so a two-place soft-wrap boundary
// (end of line N vs start of line N+1) exposes both placements.
function measureRangePos(range, textNode, text, localPos, isRtl, lineHeightPx, checkUpstream, hasRtl, segmenter) {
  const len = text.length;
  const tol = (lineHeightPx || 19) * 0.5;
  if (localPos < len) {
    const nextSpan = charSpanAt(text, localPos, segmenter);
    const rNext = measureCharRect(range, textNode, nextSpan.start, nextSpan.end, false);
    if (rNext) {
      let rPrev = null;
      let prevSpan = null;
      if (checkUpstream && localPos > 0) {
        prevSpan = charSpanBefore(text, localPos, segmenter);
        rPrev = measureCharRect(range, textNode, prevSpan.start, prevSpan.end, true);
        let steps = 0;
        while (!rPrev && prevSpan.start > 0 && steps++ < 8) {
          prevSpan = charSpanBefore(text, prevSpan.start, segmenter);
          rPrev = measureCharRect(range, textNode, prevSpan.start, prevSpan.end, true);
        }
      }
      const nextRtl = hasRtl
        ? isCharRtlFromRange(
            range, textNode, text, nextSpan.start, nextSpan.end, rNext, lineHeightPx, isRtl,
            checkUpstream ? rPrev : undefined, undefined, segmenter,
          )
        : false;
      const downstream = {
        left: nextRtl ? rNext.right : rNext.left,
        top: rNext.top,
        height: rNext.height,
      };
      if (rPrev && (rNext.top - rPrev.top) > tol) {
        const prevRtl = hasRtl
          ? isCharRtlFromRange(
              range, textNode, text, prevSpan.start, prevSpan.end, rPrev, lineHeightPx, isRtl,
              undefined, rNext, segmenter,
            )
          : false;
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
    let prevSpan = charSpanBefore(text, localPos, segmenter);
    let rPrev = measureCharRect(range, textNode, prevSpan.start, prevSpan.end, true);
    let steps = 0;
    while (!rPrev && prevSpan.start > 0 && steps++ < 8) {
      prevSpan = charSpanBefore(text, prevSpan.start, segmenter);
      rPrev = measureCharRect(range, textNode, prevSpan.start, prevSpan.end, true);
    }
    if (rPrev) {
      const prevRtl = hasRtl
        ? isCharRtlFromRange(
            range, textNode, text, prevSpan.start, prevSpan.end, rPrev, lineHeightPx, isRtl,
            undefined, undefined, segmenter,
          )
        : false;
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

function shouldPickUpstream({
  affinity,
  upTop,
  downTop,
  upLeft,
  downLeft,
  lineHeightPx,
  geom,
  metrics,
  line,
  ancestor,
}) {
  if (!affinity || !affinity.mode || affinity.mode === "downstream") return false;
  if (affinity.mode === "upstream") {
    return Number.isFinite(affinity.matchTop)
      ? Math.abs(upTop - affinity.matchTop) <= lineHeightPx * 0.5
      : true;
  }
  if (affinity.mode === "pointer" && Number.isFinite(affinity.clientY)) {
    const boxBottom = geom.box.bottom ?? geom.box.top + geom.box.height;
    const lo = geom.box.top + 1;
    const hi = boxBottom - 1;
    const clampedY = lo > hi
      ? (geom.box.top + boxBottom) / 2
      : Math.min(hi, Math.max(lo, affinity.clientY));
    const scaleY = caretScale(geom.box.height, geom.offsetH, ancestor.sy, ancestor.known);
    const halfH = (line.height * scaleY) / 2;
    const upCenterY = geom.box.top + (metrics.borderTop + upTop + line.top - geom.scrollTop) * scaleY + halfH;
    const downCenterY = geom.box.top + (metrics.borderTop + downTop + line.top - geom.scrollTop) * scaleY + halfH;
    return Math.abs(clampedY - upCenterY) < Math.abs(clampedY - downCenterY);
  }
  if (
    (affinity.mode === "up" || affinity.mode === "down")
    && Number.isFinite(affinity.goalX)
    && Number.isFinite(upLeft)
    && Number.isFinite(downLeft)
  ) {
    return Math.abs(affinity.goalX - upLeft) < Math.abs(affinity.goalX - downLeft);
  }
  return false;
}

// One Text node per mirror block, edited in place: common prefix and suffix
// stay untouched so Blink preserves shaping on both sides of the edit.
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
    let prevEnd = prev.length;
    let nextEnd = next.length;
    while (prevEnd > same && nextEnd > same && prev.charCodeAt(prevEnd - 1) === next.charCodeAt(nextEnd - 1)) {
      prevEnd -= 1;
      nextEnd -= 1;
    }
    node.replaceData(same, prevEnd - same, next.slice(same, nextEnd));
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
  let markerMode = "inline";
  let caretRange = null;
  let graphemeSegmenter = createGraphemeSegmenter(windowRef);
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
  marker.style.display = "inline";
  marker.style.padding = "0";
  marker.style.border = "0";
  marker.style.margin = "0";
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
  const setMarker = editableText(documentRef, marker);
  setMarker(MARKER_CHAR);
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

  // Read all host style and ancestry inputs before touching the mirror so the
  // document flush happens while the mirror is still clean.
  const readHostStyle = (el, clientW) => {
    const computedStyle = windowRef.getComputedStyle(el);
    const copied = MIRROR_PROPERTIES.map((name) => computedStyle[name]);
    const nextMetrics = readMetrics(computedStyle);
    const rawWidth = px(computedStyle.width);
    const isBorderBox = computedStyle.boxSizing === "border-box";
    const computedContentW = isBorderBox
      ? rawWidth - nextMetrics.borderLeft - nextMetrics.borderRight - nextMetrics.padLeft - nextMetrics.padRight
      : rawWidth;
    const clientContentW = clientW > 0 ? Math.max(0, clientW - nextMetrics.padLeft - nextMetrics.padRight) : 0;
    const gutter = clientW > 0 && rawWidth > 0 && computedContentW > clientContentW + 1.5
      ? computedContentW - clientContentW
      : 0;
    nextMetrics.gutter = gutter;
    nextMetrics.singleLine = el.tagName === "INPUT";
    return {
      metrics: nextMetrics,
      copied,
      rawWidth,
      gutter,
      overflowWrap: computedStyle.overflowWrap || "",
      wordBreak: computedStyle.wordBreak || "",
      singleLine: nextMetrics.singleLine,
      world: el?.closest?.(".pxd-world") || null,
      editor: el?.closest?.(".pxd-item__editor") || null,
    };
  };

  // Write the host's used style onto the mirror. Page cards wrap with
  // overflow-wrap:anywhere; note cards use word-break. Forcing break-word
  // measured a different line than the textarea.
  const writeHostStyle = (patch) => {
    MIRROR_PROPERTIES.forEach((name, index) => {
      style[name] = patch.copied[index];
    });
    // Keep border-style active so border-box width subtracts borderLeft/borderRight
    // just like the field; otherwise border-style: none zeros the mirror's borders.
    style.borderStyle = "solid";
    style.borderColor = "transparent";
    // Subtract any vertical scrollbar gutter so the mirror's content box equals the field's.
    if (patch.gutter > 0 && patch.rawWidth > patch.gutter) {
      style.width = `${patch.rawWidth - patch.gutter}px`;
    }
    if (patch.overflowWrap) style.overflowWrap = patch.overflowWrap;
    if (patch.wordBreak) style.wordBreak = patch.wordBreak;
    style.whiteSpace = patch.singleLine ? "pre" : "pre-wrap";
    // A single-line <input> whose text overflows aligns from the start edge and
    // scrolls, whereas an overflow:visible div shifts overflowing center/right
    // text into negative coordinates. min-width:100% + width:max-content keeps
    // short text aligned inside the box and expands overflowing text to fit.
    lineBlock.style.minWidth = patch.singleLine ? "100%" : "";
    lineBlock.style.width = patch.singleLine ? "max-content" : "";
  };

  const setMarkerMode = (nextMode) => {
    if (nextMode === markerMode) return;
    markerMode = nextMode;
    marker.style.display = nextMode === "none" ? "none" : "inline";
  };

  const measure = (el, opts) => {
    if (disposed || mirror.isConnected === false) return null;
    if (!opts?.verified && (!isTextTarget(el) || isSkippedHost(el))) return null;

    // Phase 1: read everything from the field and its ancestors BEFORE any
    // write to the mirror. Flushing pending document style/layout while the
    // mirror is untouched lets Blink take its fast single-line path when the
    // mirror text is updated next.
    const fontSizeInline = inlineProp(el, "font-size");
    const lineHeightInline = inlineProp(el, "line-height");
    const value = el.value ?? "";
    const start = Math.min(el.selectionStart ?? value.length, value.length);
    const box = el.getBoundingClientRect();
    if (!box) return null;
    const offsetW = el.offsetWidth || 0;
    const offsetH = el.offsetHeight || 0;
    const clientW = Number(el.clientWidth) || 0;
    const scrollLeft = el.scrollLeft || 0;
    const scrollTop = el.scrollTop || 0;
    const nextOffsetW = Math.round(offsetW);
    const nextClientW = Math.round(clientW);
    const needStyle =
      el !== cachedEl
      || fontSizeInline !== cachedFontSize
      || lineHeightInline !== cachedLineHeight
      || (cachedOffsetW >= 0 && (nextOffsetW !== cachedOffsetW || nextClientW !== cachedClientW));
    let stylePatch = null;
    if (needStyle) {
      stylePatch = readHostStyle(el, clientW);
      metrics = stylePatch.metrics;
      cachedWorld = stylePatch.world;
      cachedEditor = stylePatch.editor;
      cachedEl = el;
      cachedFontSize = fontSizeInline;
      cachedLineHeight = lineHeightInline;
    } else if ((cachedWorld && cachedWorld.isConnected === false) || (cachedEditor && cachedEditor.isConnected === false)) {
      cachedWorld = el?.closest?.(".pxd-world") || null;
      cachedEditor = el?.closest?.(".pxd-item__editor") || null;
    }
    const ancestor = plexusScaleFrom(cachedWorld, cachedEditor);
    const devicePixelRatio = windowRef.devicePixelRatio;
    cachedOffsetW = nextOffsetW;
    cachedClientW = nextClientW;

    // Phase 2: write the mirror (style copy if needed, text nodes, marker).
    if (stylePatch) writeHostStyle(stylePatch);

    const glyphInfo = nextCaretGlyph(value, start, graphemeSegmenter);
    const split = !metrics.singleLine && start > 0 ? value.lastIndexOf("\n", start - 1) : -1;
    const lineStart = split < 0 ? 0 : split + 1;
    const localPos = start - lineStart;
    const atParagraphEnd = start >= value.length || value.charCodeAt(start) === 10;
    if (split < 0) {
      setBefore("");
    } else {
      const before = value.slice(0, split);
      // An empty last paragraph still takes a line in the textarea.
      setBefore(before === "" || before.endsWith("\n") ? before + MARKER_CHAR : before);
    }

    let linePrefix = "";
    let lineText = "";
    let useRange = false;
    let useInlineMarker = false;
    let hasRtl = false;

    if (metrics.needsSuffix) {
      // Centred, right, and justified text: unsplit Text node + Range.
      const nextNl = metrics.singleLine ? -1 : value.indexOf("\n", start);
      lineText = nextNl < 0 ? value.slice(lineStart) : value.slice(lineStart, nextNl);
      useRange = lineText.length > 0 && !!setLine.node && typeof documentRef.createRange === "function";
      if (useRange) {
        hasRtl = metrics.isRtl || HAS_RTL_RE.test(lineText);
        setLine(lineText);
        setSuffix("");
        setMarkerMode("none");
      } else {
        linePrefix = value.slice(lineStart, start);
        setLine(linePrefix);
        setMarker(MARKER_CHAR);
        setSuffix(nextNl < 0 ? value.slice(start) : value.slice(start, nextNl));
        setMarkerMode("inline");
      }
    } else if (!metrics.singleLine && localPos > 0 && !atParagraphEnd) {
      // Start-aligned wrapping field, mid-paragraph: inline marker holding the
      // character under the caret + rest of its word up to breaking whitespace.
      // Falls back to Range when RTL characters are present (inline offsetLeft
      // is always the left edge, whereas RTL carets sit on the right edge).
      linePrefix = value.slice(lineStart, start);
      const markerChar = glyphInfo.hasGlyph
        ? glyphInfo.glyph
        : (() => {
            const span = charSpanAt(value, start, graphemeSegmenter);
            return value.slice(span.start, span.end);
          })();
      const markerEnd = start + markerChar.length;
      let wordEnd = markerEnd;
      while (wordEnd < value.length && !isBreakingSpace(value.charCodeAt(wordEnd))) wordEnd += 1;
      const wordTail = value.slice(markerEnd, wordEnd);
      hasRtl = metrics.isRtl || HAS_RTL_RE.test(linePrefix) || HAS_RTL_RE.test(markerChar) || HAS_RTL_RE.test(wordTail);
      if (hasRtl && !!setLine.node && typeof documentRef.createRange === "function") {
        const nextNl = value.indexOf("\n", start);
        lineText = nextNl < 0 ? value.slice(lineStart) : value.slice(lineStart, nextNl);
        useRange = true;
        setLine(lineText);
        setSuffix("");
        setMarkerMode("none");
      } else {
        useInlineMarker = true;
        setLine(linePrefix);
        setMarker(markerChar);
        setSuffix(wordTail);
        setMarkerMode("inline");
      }
    } else {
      // Paragraph boundaries (index 0, empty line, end of paragraph) and
      // start-aligned single-line inputs: same inline marker with zero-width
      // space so y agrees with mid-paragraph carets under line-height: normal
      // and tall fallback glyphs.
      linePrefix = value.slice(lineStart, start);
      setLine(linePrefix);
      setMarker(MARKER_CHAR);
      setSuffix("");
      setMarkerMode("inline");
    }

    // text-indent belongs to the first line of the whole value only.
    const indent = split < 0 ? "" : "0px";
    if (indent !== lineIndent) {
      lineIndent = indent;
      lineBlock.style.textIndent = indent;
    }
    // In inline-marker mode, `marker` itself holds the character under the caret,
    // so `glyphEl` needs neither a write nor a width read.
    if (!useInlineMarker) {
      setGlyph(glyphInfo.hasGlyph ? glyphInfo.glyph : "0");
    }

    // Phase 3: read ONLY mirror-side geometry.
    const affinity = opts?.affinity || null;
    const checkUpstream = !metrics.singleLine && !!affinity && !!affinity.mode && affinity.mode !== "downstream";

    const readRangeGeom = () => {
      if (!caretRange) caretRange = documentRef.createRange();
      const mirrorRect = mirror.getBoundingClientRect?.();
      const pos = measureRangePos(
        caretRange, setLine.node, lineText, localPos, metrics.isRtl, metrics.lineHeightPx, checkUpstream, hasRtl, graphemeSegmenter,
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

    const rangeGeom = useRange ? readRangeGeom() : null;
    if (useRange && !rangeGeom) return null;
    let rawLeft = 0;
    let rawTop = 0;
    let glyphWidth;
    if (rangeGeom) {
      rawLeft = rangeGeom.downstream.rawLeft;
      rawTop = rangeGeom.downstream.rawTop;
      glyphWidth = glyphEl.offsetWidth || metrics.fontSizePx * 0.6 || 8;
    } else {
      rawLeft = marker.offsetLeft || 0;
      const markerH = Number(marker.offsetHeight) || 0;
      const halfLead = markerH > 0 ? (markerH - metrics.lineHeightPx) / 2 : 0;
      rawTop = (marker.offsetTop || 0) + halfLead;
      glyphWidth = useInlineMarker
        ? (marker.offsetWidth || metrics.fontSizePx * 0.6 || 8)
        : (glyphEl.offsetWidth || metrics.fontSizePx * 0.6 || 8);
    }
    const lineTopRaw = split < 0 ? metrics.padTop : lineBlock.offsetTop;
    const geom = {
      box,
      glyphWidth,
      offsetH,
      offsetW,
      clientW,
      rawLeft,
      rawTop,
      rangeGeom,
      usedRange: !!rangeGeom,
      scrollLeft,
      scrollTop,
      lineClient: Number(lineBlock.clientWidth) || 0,
      lineOrigin: Number(lineBlock.offsetLeft) || 0,
      lineTop: Number.isFinite(lineTopRaw) ? lineTopRaw : metrics.padTop,
    };

    const line = caretLine(metrics, geom.offsetH);

    const contentRight = geom.lineClient > 0
      ? geom.lineOrigin + geom.lineClient
      : geom.offsetW - metrics.borderLeft - metrics.borderRight - metrics.padRight - (metrics.gutter || 0);
    let wrapAffinity = null;
    let placed;
    if (geom.usedRange) {
      const clampRangeLeft = (x) => {
        let v = x;
        if (!metrics.singleLine && Number.isFinite(contentRight)) {
          v = Math.min(v, contentRight);
          if (metrics.isRtl) v = Math.max(v, metrics.padLeft);
        }
        return v;
      };
      let chosen = geom.rangeGeom.downstream;
      if (geom.rangeGeom.twoPlace && geom.rangeGeom.upstream) {
        const up = geom.rangeGeom.upstream;
        const down = geom.rangeGeom.downstream;
        const pickUpstream = shouldPickUpstream({
          affinity,
          upTop: up.rawTop,
          downTop: down.rawTop,
          upLeft: clampRangeLeft(up.rawLeft),
          downLeft: clampRangeLeft(down.rawLeft),
          lineHeightPx: metrics.lineHeightPx,
          geom,
          metrics,
          line,
          ancestor,
        });
        if (pickUpstream) {
          chosen = up;
          wrapAffinity = "upstream";
        } else {
          wrapAffinity = "downstream";
        }
      }
      placed = { left: clampRangeLeft(chosen.rawLeft), top: chosen.rawTop };
    } else if (useInlineMarker) {
      let downLeft = geom.rawLeft;
      if (Number.isFinite(contentRight)) downLeft = Math.min(downLeft, contentRight);
      const downTop = geom.rawTop;
      const isTwoPlace = localPos > 0
        && geom.rawLeft <= metrics.padLeft + 0.5
        && downTop >= geom.lineTop + metrics.lineHeightPx * 0.5;
      if (isTwoPlace) {
        const approxUpTop = downTop - metrics.lineHeightPx;
        const isVertical = affinity?.mode === "up" || affinity?.mode === "down";
        let upPlaced = null;
        let pickUpstream = false;
        const readUpstream = () => {
          if (!setLine.node || typeof documentRef.createRange !== "function") return null;
          if (!caretRange) caretRange = documentRef.createRange();
          const mirrorRect = mirror.getBoundingClientRect?.();
          if (!mirrorRect) return null;
          let prevSpan = charSpanBefore(linePrefix, localPos, graphemeSegmenter);
          let rPrev = measureCharRect(caretRange, setLine.node, prevSpan.start, prevSpan.end, true);
          let steps = 0;
          while (!rPrev && prevSpan.start > 0 && steps++ < 8) {
            prevSpan = charSpanBefore(linePrefix, prevSpan.start, graphemeSegmenter);
            rPrev = measureCharRect(caretRange, setLine.node, prevSpan.start, prevSpan.end, true);
          }
          if (!rPrev) return null;
          const upTop = rPrev.top - (mirrorRect.top + metrics.borderTop) + (rPrev.height - metrics.lineHeightPx) / 2;
          if (downTop - upTop <= metrics.lineHeightPx * 0.5) return null;
          let upLeft = rPrev.right - (mirrorRect.left + metrics.borderLeft);
          if (Number.isFinite(contentRight)) upLeft = Math.min(upLeft, contentRight);
          return { left: upLeft, top: upTop };
        };
        if (isVertical) {
          if (Number.isFinite(affinity.goalX) && affinity.goalX > downLeft + 0.5) {
            upPlaced = readUpstream();
            if (upPlaced) {
              pickUpstream = shouldPickUpstream({
                affinity,
                upTop: upPlaced.top,
                downTop,
                upLeft: upPlaced.left,
                downLeft,
                lineHeightPx: metrics.lineHeightPx,
                geom,
                metrics,
                line,
                ancestor,
              });
            }
          }
        } else {
          pickUpstream = shouldPickUpstream({
            affinity,
            upTop: approxUpTop,
            downTop,
            upLeft: NaN,
            downLeft,
            lineHeightPx: metrics.lineHeightPx,
            geom,
            metrics,
            line,
            ancestor,
          });
          if (pickUpstream) upPlaced = readUpstream();
        }
        if (pickUpstream && upPlaced) {
          placed = upPlaced;
          wrapAffinity = "upstream";
        } else {
          placed = { left: downLeft, top: downTop };
          wrapAffinity = "downstream";
        }
      } else {
        placed = { left: downLeft, top: downTop };
      }
    } else {
      placed = endOfLineMarker({
        markerLeft: geom.rawLeft,
        markerTop: geom.rawTop,
        lineHeight: metrics.lineHeightPx,
        padLeft: metrics.padLeft,
        padTop: geom.lineTop,
        contentRight,
        atEndOfLine: glyphInfo.atEndOfLine,
        hasLineText: linePrefix.length > 0,
        textAlign: metrics.textAlign,
        direction: metrics.direction,
      });
      if (!metrics.singleLine && Number.isFinite(contentRight)) {
        placed = { left: Math.min(placed.left, contentRight), top: placed.top };
      }
    }
    const showGlyph = glyphInfo.hasGlyph && wrapAffinity !== "upstream";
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
        hasGlyph: showGlyph,
        glyph: showGlyph ? glyphInfo.glyph : "",
        devicePixelRatio,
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
      markerLeft: placed.left,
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
    // Re-publish a previously measured rect after a clip-only hide without re-measuring.
    restore(rect) {
      if (disposed || !rect || latestRect === rect) return;
      latestRect = rect;
      notify(rect);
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
      graphemeSegmenter = null;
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
