import { deviceMinPx, isSkippedHost, isTextTarget, scaledCaretWidth } from "./caret-measure.js";
import { DEMO_Z_INDEX, needsCanvas } from "./cursor-smith.js";
import { hexToRgba } from "./settings.js";
import { isRoamDark } from "./theme.js";

function isPasswordField(el) {
  if (!el || String(el.tagName || "").toUpperCase() !== "INPUT") return false;
  const type = String(el.type || el.getAttribute?.("type") || "").toLowerCase();
  return type === "password";
}

function isReadOnlyOrDisabledField(el) {
  return !!el && (el.readOnly === true || el.disabled === true);
}

export const DIAG_REASONS = Object.freeze({
  DRAWN: "Drawn.",
  NOT_MEASURED: "Not measured yet.",
  NO_FIELD: "No text field has focus.",
  PASSWORD: "Password fields always keep the browser caret.",
  READONLY: "Read-only or disabled fields have no editing caret.",
  UNMEASURABLE: "This field type or rich-text editor cannot be measured, so it keeps the browser caret.",
  ROAM_GRID: "Roam Grid cells keep the browser caret.",
  COVERED_PANEL: "The field is covered by a dialog or by the Studio.",
  PALETTE_OPEN: "The command palette is open.",
  SELECTION: "Text is selected.",
  COMPOSING: "Text is being composed with an input method.",
  WINDOW_BLUR: "The window is in the background.",
  SCROLLED_OUT: "The caret is scrolled out of view.",
  OCCLUDED: "Something on the page is on top of the field.",
  TOP_LAYER_FAIL: "The caret could not be raised above a dialog.",
  BROWSER_MODE: "The look needs no drawing, so the browser's caret is used in the caret colour.",
  ENGINE_FAILED: "The canvas engine stopped after repeated errors, so the browser caret is used.",
  OFF: "Roam Caret is off.",
  MOBILE: "Roam Caret does not draw on mobile.",
  SUSPENDED: "Roam Caret is suspended.",
});

const RECENT_OUTCOMES_MAX = 8;
const MAX_FIELD_LABEL = 40;
const CHAT_CONTAINER_SELECTOR = ".rm-ai-chat, .roam-ai-chat, [class*='ai-chat'], [class*='chat-panel'], [data-testid*='chat']";

function isContentEditableField(el) {
  if (!el) return false;
  if (el.isContentEditable === true) return true;
  if (el.isContentEditable === false) return false;
  const attr = String(el.getAttribute?.("contenteditable") ?? "").toLowerCase();
  return attr === "true" || attr === "plaintext-only";
}

function isBlockTextarea(el) {
  if (!el || String(el.tagName || "").toUpperCase() !== "TEXTAREA") return false;
  if (el.classList?.contains?.("rm-block__input")) return true;
  if (String(el.className || "").split(/\s+/).includes("rm-block__input")) return true;
  return String(el.id || "").startsWith("block-input-");
}

export function isChatField(el) {
  if (!el || el.nodeType !== 1) return false;
  try {
    if (el.closest?.(CHAT_CONTAINER_SELECTOR)) return true;
  } catch {
  }
  const label = String(el.getAttribute?.("aria-label") || el.getAttribute?.("placeholder") || el.placeholder || "");
  return /\b(chat|ask|message)\b/i.test(label);
}

// Describes a field without leaking graph content (no id, class list, value, or block text).
export function describeField(el, doc) {
  if (!el || el.nodeType !== 1 || el === doc?.body || el === doc?.documentElement) return null;
  const tag = String(el.tagName || "").toUpperCase();
  const editable = isContentEditableField(el);
  if (tag !== "INPUT" && tag !== "TEXTAREA" && !editable) return null;
  const block = isBlockTextarea(el);
  const kind = block ? "block" : tag === "INPUT" ? "input" : "textarea";

  let where = "other";
  const inSel = (sel) => {
    try {
      return !!el.closest?.(sel);
    } catch {
      return false;
    }
  };
  if (inSel(STUDIO_SELECTOR)) where = "studio";
  else if (inSel(IN_PALETTE_SELECTOR)) where = "command palette";
  else if (inSel(".rm-settings")) where = "settings";
  else if (inSel("dialog, .bp3-dialog, .bp3-overlay-content, [role='dialog']")) where = "dialog";
  else if (inSel(".rm-topbar")) where = "top bar";
  else if (inSel("#right-sidebar, .rm-right-sidebar, #roam-right-sidebar-content")) where = "right sidebar";
  else if (inSel(".roam-article, .roam-body-main, .rm-page-ref-brackets, .rm-block") || block) where = "page";

  const top = topLayerAncestor(el);
  const topLayer = isInnerTopLayer(top, doc);
  const out = { kind, where, topLayer };
  if (tag === "INPUT") {
    const rawType = el.type || el.getAttribute?.("type") || "text";
    out.type = String(rawType).toLowerCase();
  } else if (editable) {
    out.type = "contenteditable";
  }
  const rawLabel = el.getAttribute?.("aria-label") || el.getAttribute?.("placeholder") || el.placeholder || "";
  const cleanLabel = String(rawLabel).replace(/\s+/g, " ").trim();
  if (cleanLabel) out.label = [...cleanLabel].slice(0, MAX_FIELD_LABEL).join("");
  return out;
}

export function classifyNonHost(el, doc) {
  const field = describeField(el, doc);
  if (!field) return { field: null, caret: "none", reason: DIAG_REASONS.NO_FIELD };
  if (isPasswordField(el)) return { field, caret: "browser", reason: DIAG_REASONS.PASSWORD };
  if (isReadOnlyOrDisabledField(el)) return { field, caret: "none", reason: DIAG_REASONS.READONLY };
  if (isSkippedHost(el)) return { field, caret: "browser", reason: DIAG_REASONS.ROAM_GRID };
  return { field, caret: "browser", reason: DIAG_REASONS.UNMEASURABLE };
}

// Records only when (element, caret, reason) changes; holds no strong ref to any DOM node.
export function createOutcomeRecorder() {
  const elIds = new WeakMap();
  let nextId = 1;
  let lastElId = 0;
  let lastCaret = "";
  let lastReason = "";
  let current = null;
  const recent = [];

  const idOf = (el) => {
    if (!el || typeof el !== "object") return 0;
    let id = elIds.get(el);
    if (!id) {
      id = nextId++;
      elIds.set(el, id);
    }
    return id;
  };

  const record = (el, caret, reason, doc) => {
    const id = idOf(el);
    if (id === lastElId && caret === lastCaret && reason === lastReason) return;
    lastElId = id;
    lastCaret = caret;
    lastReason = reason;
    const field = describeField(el, doc);
    const inChat = field ? isChatField(el) : false;
    const at = Date.now();
    current = { field, caret, reason, at, inChat };
    if (!field) return;
    const dedupe = `${JSON.stringify(field)}|${caret}|${reason}`;
    const existing = recent.findIndex((item) => item._dedupe === dedupe);
    if (existing >= 0) recent.splice(existing, 1);
    recent.unshift({ field, caret, reason, at, _dedupe: dedupe });
    if (recent.length > RECENT_OUTCOMES_MAX) recent.length = RECENT_OUTCOMES_MAX;
  };

  const recordNonHost = (el, doc) => {
    if (!el || el.nodeType !== 1 || el === doc?.body || el === doc?.documentElement) {
      record(null, "none", DIAG_REASONS.NO_FIELD, doc);
      return;
    }
    const tag = el.tagName;
    const isInput = tag === "INPUT" || tag === "input";
    const isTextarea = tag === "TEXTAREA" || tag === "textarea";
    if (!isInput && !isTextarea && !isContentEditableField(el)) {
      record(null, "none", DIAG_REASONS.NO_FIELD, doc);
      return;
    }
    let caret;
    let reason;
    if (isInput && isPasswordField(el)) {
      caret = "browser";
      reason = DIAG_REASONS.PASSWORD;
    } else if (isReadOnlyOrDisabledField(el)) {
      caret = "none";
      reason = DIAG_REASONS.READONLY;
    } else {
      const id = idOf(el);
      if (
        id === lastElId
        && lastCaret === "browser"
        && (lastReason === DIAG_REASONS.ROAM_GRID || lastReason === DIAG_REASONS.UNMEASURABLE)
      ) {
        return;
      }
      caret = "browser";
      reason = (isInput || isTextarea) && isSkippedHost(el)
        ? DIAG_REASONS.ROAM_GRID
        : DIAG_REASONS.UNMEASURABLE;
    }
    record(el, caret, reason, doc);
  };

  const snapshot = (activeEl, doc) => {
    const nowMs = Date.now();
    let nowOut = current ? { field: current.field, caret: current.caret, reason: current.reason } : null;
    let nowInChat = !!current?.inChat;
    if (activeEl !== undefined) {
      const activeId = idOf(activeEl);
      if (activeId !== lastElId) {
        if (activeEl && isCaretHost(activeEl)) {
          const field = describeField(activeEl, doc);
          nowOut = { field, caret: "browser", reason: DIAG_REASONS.NOT_MEASURED };
          nowInChat = field ? isChatField(activeEl) : false;
        } else {
          const info = classifyNonHost(activeEl, doc);
          nowOut = { field: info.field, caret: info.caret, reason: info.reason };
          nowInChat = info.field ? isChatField(activeEl) : false;
        }
      }
    }
    return {
      now: nowOut,
      nowInChat,
      recent: recent.map(({ field, caret, reason, at }) => ({
        field,
        caret,
        reason,
        secondsAgo: Math.max(0, Math.round((nowMs - at) / 1000)),
      })),
    };
  };

  return { record, recordNonHost, snapshot };
}

const COMMAND_PALETTE_CLASS = "rm-command-palette";
const COMMAND_PALETTE_SELECTOR = `.${COMMAND_PALETTE_CLASS}`;
const PALETTE_PORTAL_CLASS = "rm-modal-portal--command-palette";
const MODAL_PORTAL_ID = "rm-modal-portal";
const IN_PALETTE_SELECTOR = `${COMMAND_PALETTE_SELECTOR}, .${PALETTE_PORTAL_CLASS}`;
const CARET_BOX_MARGIN_PX = 8;
const SETTLE_STABLE_FRAMES = 4;
const SETTLE_MAX_MS = 1000;
// Keys that commonly move a focused field without typing into it.
const MOVING_KEYS = new Set(["Alt", "Control", "Meta", "Enter", "Escape"]);
export const BASE_Z_INDEX = 40;
const TOP_LAYER_SELECTORS = ["dialog:modal", ":popover-open", ":fullscreen"];
// Plexus dispatches this on pan and zoom. The board moves by transform, so
// no scroll event follows. Not a window global.
export const CAMERA_EVENT = "plexus-diagram:camera";
const DEMO_CLASS = "cs-lite-demo";
export const SELECTION_CLASS = "cs-sel";
const SELECTION_BG = "--cs-selection";
const SELECTION_TEXT = "--cs-selection-text";
const STUDIO_SELECTOR = ".cs-studio";
export const STUDIO_OPEN_CLASS = "cs-studio-open";
// Blueprint sets this on <body> only while a modal with a backdrop is open,
// so it says a modal is open, never that a field sits inside one.
const MODAL_OPEN_CLASS = "bp3-overlay-open";
const IN_MODAL_SELECTOR = `.bp3-overlay-content, .bp3-dialog, ${IN_PALETTE_SELECTOR}`;

function isDemo(el) {
  return !!el?.classList?.contains?.("cs-demo")
    || String(el?.className || "").split(/\s+/).includes("cs-demo");
}

function matchesSafe(node, selector) {
  if (typeof node?.matches !== "function") return false;
  try {
    return !!node.matches(selector);
  } catch {
    return false;
  }
}

// Nearest ancestor (or the host itself) sitting in the browser's top layer.
// Walks past <body> up to <html> so :fullscreen on documentElement is caught.
export function topLayerAncestor(el) {
  let node = el;
  let guard = 0;
  while (node && guard++ < 256) {
    for (const selector of TOP_LAYER_SELECTORS) {
      if (matchesSafe(node, selector)) return node;
    }
    node = node.parentElement || (node.parentNode?.nodeType === 1 ? node.parentNode : null);
  }
  return null;
}

// Any text field: block textareas, the command palette, Find or Create,
// Settings, Roam Depot, the Studio, other extensions' dialogs and panels.
// No layout read here; paint() rejects a zero-size box against the measure.
export function isCaretHost(el) {
  return isTextTarget(el) && !isSkippedHost(el);
}

// Hosts whose browser caret is hidden by extension.css whenever body carries
// cs-active.cs-hide-native. When we cannot paint over one of them, removing
// our inline transparent rule is not enough: we must override the stylesheet.
export function hasStylesheetHiddenCaret(el) {
  if (!el || String(el.tagName || "").toUpperCase() !== "TEXTAREA") return false;
  if (isDemo(el)) return true;
  if (el.classList?.contains?.("rm-block__input")) return true;
  if (String(el.className || "").split(/\s+/).includes("rm-block__input")) return true;
  if (String(el.id || "").startsWith("block-input-")) return true;
  return false;
}

function isInnerTopLayer(node, doc) {
  return !!node && node !== doc?.documentElement && node !== doc?.body;
}

function hasPopoverAttribute(node) {
  if (!node || node.nodeType !== 1) return false;
  if (typeof node.hasAttribute === "function") return !!node.hasAttribute("popover");
  if (typeof node.getAttribute === "function") return node.getAttribute("popover") !== null;
  return typeof node.popover === "string";
}

function isCoveredByPanelCached(doc, topLayerNode, inStudio, inModal) {
  const classes = doc?.body?.classList;
  if (!classes) return false;
  const studioOpen = classes.contains(STUDIO_OPEN_CLASS);
  const modalOpen = classes.contains(MODAL_OPEN_CLASS);
  if (!studioOpen && !modalOpen) return false;
  if (isInnerTopLayer(topLayerNode, doc)) return false;
  if (studioOpen) return !inStudio;
  return !inModal;
}

// The Studio and a Blueprint modal (Roam's Settings, the palette) cover the
// page. A field still focused under one would paint on the panel, so only a
// field inside the open panel — or in a top-layer element inside <body> — draws.
// Body classes only on the hot path: no query per key.
export function coveredByPanel(el, doc, topLayerNode) {
  const classes = doc?.body?.classList;
  if (!classes) return false;
  const studioOpen = classes.contains(STUDIO_OPEN_CLASS);
  const modalOpen = classes.contains(MODAL_OPEN_CLASS);
  if (!studioOpen && !modalOpen) return false;
  const top = topLayerNode !== undefined ? topLayerNode : topLayerAncestor(el);
  if (isInnerTopLayer(top, doc)) return false;
  if (studioOpen) return !el.closest?.(STUDIO_SELECTOR);
  return !el.closest?.(IN_MODAL_SELECTOR);
}

const FLEX_OR_GRID_DISPLAY = new Set(["flex", "inline-flex", "grid", "inline-grid"]);

// Highest numeric z-index on a positioned node or flex/grid item from the host
// up to <body>. The command-palette and Depot portals are 1000, so a caret
// left at 40 paints behind them.
export function stackingZIndex(el, doc, win) {
  if (typeof win?.getComputedStyle !== "function") return 0;
  let top = 0;
  try {
    let node = el;
    let guard = 0;
    let curStyle = node && node !== doc?.body && node !== doc?.documentElement ? win.getComputedStyle(node) : null;
    while (node && node !== doc?.body && node !== doc?.documentElement && guard++ < 256) {
      const parent = node.parentElement;
      const parentStyle = parent && parent !== doc?.documentElement ? win.getComputedStyle(parent) : null;
      const z = Number.parseInt(curStyle?.zIndex, 10);
      if (z > top) {
        const positioned = !!(curStyle?.position && curStyle.position !== "static");
        const flexOrGridItem = !!(parentStyle?.display && FLEX_OR_GRID_DISPLAY.has(parentStyle.display));
        if (positioned || flexOrGridItem) top = z;
      }
      node = parent;
      curStyle = parentStyle;
    }
  } catch {
    return 0;
  }
  return top;
}

export function resolveHostLayer(el, doc, win, cachedTopLayer) {
  const demo = isDemo(el);
  const top = cachedTopLayer !== undefined ? cachedTopLayer : topLayerAncestor(el);
  const topLayer = isInnerTopLayer(top, doc) ? top : null;
  const topZ = stackingZIndex(el, doc, win);
  let zIndex = topZ >= BASE_Z_INDEX ? topZ + 1 : BASE_Z_INDEX;
  if (demo) zIndex = Math.max(zIndex, DEMO_Z_INDEX);
  return { zIndex, demo, topLayer };
}

// Promotes our own overlay into the top layer via popover="manual" so it
// stacks above an already-open modal <dialog>, :popover-open, or inner
// :fullscreen element. Never appends anything into another extension's dialog.
function createTopLayerPromoter(getElement) {
  let promotedEl = null;
  let forAncestor = null;

  const demote = () => {
    const el = promotedEl || getElement();
    if (promotedEl) {
      try {
        el?.hidePopover?.();
      } catch {
      }
      try {
        el?.removeAttribute?.("popover");
      } catch {
      }
    }
    promotedEl = null;
    forAncestor = null;
  };

  const sync = (topLayerNode) => {
    const el = getElement();
    if (!el) {
      demote();
      return false;
    }
    // Promotion is only needed when the top-layer ancestor does not already
    // contain our overlay (document fullscreen on <html> or <body> uses normal z-index).
    const needsPromotion = !!topLayerNode
      && topLayerNode !== el.ownerDocument?.documentElement
      && topLayerNode !== el.ownerDocument?.body
      && !topLayerNode.contains?.(el);
    if (!needsPromotion) {
      if (promotedEl) demote();
      return true;
    }
    if (promotedEl === el && forAncestor === topLayerNode) return true;
    if (promotedEl) demote();
    if (typeof el.showPopover !== "function") return false;
    try {
      el.setAttribute("popover", "manual");
      el.showPopover();
      promotedEl = el;
      forAncestor = topLayerNode;
      return true;
    } catch {
      try {
        el.hidePopover?.();
      } catch {
      }
      try {
        el.removeAttribute?.("popover");
      } catch {
      }
      promotedEl = null;
      forAncestor = null;
      return false;
    }
  };

  return {
    sync,
    demote,
    get promoted() {
      return !!promotedEl;
    },
  };
}

// A plain Line is the browser's own caret, recoloured: no overlay, no mirror,
// no JS on the keystroke path.
export function isPlainLine(settings) {
  return !!settings
    && settings.cursorStyle === "Line"
    && !settings.glow
    && !settings.gradientEnabled
    && !needsCanvas(settings);
}

function axisScale(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

function opacityOf(settings) {
  const value = Number(settings?.cursorOpacity);
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1;
}

function withOpacity(color, settings) {
  if (!color) return "";
  const opacity = opacityOf(settings);
  return opacity < 1 ? hexToRgba(color, opacity) : color;
}

function caretHexForTheme(settings, dark) {
  if (settings?.gradientEnabled) {
    const stop = dark ? settings.gradientDark1 : settings.gradientLight1;
    if (stop) return stop;
  }
  return dark ? settings?.colorDark || "" : settings?.colorLight || "";
}

function caretHexFor(settings, doc) {
  return caretHexForTheme(settings, isRoamDark(doc));
}

function selectionHighlightColorForTheme(settings, dark) {
  const caretHex = caretHexForTheme(settings, dark);
  const hex = settings?.selectionColorEnabled
    ? (dark ? settings?.selectionColorDark || caretHex : settings?.selectionColorLight || caretHex)
    : caretHex;
  return withOpacity(hex, settings);
}

function selectionHighlightColor(settings, doc) {
  return selectionHighlightColorForTheme(settings, isRoamDark(doc));
}

function hasCommandPaletteElement(node) {
  if (!node || node.nodeType !== 1) return false;
  if (node.classList?.contains(COMMAND_PALETTE_CLASS)) return true;
  return !!(node.firstElementChild && node.querySelector?.(COMMAND_PALETTE_SELECTOR));
}

// Called only for nodes added to or removed from <body> or #rm-modal-portal.
function containsPalette(node) {
  if (!node || node.nodeType !== 1) return false;
  return hasCommandPaletteElement(node) || !!node.classList?.contains(PALETTE_PORTAL_CLASS);
}

// A preview sits on a panel, so its caret must lie wholly inside the box.
function caretOutsideTextarea(rect, strict) {
  const box = rect.box;
  if (!box) return false;
  const right = box.right ?? box.left + box.width;
  const bottom = box.bottom ?? box.top + box.height;
  const margin = strict ? 0 : CARET_BOX_MARGIN_PX;
  const low = strict ? rect.y + (rect.height || 0) : rect.y;
  return (
    rect.x < box.left - margin ||
    rect.x > right + margin ||
    rect.y < box.top - margin ||
    low > bottom + margin
  );
}

function clampInside(value, min, max) {
  const lo = min + 1;
  const hi = max - 1;
  if (lo > hi) return (min + max) / 2;
  return Math.min(hi, Math.max(lo, value));
}

function resolveHitRoot(el, fallbackDoc) {
  let root = null;
  try {
    root = typeof el?.getRootNode === "function" ? el.getRootNode() : null;
  } catch {
    root = null;
  }
  if (typeof root?.elementFromPoint === "function") return root;
  return typeof fallbackDoc?.elementFromPoint === "function" ? fallbackDoc : null;
}

// One hit-test per caret update, on the field's own root (Document or ShadowRoot)
// resolved once when the field is focused.
// Treated as covered when the top element is neither the field nor inside it,
// or when the point falls outside the viewport (null).
function isOccludedAtPoint(el, x, y, hitRoot) {
  if (!hitRoot) return false;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return true;
  let hit;
  try {
    hit = hitRoot.elementFromPoint(x, y);
  } catch {
    return false;
  }
  if (!hit) return true;
  if (hit === el) return false;
  if (typeof el.contains === "function" && el.contains(hit)) return false;
  return true;
}

// Same walk as the canvas engine's resolveClipChain: every overflow ancestor
// that can clip the textarea. A fixed container (a fullscreen .pxd-root)
// ends the walk — ancestors outside it do not clip — but scrollers inside
// it are already recorded. A page card scrolls in its own body, so that
// body stays in the chain even when the board is position:fixed.
function resolveClipChain(el, doc, win) {
  const chain = [];
  if (typeof win?.getComputedStyle !== "function") return chain;
  try {
    let curPos = win.getComputedStyle(el).position;
    if (curPos === "fixed") return chain;
    let node = el.parentElement;
    let guard = 0;
    while (node && node !== doc?.body && node !== doc?.documentElement && guard++ < 24) {
      const st = win.getComputedStyle(node);
      const positioned = st.position !== "static";
      const clips = st.overflowX !== "visible" || st.overflowY !== "visible";
      if (clips && (curPos !== "absolute" || positioned)) chain.push(node);
      if (positioned) {
        if (st.position === "fixed") break;
        curPos = st.position;
      }
      node = node.parentElement;
    }
  } catch {
    return [];
  }
  return chain;
}

const DARK_SURFACE_RGB = [24, 32, 38];
const LIGHT_SURFACE_RGB = [255, 255, 255];

function parseRgba(value) {
  const text = String(value || "").trim();
  const hex = /^#([0-9a-f]{6})$/i.exec(text);
  if (hex) {
    const int = Number.parseInt(hex[1], 16);
    return [int >> 16 & 255, int >> 8 & 255, int & 255, 1];
  }
  const nums = text.match(/[\d.]+/g);
  if (!/^rgba?\(/i.test(text) || !nums || nums.length < 3) return null;
  const alpha = nums.length >= 4 ? Number(nums[3]) : 1;
  return [
    Number(nums[0]),
    Number(nums[1]),
    Number(nums[2]),
    Number.isFinite(alpha) ? Math.min(1, Math.max(0, alpha)) : 1,
  ];
}

function parseRgb(value) {
  const rgba = parseRgba(value);
  return rgba ? rgba.slice(0, 3) : null;
}

function blendOver([r, g, b, a], [sr, sg, sb]) {
  if (a >= 1) return [r, g, b];
  const inv = 1 - a;
  return [r * a + sr * inv, g * a + sg * inv, b * a + sb * inv];
}

function luminance([r, g, b]) {
  const lin = (c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

// The block's text colour or its inverse, whichever reads better on the box.
// Semi-transparent highlights (rgba) are blended over the theme surface first.
export function glyphColorOn(boxColor, textColor, dark) {
  const rawBox = parseRgba(boxColor);
  const text = parseRgb(textColor);
  if (!rawBox) return textColor || "";
  const surface = typeof dark === "boolean"
    ? (dark ? DARK_SURFACE_RGB : LIGHT_SURFACE_RGB)
    : (text && luminance(text) > 0.35 ? DARK_SURFACE_RGB : LIGHT_SURFACE_RGB);
  const box = blendOver(rawBox, surface);
  if (!text) return luminance(box) > 0.179 ? "rgb(0, 0, 0)" : "rgb(255, 255, 255)";
  const inverted = text.map((c) => 255 - c);
  const pick = contrast(text, box) >= contrast(inverted, box) ? text : inverted;
  return `rgb(${pick.map((c) => Math.round(c)).join(", ")})`;
}

function hasRangeSelection(el) {
  if (el?.selectionStart == null || el?.selectionEnd == null) return false;
  return el.selectionStart !== el.selectionEnd;
}

function observerClass(win) {
  const MO = win?.MutationObserver || globalThis.MutationObserver;
  return typeof MO === "function" ? MO : null;
}

function resizeObserverClass(win) {
  const RO = win?.ResizeObserver || globalThis.ResizeObserver;
  return typeof RO === "function" ? RO : null;
}

// The child of the field's nearest scroll container that holds it. A block
// inserted or an image loaded above the field grows this root and moves the
// field without resizing it, and no scroll or key event follows.
function flowRootOf(el, doc, win) {
  if (typeof win?.getComputedStyle !== "function") return null;
  try {
    let child = el;
    let node = el?.parentElement;
    let guard = 0;
    while (node && node !== doc?.body && node !== doc?.documentElement && guard++ < 256) {
      const oy = win.getComputedStyle(node).overflowY;
      if (oy === "auto" || oy === "scroll") return child === el ? null : child;
      child = node;
      node = node.parentElement;
    }
  } catch {
  }
  return null;
}

function sameSize(a, b) {
  return Math.abs(a - b) < 0.5;
}

// Text selection in the focused host takes the caret colour through one class
// and two custom properties on that field. They are written on focus and on a
// colour change, never per key, and cleared on blur and unload.
function createSelectionPainter() {
  let host = null;
  let lastColor = "";
  let lastTextColor = "";
  let lastDark = null;

  const clear = () => {
    const el = host;
    if (!el) return;
    host = null;
    lastColor = "";
    lastTextColor = "";
    lastDark = null;
    try {
      el.classList?.remove(SELECTION_CLASS);
      el.style.removeProperty(SELECTION_BG);
      el.style.removeProperty(SELECTION_TEXT);
    } catch {
    }
  };

  const paint = (el, color, textColor = "", dark) => {
    if (!el || !color) {
      clear();
      return;
    }
    const themeKey = typeof dark === "boolean" ? dark : null;
    if (el === host && color === lastColor && textColor === lastTextColor && themeKey === lastDark) return;
    if (host && host !== el) clear();
    try {
      el.style.setProperty(SELECTION_BG, color);
      el.style.setProperty(SELECTION_TEXT, glyphColorOn(color, textColor, dark));
      el.classList?.add(SELECTION_CLASS);
      host = el;
      lastColor = color;
      lastTextColor = textColor;
      lastDark = themeKey;
    } catch {
    }
  };

  return {
    paint,
    clear,
    get host() {
      return host;
    },
  };
}

export function installNativeCaret({ doc, win, getSettings, recorder } = {}) {
  const documentRef = doc || globalThis.document;
  const windowRef = win || documentRef?.defaultView || globalThis;
  const painted = new Set();
  const selection = createSelectionPainter();
  const outcomes = recorder || createOutcomeRecorder();
  let disposed = false;

  const clear = (el) => {
    painted.delete(el);
    if (el === selection.host) selection.clear();
    try {
      el.style.removeProperty("caret-color");
    } catch {
    }
  };

  // No layout or style read: the selection text is black or white, picked
  // from the highlight colour alone.
  const paint = (el) => {
    const settings = (typeof getSettings === "function" && getSettings()) || {};
    const dark = isRoamDark(documentRef);
    const color = withOpacity(caretHexForTheme(settings, dark), settings);
    if (!color) {
      clear(el);
      return;
    }
    try {
      el.style.setProperty("caret-color", color, "important");
      painted.add(el);
    } catch {
    }
    selection.paint(el, selectionHighlightColorForTheme(settings, dark), "", dark);
    outcomes.record(el, "browser", DIAG_REASONS.BROWSER_MODE, documentRef);
  };

  const refresh = () => {
    if (disposed) return;
    const target = documentRef.activeElement;
    const valid = target && isCaretHost(target) ? target : null;
    for (const el of [...painted]) if (el !== valid) clear(el);
    if (valid) paint(valid);
    else outcomes.recordNonHost(target, documentRef);
  };

  const onFocusIn = (event) => {
    const target = event?.target;
    if (target && isCaretHost(target)) paint(target);
    else outcomes.recordNonHost(target, documentRef);
  };

  const onFocusOut = (event) => {
    const target = event?.target;
    if (target && painted.has(target)) clear(target);
  };

  documentRef.addEventListener("focusin", onFocusIn, false);
  documentRef.addEventListener("focusout", onFocusOut, false);

  let themeObserver = null;
  const MO = observerClass(windowRef);
  if (MO) {
    themeObserver = new MO(() => refresh());
    for (const node of [documentRef.documentElement, documentRef.body]) {
      if (node) themeObserver.observe(node, { attributes: true, attributeFilter: ["class"] });
    }
  }

  refresh();

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    documentRef.removeEventListener("focusin", onFocusIn, false);
    documentRef.removeEventListener("focusout", onFocusOut, false);
    try {
      themeObserver?.disconnect();
    } catch {
    }
    themeObserver = null;
    for (const el of [...painted]) clear(el);
    selection.clear();
  };

  const diagnose = () => outcomes.snapshot(documentRef.activeElement, documentRef);

  return { refresh, diagnose, dispose };
}

// A px length on the mirror is layout px. On screen it takes the board scale.
// Scale 1 keeps the original string so an unscaled field writes nothing new.
function scaleCssLength(value, scale) {
  const text = value == null ? "" : String(value);
  if (!(scale > 0) || scale === 1 || !text.endsWith("px")) return text;
  const n = Number.parseFloat(text);
  return Number.isFinite(n) ? `${n * scale}px` : text;
}

export function createLitePainter({ doc, win, lifecycle, reducedMotion: initialReducedMotion = false } = {}) {
  const documentRef = doc || globalThis.document;
  const windowRef = win || documentRef?.defaultView || globalThis;
  let reducedMotion = !!initialReducedMotion;

  const overlay = documentRef.createElement("div");
  overlay.className = "cs-lite-caret";
  const style = overlay.style;
  style.pointerEvents = "none";
  style.position = "fixed";
  style.top = "0";
  style.left = "0";
  style.zIndex = String(BASE_Z_INDEX);
  style.willChange = "transform";
  style.transformOrigin = "0 0";
  style.display = "none";

  const glyph = documentRef.createElement("span");
  glyph.className = "cs-lite-glyph";
  glyph.style.display = "none";
  glyph.style.textAlign = "center";
  glyph.style.whiteSpace = "pre";
  overlay.appendChild(glyph);

  const parent = documentRef.body || documentRef.documentElement;
  if (lifecycle?.node) lifecycle.node(overlay, parent);
  else parent.append(overlay);

  const topLayer = createTopLayerPromoter(() => overlay);

  const styleCache = {
    display: "none",
    transform: "",
    width: "",
    height: "",
    background: "",
    border: "",
    borderRadius: "",
    boxShadow: "",
    opacity: "",
    zIndex: String(BASE_Z_INDEX),
  };
  const writeStyle = (prop, value) => {
    if (styleCache[prop] === value) return;
    styleCache[prop] = value;
    style[prop] = value;
  };

  const glyphCache = {
    display: "none",
    color: "",
    fontFamily: "",
    fontSize: "",
    fontWeight: "",
    fontStyle: "",
    lineHeight: "",
  };
  const writeGlyph = (prop, value) => {
    if (glyphCache[prop] === value) return;
    glyphCache[prop] = value;
    glyph.style[prop] = value;
  };
  let glyphText = "";
  let glyphColorKey = "";
  let glyphColor = "";
  let demoLayer = false;

  // One Animation handle for the blink. Restarting it is a currentTime write:
  // no getAnimations() style flush, no offsetWidth reflow.
  const canAnimate = typeof overlay.animate === "function";
  let blinkAnim = null;
  let blinkOn = false;
  let blinkKey = "";
  let blinkSettings = null;

  const stopBlink = () => {
    if (!blinkOn) return;
    blinkOn = false;
    try {
      blinkAnim?.cancel();
    } catch {
    }
  };

  const syncBlink = (ping, settings) => {
    if (!canAnimate || !settings?.blinkingEnabled || reducedMotion) {
      stopBlink();
      return;
    }
    if (settings !== blinkSettings || !blinkAnim) {
      blinkSettings = settings;
      const speed = Math.max(0.1, Number(settings.blinkSpeed) || 1.2);
      const duration = Math.round(2500 / speed);
      const lit = Math.min(0.9, Math.max(0.1, Number(settings.blinkOnOffBalance) || 0.5));
      const delay = Math.max(0, Number(settings.blinkDelayMs) || 0);
      const opacity = opacityOf(settings);
      const key = `${duration}|${lit}|${delay}|${opacity}`;
      if (key !== blinkKey || !blinkAnim) {
        try {
          blinkAnim?.cancel();
        } catch {
        }
        blinkKey = key;
        blinkAnim = overlay.animate(
          [
            { opacity },
            { opacity, offset: lit },
            { opacity: 0, offset: lit },
            { opacity: 0 },
          ],
          { duration, delay, iterations: Infinity },
        );
        blinkOn = true;
        return;
      }
    }
    if (!blinkOn) {
      blinkOn = true;
      blinkAnim.play();
      return;
    }
    if (ping) blinkAnim.currentTime = 0;
  };

  const restartBlink = () => {
    if (blinkOn && blinkAnim) blinkAnim.currentTime = 0;
  };

  // First paint after focus lands in a card. Ordinary fields already blink.
  const pulseCard = (el) => {
    if (reducedMotion || !canAnimate || !el?.closest?.(".pxd-root")) return;
    try {
      overlay.animate(
        [{ filter: "brightness(1.8)" }, { filter: "brightness(1)" }],
        { duration: 420, easing: "ease-out" },
      );
    } catch {
    }
  };

  const paintGlyph = (rect, cursorStyle, color, height, settings) => {
    const show = cursorStyle === "Box" && !settings.boxHollow && !!settings.showChar && !!rect.glyph;
    if (!show) {
      writeGlyph("display", "none");
      if (glyphText) {
        glyphText = "";
        glyph.textContent = "";
      }
      return;
    }
    if (rect.glyph !== glyphText) {
      glyphText = rect.glyph;
      glyph.textContent = rect.glyph;
    }
    const colorKey = `${color}|${rect.color || ""}`;
    if (colorKey !== glyphColorKey) {
      glyphColorKey = colorKey;
      glyphColor = glyphColorOn(color, rect.color);
    }
    writeGlyph("display", "block");
    writeGlyph("color", glyphColor);
    writeGlyph("fontFamily", rect.fontFamily || "");
    writeGlyph("fontSize", scaleCssLength(rect.fontSize, axisScale(rect.scaleY)));
    writeGlyph("fontWeight", rect.fontWeight || "");
    writeGlyph("fontStyle", rect.fontStyle || "");
    writeGlyph(
      "lineHeight",
      rect.lineHeight && rect.lineHeight !== "normal"
        ? scaleCssLength(rect.lineHeight, axisScale(rect.scaleY))
        : `${height}px`,
    );
  };

  // The glow string is built once per colour, not once per key.
  let glowColor = "";
  let glowShadow = "";
  const glowFor = (color) => {
    if (color !== glowColor) {
      glowColor = color;
      glowShadow = `0 0 0 1px ${hexToRgba(color, 0.18)}, 0 0 8px ${hexToRgba(color, 0.3)}`;
    }
    return glowShadow;
  };

  const hide = () => {
    writeStyle("display", "none");
    stopBlink();
    topLayer.demote();
  };

  const show = (rect, el, color, layer, settings, opts = {}) => {
    if (!topLayer.sync(layer?.topLayer || null)) {
      hide();
      return false;
    }

    const cursorStyle = settings.cursorStyle || "Box";
    let x = rect.x;
    let y = rect.y;
    let width = rect.width;
    let height = rect.height;
    const dpr = windowRef.devicePixelRatio;
    const stroke = (cssPx) => scaledCaretWidth(cssPx, axisScale(rect.scaleX), dpr);

    if (cursorStyle === "Line") {
      width = stroke(settings.caretWidthPx ?? 2);
      height = rect.height;
      writeStyle("borderRadius", "");
      writeStyle("border", "");
      writeStyle("background", color);
    } else if (cursorStyle === "Underline") {
      const bar = stroke(settings.underlineWidthPx || 2);
      width = rect.width;
      height = bar;
      y = rect.y + rect.height - bar;
      writeStyle("borderRadius", "");
      writeStyle("border", "");
      writeStyle("background", color);
    } else if (cursorStyle === "Beam") {
      width = stroke(settings.caretWidthPx ?? 3);
      height = Math.max(deviceMinPx(dpr), rect.height * 0.82);
      y = rect.y + (rect.height - height) / 2;
      x = rect.x - width / 2;
      writeStyle("borderRadius", "3px");
      writeStyle("border", "");
      writeStyle("background", color);
    } else {
      writeStyle("borderRadius", "1px");
      if (settings.boxHollow) {
        writeStyle("background", "transparent");
        writeStyle("border", `${stroke(settings.boxHollowWidth || 2)}px solid ${color}`);
      } else {
        writeStyle("border", "");
        writeStyle("background", color);
      }
    }

    const opacity = opacityOf(settings);
    writeStyle("display", "");
    writeStyle("transform", `translate(${x}px, ${y}px)`);
    writeStyle("width", `${width}px`);
    writeStyle("height", `${height}px`);
    writeStyle("opacity", opacity < 1 ? String(opacity) : "");
    writeStyle("boxShadow", settings.glow ? glowFor(color) : "");

    const demo = !!layer?.demo;
    if (demo !== demoLayer) {
      demoLayer = demo;
      overlay.classList.toggle(DEMO_CLASS, demo);
    }
    writeStyle("zIndex", String(layer?.zIndex ?? BASE_Z_INDEX));

    paintGlyph(rect, cursorStyle, color, height, settings);
    syncBlink(!!opts.ping, settings);
    if (opts.focusPulse) pulseCard(el);
    return true;
  };

  const onMotionChange = (nextReduced, settings) => {
    reducedMotion = !!nextReduced;
    if (styleCache.display !== "none") syncBlink(true, settings);
    else stopBlink();
  };

  const dispose = () => {
    try {
      blinkAnim?.cancel();
    } catch {
    }
    blinkAnim = null;
    blinkOn = false;
    topLayer.demote();
    overlay.remove();
  };

  return {
    show,
    hide,
    demoteTopLayer: () => topLayer.demote(),
    ownsElement: (node) => !!node && (node === overlay || !!overlay.contains?.(node)),
    restartBlink,
    onMotionChange,
    dispose,
    get overlay() {
      return overlay;
    },
  };
}

function rectOutsideClipRect(rect, clip) {
  if (!clip) return false;
  return (
    clip.width <= 0 ||
    clip.height <= 0 ||
    rect.x < clip.left - 1 ||
    rect.x > clip.right + 1 ||
    rect.y < clip.top - 1 ||
    rect.y + rect.height > clip.bottom + 1
  );
}

export function createCanvasPainter({ measurer, getEngine } = {}) {
  let lastWrap = null;
  let lastZ = "";
  let lastColor = "";
  let lastTarget = null;
  let boundEngine = null;
  let beforeFrameFn = null;
  const getWrap = () => (typeof getEngine === "function" ? getEngine()?.canvasWrapper : null) || null;
  const topLayer = createTopLayerPromoter(getWrap);

  const syncBeforeFrame = () => {
    const engine = typeof getEngine === "function" ? getEngine() : null;
    if (engine === boundEngine) return;
    if (boundEngine) boundEngine.setBeforeFrame?.(null);
    boundEngine = engine || null;
    if (boundEngine && beforeFrameFn) boundEngine.setBeforeFrame?.(beforeFrameFn);
  };

  const bindBeforeFrame = (fn) => {
    beforeFrameFn = typeof fn === "function" ? fn : null;
    if (boundEngine) boundEngine.setBeforeFrame?.(beforeFrameFn);
    syncBeforeFrame();
  };

  const writeZ = (wrap, zIndex) => {
    if (!wrap) return false;
    const next = String(zIndex);
    if (wrap === lastWrap && next === lastZ) return false;
    lastWrap = wrap;
    lastZ = next;
    try {
      wrap.style.zIndex = next;
    } catch {
    }
    return true;
  };

  const readClip = (el, layerTop) => {
    syncBeforeFrame();
    const engine = typeof getEngine === "function" ? getEngine() : null;
    if (!engine || typeof engine.getClipRect !== "function") return undefined;
    if (el !== lastTarget || topLayer.promoted !== !!layerTop) {
      lastTarget = el;
      if ("_clipChainFor" in engine) engine._clipChainFor = null;
    }
    const clip = engine.getClipRect(el);
    engine._frameClip = clip;
    engine._frameClipFor = el;
    engine._frameClipAt = typeof performance?.now === "function" ? performance.now() : Date.now();
    return clip;
  };

  const invalidateClip = () => {
    const engine = typeof getEngine === "function" ? getEngine() : null;
    if (!engine) return;
    if ("_frameClip" in engine) {
      engine._frameClip = undefined;
      engine._frameClipFor = null;
    }
    engine.markActivity?.();
  };

  const hide = ({ keepClip = false } = {}) => {
    const engine = typeof getEngine === "function" ? getEngine() : null;
    if (!keepClip && engine && "_frameClip" in engine) {
      engine._frameClip = undefined;
      engine._frameClipFor = null;
    }
    measurer?.clear?.();
    topLayer.demote();
    const wrap = getWrap();
    if (wrap) writeZ(wrap, BASE_Z_INDEX);
    lastTarget = null;
  };

  const show = (rect, el, color, layer, _settings, opts = {}) => {
    syncBeforeFrame();
    const engine = typeof getEngine === "function" ? getEngine() : null;
    const wrap = engine?.canvasWrapper || null;
    if (!engine || !wrap || wrap.isConnected === false) {
      measurer?.clear?.();
      topLayer.demote();
      return false;
    }
    if (typeof engine.windowFocused === "function" && !engine.windowFocused()) {
      measurer?.clear?.();
      topLayer.demote();
      return false;
    }
    if (el !== lastTarget || topLayer.promoted !== !!layer?.topLayer) {
      lastTarget = el;
      if ("_clipChainFor" in engine) engine._clipChainFor = null;
    }
    const clip = opts.clip !== undefined
      ? opts.clip
      : typeof engine.getClipRect === "function"
        ? engine.getClipRect(el)
        : null;
    if (rectOutsideClipRect(rect, clip)) {
      measurer?.clear?.();
      topLayer.demote();
      return false;
    }
    const wasPromoted = topLayer.promoted;
    if (!topLayer.sync(layer?.topLayer || null)) {
      measurer?.clear?.();
      return false;
    }
    const zChanged = writeZ(wrap, layer?.zIndex ?? BASE_Z_INDEX);
    const colorChanged = color !== lastColor;
    lastColor = color || "";
    if (zChanged || colorChanged || wasPromoted !== topLayer.promoted) {
      engine.markActivity?.();
    }
    return true;
  };

  const demoteTopLayer = () => {
    topLayer.demote();
    lastTarget = null;
    const engine = typeof getEngine === "function" ? getEngine() : null;
    if (engine && "_clipChainFor" in engine) engine._clipChainFor = null;
    if (engine && "_frameClip" in engine) {
      engine._frameClip = undefined;
      engine._frameClipFor = null;
    }
  };

  const isWindowUnfocused = () => {
    const engine = typeof getEngine === "function" ? getEngine() : null;
    return !!(engine && typeof engine.windowFocused === "function" && !engine.windowFocused());
  };

  const dispose = () => {
    if (boundEngine) boundEngine.setBeforeFrame?.(null);
    boundEngine = null;
    beforeFrameFn = null;
    hide();
    lastWrap = null;
    lastZ = "";
  };

  return {
    show,
    hide,
    readClip,
    invalidateClip,
    bindBeforeFrame,
    demoteTopLayer,
    ownsElement: (node) => {
      const wrap = getWrap();
      return !!node && !!wrap && (node === wrap || !!wrap.contains?.(node));
    },
    isWindowUnfocused,
    dispose,
  };
}

const VERIFIED_MEASURE_OPTS = Object.freeze({ verified: true });
const UPSTREAM_AFFINITY = Object.freeze({ mode: "upstream" });

// A soft-wrap boundary with two visual places can only occur inside a
// multi-line paragraph, strictly between non-newline characters.
function canBeTwoPlace(el) {
  if (!el || el.tagName === "INPUT") return false;
  const val = el.value;
  if (!val) return false;
  const pos = el.selectionStart;
  if (typeof pos !== "number" || pos <= 0 || pos >= val.length) return false;
  return val.charCodeAt(pos - 1) !== 10 && val.charCodeAt(pos) !== 10;
}

export function installCaretFollower({ doc, win, measurer, getSettings, recordTiming, painter, recorder } = {}) {
  const documentRef = doc || globalThis.document;
  const windowRef = win || documentRef?.defaultView || globalThis;
  const outcomes = recorder || createOutcomeRecorder();
  let settings = typeof getSettings === "function" ? getSettings() || {} : {};
  let active = null;
  let disposed = false;
  let lastEl = null;
  let lastLen = -1;
  let lastStart = -1;
  let lastEnd = -1;
  let frame = 0;
  let framePing = false;
  let dirty = false;
  let focusPulse = false;
  const nav = windowRef?.navigator || globalThis.navigator;
  const isMac = /Mac|iPhone|iPad|iPod/i.test(nav?.userAgentData?.platform || nav?.platform || nav?.userAgent || "");
  // Soft-wrap affinity tracking: reused mutable records, zero per-key allocation.
  const goalColumn = { el: null, len: -1, x: NaN };
  const lastDrawn = { el: null, len: -1, pos: -1, x: NaN };
  const pointerHint = { active: false, el: null, clientY: 0, pressed: false };
  const savedUpstream = { el: null, pos: -1, len: -1 };
  const affinitySpec = { mode: "", clientY: NaN, goalX: NaN };
  const affinityMeasureOpts = { verified: true, affinity: null };
  let lastKeyKind = "";
  let selectionChangedSinceMeasure = false;
  // One document query per focus change, never per key. Re-read only while
  // blocked by the palette so an unobserved unmount still recovers.
  const readPaletteOpen = () => !!documentRef.querySelector?.(COMMAND_PALETTE_SELECTOR);
  let paletteOpen = readPaletteOpen();
  let paletteTrustQuery = true;
  let blockedTarget = null;
  let occluded = false;
  let occludedPoint = null;
  let hitTestEl = null;
  let hitTestY = NaN;
  let hitTestResult = false;
  let hitTestDirty = true;
  let measuredColorEl = null;
  let measuredColor = "";
  let lastMeasuredRect = null;
  const showOpts = { ping: false, focusPulse: false, clip: undefined };

  const invalidateHitTest = () => {
    hitTestDirty = true;
  };

  const resetHitTest = () => {
    hitTestEl = null;
    hitTestY = NaN;
    hitTestResult = false;
    hitTestDirty = true;
  };

  const clearSavedUpstream = () => {
    savedUpstream.el = null;
    savedUpstream.pos = -1;
    savedUpstream.len = -1;
  };

  const clearPointerHint = () => {
    pointerHint.active = false;
    pointerHint.el = null;
    pointerHint.pressed = false;
  };

  const clearLastKeyKind = () => {
    lastKeyKind = "";
  };

  // A navigation key that moves nothing (Arrow Up on the first line) leaves its
  // kind pending, and a script's later selection change would consume it. One
  // zero-delay timeout forgets the kind when the selection provably did not
  // change. One handle and one record are reused for every key.
  const keyProbe = { el: null, start: -1, end: -1, len: -1, kind: "" };
  let keyProbeTimer = null;

  const cancelKeyProbe = () => {
    if (keyProbeTimer === null) return;
    if (typeof windowRef.clearTimeout === "function") windowRef.clearTimeout(keyProbeTimer);
    else globalThis.clearTimeout(keyProbeTimer);
    keyProbeTimer = null;
    keyProbe.el = null;
  };

  const runKeyProbe = () => {
    keyProbeTimer = null;
    const el = keyProbe.el;
    keyProbe.el = null;
    // A move this key or an earlier same-kind key made is still unmeasured:
    // its kind belongs to that move, not to a later script selection.
    if (disposed || !el || lastKeyKind !== keyProbe.kind) return;
    // Covered by a panel or behind the palette: nothing is drawn, so the key's
    // kind can only mislead the measure after the cover goes.
    if (blockedTarget === el) {
      clearLastKeyKind();
      return;
    }
    // A field not drawn since focus has no measured position to compare with.
    if (selectionChangedSinceMeasure || lastDrawn.el !== el) return;
    if (
      documentRef.activeElement === el
      && el.selectionStart === keyProbe.start
      && el.selectionEnd === keyProbe.end
      && (el.value?.length ?? -1) === keyProbe.len
    ) {
      clearLastKeyKind();
    }
  };

  const armKeyProbe = (el, kind) => {
    cancelKeyProbe();
    if (!el) return;
    keyProbe.el = el;
    keyProbe.start = el.selectionStart;
    keyProbe.end = el.selectionEnd;
    keyProbe.len = el.value?.length ?? -1;
    keyProbe.kind = kind;
    keyProbeTimer = typeof windowRef.setTimeout === "function"
      ? windowRef.setTimeout(runKeyProbe, 0)
      : globalThis.setTimeout(runKeyProbe, 0);
  };

  const clearGoalColumn = () => {
    goalColumn.el = null;
    goalColumn.len = -1;
    goalColumn.x = NaN;
  };

  const clearLastDrawn = () => {
    lastDrawn.el = null;
    lastDrawn.len = -1;
    lastDrawn.pos = -1;
    lastDrawn.x = NaN;
  };

  const clearWrapAffinity = () => {
    clearGoalColumn();
    clearLastDrawn();
    clearPointerHint();
    clearSavedUpstream();
    clearLastKeyKind();
    cancelKeyProbe();
    selectionChangedSinceMeasure = false;
  };

  const isSavedUpstreamFor = (el, pos, len) =>
    savedUpstream.el === el
    && savedUpstream.len === len
    && savedUpstream.pos === pos;

  const perf = windowRef?.performance || globalThis.performance;
  const now = typeof perf?.now === "function" ? () => perf.now() : null;

  const motionQuery = windowRef?.matchMedia?.("(prefers-reduced-motion: reduce)");

  const rememberTarget = (el) => {
    lastEl = el;
    lastLen = el?.value?.length ?? -1;
    lastStart = el?.selectionStart ?? -1;
    lastEnd = el?.selectionEnd ?? -1;
  };

  const sameTargetSig = (el) =>
    (el?.value?.length ?? -1) === lastLen
    && (el?.selectionStart ?? -1) === lastStart
    && (el?.selectionEnd ?? -1) === lastEnd;

  const clearRemembered = () => {
    lastEl = null;
    lastLen = -1;
    lastStart = -1;
    lastEnd = -1;
  };

  const readSettings = () => {
    if (typeof getSettings === "function") settings = getSettings() || {};
    return settings;
  };

  // The browser caret on the host is transparent only while the custom caret paints.
  let nativeHiddenEl = null;
  let nativePrev = null;

  const restoreNativeCaret = () => {
    const el = nativeHiddenEl;
    if (!el) return;
    const prev = nativePrev;
    nativeHiddenEl = null;
    nativePrev = null;
    try {
      if (prev) el.style.setProperty("caret-color", prev.value, prev.priority);
      else el.style.removeProperty("caret-color");
    } catch {
    }
  };

  const hideNativeCaret = (el) => {
    const want = settings.hideNativeCaret !== false;
    if (want && el === nativeHiddenEl) return;
    restoreNativeCaret();
    if (!want) return;
    try {
      const st = el.style;
      const value = st.getPropertyValue("caret-color");
      nativePrev = value ? { value, priority: st.getPropertyPriority("caret-color") } : null;
      st.setProperty("caret-color", "transparent", "important");
      nativeHiddenEl = el;
    } catch {
      nativePrev = null;
    }
  };

  // Stylesheet rules hide the browser caret on block inputs and .cs-demo while
  // body carries cs-hide-native. When we cannot paint over one of those hosts,
  // write an inline !important override so the field never goes caretless.
  let fallbackCaretEl = null;
  let fallbackCaretPrev = null;
  let windowBlurred = false;

  const restoreFallbackCaret = () => {
    const el = fallbackCaretEl;
    if (!el) return;
    const prev = fallbackCaretPrev;
    fallbackCaretEl = null;
    fallbackCaretPrev = null;
    try {
      if (prev) el.style.setProperty("caret-color", prev.value, prev.priority);
      else el.style.removeProperty("caret-color");
    } catch {
    }
  };

  const showFallbackCaret = (el) => {
    if (!el || el === fallbackCaretEl) return;
    restoreFallbackCaret();
    try {
      const st = el.style;
      const value = st.getPropertyValue("caret-color");
      fallbackCaretPrev = value ? { value, priority: st.getPropertyPriority("caret-color") } : null;
      const nextValue = value && value !== "transparent" ? value : "auto";
      st.setProperty("caret-color", nextValue, "important");
      fallbackCaretEl = el;
    } catch {
      fallbackCaretPrev = null;
    }
  };

  const shouldShowFallbackCaret = (el) =>
    hasStylesheetHiddenCaret(el)
    && settings.hideNativeCaret !== false
    && !(windowBlurred && settings.hideOnWindowBlur !== false)
    && !painter.isWindowUnfocused?.();

  const selection = createSelectionPainter();

  const hide = ({ keepFallbackFor = null, keepClip = false } = {}) => {
    painter.hide(keepClip ? { keepClip: true } : undefined);
    restoreNativeCaret();
    if (!keepFallbackFor || fallbackCaretEl !== keepFallbackFor) restoreFallbackCaret();
  };

  const caretColor = () => caretHexFor(settings, documentRef);
  const selectionColor = () => selectionHighlightColor(settings, documentRef);
  let lastDark = isRoamDark(documentRef);

  const innerTopLayer = (el) => {
    const top = topLayerAncestor(el);
    return isInnerTopLayer(top, documentRef) ? top : null;
  };

  // Palette, panel, top-layer, and hit-root membership, read once per
  // focused host (no style read, so a block covered by a panel or palette is
  // never measured, and keystrokes do zero getRootNode calls).
  let contextFor = null;
  let layerInPalette = false;
  let layerInStudio = false;
  let layerInModal = false;
  let layerTop = null;
  let layerHitRoot = null;
  let skippedNonHost = null;
  const resolveHostContext = (el) => {
    if (el === contextFor) return;
    contextFor = el;
    layerInPalette = !!el.closest?.(IN_PALETTE_SELECTOR);
    layerInStudio = !!el.closest?.(STUDIO_SELECTOR);
    layerInModal = layerInPalette || !!el.closest?.(IN_MODAL_SELECTOR);
    layerTop = innerTopLayer(el);
    layerHitRoot = resolveHitRoot(el, documentRef);
  };

  // Stacking, read once per focused host after the measure's layout, so the
  // ancestor style reads are clean.
  let layerFor = null;
  let cachedLayer = { zIndex: BASE_Z_INDEX, demo: false, topLayer: null };
  const resolveLayer = (el) => {
    if (el === layerFor) return cachedLayer;
    layerFor = el;
    cachedLayer = resolveHostLayer(el, documentRef, windowRef, layerTop);
    return cachedLayer;
  };

  let clipFor = null;
  let clipChain = [];
  const liteClipBounds = { active: false, left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };
  const readLiteClip = (el) => {
    if (el !== clipFor) {
      clipFor = el;
      clipChain = resolveClipChain(el, documentRef, windowRef);
    }
    if (!clipChain.length) {
      liteClipBounds.active = false;
      return liteClipBounds;
    }
    let left = -Infinity;
    let top = -Infinity;
    let right = Infinity;
    let bottom = Infinity;
    for (const node of clipChain) {
      if (node.isConnected === false) {
        clipFor = null;
        liteClipBounds.active = false;
        return liteClipBounds;
      }
      const b = node.getBoundingClientRect();
      if (b.left > left) left = b.left;
      if (b.top > top) top = b.top;
      if (b.right < right) right = b.right;
      if (b.bottom < bottom) bottom = b.bottom;
    }
    liteClipBounds.active = true;
    liteClipBounds.left = left;
    liteClipBounds.top = top;
    liteClipBounds.right = right;
    liteClipBounds.bottom = bottom;
    return liteClipBounds;
  };
  const rectOutsideLiteClip = (rect, bounds) =>
    !!bounds?.active && (
      rect.x < bounds.left - 1 ||
      rect.x > bounds.right + 1 ||
      rect.y < bounds.top - 1 ||
      rect.y + rect.height > bounds.bottom + 1
    );

  let composing = false;

  // The overlay is hidden while composing, so the browser caret has to show:
  // an inline !important value beats the stylesheet's transparent rule.
  let composeEl = null;
  let composePrev = null;

  const restoreComposeCaret = () => {
    const el = composeEl;
    if (!el) return;
    const prev = composePrev;
    composeEl = null;
    composePrev = null;
    try {
      if (prev) el.style.setProperty("caret-color", prev.value, prev.priority);
      else el.style.removeProperty("caret-color");
    } catch {
    }
  };

  const showComposeCaret = (el) => {
    const color = caretColor();
    if (!color || el === composeEl) return;
    restoreComposeCaret();
    try {
      const st = el.style;
      const value = st.getPropertyValue("caret-color");
      composePrev = value ? { value, priority: st.getPropertyPriority("caret-color") } : null;
      st.setProperty("caret-color", withOpacity(color, settings), "important");
      composeEl = el;
    } catch {
      composePrev = null;
    }
  };

  // One ResizeObserver on the focused host, its flow root, and its clip chain.
  // A host that changes size after the key, content above it that shifts it, or
  // an ancestor scroller that shrinks/grows around it is caught without per-key work.
  let followed = null;
  let followedBox = null;
  let followedFlow = null;
  const followedClips = new Set();
  const followedObserved = new Set();
  let resizeObserver = null;

  const follow = (el) => {
    if (el === followed) return;
    const flow = el && resizeObserver ? flowRootOf(el, documentRef, windowRef) : null;
    let clips = [];
    if (el && resizeObserver) {
      if (el !== clipFor) {
        clipFor = el;
        clipChain = resolveClipChain(el, documentRef, windowRef);
      }
      clips = clipChain;
    }
    const nextObserved = new Set();
    if (el) nextObserved.add(el);
    if (flow) nextObserved.add(flow);
    for (const node of clips) nextObserved.add(node);
    try {
      for (const node of followedObserved) {
        if (!nextObserved.has(node)) resizeObserver?.unobserve(node);
      }
      for (const node of nextObserved) {
        if (!followedObserved.has(node)) resizeObserver?.observe(node, { box: "border-box" });
      }
    } catch {
    }
    followedObserved.clear();
    for (const node of nextObserved) followedObserved.add(node);
    followedClips.clear();
    for (const node of clips) followedClips.add(node);
    followed = el;
    followedFlow = flow;
    followedBox = null;
  };

  const resetHostCaches = () => {
    contextFor = null;
    layerInPalette = false;
    layerInStudio = false;
    layerInModal = false;
    layerTop = null;
    layerHitRoot = null;
    skippedNonHost = null;
    layerFor = null;
    clipFor = null;
    clipChain = [];
    resetHitTest();
  };

  const release = () => {
    composing = false;
    active = null;
    clearRemembered();
    clearWrapAffinity();
    measuredColorEl = null;
    measuredColor = "";
    lastMeasuredRect = null;
    focusPulse = false;
    blockedTarget = null;
    occluded = false;
    occludedPoint = null;
    resetHostCaches();
    follow(null);
    stopSettle();
    hide();
    restoreComposeCaret();
    selection.clear();
  };

  // Strict read-then-write: the mirror write and its one layout, every
  // geometry read, then the painter, native-caret and selection writes.
  const measureAndApply = (el, ping) => {
    if (disposed) return;
    const t0 = recordTiming && now ? now() : null;
    readSettings();
    // A dialog that unmounts its focused field fires no focusout.
    if (active && active.isConnected === false) release();
    const target = el || documentRef.activeElement;
    if (!target || target.isConnected === false || target === skippedNonHost || !isCaretHost(target)) {
      active = null;
      blockedTarget = null;
      lastMeasuredRect = null;
      follow(null);
      stopSettle();
      hide();
      selection.clear();
      clearRemembered();
      clearWrapAffinity();
      resetHitTest();
      outcomes.recordNonHost(target && target.isConnected !== false ? target : null, documentRef);
      return;
    }
    resolveHostContext(target);
    // Hidden because covered by a panel/modal or because the command palette
    // is open: one recoverable state. Keep settle alive and never cache lastSig.
    const covered = isCoveredByPanelCached(documentRef, layerTop, layerInStudio, layerInModal);
    let blockedByPalette = false;
    if (!covered && !layerTop && paletteOpen && !layerInPalette) {
      if (paletteTrustQuery) paletteOpen = readPaletteOpen();
      blockedByPalette = paletteOpen;
    }
    if (covered || blockedByPalette) {
      active = target;
      blockedTarget = target;
      follow(null);
      hide();
      clearRemembered();
      invalidateHitTest();
      clearPointerHint();
      clearLastKeyKind();
      // Nothing is drawn while covered: forget the last drawn place so a key
      // pressed now is not read as an unmeasured move. The goal column stays.
      clearLastDrawn();
      selectionChangedSinceMeasure = false;
      outcomes.record(target, "none", covered ? DIAG_REASONS.COVERED_PANEL : DIAG_REASONS.PALETTE_OPEN, documentRef);
      return;
    }
    const dark = isRoamDark(documentRef);
    lastDark = dark;
    const color = caretHexForTheme(settings, dark);
    const selColor = selectionHighlightColorForTheme(settings, dark);
    if (hasRangeSelection(target)) {
      active = target;
      blockedTarget = null;
      lastMeasuredRect = null;
      follow(null);
      stopSettle();
      const last = measurer.latest?.();
      const textColor = (last?.el === target ? last.color || "" : "")
        || (measuredColorEl === target ? measuredColor : "");
      hide();
      selection.paint(target, selColor, textColor, dark);
      clearRemembered();
      invalidateHitTest();
      clearWrapAffinity();
      outcomes.record(target, "none", DIAG_REASONS.SELECTION, documentRef);
      return;
    }
    if (windowBlurred && settings.hideOnWindowBlur !== false) {
      active = target;
      blockedTarget = null;
      lastMeasuredRect = null;
      follow(null);
      stopSettle();
      hide();
      clearRemembered();
      invalidateHitTest();
      clearWrapAffinity();
      outcomes.record(target, "none", DIAG_REASONS.WINDOW_BLUR, documentRef);
      return;
    }
    blockedTarget = null;
    active = target;
    follow(target);
    const curLen = target.value?.length ?? -1;
    const curPos = target.selectionStart ?? -1;
    const hadDrawnForField = lastDrawn.el === target && lastDrawn.len === curLen && Number.isFinite(lastDrawn.x);
    const prevDrawnX = hadDrawnForField ? lastDrawn.x : NaN;
    const changed =
      lastDrawn.el !== target
      || curLen !== lastDrawn.len
      || curPos !== lastDrawn.pos
      || selectionChangedSinceMeasure;
    selectionChangedSinceMeasure = false;
    const keyKind = changed ? lastKeyKind : "";
    if (changed) clearLastKeyKind();
    const hasPointer = pointerHint.active && pointerHint.el === target && !keyKind;
    const pointerY = pointerHint.clientY;
    if (keyKind) {
      clearPointerHint();
    } else if (hasPointer) {
      if (pointerHint.pressed) pointerHint.active = false;
      else clearPointerHint();
    } else if (!pointerHint.pressed && pointerHint.el === target) {
      clearPointerHint();
    }
    const isVerticalKey = keyKind === "up" || keyKind === "down";
    let measureOpts = VERIFIED_MEASURE_OPTS;
    if (hasPointer) {
      affinitySpec.mode = "pointer";
      affinitySpec.clientY = pointerY;
      affinitySpec.goalX = NaN;
      affinityMeasureOpts.affinity = affinitySpec;
      measureOpts = affinityMeasureOpts;
    } else if (keyKind) {
      if (keyKind === "line-end") {
        affinityMeasureOpts.affinity = UPSTREAM_AFFINITY;
        measureOpts = affinityMeasureOpts;
      } else if (isVerticalKey) {
        const hasGoal = goalColumn.el === target && goalColumn.len === curLen && Number.isFinite(goalColumn.x);
        if (!hasGoal && hadDrawnForField) {
          goalColumn.el = target;
          goalColumn.len = curLen;
          goalColumn.x = prevDrawnX;
        }
        if (goalColumn.el === target && goalColumn.len === curLen && Number.isFinite(goalColumn.x)) {
          affinitySpec.mode = keyKind;
          affinitySpec.clientY = NaN;
          affinitySpec.goalX = goalColumn.x;
          affinityMeasureOpts.affinity = affinitySpec;
          measureOpts = affinityMeasureOpts;
        }
      }
    } else if (isSavedUpstreamFor(target, curPos, curLen)) {
      affinityMeasureOpts.affinity = UPSTREAM_AFFINITY;
      measureOpts = affinityMeasureOpts;
    }
    // Read the clip chain BEFORE measurer.measure() writes to the mirror so
    // ancestor box reads share the same pre-write document flush.
    const clipRect = painter.readClip?.(target, layerTop);
    const liteClip = clipRect === undefined ? readLiteClip(target) : null;
    const rect = measurer.measure(target, measureOpts);
    if (rect) {
      const placedPos = rect.pos ?? curPos;
      const placedX = Number.isFinite(rect.markerLeft) ? rect.markerLeft : NaN;
      if (changed) {
        if (!isVerticalKey) clearGoalColumn();
      } else if (
        hasPointer
        && Number.isFinite(prevDrawnX)
        && Number.isFinite(placedX)
        && Math.abs(placedX - prevDrawnX) > 0.5
      ) {
        clearGoalColumn();
      }
      lastDrawn.el = target;
      lastDrawn.len = curLen;
      lastDrawn.pos = placedPos;
      lastDrawn.x = placedX;
      if (rect.wrapAffinity === "upstream") {
        savedUpstream.el = target;
        savedUpstream.pos = placedPos;
        savedUpstream.len = curLen;
      } else if (savedUpstream.el !== null) {
        clearSavedUpstream();
      }
    } else {
      clearGoalColumn();
      clearLastDrawn();
      if (savedUpstream.el !== null) clearSavedUpstream();
    }
    lastMeasuredRect = rect || null;
    followedBox = rect?.box || null;
    if (rect?.color) {
      measuredColorEl = target;
      measuredColor = rect.color;
    }
    const box = rect?.box;
    let painted = false;
    let hidden =
      !rect ||
      !rect.visible ||
      (box && !(box.width > 0 && box.height > 0)) ||
      caretOutsideTextarea(rect, isDemo(target));
    if (!hidden) {
      hidden = clipRect !== undefined
        ? rectOutsideClipRect(rect, clipRect)
        : rectOutsideLiteClip(rect, liteClip);
    }
    let hitCovered = false;
    if (!hidden) {
      const needHitTest = hitTestDirty || target !== hitTestEl || !(Math.abs(rect.y - hitTestY) <= 0.5);
      if (needHitTest) {
        let probeX = rect.x + (rect.width || 0) / 2;
        let probeY = rect.y + (rect.height || 0) / 2;
        if (box) {
          const right = box.right ?? box.left + box.width;
          const bottom = box.bottom ?? box.top + box.height;
          probeX = clampInside(probeX, box.left, right);
          probeY = clampInside(probeY, box.top, bottom);
        }
        hitCovered = isOccludedAtPoint(target, probeX, probeY, layerHitRoot);
        hitTestEl = target;
        hitTestY = rect.y;
        hitTestResult = hitCovered;
        hitTestDirty = false;
        occluded = hitCovered;
        occludedPoint = hitCovered ? { x: probeX, y: probeY } : null;
      } else {
        hitCovered = hitTestResult;
        occluded = hitCovered;
      }
      if (hitCovered) hidden = true;
    } else {
      occluded = false;
      occludedPoint = null;
      invalidateHitTest();
    }
    let outcomeCaret = "roam-caret";
    let outcomeReason = DIAG_REASONS.DRAWN;
    if (hidden) {
      outcomeCaret = "browser";
      outcomeReason = hitCovered ? DIAG_REASONS.OCCLUDED : DIAG_REASONS.SCROLLED_OUT;
      if (shouldShowFallbackCaret(target)) {
        hide({ keepFallbackFor: target });
        showFallbackCaret(target);
      } else {
        hide();
      }
    } else {
      const layer = resolveLayer(target);
      showOpts.ping = ping;
      showOpts.focusPulse = focusPulse;
      showOpts.clip = clipRect;
      if (painter.show(rect, target, color, layer, settings, showOpts)) {
        painted = true;
        focusPulse = false;
        restoreFallbackCaret();
        hideNativeCaret(target);
      } else {
        if (painter.isWindowUnfocused?.()) {
          outcomeCaret = "none";
          outcomeReason = DIAG_REASONS.WINDOW_BLUR;
        } else if (layer?.topLayer) {
          outcomeCaret = "browser";
          outcomeReason = DIAG_REASONS.TOP_LAYER_FAIL;
        } else {
          outcomeCaret = "browser";
          outcomeReason = DIAG_REASONS.SCROLLED_OUT;
        }
        if (shouldShowFallbackCaret(target)) {
          hide({ keepFallbackFor: target });
          showFallbackCaret(target);
        } else {
          hide();
        }
      }
    }
    outcomes.record(target, outcomeCaret, outcomeReason, documentRef);
    selection.paint(target, selColor, rect?.color || "", dark);
    if (painted) rememberTarget(target);
    else clearRemembered();
    if (t0 != null) recordTiming(now() - t0);
  };

  // Re-apply only clip and paint using the last known caret rect when a
  // clip-chain scroller resizes without moving the field: 0 measures, 0 hit tests.
  const reapplyClip = (target) => {
    if (disposed || composing || !target || target !== followed || target.isConnected === false) return;
    if (blockedTarget || hasRangeSelection(target)) return;
    if (windowBlurred && settings.hideOnWindowBlur !== false) return;
    const rect = lastMeasuredRect;
    if (!rect || rect.el !== target) return;
    const curLen = target.value?.length ?? -1;
    const curPos = target.selectionStart ?? -1;
    const curEnd = target.selectionEnd ?? -1;
    if (
      lastDrawn.el !== target
      || curLen !== lastDrawn.len
      || curPos !== lastDrawn.pos
      || curPos !== (rect.pos ?? -1)
      || curEnd !== curPos
      || selectionChangedSinceMeasure
    ) {
      painter.invalidateClip?.();
      invalidateHitTest();
      measureAndApply(target, false);
      return;
    }
    readSettings();
    painter.invalidateClip?.();
    const clipRect = painter.readClip?.(target, layerTop);
    const liteClip = clipRect === undefined ? readLiteClip(target) : null;
    const box = rect.box;
    const hidden =
      !rect.visible ||
      (box && !(box.width > 0 && box.height > 0)) ||
      caretOutsideTextarea(rect, isDemo(target)) ||
      (clipRect !== undefined
        ? rectOutsideClipRect(rect, clipRect)
        : rectOutsideLiteClip(rect, liteClip)) ||
      occluded;
    let painted = false;
    let outcomeCaret = "roam-caret";
    let outcomeReason = DIAG_REASONS.DRAWN;
    if (hidden) {
      outcomeCaret = "browser";
      outcomeReason = occluded ? DIAG_REASONS.OCCLUDED : DIAG_REASONS.SCROLLED_OUT;
      if (shouldShowFallbackCaret(target)) {
        hide({ keepFallbackFor: target, keepClip: true });
        showFallbackCaret(target);
      } else {
        hide({ keepClip: true });
      }
    } else {
      if (clipRect !== undefined && measurer.latest?.() !== rect) {
        if (typeof measurer.restore === "function") {
          measurer.restore(rect);
        } else {
          measureAndApply(target, false);
          return;
        }
      }
      const dark = isRoamDark(documentRef);
      lastDark = dark;
      const color = caretHexForTheme(settings, dark);
      const layer = resolveLayer(target);
      showOpts.ping = false;
      showOpts.focusPulse = false;
      showOpts.clip = clipRect;
      if (painter.show(rect, target, color, layer, settings, showOpts)) {
        painted = true;
        restoreFallbackCaret();
        hideNativeCaret(target);
      } else {
        if (painter.isWindowUnfocused?.()) {
          outcomeCaret = "none";
          outcomeReason = DIAG_REASONS.WINDOW_BLUR;
        } else if (layer?.topLayer) {
          outcomeCaret = "browser";
          outcomeReason = DIAG_REASONS.TOP_LAYER_FAIL;
        } else {
          outcomeCaret = "browser";
          outcomeReason = DIAG_REASONS.SCROLLED_OUT;
        }
        if (shouldShowFallbackCaret(target)) {
          hide({ keepFallbackFor: target, keepClip: true });
          showFallbackCaret(target);
        } else {
          hide({ keepClip: true });
        }
      }
    }
    outcomes.record(target, outcomeCaret, outcomeReason, documentRef);
    if (!painted) clearRemembered();
  };

  // Caret events only mark the frame dirty. One rAF measures the focused host
  // after Roam's own handlers ran: N events in a frame give one measure, and
  // none of it runs inside the event dispatch.
  let frameToken = 0;

  const flush = () => {
    frame = 0;
    clipUpdatedInSettle = false;
    const ping = framePing;
    const wasDirty = dirty;
    framePing = false;
    dirty = false;
    if (disposed || composing) {
      clearPointerHint();
      clearLastKeyKind();
      return;
    }
    let updatedClip = false;
    if (wasDirty) {
      measureAndApply(documentRef.activeElement, ping);
    } else {
      updatedClip = settleCheck();
    }
    continueSettle();
    if (!wasDirty && updatedClip && frame) clipUpdatedInSettle = true;
  };

  function requestFrame() {
    const token = ++frameToken;
    frame = windowRef.requestAnimationFrame(() => {
      if (token !== frameToken) return;
      flush();
    });
  }

  const flushPending = () => {
    if (disposed || !frame || !dirty) return;
    const id = frame;
    frame = 0;
    frameToken += 1;
    try {
      windowRef.cancelAnimationFrame?.(id);
    } catch {
    }
    flush();
  };
  flushPending.hasPending = () => !disposed && !!frame && dirty;

  painter.bindBeforeFrame?.(flushPending);

  const schedule = (ping) => {
    if (disposed) return;
    painter.bindBeforeFrame?.(flushPending);
    if (ping) framePing = true;
    dirty = true;
    if (frame) return;
    if (typeof windowRef.requestAnimationFrame !== "function") {
      flush();
      return;
    }
    requestFrame();
  };

  const cancelFrame = () => {
    if (!frame) return;
    frameToken += 1;
    try {
      windowRef.cancelAnimationFrame?.(frame);
    } catch {
    }
    frame = 0;
    framePing = false;
    dirty = false;
  };

  const onFocusIn = (event) => {
    const target = event?.target;
    composing = false;
    restoreComposeCaret();
    if (layerTop && (!target || !isCaretHost(target) || innerTopLayer(target) !== layerTop)) {
      painter.demoteTopLayer?.();
    }
    resetHostCaches();
    const keepPressHint = pointerHint.active && pointerHint.el === target;
    const pressY = pointerHint.clientY;
    const pressDown = pointerHint.pressed;
    clearWrapAffinity();
    if (keepPressHint) {
      pointerHint.active = true;
      pointerHint.el = target;
      pointerHint.clientY = pressY;
      pointerHint.pressed = pressDown;
    }
    paletteOpen = readPaletteOpen();
    paletteTrustQuery = true;
    blockedTarget = null;
    if (!target || !isTextTarget(target)) {
      outcomes.recordNonHost(target, documentRef);
      release();
      return;
    }
    if (isSkippedHost(target)) {
      outcomes.recordNonHost(target, documentRef);
      release();
      skippedNonHost = target;
      return;
    }
    active = target;
    focusPulse = true;
    schedule(true);
    settle();
  };

  const onFocusOut = (event) => {
    const target = event?.target;
    composing = false;
    restoreComposeCaret();
    if (target && target === nativeHiddenEl) restoreNativeCaret();
    if (target && target === fallbackCaretEl) restoreFallbackCaret();
    // If focusout fires before activeElement updates and relatedTarget is null,
    // target is the blurring node, not the next focused host.
    const next = event?.relatedTarget ?? (documentRef.activeElement !== target ? documentRef.activeElement : null);
    if (target && target === selection.host && next !== target) selection.clear();
    // Leaving a top-layer ancestor must demote synchronously so a dialog that
    // closes and reopens before the next frame does not stack above our overlay.
    if (layerTop && (!next || innerTopLayer(next) !== layerTop)) {
      painter.demoteTopLayer?.();
    }
    if (next && next.isConnected !== false && isCaretHost(next)) return;
    const keepPendingTap = pointerHint.active && pointerHint.el && pointerHint.el !== target;
    const tapEl = pointerHint.el;
    const tapY = pointerHint.clientY;
    const tapPressed = pointerHint.pressed;
    paletteOpen = readPaletteOpen();
    paletteTrustQuery = true;
    blockedTarget = null;
    outcomes.recordNonHost(next && next.isConnected !== false ? next : null, documentRef);
    release();
    if (keepPendingTap) {
      pointerHint.active = true;
      pointerHint.el = tapEl;
      pointerHint.clientY = tapY;
      pointerHint.pressed = tapPressed;
    }
  };

  // ResizeObserver callbacks run after the frame's layout, so the reads here
  // are clean. Measured now: a next-frame rAF would show one stale frame.
  const onHostResize = (entries) => {
    if (disposed || !followed) return;
    if (followed.isConnected === false) {
      release();
      return;
    }
    if (composing) return;
    let entry = null;
    let flowMoved = false;
    let clipResized = false;
    for (const item of entries || []) {
      if (item?.target === followed) entry = item;
      if (item?.target && item.target === followedFlow) flowMoved = true;
      if (item?.target && followedClips.has(item.target)) clipResized = true;
    }
    if (!entry) {
      if (documentRef.activeElement !== followed) {
        if (clipResized) painter.invalidateClip?.();
        return;
      }
      if (!flowMoved && !clipResized) return;
      // The content or clip around the field changed size: one box read, and
      // a full measure only if the field's own box changed.
      if (!sameBox(followed.getBoundingClientRect(), followedBox)) {
        if (clipResized) painter.invalidateClip?.();
        invalidateHitTest();
        measureAndApply(followed, false);
        return;
      }
      if (clipResized) {
        if (clipUpdatedInSettle) {
          clipUpdatedInSettle = false;
          return;
        }
        reapplyClip(followed);
      }
      return;
    }
    const size = entry.borderBoxSize?.[0] || entry.borderBoxSize;
    const box = followedBox;
    const widthSame = !!(size && box) && sameSize(size.inlineSize, box.width);
    const heightSame = !!(size && box) && sameSize(size.blockSize, box.height);
    if (widthSame && heightSame) {
      if (documentRef.activeElement !== followed) {
        if (clipResized) painter.invalidateClip?.();
        return;
      }
      if (!sameBox(followed.getBoundingClientRect(), followedBox)) {
        if (clipResized) painter.invalidateClip?.();
        invalidateHitTest();
        measureAndApply(followed, false);
        return;
      }
      if (clipResized) {
        if (clipUpdatedInSettle) {
          clipUpdatedInSettle = false;
          return;
        }
        reapplyClip(followed);
      }
      return;
    }
    // A new width can rewrap the mirror, so copy the host's style again.
    if (!widthSame) measurer.invalidate?.();
    if (clipResized) painter.invalidateClip?.();
    if (documentRef.activeElement !== followed) return;
    invalidateHitTest();
    measureAndApply(followed, false);
  };

  // A host can move without changing size: Blueprint zooms the palette in
  // from half scale, a panel is dragged or reflows, a hotkey shifts the page.
  // No resize, scroll or key event follows, so after anything that can move
  // it the frame keeps running, one box read each, until the host holds still.
  const clock = () => (typeof perf?.now === "function" ? perf.now() : Date.now());
  let settleUntil = 0;
  let settleStable = 0;
  let clipUpdatedInSettle = false;

  const sameBox = (a, b) =>
    !!(a && b) && a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;

  const stopSettle = () => {
    settleUntil = 0;
    settleStable = 0;
    clipUpdatedInSettle = false;
  };

  const settleCheck = () => {
    if (blockedTarget) {
      const target = documentRef.activeElement;
      if (!target || target !== blockedTarget || target.isConnected === false) {
        blockedTarget = null;
        if (active && active.isConnected === false) release();
        else stopSettle();
        return false;
      }
      resolveHostContext(target);
      if (isCoveredByPanelCached(documentRef, layerTop, layerInStudio, layerInModal)) return false;
      if (!layerTop && paletteOpen && !layerInPalette) {
        if (paletteTrustQuery) paletteOpen = readPaletteOpen();
        if (paletteOpen) return false;
      }
      blockedTarget = null;
      settleStable = 0;
      invalidateHitTest();
      measureAndApply(target, true);
      return true;
    }
    if (!followed || documentRef.activeElement !== followed) {
      stopSettle();
      return false;
    }
    if (followed.isConnected === false) {
      release();
      return false;
    }
    if (sameBox(followed.getBoundingClientRect(), followedBox)) {
      if (occluded && occludedPoint && !isOccludedAtPoint(followed, occludedPoint.x, occludedPoint.y, layerHitRoot || resolveHitRoot(followed, documentRef))) {
        settleStable = 0;
        invalidateHitTest();
        measureAndApply(followed, false);
        return true;
      }
      settleStable += 1;
      return false;
    }
    settleStable = 0;
    invalidateHitTest();
    measureAndApply(followed, false);
    return true;
  };

  const continueSettle = () => {
    if (!settleUntil || disposed) return;
    if ((!followed && !blockedTarget) || settleStable >= SETTLE_STABLE_FRAMES || clock() > settleUntil) {
      stopSettle();
      return;
    }
    requestFrame();
  };

  const settle = () => {
    if (disposed || typeof windowRef.requestAnimationFrame !== "function") return;
    settleUntil = clock() + SETTLE_MAX_MS;
    settleStable = 0;
    if (!frame) requestFrame();
  };

  const RO = resizeObserverClass(windowRef);
  if (RO) {
    try {
      resizeObserver = new RO(onHostResize);
    } catch {
      resizeObserver = null;
    }
  }

  // A real key or click in the page means the window has focus, whatever the
  // last blur said. A blur with no focus event after it would otherwise leave
  // a block with no caret of any kind while the user types.
  const noteUserInput = (event) => {
    if (windowBlurred && event?.isTrusted === true) windowBlurred = false;
  };

  // Passive capture keydown: records only the navigation key kind into one
  // variable when a caret host is active. No DOM read, no call, no allocation
  // on typing. A keydown is also the boundary between two keys: the browser
  // has applied the previous key's move, but its selectionchange and its frame
  // may not have run yet (two keys inside one frame, or a busy page). That
  // move is accounted for before the new kind replaces the pending one.
  const onKeyDown = (event) => {
    if (!active || composing) return;
    if (event.isComposing) {
      clearLastKeyKind();
      cancelKeyProbe();
      return;
    }
    const key = event.key;
    const meta = event.metaKey;
    const ctrl = event.ctrlKey;
    const alt = event.altKey;
    const shift = event.shiftKey;
    let nextKind;
    if (key === "End" && !meta && !ctrl && !alt) {
      nextKind = "line-end";
    } else if (key === "Home" && !meta && !ctrl && !alt) {
      nextKind = "line-start";
    } else if (
      isMac
      && ((meta && !ctrl && !alt && key === "ArrowRight")
        || (ctrl && !meta && !alt && !shift && (key === "e" || key === "E")))
    ) {
      nextKind = "line-end";
    } else if (
      isMac
      && ((meta && !ctrl && !alt && key === "ArrowLeft")
        || (ctrl && !meta && !alt && !shift && (key === "a" || key === "A")))
    ) {
      nextKind = "line-start";
    } else if ((key === "ArrowUp" || key === "PageUp") && !meta && !ctrl && !alt) {
      nextKind = "up";
    } else if ((key === "ArrowDown" || key === "PageDown") && !meta && !ctrl && !alt) {
      nextKind = "down";
    } else {
      nextKind = "other";
    }
    const pendingKind = lastKeyKind;
    // Read the selection only when a navigation kind, a goal column or an
    // end-of-row place is in play. Typing has none of them.
    if (
      nextKind !== "other"
      || (pendingKind !== "" && pendingKind !== "other")
      || goalColumn.el !== null
      || savedUpstream.el !== null
    ) {
      const target = documentRef.activeElement;
      if (
        target
        && target === lastDrawn.el
        && ((target.selectionStart ?? -1) !== lastDrawn.pos
          || (target.value?.length ?? -1) !== lastDrawn.len)
      ) {
        // Counts as a change even if a later key returns to the same index.
        selectionChangedSinceMeasure = true;
      }
      if (selectionChangedSinceMeasure && pendingKind !== nextKind) {
        const wasVertical = pendingKind === "up" || pendingKind === "down";
        const isVertical = nextKind === "up" || nextKind === "down";
        // Draw the pending move now when the two keys treat the goal column or
        // the end-of-row place differently. Same-kind repeats still share a frame.
        if (wasVertical !== isVertical || pendingKind === "line-end" || nextKind === "line-end") {
          schedule(false);
          flushPending();
        }
      }
    }
    lastKeyKind = nextKind;
    if (nextKind !== "other") armKeyProbe(documentRef.activeElement, nextKind);
    else if (keyProbeTimer !== null) cancelKeyProbe();
  };

  const onInput = (event) => {
    noteUserInput(event);
    if (event?.isComposing) {
      clearWrapAffinity();
      const target = event?.target || documentRef.activeElement;
      if (!composing && target && (isCaretHost(target) || target === active)) {
        composing = true;
        active = target;
        follow(target);
        hide();
        showComposeCaret(target);
        outcomes.record(target, "browser", DIAG_REASONS.COMPOSING, documentRef);
      }
      return;
    }
    if (composing) return; // never measure mid-composition
    clearWrapAffinity();
    schedule(true);
  };

  const onCompositionStart = (event) => {
    clearWrapAffinity();
    const target = event?.target || documentRef.activeElement;
    if (!target || (!isCaretHost(target) && target !== active)) return;
    composing = true;
    active = target;
    follow(target);
    hide();
    showComposeCaret(target);
    outcomes.record(target, "browser", DIAG_REASONS.COMPOSING, documentRef);
  };

  const onCompositionEnd = () => {
    clearWrapAffinity();
    if (!composing) return;
    composing = false;
    restoreComposeCaret();
    schedule(true);
  };

  const isPrimaryPointer = (event) => {
    if (typeof event?.button === "number" && event.button !== 0) return false;
    if (typeof event?.isPrimary === "boolean" && !event.isPrimary) return false;
    return true;
  };

  // selectionchange / keyup / mouseup. A moved caret (arrow keys, click)
  // remeasures and restarts the blink; an unmoved click only restarts it.
  // The signature is value length and selection: no geometry read.
  const onRefreshEvent = (event) => {
    const type = event?.type;
    if (type === "mouseup" && !isPrimaryPointer(event)) return;
    if (type !== "selectionchange") noteUserInput(event);
    if (composing) return;
    if (type === "keyup" && (event.altKey || event.ctrlKey || event.metaKey || MOVING_KEYS.has(event.key))) {
      settle();
    }
    const target = documentRef.activeElement;
    let forceRemeasure = false;

    if (type === "selectionchange") {
      if (target && hasRangeSelection(target)) {
        clearWrapAffinity();
      } else {
        const posChanged =
          !target
          || lastDrawn.el !== target
          || (target.selectionStart ?? -1) !== lastDrawn.pos
          || (target.value?.length ?? -1) !== lastDrawn.len;
        if (posChanged && target && lastDrawn.el === target) {
          selectionChangedSinceMeasure = true;
        }
        if (
          savedUpstream.el !== null
          && (!target
            || target !== savedUpstream.el
            || (target.selectionStart ?? -1) !== savedUpstream.pos
            || (target.value?.length ?? -1) !== savedUpstream.len)
        ) {
          clearSavedUpstream();
        }
      }
    } else if (type === "keyup") {
      clearPointerHint();
      if (
        target
        && lastDrawn.el === target
        && ((target.selectionStart ?? -1) !== lastDrawn.pos
          || (target.value?.length ?? -1) !== lastDrawn.len)
      ) {
        selectionChangedSinceMeasure = true;
      }
    } else if (type === "mouseup") {
      const pressedEl = pointerHint.el;
      if (
        pressedEl
        && pressedEl === target
        && (pointerHint.pressed || pointerHint.active)
        && typeof event.clientY === "number"
        && target
        && target.isConnected !== false
        && target !== skippedNonHost
        && isTextTarget(target)
      ) {
        clearLastKeyKind();
        pointerHint.active = true;
        pointerHint.clientY = event.clientY;
        pointerHint.pressed = false;
        if (target === lastEl && sameTargetSig(target) && !blockedTarget && canBeTwoPlace(target)) {
          forceRemeasure = true;
        }
      } else if (pointerHint.pressed && pressedEl && pressedEl !== target && typeof event.clientY === "number") {
        pointerHint.active = true;
        pointerHint.clientY = event.clientY;
        pointerHint.pressed = false;
      }
    }

    if (frame && dirty) {
      if (type === "keyup" && !selectionChangedSinceMeasure && target === lastEl && sameTargetSig(target)) {
        clearLastKeyKind();
      }
      framePing = true;
      return;
    }
    if (
      !forceRemeasure
      && !selectionChangedSinceMeasure
      && target === lastEl
      && isTextTarget(target)
      && sameTargetSig(target)
      && !blockedTarget
    ) {
      if (type === "keyup" || (type === "mouseup" && pointerHint.el === target && !pointerHint.pressed)) {
        clearPointerHint();
      }
      if (type === "keyup") {
        clearLastKeyKind();
      }
      if (type === "mouseup" && target === active) painter.restartBlink?.();
      return;
    }
    schedule(true);
  };

  const SCROLL_OPTS = { capture: true, passive: true };
  const PASSIVE_OPTS = { passive: true };

  const onScrollOrResize = (event) => {
    if (disposed) return;
    const target = documentRef.activeElement || active;
    if (!target || !isCaretHost(target)) return;
    if (paletteOpen && !(target === contextFor && (layerInPalette || layerTop))) {
      if (paletteTrustQuery) paletteOpen = readPaletteOpen();
      if (paletteOpen) return;
    }
    // Only remeasure when the scrolled surface can move the caret: window,
    // document, visualViewport, or an ancestor of the active textarea.
    // Sidebar / autocomplete / unrelated overflow scrolls are ignored.
    const source = event?.target;
    if (
      source &&
      typeof source === "object" &&
      typeof source.nodeType === "number" &&
      source !== documentRef
    ) {
      const contains =
        typeof source.contains === "function" ? source.contains(target) : source === target;
      if (!contains) return;
    }
    if (!(frame && dirty)) clearPointerHint();
    invalidateHitTest();
    schedule(false);
  };

  // A transition or animation on the host or any ancestor (the palette's
  // zoom, a sliding panel) can carry the caret with it.
  const onMotionStart = (event) => {
    const source = event?.target;
    if (!followed || !source || typeof source.contains !== "function") return;
    if (source.contains(followed)) settle();
  };

  const onPointerDown = (event) => {
    if (!isPrimaryPointer(event)) return;
    clearLastKeyKind();
    const target = documentRef.activeElement;
    const src = event?.target;
    let hit = null;
    if (
      target
      && target.isConnected !== false
      && target !== skippedNonHost
      && isTextTarget(target)
      && (!src || src === target || target.contains?.(src))
    ) {
      hit = target;
    } else if (src && src.isConnected !== false && src !== skippedNonHost && isCaretHost(src)) {
      hit = src;
    }
    if (hit && typeof event?.clientY === "number") {
      pointerHint.active = true;
      pointerHint.el = hit;
      pointerHint.clientY = event.clientY;
      pointerHint.pressed = true;
      if (
        hit === target
        && !(frame && dirty)
        && target === lastEl
        && sameTargetSig(target)
        && !blockedTarget
        && canBeTwoPlace(target)
      ) {
        schedule(true);
      }
    } else {
      clearPointerHint();
    }
  };

  // A drag (panel header, resize grip) moves the host under a held pointer.
  const onPointerMove = (event) => {
    if (followed && event?.buttons) settle();
  };

  const onPointerUp = (event) => {
    if (!isPrimaryPointer(event)) return;
    const pressedEl = pointerHint.el;
    const wasPressed = pointerHint.pressed;
    if (pressedEl && wasPressed && typeof event?.clientY === "number") {
      clearLastKeyKind();
      pointerHint.active = true;
      pointerHint.clientY = event.clientY;
      pointerHint.pressed = false;
      const target = documentRef.activeElement;
      if (
        pressedEl === target
        && target.isConnected !== false
        && target !== skippedNonHost
        && isTextTarget(target)
        && !(frame && dirty)
        && target === lastEl
        && sameTargetSig(target)
        && !blockedTarget
        && canBeTwoPlace(target)
      ) {
        schedule(true);
      }
    } else if (wasPressed) {
      clearPointerHint();
    }
    if (followed) settle();
  };

  const onPointerCancel = (event) => {
    if (typeof event?.isPrimary === "boolean" && !event.isPrimary) return;
    clearPointerHint();
  };

  const onFullscreenChange = () => {
    if (disposed) return;
    resetHostCaches();
    painter.demoteTopLayer?.();
    if (composing) return;
    const target = documentRef.activeElement || active;
    if (target && target.isConnected !== false && isCaretHost(target)) {
      schedule(false);
      settle();
    } else if (active) {
      release();
    }
  };

  // Dialog close / popover toggle: demote our top-layer overlay so a reopen
  // in the same frame stacks our overlay above the new top-layer entry.
  const onTopLayerEvent = (event) => {
    if (disposed) return;
    const source = event?.target;
    if (!source || painter.ownsElement?.(source)) return;
    if (event.type === "toggle" && !hasPopoverAttribute(source)) return;
    if (event.type === "close" && String(source.tagName || "").toUpperCase() !== "DIALOG") return;
    invalidateHitTest();
    const affectsLayer = layerTop && (source === layerTop || source.contains?.(layerTop) || layerTop.contains?.(source));
    const affectsActive = active && (source === active || source.contains?.(active));
    if (!affectsLayer && !affectsActive && !occluded) return;
    if (affectsLayer || affectsActive) {
      painter.demoteTopLayer?.();
      resetHostCaches();
    }
    if (!composing && active && active.isConnected !== false) schedule(false);
  };

  const onWindowBlur = () => {
    readSettings();
    clearWrapAffinity();
    if (settings.hideOnWindowBlur === false) return;
    windowBlurred = true;
    clearRemembered();
    invalidateHitTest();
    hide();
    if (active && active.isConnected !== false) {
      outcomes.record(active, "none", DIAG_REASONS.WINDOW_BLUR, documentRef);
    }
  };

  const onWindowFocus = () => {
    windowBlurred = false;
    clearWrapAffinity();
    invalidateHitTest();
    schedule(true);
  };

  const onMotionChange = () => {
    painter.onMotionChange?.(!!motionQuery?.matches, readSettings());
  };

  // Settings change or external overlay toggle: measure now, in place of any queued frame.
  const refresh = () => {
    if (disposed) return;
    painter.bindBeforeFrame?.(flushPending);
    cancelFrame();
    resetHostCaches();
    if (composing) {
      readSettings();
      const target = documentRef.activeElement;
      if (!target || target.isConnected === false || !isCaretHost(target) || (active && target !== active)) {
        release();
        return;
      }
      if (composeEl === target) {
        const color = caretColor();
        if (color) {
          try {
            target.style.setProperty("caret-color", withOpacity(color, settings), "important");
          } catch {
          }
        }
      }
      return;
    }
    if (paletteTrustQuery) paletteOpen = readPaletteOpen();
    measureAndApply(documentRef.activeElement, true);
  };

  // Observe direct children of <body> and of Roam's permanent #rm-modal-portal
  // container (never subtree: true, so none of Roam's block churn).
  let portalObserver = null;
  let observedModalPortal = null;
  const MO = observerClass(windowRef);
  if (MO && documentRef.body) {
    const findModalPortal = () =>
      documentRef.getElementById?.(MODAL_PORTAL_ID)
      || documentRef.querySelector?.(`#${MODAL_PORTAL_ID}`)
      || null;
    const attachModalPortal = (node) => {
      if (!portalObserver || !node || node === observedModalPortal) return;
      try {
        portalObserver.observe(node, { childList: true });
        observedModalPortal = node;
      } catch {
      }
    };
    portalObserver = new MO((records) => {
      if (disposed) return;
      let paletteChanged = false;
      let childAdded = false;
      let childRemoved = false;
      let bodyClassChanged = false;
      let themeAttrChanged = false;
      for (const record of records) {
        if (record.type === "attributes" && record.target === documentRef.body) {
          bodyClassChanged = true;
          themeAttrChanged = true;
          continue;
        }
        if (record.type === "attributes" && record.target === documentRef.documentElement) {
          themeAttrChanged = true;
          continue;
        }
        const removed = record.removedNodes || [];
        for (const node of removed) {
          if (!painter.ownsElement?.(node)) childRemoved = true;
          if (node === observedModalPortal) observedModalPortal = null;
          if (containsPalette(node)) {
            paletteOpen = paletteTrustQuery ? readPaletteOpen() : false;
            paletteChanged = true;
          }
        }
        const added = record.addedNodes || [];
        for (const node of added) {
          if (!painter.ownsElement?.(node)) childAdded = true;
          if (node?.id === MODAL_PORTAL_ID) attachModalPortal(node);
          if (hasCommandPaletteElement(node)) {
            paletteOpen = true;
            paletteTrustQuery = readPaletteOpen();
            paletteChanged = true;
          } else if (node?.nodeType === 1 && node.classList?.contains(PALETTE_PORTAL_CLASS)) {
            const openNow = readPaletteOpen();
            if (openNow !== paletteOpen) {
              paletteOpen = openNow;
              paletteChanged = true;
            }
          }
        }
      }
      if (childAdded || childRemoved || bodyClassChanged || paletteChanged) {
        invalidateHitTest();
      }
      if (active && active.isConnected === false) {
        release();
        const nextTarget = documentRef.activeElement;
        if (nextTarget && nextTarget.isConnected !== false && isCaretHost(nextTarget)) {
          schedule(true);
          settle();
        }
        return;
      }
      if (blockedTarget && blockedTarget.isConnected === false) {
        blockedTarget = null;
      }
      const followedFocused = !!followed && followed === documentRef.activeElement;
      if (followedFocused) {
        resolveHostContext(followed);
        if (coveredByPanel(followed, documentRef, layerTop)) {
          measureAndApply(followed, false);
          settle();
          return;
        }
      }
      if (blockedTarget) {
        const target = documentRef.activeElement;
        if (composing || !target || target !== blockedTarget || target.isConnected === false) {
          if (target?.isConnected === false) release();
          return;
        }
        let unblockedByBodyClass = false;
        if (bodyClassChanged && !paletteChanged && !childRemoved) {
          resolveHostContext(target);
          unblockedByBodyClass = !coveredByPanel(target, documentRef, layerTop);
        }
        if (paletteChanged || childRemoved || unblockedByBodyClass) {
          schedule(true);
          settle();
        }
        return;
      }
      const darkNow = isRoamDark(documentRef);
      const themeChanged = themeAttrChanged && darkNow !== lastDark;
      if (themeChanged) lastDark = darkNow;
      if (followedFocused && (childAdded || childRemoved)) {
        if (!composing && !paletteChanged) schedule(false);
        settle();
      }
      if (followedFocused && occluded && bodyClassChanged && !composing && !paletteChanged) {
        schedule(false);
      }
      if (paletteChanged) {
        const target = documentRef.activeElement;
        if (!composing && target && isCaretHost(target)) schedule(true);
        else hide();
        return;
      }
      if (themeChanged) {
        if (!composing) {
          const target = documentRef.activeElement;
          if (target && target.isConnected !== false && isCaretHost(target)) schedule(false);
        } else if (composeEl && composeEl === documentRef.activeElement) {
          const color = caretColor();
          if (color) {
            try {
              composeEl.style.setProperty("caret-color", withOpacity(color, settings), "important");
            } catch {
            }
          }
        }
      }
      if (bodyClassChanged && !followedFocused && !composing) {
        const target = documentRef.activeElement;
        if (target && target.isConnected !== false && isCaretHost(target)) {
          resolveHostContext(target);
          if (!coveredByPanel(target, documentRef, layerTop)) {
            schedule(true);
            settle();
          }
        }
      }
    });
    portalObserver.observe(documentRef.body, {
      childList: true,
      attributes: true,
      attributeFilter: ["class"],
    });
    if (documentRef.documentElement && documentRef.documentElement !== documentRef.body) {
      try {
        portalObserver.observe(documentRef.documentElement, {
          attributes: true,
          attributeFilter: ["class"],
        });
      } catch {
      }
    }
    attachModalPortal(findModalPortal());
  }

  const docListeners = [
    ["focusin", onFocusIn, false],
    ["focusout", onFocusOut, false],
    ["keydown", onKeyDown, SCROLL_OPTS],
    ["input", onInput, true],
    ["compositionstart", onCompositionStart, true],
    ["compositionend", onCompositionEnd, true],
    ["selectionchange", onRefreshEvent, false],
    ["keyup", onRefreshEvent, true],
    ["pointerdown", onPointerDown, SCROLL_OPTS],
    ["mousedown", onPointerDown, SCROLL_OPTS],
    ["mouseup", onRefreshEvent, true],
    ["transitionrun", onMotionStart, true],
    ["animationstart", onMotionStart, true],
    ["pointermove", onPointerMove, true],
    ["pointerup", onPointerUp, true],
    ["pointercancel", onPointerCancel, SCROLL_OPTS],
    ["fullscreenchange", onFullscreenChange, false],
    ["close", onTopLayerEvent, true],
    ["toggle", onTopLayerEvent, true],
  ];
  for (const [type, fn, capture] of docListeners) {
    documentRef.addEventListener(type, fn, capture);
  }
  // The board pans and zooms by transform. Scroll does not fire. Plexus
  // dispatches CAMERA_EVENT; one measure per event, then the same settle
  // follow a moving field already uses. Nothing polls while the box is still.
  const onCamera = () => {
    if (disposed) return;
    const target = documentRef.activeElement || active;
    if (!target || !isCaretHost(target) || !target.closest?.(".pxd-root")) return;
    // The world's transform changed. Drop the cached font, hide until this
    // frame's paint, then measure once. A still board does not keep polling.
    measurer.invalidate?.();
    if (!(frame && dirty)) clearPointerHint();
    invalidateHitTest();
    hide();
    schedule(false);
    settle();
  };

  windowRef.addEventListener("scroll", onScrollOrResize, SCROLL_OPTS);
  windowRef.addEventListener("resize", onScrollOrResize, PASSIVE_OPTS);
  windowRef.addEventListener(CAMERA_EVENT, onCamera);
  windowRef.addEventListener("blur", onWindowBlur, PASSIVE_OPTS);
  windowRef.addEventListener("focus", onWindowFocus, PASSIVE_OPTS);
  const visualViewport = windowRef.visualViewport;
  visualViewport?.addEventListener?.("scroll", onScrollOrResize, PASSIVE_OPTS);
  visualViewport?.addEventListener?.("resize", onScrollOrResize, PASSIVE_OPTS);
  motionQuery?.addEventListener?.("change", onMotionChange);

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    composing = false;
    cancelFrame();
    stopSettle();
    try {
      resizeObserver?.disconnect();
    } catch {
    }
    resizeObserver = null;
    followed = null;
    followedFlow = null;
    followedBox = null;
    followedClips.clear();
    followedObserved.clear();
    try {
      portalObserver?.disconnect();
    } catch {
    }
    portalObserver = null;
    observedModalPortal = null;
    blockedTarget = null;
    occluded = false;
    occludedPoint = null;
    measuredColorEl = null;
    measuredColor = "";
    lastMeasuredRect = null;
    windowBlurred = false;
    for (const [type, fn, capture] of docListeners) {
      documentRef.removeEventListener(type, fn, capture);
    }
    windowRef.removeEventListener("scroll", onScrollOrResize, SCROLL_OPTS);
    windowRef.removeEventListener("resize", onScrollOrResize, PASSIVE_OPTS);
    windowRef.removeEventListener(CAMERA_EVENT, onCamera);
    windowRef.removeEventListener("blur", onWindowBlur, PASSIVE_OPTS);
    windowRef.removeEventListener("focus", onWindowFocus, PASSIVE_OPTS);
    visualViewport?.removeEventListener?.("scroll", onScrollOrResize, PASSIVE_OPTS);
    visualViewport?.removeEventListener?.("resize", onScrollOrResize, PASSIVE_OPTS);
    motionQuery?.removeEventListener?.("change", onMotionChange);
    restoreNativeCaret();
    restoreFallbackCaret();
    restoreComposeCaret();
    selection.clear();
    painter.dispose();
    active = null;
    clearWrapAffinity();
    resetHostCaches();
  };

  const diagnose = () => outcomes.snapshot(documentRef.activeElement, documentRef);

  return {
    refresh,
    diagnose,
    dispose,
    get active() {
      return active;
    },
  };
}

export function installLiteCaret({ doc, win, measurer, lifecycle, getSettings, recordTiming, recorder } = {}) {
  const documentRef = doc || globalThis.document;
  const windowRef = win || documentRef?.defaultView || globalThis;
  const motionQuery = windowRef?.matchMedia?.("(prefers-reduced-motion: reduce)");
  const painter = createLitePainter({
    doc: documentRef,
    win: windowRef,
    lifecycle,
    reducedMotion: !!motionQuery?.matches,
  });
  const follower = installCaretFollower({
    doc: documentRef,
    win: windowRef,
    measurer,
    getSettings,
    recordTiming,
    painter,
    recorder,
  });
  return {
    refresh: follower.refresh,
    diagnose: follower.diagnose,
    dispose: follower.dispose,
    get overlay() {
      return painter.overlay;
    },
    get active() {
      return follower.active;
    },
  };
}

export function installCanvasCaret({ doc, win, measurer, getSettings, recordTiming, getEngine, recorder } = {}) {
  const painter = createCanvasPainter({ measurer, getEngine });
  return installCaretFollower({
    doc,
    win,
    measurer,
    getSettings,
    recordTiming,
    painter,
    recorder,
  });
}
