import assert from "node:assert/strict";
import test from "node:test";

import {
  MIRROR_PROPERTIES,
  caretScale,
  createCaretMeasurer,
  endOfLineMarker,
  isSkippedHost,
  isTextTarget,
  nextCaretGlyph,
  parseTransformScale,
  projectCaretRect,
} from "../src/caret-measure.js";

const BASE_BOX = { left: 100, top: 50, width: 200, height: 40 };

function zeros(extra = {}) {
  return {
    box: BASE_BOX,
    offsetW: 200,
    offsetH: 40,
    markerLeft: 10,
    markerTop: 2,
    scrollLeft: 0,
    scrollTop: 0,
    borderLeft: 0,
    borderTop: 0,
    padLeft: 0,
    padTop: 0,
    padRight: 0,
    padBottom: 0,
    glyphWidth: 8,
    lineHeightPx: 19,
    hasGlyph: false,
    glyph: "x",
    ...extra,
  };
}

test("projectCaretRect zoom 1 maps marker offsets into viewport space", () => {
  const rect = projectCaretRect(zeros());
  assert.equal(rect.x, 110);
  assert.equal(rect.y, 52);
});

test("projectCaretRect zoom 1.25 scales the marker offset", () => {
  const rect = projectCaretRect(zeros({
    box: { left: 100, top: 50, width: 250, height: 50 },
    offsetW: 200,
    offsetH: 40,
  }));
  assert.equal(rect.x, 100 + 12.5);
});

test("projectCaretRect visible is false when the marker is below the content bottom", () => {
  const rect = projectCaretRect(zeros({ markerTop: 40 }));
  assert.equal(rect.visible, false);
});

test("isSkippedHost skips Roam Grid and measures a Plexus board", () => {
  const grid = {
    closest(sel) {
      return sel === ".rg-root" ? { className: "rg-root" } : null;
    },
  };
  const board = {
    closest(sel) {
      return sel === ".pxd-root" ? { className: "pxd-root" } : null;
    },
  };
  assert.equal(isSkippedHost(grid), true);
  assert.equal(isSkippedHost(board), false);
  assert.equal(isSkippedHost({ closest: () => null }), false);
  assert.equal(isSkippedHost(null), false);
});

test("projectCaretRect scale 0.5 maps the unscaled marker onto the screen box", () => {
  const rect = projectCaretRect(zeros({
    box: { left: 80, top: 40, width: 100, height: 20 },
    offsetW: 200,
    offsetH: 40,
  }));
  assert.equal(rect.x, 85);
  assert.equal(rect.y, 41);
  assert.equal(rect.width, 4);
  assert.equal(rect.height, 9.5);
  assert.equal(rect.scaleX, 0.5);
  assert.equal(rect.scaleY, 0.5);
});

test("projectCaretRect scale 2 maps the unscaled marker onto the screen box", () => {
  const rect = projectCaretRect(zeros({
    box: { left: 40, top: 20, width: 400, height: 80 },
    offsetW: 200,
    offsetH: 40,
  }));
  assert.equal(rect.x, 60);
  assert.equal(rect.y, 24);
  assert.equal(rect.width, 16);
  assert.equal(rect.height, 38);
  assert.equal(rect.scaleX, 2);
  assert.equal(rect.scaleY, 2);
});

test("projectCaretRect keeps the caret at least one device pixel wide", () => {
  const rect = projectCaretRect(zeros({
    box: { left: 10, top: 20, width: 20, height: 4 },
    offsetW: 200,
    offsetH: 40,
    glyphWidth: 2,
    devicePixelRatio: 2,
  }));
  assert.equal(rect.scaleX, 0.1);
  assert.equal(rect.width, 0.5);
  assert.equal(rect.height, 19 * 0.1);
  assert.equal(rect.x, 11);
  assert.equal(rect.y, 20.2);
});

function createFakeDoc() {
  const body = {
    children: [],
    append(node) {
      this.children.push(node);
      node.parentNode = this;
    },
    appendChild(node) {
      this.append(node);
    },
  };
  const doc = {
    body,
    createElement(tag) {
      const el = {
        tagName: String(tag).toUpperCase(),
        style: {},
        children: [],
        attributes: {},
        textContent: "",
        offsetLeft: 10,
        offsetTop: 2,
        offsetWidth: 8,
        parentNode: null,
        setAttribute(name, value) {
          this.attributes[name] = value;
        },
        appendChild(child) {
          this.children.push(child);
          child.parentNode = this;
          return child;
        },
        append(...kids) {
          for (const child of kids) this.appendChild(child);
        },
        remove() {
          this.removed = true;
          const parent = this.parentNode;
          if (!parent?.children) return;
          const index = parent.children.indexOf(this);
          if (index >= 0) parent.children.splice(index, 1);
        },
      };
      return el;
    },
  };
  return { doc, body };
}

function fakeComputed() {
  return {
    boxSizing: "border-box",
    width: "200px",
    paddingTop: "0px",
    paddingRight: "0px",
    paddingBottom: "0px",
    paddingLeft: "0px",
    borderTopWidth: "0px",
    borderRightWidth: "0px",
    borderBottomWidth: "0px",
    borderLeftWidth: "0px",
    fontFamily: "sans-serif",
    fontSize: "16px",
    fontWeight: "400",
    fontStyle: "normal",
    fontVariant: "normal",
    letterSpacing: "0px",
    textTransform: "none",
    textIndent: "0px",
    lineHeight: "19px",
    tabSize: "4",
    direction: "ltr",
    color: "rgb(0, 0, 0)",
  };
}

function fakeTextEl(doc, extras = {}) {
  return {
    tagName: "TEXTAREA",
    value: "hello",
    selectionStart: 2,
    offsetWidth: 200,
    offsetHeight: 40,
    scrollLeft: 0,
    scrollTop: 0,
    ownerDocument: doc,
    closest: () => null,
    getBoundingClientRect: () => ({ ...BASE_BOX, right: 300, bottom: 90 }),
    ...extras,
  };
}

test("createCaretMeasurer caches computed style per element and dispose removes the mirror", () => {
  const { doc, body } = createFakeDoc();
  let styleCalls = 0;
  const win = {
    getComputedStyle() {
      styleCalls += 1;
      return fakeComputed();
    },
    addEventListener() {},
    removeEventListener() {},
  };
  const measurer = createCaretMeasurer({ doc, win });
  assert.equal(body.children.length, 1);
  assert.equal(body.children[0].style.position, "absolute");
  assert.equal(body.children[0].style.left, "-99999px");
  assert.equal(body.children[0].attributes["aria-hidden"], "true");

  const el = fakeTextEl(doc);
  const first = measurer.measure(el);
  const second = measurer.measure(el);
  assert.equal(styleCalls, 1);
  assert.equal(first.x, 110);
  assert.equal(first.y, 52);
  assert.equal(measurer.latest(), second);

  const other = fakeTextEl(doc, { value: "other" });
  measurer.measure(other);
  assert.equal(styleCalls, 2);

  measurer.dispose();
  assert.equal(body.children.length, 0);
  assert.equal(measurer.measure(el), null);
});

test("createCaretMeasurer reuses marker and glyph nodes after the first measure", () => {
  const { doc, body } = createFakeDoc();
  const win = {
    getComputedStyle() {
      return fakeComputed();
    },
    addEventListener() {},
    removeEventListener() {},
  };
  let createCalls = 0;
  const origCreate = doc.createElement.bind(doc);
  doc.createElement = (tag) => {
    createCalls += 1;
    return origCreate(tag);
  };

  const measurer = createCaretMeasurer({ doc, win });
  const el = fakeTextEl(doc);
  measurer.measure(el);
  const afterFirst = createCalls;

  for (let i = 0; i < 50; i += 1) {
    el.selectionStart = (i % 5) + 1;
    measurer.measure(el);
  }
  assert.equal(createCalls, afterFirst);

  const mirror = body.children[0];
  assert.equal(mirror.children.length, 2);
  assert.equal(mirror.children[1].children.length, 4);

  measurer.dispose();
});

test("the glyph under the caret is edited in place, never a new Text node per key", () => {
  const { doc } = createFakeDoc();
  const texts = [];
  doc.createTextNode = (data) => {
    const node = {
      nodeType: 3,
      data: String(data),
      replaceData(offset, count, value) {
        this.data = this.data.slice(0, offset) + value + this.data.slice(offset + count);
      },
    };
    texts.push(node);
    return node;
  };
  const win = { getComputedStyle: fakeComputed, addEventListener() {}, removeEventListener() {} };
  const measurer = createCaretMeasurer({ doc, win });
  const created = texts.length;
  const markerText = texts[2];
  const glyphText = texts[created - 1];
  const el = fakeTextEl(doc, { value: "", selectionStart: 0 });
  for (const ch of "typing at the end") {
    el.value += ch;
    el.selectionStart = el.value.length;
    measurer.measure(el);
  }
  el.value = "abc";
  el.selectionStart = 1;
  measurer.measure(el);
  assert.equal(texts.length, created, "no Text node is created after setup");
  assert.equal(markerText.data, "b", "mid-paragraph inline marker holds the character under the caret in place");
  el.selectionStart = 0;
  measurer.measure(el);
  assert.equal(texts.length, created, "still no new Text node created at index 0");
  assert.equal(glyphText.data, "a", "boundary glyph node holds the character under the caret in place");
  measurer.dispose();
});

test("createCaretMeasurer invalidates style cache when documentElement class changes", () => {
  const { doc } = createFakeDoc();
  const documentElement = { className: "" };
  doc.documentElement = documentElement;
  let styleCalls = 0;
  let observerCallback = null;
  const OriginalObserver = globalThis.MutationObserver;
  globalThis.MutationObserver = class {
    constructor(callback) {
      observerCallback = callback;
    }
    observe() {}
    disconnect() {}
  };
  const win = {
    getComputedStyle() {
      styleCalls += 1;
      return fakeComputed();
    },
    addEventListener() {},
    removeEventListener() {},
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    visualViewport: { addEventListener() {}, removeEventListener() {} },
  };
  try {
    const measurer = createCaretMeasurer({ doc, win });
    const el = fakeTextEl(doc);
    measurer.measure(el);
    assert.equal(styleCalls, 1);

    observerCallback?.([{ type: "attributes", attributeName: "class" }]);
    measurer.measure(el);
    assert.equal(styleCalls, 2);

    measurer.dispose();
  } finally {
    globalThis.MutationObserver = OriginalObserver;
  }
});

test("a text input measures as one centred line; a textarea still wraps", () => {
  const { doc, body } = createFakeDoc();
  const win = {
    getComputedStyle: () => fakeComputed(),
    addEventListener() {},
    removeEventListener() {},
  };
  const measurer = createCaretMeasurer({ doc, win });
  const mirror = body.children[0];

  const input = fakeTextEl(doc, { tagName: "INPUT", getAttribute: () => "search" });
  const rect = measurer.measure(input);
  assert.equal(mirror.style.whiteSpace, "pre", "an input scrolls sideways, it never wraps");
  assert.equal(rect.x, 110);
  assert.equal(rect.y, 50 + 2 + (40 - 19) / 2, "the 19px line sits in the middle of the 40px box");

  const textarea = fakeTextEl(doc);
  const wrapped = measurer.measure(textarea);
  assert.equal(mirror.style.whiteSpace, "pre-wrap");
  assert.equal(wrapped.y, 52);
  measurer.dispose();
});

test("a padded input whose line-height is the field height keeps the 1.5em cap", () => {
  const { doc } = createFakeDoc();
  const win = {
    getComputedStyle: () => ({
      ...fakeComputed(),
      lineHeight: "40px",
      paddingTop: "6px",
      paddingBottom: "6px",
    }),
    addEventListener() {},
    removeEventListener() {},
  };
  const measurer = createCaretMeasurer({ doc, win });
  const input = fakeTextEl(doc, { tagName: "INPUT", getAttribute: () => null });
  const rect = measurer.measure(input);
  assert.equal(rect.height, 24, "1.5 x the 16px font, not the 40px line");
  assert.equal(rect.lineHeight, "24px", "the Box letter uses the same line");
  assert.equal(rect.y, 50 + 2 + (28 - 24) / 2, "centred in the 28px content box");
  measurer.dispose();
});

// Find or Create Page, read live on 2026-09-24: 30px tall, line-height 30px,
// 14px font, padding 0 10px 0 30px (the 30px is the search icon), no border.
function findOrCreateComputed() {
  return {
    ...fakeComputed(),
    width: "300px",
    fontSize: "14px",
    lineHeight: "30px",
    paddingLeft: "30px",
    paddingRight: "10px",
  };
}

// The mirror lays out like Chrome: the marker starts at the padding edge and
// moves 7px per character in front of it.
function layOutMirror(body) {
  const mirror = body.children[0];
  const line = mirror.children[1] || mirror;
  const [prefix, marker] = line.children;
  const at = (value) => Number.parseFloat(value) || 0;
  Object.defineProperty(marker, "offsetLeft", {
    get: () => at(mirror.style.paddingLeft) + prefix.textContent.length * 7,
  });
  Object.defineProperty(marker, "offsetTop", { get: () => at(mirror.style.paddingTop) });
}

test("Find or Create: an empty field puts the caret after the icon, centred on the 30px line", () => {
  const { doc, body } = createFakeDoc();
  const win = {
    getComputedStyle: () => findOrCreateComputed(),
    addEventListener() {},
    removeEventListener() {},
  };
  const measurer = createCaretMeasurer({ doc, win });
  layOutMirror(body);
  const box = { left: 400, top: 10, width: 300, height: 30, right: 700, bottom: 40 };
  const input = fakeTextEl(doc, {
    tagName: "INPUT",
    getAttribute: () => null,
    value: "",
    selectionStart: 0,
    offsetWidth: 300,
    offsetHeight: 30,
    getBoundingClientRect: () => box,
  });

  const rect = measurer.measure(input);
  assert.equal(rect.x, 400 + 30, "padding-left origin, not the middle of the bar");
  assert.notEqual(rect.x, 400 + 300 / 2);
  assert.ok(Math.abs(rect.y + rect.height / 2 - (10 + 30 / 2)) < 1e-9, "centre of the 30px line");
  assert.ok(rect.height < 30, "not the whole field");
  assert.ok(Math.abs(rect.height - 14 * 1.2) < 1e-9, "about the font size");
  assert.equal(rect.lineHeight, `${rect.height}px`, "the Box letter uses the caret's own line");
  assert.equal(rect.visible, true);

  input.value = "why";
  input.selectionStart = 3;
  const typed = measurer.measure(input);
  assert.equal(typed.x, 400 + 30 + 3 * 7);
  assert.equal(typed.y, rect.y, "typing does not move the caret off the line");
  measurer.dispose();
});

test("a scaled Plexus textarea measures in layout px and paints in screen px", () => {
  const { doc, body } = createFakeDoc();
  const win = {
    getComputedStyle: () => fakeComputed(),
    addEventListener() {},
    removeEventListener() {},
  };
  const measurer = createCaretMeasurer({ doc, win });
  const cases = [
    {
      box: { left: 80, top: 40, width: 100, height: 20, right: 180, bottom: 60 },
      x: 85,
      y: 41,
      width: 4,
      height: 9.5,
      scale: 0.5,
    },
    {
      box: { left: 40, top: 20, width: 400, height: 80, right: 440, bottom: 100 },
      x: 60,
      y: 24,
      width: 16,
      height: 38,
      scale: 2,
    },
  ];
  for (const item of cases) {
    const el = fakeTextEl(doc, { getBoundingClientRect: () => item.box });
    const rect = measurer.measure(el);
    assert.equal(rect.x, item.x, `scale ${item.scale} x`);
    assert.equal(rect.y, item.y, `scale ${item.scale} y`);
    assert.equal(rect.width, item.width, `scale ${item.scale} width`);
    assert.equal(rect.height, item.height, `scale ${item.scale} height`);
    assert.equal(rect.scaleX, item.scale);
    assert.equal(rect.scaleY, item.scale);
    assert.equal(body.children[0].style.width, "200px", "the mirror stays in layout px");
  }
  const grid = fakeTextEl(doc, {
    closest: (sel) => (sel === ".rg-root" ? { className: "rg-root" } : null),
  });
  assert.equal(measurer.measure(grid), null, "a Roam Grid host is not measured");
  measurer.dispose();
});

test("caretScale uses the border-box ratio until a Plexus transform is known", () => {
  assert.equal(caretScale(100, 200, 0.5, false), 0.5);
  assert.equal(caretScale(400, 200), 2);
  // Page card: rect and offset agree, so the ratio is 1. The world scale is the line.
  assert.equal(caretScale(200, 200, 0.54, true), 0.54);
  // Do not multiply the ratio by the ancestor. That paints at zoom squared.
  assert.equal(caretScale(100, 200, 0.5, true), 0.5);
  // Note card: world scale(z) times editor scale(1/z) is 1, and the font is
  // already screen px. A border box that still reports 1/zoom must not win.
  assert.equal(caretScale(370, 200, 1, true), 1);
  assert.equal(caretScale(74, 40, 1.01, true), 1);
});

test("parseTransformScale reads scale() and matrix(), and ignores translate()", () => {
  assert.equal(parseTransformScale("none"), null);
  assert.equal(parseTransformScale("translate(10px, 20px)"), null);
  assert.deepEqual(parseTransformScale("translate(10px, 20px) scale(0.54)"), { sx: 0.54, sy: 0.54 });
  assert.deepEqual(parseTransformScale("scale(2, 0.5)"), { sx: 2, sy: 0.5 });
  assert.deepEqual(parseTransformScale("matrix(0.5, 0, 0, 2, 10, 20)"), { sx: 0.5, sy: 2 });
  const cancelled = parseTransformScale("scale(2)");
  const world = parseTransformScale("scale(0.5)");
  assert.equal(cancelled.sx * world.sx, 1);
});

test("nextCaretGlyph is the character after the caret, and nothing at end of line", () => {
  assert.deepEqual(nextCaretGlyph("awake.", 0), { glyph: "a", hasGlyph: true, atEndOfLine: false });
  assert.deepEqual(nextCaretGlyph("awake.", 6), { glyph: "", hasGlyph: false, atEndOfLine: true });
  assert.deepEqual(nextCaretGlyph("awake.\nnext", 6), { glyph: "", hasGlyph: false, atEndOfLine: true });
  assert.deepEqual(nextCaretGlyph("ab", 1), { glyph: "b", hasGlyph: true, atEndOfLine: false });
  assert.equal(nextCaretGlyph("is", 0).glyph, "i");
});

test("endOfLineMarker pulls a wrapped end back one line and leaves a real line start", () => {
  const wrapped = endOfLineMarker({
    markerLeft: 16,
    markerTop: 19,
    lineHeight: 19,
    padLeft: 16,
    padTop: 0,
    contentRight: 184,
    atEndOfLine: true,
    hasLineText: true,
  });
  assert.deepEqual(wrapped, { left: 184, top: 0 });

  const midLine = endOfLineMarker({
    markerLeft: 16,
    markerTop: 19,
    lineHeight: 19,
    padLeft: 16,
    padTop: 0,
    contentRight: 184,
    atEndOfLine: false,
    hasLineText: true,
  });
  assert.deepEqual(midLine, { left: 16, top: 19 });

  const emptyLine = endOfLineMarker({
    markerLeft: 16,
    markerTop: 19,
    lineHeight: 19,
    padLeft: 16,
    padTop: 0,
    contentRight: 184,
    atEndOfLine: true,
    hasLineText: false,
  });
  assert.deepEqual(emptyLine, { left: 16, top: 19 });

  const centeredWrapped = endOfLineMarker({
    markerLeft: 100,
    markerTop: 19,
    lineHeight: 19,
    padLeft: 16,
    padTop: 0,
    contentRight: 184,
    atEndOfLine: true,
    hasLineText: true,
    textAlign: "center",
  });
  assert.deepEqual(centeredWrapped, { left: 184, top: 0 });

  const rightWrapped = endOfLineMarker({
    markerLeft: 184,
    markerTop: 19,
    lineHeight: 19,
    padLeft: 16,
    padTop: 0,
    contentRight: 184,
    atEndOfLine: true,
    hasLineText: true,
    textAlign: "right",
  });
  assert.deepEqual(rightWrapped, { left: 184, top: 0 });
});

test("end of text paints no letter and stays on the last real line", () => {
  const { doc, body } = createFakeDoc();
  const win = {
    getComputedStyle: () => ({
      ...fakeComputed(),
      paddingLeft: "16px",
      paddingRight: "16px",
      overflowWrap: "anywhere",
    }),
    addEventListener() {},
    removeEventListener() {},
  };
  const measurer = createCaretMeasurer({ doc, win });
  const marker = body.children[0].children[1].children[1];
  Object.defineProperty(marker, "offsetLeft", { configurable: true, get: () => 16 });
  Object.defineProperty(marker, "offsetTop", { configurable: true, get: () => 19 });

  const end = fakeTextEl(doc, { value: "awake.", selectionStart: 6 });
  const rect = measurer.measure(end);
  assert.equal(rect.glyph, "");
  assert.equal(rect.x, 100 + (200 - 16), "the caret sits at the end of the line, not the wrapped padding edge");
  assert.equal(rect.y, 50, "a wrapped end marker is pulled up off the phantom line");
  assert.equal(rect.visible, true, "D3: end-of-line caret at exact content.right stays visible");
  assert.equal(body.children[0].style.overflowWrap, "anywhere");

  const middle = fakeTextEl(doc, { value: "awake.", selectionStart: 2 });
  const mid = measurer.measure(middle);
  assert.equal(mid.glyph, "a");
  assert.equal(mid.x, 100 + 16);
  assert.equal(mid.y, 50 + 19, "a real line start is not pulled back");

  const blank = fakeTextEl(doc, { value: "awake.\n", selectionStart: 7 });
  const next = measurer.measure(blank);
  assert.equal(next.glyph, "");
  assert.equal(next.y, 50 + 19, "an empty line after a newline stays on that line");
  measurer.dispose();
});

test("a Plexus page card scales by the world transform, a note card stays at 1", () => {
  const { doc, body } = createFakeDoc();
  const win = {
    getComputedStyle: () => fakeComputed(),
    addEventListener() {},
    removeEventListener() {},
  };
  const measurer = createCaretMeasurer({ doc, win });
  const field = (editorTransform, worldTransform, box, offsetWidth, offsetHeight) => fakeTextEl(doc, {
    offsetWidth,
    offsetHeight,
    getBoundingClientRect: () => box,
    closest(sel) {
      if (sel === ".pxd-item__editor") return { style: { transform: editorTransform } };
      if (sel === ".pxd-world") return { style: { transform: worldTransform } };
      return null;
    },
  });

  const page = field(
    "",
    "translate(10px, 20px) scale(0.5)",
    { left: 100, top: 50, width: 200, height: 40, right: 300, bottom: 90 },
    200,
    40,
  );
  const pageRect = measurer.measure(page);
  assert.equal(pageRect.scaleX, 0.5);
  assert.equal(pageRect.scaleY, 0.5);
  assert.equal(pageRect.x, 105);
  assert.equal(pageRect.y, 51);
  assert.equal(pageRect.height, 9.5);
  assert.equal(pageRect.width, 4);
  assert.equal(pageRect.glyph, "l");

  const note = field(
    "scale(2)",
    "scale(0.5)",
    { left: 100, top: 50, width: 370, height: 74, right: 470, bottom: 124 },
    200,
    40,
  );
  const noteRect = measurer.measure(note);
  assert.equal(noteRect.scaleX, 1, "counter-scale cancels the world; the ratio must not stretch the caret");
  assert.equal(noteRect.scaleY, 1);
  assert.equal(noteRect.height, 19);
  assert.equal(noteRect.x, 110);
  assert.equal(noteRect.y, 52);
  assert.equal(body.children[0].style.width, "200px");
  measurer.dispose();
});

test("an inline font-size change recopies style without a width change", () => {
  const { doc } = createFakeDoc();
  let styleCalls = 0;
  const win = {
    getComputedStyle() {
      styleCalls += 1;
      return fakeComputed();
    },
    addEventListener() {},
    removeEventListener() {},
  };
  const measurer = createCaretMeasurer({ doc, win });
  const el = fakeTextEl(doc, { style: { fontSize: "13px", lineHeight: "19.5px" } });
  measurer.measure(el);
  assert.equal(styleCalls, 1);
  el.style.fontSize = "7px";
  measurer.measure(el);
  assert.equal(styleCalls, 2, "counter-scale rewrites the font without resizing the border box");
  el.value = "hello!";
  measurer.measure(el);
  assert.equal(styleCalls, 2, "typing does not recopy style");
  el.offsetWidth = 240;
  measurer.measure(el);
  assert.equal(styleCalls, 3, "a width change recopies style in the same measure");
  measurer.dispose();
});

test("isTextTarget excludes input types without a selection API in Chrome", () => {
  const input = (type) => ({ tagName: "INPUT", getAttribute: () => type });
  for (const type of ["number", "email", "checkbox", "date"]) assert.equal(isTextTarget(input(type)), false, type);
  for (const type of ["text", "search", "url", "tel"]) assert.equal(isTextTarget(input(type)), true, type);
  assert.equal(isTextTarget({ tagName: "TEXTAREA" }), true);
});

test("the mirror's line blocks inherit the field's font and line-height from the mirror", () => {
  const { doc, body } = createFakeDoc();
  const win = { getComputedStyle: () => fakeComputed(), addEventListener() {}, removeEventListener() {} };
  const measurer = createCaretMeasurer({ doc, win });
  const mirror = body.children[0];
  assert.equal(mirror.children.length, 2);
  for (const block of mirror.children) {
    assert.equal(block.style.font, "inherit", "a bare `div { line-height: 1.5em }` rule must not size the mirror's lines");
  }
  measurer.dispose();
});

// Realistic browser-like mirror layout simulator: honors CSS box-sizing + border-style,
// wraps text into lines (including breaking around inline-block / \u200b markers just
// like Blink does), aligns each row for left/start/center/right/justify, and serves
// Range.getClientRects() + marker.offsetLeft/offsetTop from that layout.
function attachBrowserMirrorLayout(doc, mirror, { charWidth = 8, glyphHeight = 16 } = {}) {
  const pxVal = (v) => Number.parseFloat(v) || 0;
  const beforeBlock = mirror.children[0];
  const lineBlock = mirror.children[1];
  const [prefix, marker, suffix] = lineBlock.children;

  const mirrorBox = () => {
    const hasBorder = mirror.style.borderStyle && mirror.style.borderStyle !== "none";
    const borderL = hasBorder ? pxVal(mirror.style.borderLeftWidth) : 0;
    const borderR = hasBorder ? pxVal(mirror.style.borderRightWidth) : 0;
    const borderT = hasBorder ? pxVal(mirror.style.borderTopWidth) : 0;
    const padL = pxVal(mirror.style.paddingLeft);
    const padR = pxVal(mirror.style.paddingRight);
    const padT = pxVal(mirror.style.paddingTop);
    const rawW = pxVal(mirror.style.width);
    const contentW = mirror.style.boxSizing === "border-box"
      ? Math.max(0, rawW - borderL - borderR - padL - padR)
      : Math.max(0, rawW);
    const lineH = pxVal(mirror.style.lineHeight) || 19;
    return { borderL, borderR, borderT, padL, padR, padT, contentW, lineH };
  };

  const textOf = (el) => {
    if (el.children.length > 0 && el.children[0].nodeType === 3) return el.children[0].data;
    return el.textContent || "";
  };

  // Tokenize a string into non-breakable runs, spaces, and \u200b break opportunities.
  const tokenizeText = (str, source, baseIndex) => {
    const tokens = [];
    let i = 0;
    while (i < str.length) {
      if (str[i] === " ") {
        tokens.push({ kind: "space", text: " ", source, start: baseIndex + i, width: charWidth });
        i += 1;
      } else if (str[i] === "\u200b") {
        tokens.push({ kind: "zwsp", text: "\u200b", source, start: baseIndex + i, width: 0 });
        i += 1;
      } else {
        let j = i;
        while (j < str.length && str[j] !== " " && str[j] !== "\u200b") j += 1;
        tokens.push({
          kind: "word",
          text: str.slice(i, j),
          source,
          start: baseIndex + i,
          width: (j - i) * charWidth,
        });
        i = j;
      }
    }
    return tokens;
  };

  const layoutLines = () => {
    const m = mirrorBox();
    const wraps = mirror.style.whiteSpace !== "pre";
    const markerDisplay = marker.style.display;
    const markerIsBlock = markerDisplay !== "none" && markerDisplay !== "inline";
    const markerIsInline = markerDisplay === "inline";
    const preStr = textOf(prefix);
    const markStr = markerIsInline ? textOf(marker) : "";
    const sufStr = textOf(suffix);
    let tokens;
    if (markerIsInline) {
      // Inline element adds NO break opportunity: prefix + marker + suffix wrap as one continuous string.
      const combined = preStr + markStr + sufStr;
      tokens = tokenizeText(combined, "combined", 0);
    } else {
      tokens = [
        ...tokenizeText(preStr, "prefix", 0),
        ...(markerIsBlock ? [{ kind: "marker", text: "", source: "marker", start: 0, width: 0 }] : []),
        ...tokenizeText(sufStr, "suffix", 0),
      ];
    }

    const rows = [[]];
    let rowW = 0;
    const maxW = m.contentW;
    for (const tok of tokens) {
      if (tok.kind === "marker") {
        // Blink wraps an inline-block marker at the end of a full line onto a phantom row.
        if (wraps && rowW > 0 && rowW >= maxW - 1e-6) {
          rows.push([tok]);
          rowW = 0;
        } else {
          rows[rows.length - 1].push(tok);
        }
        continue;
      }
      if (!wraps) {
        rows[rows.length - 1].push(tok);
        rowW += tok.width;
        continue;
      }
      if (tok.kind === "space") {
        // Trailing space hangs on the current row.
        rows[rows.length - 1].push(tok);
        rowW += tok.width;
        continue;
      }
      if (tok.kind === "word" && rowW > 0 && rowW + tok.width > maxW + 1e-6) {
        rows.push([]);
        rowW = 0;
      }
      if (tok.kind === "word" && tok.width > maxW + 1e-6 && maxW >= charWidth) {
        // overflow-wrap: break-word splits an overlong word across rows.
        const maxChars = Math.max(1, Math.floor(maxW / charWidth));
        for (let off = 0; off < tok.text.length; off += maxChars) {
          const slice = tok.text.slice(off, off + maxChars);
          if (rowW > 0) {
            rows.push([]);
            rowW = 0;
          }
          rows[rows.length - 1].push({
            kind: "word",
            text: slice,
            source: tok.source,
            start: tok.start + off,
            width: slice.length * charWidth,
          });
          rowW = slice.length * charWidth;
        }
        continue;
      }
      rows[rows.length - 1].push(tok);
      rowW += tok.width;
    }

    const align = String(mirror.style.textAlign || "left").toLowerCase();
    const isRtlBox = String(mirror.style.direction || "ltr").toLowerCase() === "rtl";
    const beforeTxt = textOf(beforeBlock);
    const beforeRows = beforeTxt === "" ? 0 : beforeTxt.split("\n").length;
    const baseTop = m.padT + beforeRows * m.lineH;
    const placedChars = new Map();
    const halfLead = (m.lineH - glyphHeight) / 2;
    let markerPos = { left: m.padL, top: baseTop, width: 0, height: m.lineH };
    const preLen = preStr.length;

    rows.forEach((row, rowIndex) => {
      const isLastRow = rowIndex === rows.length - 1;
      // Trailing spaces on a wrapped non-last row hang (excluded from alignment width).
      let trimmedEnd = row.length;
      if (wraps && !isLastRow) {
        while (trimmedEnd > 0 && row[trimmedEnd - 1].kind === "space") trimmedEnd -= 1;
      }
      let visibleW = 0;
      let spaceCount = 0;
      for (let k = 0; k < trimmedEnd; k += 1) {
        visibleW += row[k].width;
        if (row[k].kind === "space") spaceCount += 1;
      }
      // Model real CSS block sizing on lineBlock: width: max-content + min-width: 100%
      // expands the box to fit overflowing single-line text; without it, an
      // overflow: visible div aligns inside maxW and shifts overflowing text left.
      const lineBoxW = !wraps && lineBlock.style.width === "max-content"
        ? Math.max(lineBlock.style.minWidth === "100%" ? maxW : 0, visibleW)
        : maxW;
      let x = m.padL;
      let extraPerSpace = 0;
      if (align === "center") {
        x = m.padL + (lineBoxW - visibleW) / 2;
      } else if (align === "right" || (align === "end" && !isRtlBox) || (align === "start" && isRtlBox)) {
        x = m.padL + (lineBoxW - visibleW);
      } else if (align === "justify" && wraps && !isLastRow && spaceCount > 0 && visibleW < maxW) {
        extraPerSpace = (maxW - visibleW) / spaceCount;
      }
      const rowTop = baseTop + rowIndex * m.lineH;
      for (let k = 0; k < row.length; k += 1) {
        const tok = row[k];
        if (tok.kind === "marker") {
          markerPos = { left: x, top: rowTop, width: 0, height: m.lineH };
          continue;
        }
        if (tok.kind === "space") {
          const w = k < trimmedEnd ? tok.width + extraPerSpace : tok.width;
          if (tok.source === "prefix" || (tok.source === "combined" && tok.start < preLen)) {
            placedChars.set(tok.start, { left: x, right: x + w, top: rowTop, width: w });
          }
          if (markerIsInline && tok.source === "combined" && tok.start === preLen) {
            markerPos = { left: x, top: Math.round(rowTop + halfLead), width: w, height: glyphHeight };
          }
          x += w;
          continue;
        }
        if (tok.kind === "zwsp") {
          if (markerIsInline && tok.source === "combined" && tok.start === preLen) {
            markerPos = { left: x, top: Math.round(rowTop + halfLead), width: 0, height: glyphHeight };
          }
          continue;
        }
        const rtlWord = tok.text.length > 0 && /^[\u0590-\u08ff]+$/.test(tok.text);
        if (rtlWord) {
          for (let c = tok.text.length - 1; c >= 0; c -= 1) {
            const idx = tok.start + c;
            if (tok.source === "prefix" || (tok.source === "combined" && idx < preLen)) {
              placedChars.set(idx, {
                left: x,
                right: x + charWidth,
                top: rowTop,
                width: charWidth,
              });
            }
            if (markerIsInline && tok.source === "combined" && idx === preLen) {
              markerPos = { left: x, top: Math.round(rowTop + halfLead), width: charWidth, height: glyphHeight };
            }
            x += charWidth;
          }
          continue;
        }
        for (let c = 0; c < tok.text.length; c += 1) {
          const idx = tok.start + c;
          if (tok.source === "prefix" || (tok.source === "combined" && idx < preLen)) {
            placedChars.set(idx, {
              left: x,
              right: x + charWidth,
              top: rowTop,
              width: charWidth,
            });
          }
          if (markerIsInline && tok.source === "combined" && idx === preLen) {
            markerPos = { left: x, top: Math.round(rowTop + halfLead), width: charWidth, height: glyphHeight };
          }
          x += charWidth;
        }
      }
    });

    return { m, baseTop, placedChars, markerPos };
  };

  let mirrorRectReads = 0;
  let rangeCreates = 0;
  let rangeRectReads = 0;
  let forceEmptyRange = false;
  const mirrorLeft = -99999;
  const mirrorTop = 0;
  mirror.getBoundingClientRect = () => {
    mirrorRectReads += 1;
    const m = mirrorBox();
    return { left: mirrorLeft, top: mirrorTop, width: m.contentW + m.padL + m.padR + m.borderL + m.borderR, height: m.lineH };
  };
  Object.defineProperty(lineBlock, "clientWidth", {
    configurable: true,
    get: () => mirrorBox().contentW,
  });
  Object.defineProperty(lineBlock, "offsetLeft", {
    configurable: true,
    get: () => mirrorBox().padL,
  });
  Object.defineProperty(lineBlock, "offsetTop", {
    configurable: true,
    get: () => layoutLines().baseTop,
  });
  Object.defineProperty(marker, "offsetLeft", {
    configurable: true,
    get: () => (marker.style.display === "none" ? 0 : layoutLines().markerPos.left),
  });
  Object.defineProperty(marker, "offsetTop", {
    configurable: true,
    get: () => (marker.style.display === "none" ? 0 : layoutLines().markerPos.top),
  });
  Object.defineProperty(marker, "offsetWidth", {
    configurable: true,
    get: () => (marker.style.display === "none" ? 0 : layoutLines().markerPos.width),
  });
  Object.defineProperty(marker, "offsetHeight", {
    configurable: true,
    get: () => (marker.style.display === "none" ? 0 : layoutLines().markerPos.height),
  });
  doc.createRange = () => {
    rangeCreates += 1;
    let startOffset = 0;
    let endOffset = 0;
    return {
      setStart(_node, off) { startOffset = off; },
      setEnd(_node, off) { endOffset = off; },
      getClientRects() {
        rangeRectReads += 1;
        if (forceEmptyRange || startOffset === endOffset) return [];
        const { m, placedChars } = layoutLines();
        const ch = placedChars.get(startOffset);
        if (!ch) return [];
        const halfLead = (m.lineH - glyphHeight) / 2;
        const left = mirrorLeft + m.borderL + ch.left;
        const right = mirrorLeft + m.borderL + ch.right;
        const top = mirrorTop + m.borderT + ch.top + halfLead;
        return [{ left, right, top, bottom: top + glyphHeight, width: right - left, height: glyphHeight }];
      },
      getBoundingClientRect() {
        const list = this.getClientRects();
        return list[0] || { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 };
      },
    };
  };
  return {
    stats: () => ({ mirrorRectReads, rangeCreates, rangeRectReads }),
    resetStats: () => { mirrorRectReads = 0; rangeCreates = 0; rangeRectReads = 0; },
    setForceEmptyRange: (v) => { forceEmptyRange = !!v; },
    layoutLines,
  };
}

function addTextNodeSupport(doc) {
  doc.createTextNode = (data) => ({
    nodeType: 3,
    data: String(data),
    replaceData(offset, count, value) {
      this.data = this.data.slice(0, offset) + value + this.data.slice(offset + count);
    },
  });
}

test("D1: mirror copies textAlign and wordSpacing, aligns wrapped lines without mid-word breaks, and preserves overflowing single-line input measure", () => {
  assert.ok(MIRROR_PROPERTIES.includes("textAlign"));
  assert.ok(MIRROR_PROPERTIES.includes("wordSpacing"));

  const { doc, body } = createFakeDoc();
  addTextNodeSupport(doc);
  let align = "center";
  let wordSpacing = "2px";
  const win = {
    getComputedStyle: () => ({ ...fakeComputed(), textAlign: align, wordSpacing }),
    addEventListener() {},
    removeEventListener() {},
  };
  const measurer = createCaretMeasurer({ doc, win });
  const mirror = body.children[0];
  const sim = attachBrowserMirrorLayout(doc, mirror, { charWidth: 8, glyphHeight: 15 });

  const input = fakeTextEl(doc, { tagName: "INPUT", value: "abcdef", selectionStart: 2, offsetWidth: 200 });
  const centerRect = measurer.measure(input);
  assert.equal(mirror.style.textAlign, "center");
  assert.equal(mirror.style.wordSpacing, "2px");
  // Box left 100, total width 48 centered in 200 -> starts at 76, after "ab" (16) -> 92 => x = 192.
  assert.equal(centerRect.x, 192);

  // Overflowing single-line input: 40 chars = 320px > 200px, scrolled by 120px.
  input.value = "a".repeat(40);
  input.selectionStart = 35;
  input.scrollLeft = 120;
  const overflowRect = measurer.measure(input);
  assert.equal(overflowRect.x, 100 + 35 * 8 - 120, "overflowing single-line input measures from start edge minus scrollLeft");

  // Left-aligned text stays on the marker path: zero Range or mirror rect reads.
  align = "left";
  measurer.invalidate();
  sim.resetStats();
  input.value = "abcdef";
  input.selectionStart = 2;
  input.scrollLeft = 0;
  const leftRect = measurer.measure(input);
  assert.equal(mirror.style.textAlign, "left");
  assert.equal(leftRect.x, 116);
  assert.equal(sim.stats().mirrorRectReads, 0, "start-aligned path does not read mirror rect");
  assert.equal(sim.stats().rangeCreates, 0, "start-aligned path does not create Range");

  measurer.dispose();
});

test("H1: mirror content box matches field content box for bordered border-box and content-box fields (start, center, right) and scrolling textareas", () => {
  const runCase = ({ boxSizing, width, borderL, borderR, padL, padR, scrollbar = 0, align }) => {
    const { doc, body } = createFakeDoc();
    addTextNodeSupport(doc);
    const contentW = boxSizing === "border-box"
      ? width - borderL - borderR - padL - padR - scrollbar
      : width - scrollbar;
    const offsetW = boxSizing === "border-box"
      ? width
      : width + padL + padR + borderL + borderR;
    const clientW = contentW + padL + padR;
    const win = {
      getComputedStyle: () => ({
        ...fakeComputed(),
        boxSizing,
        width: `${width}px`,
        borderLeftWidth: `${borderL}px`,
        borderRightWidth: `${borderR}px`,
        paddingLeft: `${padL}px`,
        paddingRight: `${padR}px`,
        textAlign: align,
      }),
      addEventListener() {},
      removeEventListener() {},
    };
    const measurer = createCaretMeasurer({ doc, win });
    const mirror = body.children[0];
    attachBrowserMirrorLayout(doc, mirror, { charWidth: 8, glyphHeight: 15 });

    const field = fakeTextEl(doc, {
      tagName: "TEXTAREA",
      value: "hello",
      selectionStart: 5,
      offsetWidth: offsetW,
      clientWidth: clientW,
      offsetHeight: 40,
      getBoundingClientRect: () => ({ left: 100, top: 50, width: offsetW, height: 40, right: 100 + offsetW, bottom: 90 }),
    });
    const rect = measurer.measure(field);
    measurer.dispose();
    return { rect, contentW, contentLeft: 100 + borderL + padL, contentRight: 100 + borderL + padL + contentW };
  };

  for (const boxSizing of ["border-box", "content-box"]) {
    const spec = { boxSizing, width: 200, borderL: 2, borderR: 2, padL: 6, padR: 6 };
    const startRes = runCase({ ...spec, align: "left" });
    assert.equal(startRes.rect.visible, true, `${boxSizing} left visible`);
    assert.equal(startRes.rect.x, startRes.contentLeft + 5 * 8, `${boxSizing} left x`);

    const centerRes = runCase({ ...spec, align: "center" });
    assert.equal(centerRes.rect.visible, true, `${boxSizing} center visible`);
    assert.equal(centerRes.rect.x, startRes.contentLeft + (startRes.contentW - 40) / 2 + 40, `${boxSizing} center x`);

    const rightRes = runCase({ ...spec, align: "right" });
    assert.equal(rightRes.rect.visible, true, `${boxSizing} right end-of-text stays visible and painted`);
    assert.equal(rightRes.rect.x, rightRes.contentRight, `${boxSizing} right end-of-text sits at contentRight`);
  }

  // Scrolling textarea with a 15px vertical scrollbar gutter (border-box).
  const scrollRight = runCase({
    boxSizing: "border-box",
    width: 200,
    borderL: 1,
    borderR: 1,
    padL: 4,
    padR: 4,
    scrollbar: 15,
    align: "right",
  });
  assert.equal(scrollRight.contentW, 175);
  assert.equal(scrollRight.rect.visible, true);
  assert.equal(scrollRight.rect.x, scrollRight.contentRight, "right-aligned caret respects vertical scrollbar gutter");
});

test("F4: wrapped center, right, and justified textareas never break mid-word or drop end-of-line a row low", () => {
  // 100px content box (12 chars fit at 8px/char).
  // Text: "hello worldWide" (15 chars).
  // True wrap: Row 0 = "hello " (5 visible chars = 40px), Row 1 = "worldWide" (9 chars = 72px).
  // With the old marker between prefix/suffix at index 11 ("hello world|Wide"):
  // "hello world" (88px) fits on Row 0 and "Wide" breaks onto Row 1 — putting index 11 on Row 0!
  const text = "hello worldWide";
  const boxLeft = 100;
  const boxTop = 50;
  const lineH = 20;
  const contentW = 100; // width=104 border-box with 2px borders, 0 padding

  for (const align of ["center", "right", "justify"]) {
    const { doc, body } = createFakeDoc();
    addTextNodeSupport(doc);
    const win = {
      getComputedStyle: () => ({
        ...fakeComputed(),
        boxSizing: "border-box",
        width: "104px",
        borderLeftWidth: "2px",
        borderRightWidth: "2px",
        paddingLeft: "0px",
        paddingRight: "0px",
        lineHeight: `${lineH}px`,
        textAlign: align,
      }),
      addEventListener() {},
      removeEventListener() {},
    };
    const measurer = createCaretMeasurer({ doc, win });
    const mirror = body.children[0];
    attachBrowserMirrorLayout(doc, mirror, { charWidth: 8, glyphHeight: 14 });

    const field = fakeTextEl(doc, {
      tagName: "TEXTAREA",
      value: text,
      selectionStart: 0,
      offsetWidth: 104,
      clientWidth: 100,
      offsetHeight: 80,
      getBoundingClientRect: () => ({ left: boxLeft, top: boxTop, width: 104, height: 80, right: boxLeft + 104, bottom: boxTop + 80 }),
    });

    const contentLeft = boxLeft + 2;
    const row0Start = align === "center" ? contentLeft + (contentW - 40) / 2
      : align === "right" ? contentLeft + (contentW - 40)
      : contentLeft;
    const row1Start = align === "center" ? contentLeft + (contentW - 72) / 2
      : align === "right" ? contentLeft + (contentW - 72)
      : contentLeft;

    // Index 11: mid-word "hello world|Wide" MUST stay on Row 1 (worldWide does not split!).
    field.selectionStart = 11;
    const midWord = measurer.measure(field);
    assert.equal(midWord.y, boxTop + lineH, `${align}: mid-word caret stays on Row 1, not falsely broken onto Row 0`);
    assert.equal(midWord.x, row1Start + 5 * 8, `${align}: mid-word caret sits between d and W on Row 1`);

    // Index 6: start of wrapped word "hello |worldWide" sits on Row 1.
    field.selectionStart = 6;
    const row1Zero = measurer.measure(field);
    assert.equal(row1Zero.y, boxTop + lineH, `${align}: start of Row 1`);
    assert.equal(row1Zero.x, row1Start, `${align}: start of Row 1 x`);

    // Index 5: end of Row 0 before space "hello| worldWide" sits on Row 0.
    field.selectionStart = 5;
    const row0End = measurer.measure(field);
    assert.equal(row0End.y, boxTop, `${align}: end of Row 0`);
    assert.equal(row0End.x, row0Start + 40, `${align}: end of Row 0 x`);

    // Index 15: end of text "hello worldWide|" sits on Row 1.
    field.selectionStart = 15;
    const endText = measurer.measure(field);
    assert.equal(endText.y, boxTop + lineH, `${align}: end of text stays on Row 1`);
    assert.equal(endText.x, row1Start + 72, `${align}: end of text x`);
    assert.equal(endText.visible, true, `${align}: end of text visible`);

    // Full-width single line (100px = 12.5 chars -> test 12 chars = 96px in 96px box) at end of text
    // MUST stay on Row 0, never dropping onto a phantom Row 1!
    field.value = "a".repeat(12);
    field.selectionStart = 12;
    field.offsetWidth = 100;
    field.clientWidth = 96;
    field.getBoundingClientRect = () => ({ left: boxLeft, top: boxTop, width: 100, height: 80, right: boxLeft + 100, bottom: boxTop + 80 });
    const fullWin = {
      getComputedStyle: () => ({
        ...fakeComputed(),
        boxSizing: "border-box",
        width: "100px",
        borderLeftWidth: "2px",
        borderRightWidth: "2px",
        paddingLeft: "0px",
        paddingRight: "0px",
        lineHeight: `${lineH}px`,
        textAlign: align,
      }),
      addEventListener() {},
      removeEventListener() {},
    };
    const m2 = createCaretMeasurer({ doc, win: fullWin });
    attachBrowserMirrorLayout(doc, body.children[body.children.length - 1], { charWidth: 8, glyphHeight: 14 });
    const fullEnd = m2.measure(field);
    assert.equal(fullEnd.y, boxTop, `${align}: full wrapped line end stays on Row 0 (no phantom row)`);
    assert.equal(fullEnd.x, contentLeft + 96, `${align}: full wrapped line end at contentRight`);
    assert.equal(fullEnd.visible, true, `${align}: full wrapped line end visible`);
    m2.dispose();

    // Multi-word justified row stretches spaces on Row 0.
    if (align === "justify") {
      field.value = "ab cd efghijklmno";
      field.offsetWidth = 104;
      field.clientWidth = 100;
      field.getBoundingClientRect = () => ({ left: boxLeft, top: boxTop, width: 104, height: 80, right: boxLeft + 104, bottom: boxTop + 80 });
      // Row 0 = "ab cd " -> visible "ab cd" = 40px with 1 inner space, stretched to 100px -> space gets +60px -> "cd" starts at 16 + 68 = 84px.
      field.selectionStart = 3;
      const justPos = measurer.measure(field);
      assert.equal(justPos.y, boxTop, "justify: second word on Row 0");
      assert.equal(justPos.x, contentLeft + 84, "justify: caret before second word reflects stretched space");
    }

    measurer.dispose();
  }
});

test("D3: projectCaretRect uses borderRight/borderBottom and allows half-pixel tolerance at edges", () => {
  // Exact right content edge (x === content.right = 300) and within 0.5px stays visible; 0.6px outside is hidden.
  assert.equal(projectCaretRect(zeros({ markerLeft: 200 })).visible, true, "x === content.right is visible");
  assert.equal(projectCaretRect(zeros({ markerLeft: 200.5 })).visible, true, "within 0.5px of content.right is visible");
  assert.equal(projectCaretRect(zeros({ markerLeft: 200.6 })).visible, false, "beyond 0.5px of content.right is hidden");

  // Asymmetric borders: borderLeft=4, borderRight=0 -> content.right = 300, not 296.
  const asymRight = projectCaretRect(zeros({ borderLeft: 4, borderRight: 0, markerLeft: 194 }));
  assert.equal(asymRight.x, 298);
  assert.equal(asymRight.visible, true, "borderRight=0 does not clip using borderLeft=4");

  // Asymmetric vertical borders: borderTop=0, borderBottom=4 -> content.bottom = 86, not 90.
  const asymBottom = projectCaretRect(zeros({ borderTop: 0, borderBottom: 4, markerTop: 37 }));
  assert.equal(asymBottom.y, 87);
  assert.equal(asymBottom.visible, false, "borderBottom=4 clips below 86 instead of using borderTop=0");
});

test("R2-F2: overflowing centered and right-aligned single-line inputs stay start-aligned and scrolled without negative shift", () => {
  const { doc, body } = createFakeDoc();
  addTextNodeSupport(doc);
  let align = "center";
  const win = {
    getComputedStyle: () => ({
      ...fakeComputed(),
      boxSizing: "border-box",
      width: "200px",
      borderLeftWidth: "0px",
      borderRightWidth: "0px",
      paddingLeft: "0px",
      paddingRight: "0px",
      textAlign: align,
    }),
    addEventListener() {},
    removeEventListener() {},
  };
  const measurer = createCaretMeasurer({ doc, win });
  const mirror = body.children[0];
  const lineBlock = mirror.children[1];
  attachBrowserMirrorLayout(doc, mirror, { charWidth: 8, glyphHeight: 15 });

  const input = fakeTextEl(doc, {
    tagName: "INPUT",
    type: "text",
    value: "a".repeat(36), // 288px > 200px
    selectionStart: 35,    // 280px
    scrollLeft: 88,
    offsetWidth: 200,
    clientWidth: 200,
    offsetHeight: 30,
    getBoundingClientRect: () => ({ left: 100, top: 50, right: 300, bottom: 80, width: 200, height: 30 }),
  });

  // Expected screen x = box.left (100) + 35*8 (280) - scrollLeft (88) = 292.
  for (const nextAlign of ["center", "right"]) {
    align = nextAlign;
    measurer.invalidate();
    const overflowEnd = measurer.measure(input);
    assert.equal(lineBlock.style.minWidth, "100%", `${nextAlign}: single-line sets minWidth 100%`);
    assert.equal(lineBlock.style.width, "max-content", `${nextAlign}: single-line sets width max-content`);
    assert.equal(overflowEnd.x, 292, `${nextAlign}: overflowing input caret at index 35 with scrollLeft=88`);
    assert.equal(overflowEnd.visible, true, `${nextAlign}: overflowing input caret stays visible`);

    // Scrolled back to index 0 while text still overflows: still starts at box.left (100), not shifted negative.
    input.selectionStart = 0;
    input.scrollLeft = 0;
    const overflowStart = measurer.measure(input);
    assert.equal(overflowStart.x, 100, `${nextAlign}: overflowing input at index 0 sits at start edge`);

    // Short non-overflowing text still aligns inside 200px.
    input.value = "abcd"; // 32px
    input.selectionStart = 4;
    const shortEnd = measurer.measure(input);
    const expectedShortX = nextAlign === "center" ? 100 + (200 - 32) / 2 + 32 : 100 + 200;
    assert.equal(shortEnd.x, expectedShortX, `${nextAlign}: non-overflowing input stays aligned`);

    input.value = "a".repeat(36);
    input.selectionStart = 35;
    input.scrollLeft = 88;
  }

  // Switching to a multi-line textarea resets lineBlock width/minWidth so wrapping works normally.
  const ta = fakeTextEl(doc, {
    tagName: "TEXTAREA",
    value: "hello world",
    selectionStart: 5,
    offsetWidth: 200,
    clientWidth: 200,
    offsetHeight: 80,
    getBoundingClientRect: () => ({ left: 100, top: 50, right: 300, bottom: 130, width: 200, height: 80 }),
  });
  measurer.measure(ta);
  assert.equal(lineBlock.style.minWidth, "", "multi-line textarea clears minWidth");
  assert.equal(lineBlock.style.width, "", "multi-line textarea clears width");

  measurer.dispose();
});

test("R3-Item1: soft-wrapped start-aligned and aligned textareas wrap identically, resolve two-place boundaries, and preserve rule 3 edge cases", () => {
  // 120px content box (15 chars at 8px/char).
  // Text: "alpha bravo seventeen huge caterpillars crawl"
  // Row 0: "alpha bravo "        (12 chars = 96px; "seventeen" 9 chars = 72px doesn't fit -> wraps!)
  // Row 1: "seventeen huge "     (15 chars = 120px; "caterpillars" 12 chars = 96px wraps!)
  // Row 2: "caterpillars "       (13 chars = 104px; "crawl" 5 chars = 40px wraps!)
  // Row 3: "crawl"               (5 chars = 40px)
  const text = "alpha bravo seventeen huge caterpillars crawl";
  const idxSeventeen = text.indexOf("seventeen");     // 12 (wrap boundary row 0 / row 1)
  const idxCaterpillars = text.indexOf("caterpillars"); // 27 (wrap boundary row 1 / row 2)
  const idxCrawl = text.indexOf("crawl");             // 40 (wrap boundary row 2 / row 3)
  const boxLeft = 100;
  const boxTop = 50;
  const lineH = 20;
  const contentW = 120;

  for (const align of ["left", "start", "center", "right", "justify"]) {
    const { doc, body } = createFakeDoc();
    addTextNodeSupport(doc);
    const win = {
      getComputedStyle: () => ({
        ...fakeComputed(),
        boxSizing: "border-box",
        width: `${contentW}px`,
        borderLeftWidth: "0px",
        borderRightWidth: "0px",
        paddingLeft: "0px",
        paddingRight: "0px",
        paddingTop: "0px",
        lineHeight: `${lineH}px`,
        textAlign: align,
      }),
      addEventListener() {},
      removeEventListener() {},
    };
    const measurer = createCaretMeasurer({ doc, win });
    const mirror = body.children[0];
    const sim = attachBrowserMirrorLayout(doc, mirror, { charWidth: 8, glyphHeight: 14 });

    const field = fakeTextEl(doc, {
      tagName: "TEXTAREA",
      value: text,
      selectionStart: 0,
      offsetWidth: contentW,
      clientWidth: contentW,
      offsetHeight: 100,
      getBoundingClientRect: () => ({ left: boxLeft, top: boxTop, width: contentW, height: 100, right: boxLeft + contentW, bottom: boxTop + 100 }),
    });

    const rowStart = (visibleChars) => {
      const w = visibleChars * 8;
      if (align === "center") return boxLeft + (contentW - w) / 2;
      if (align === "right") return boxLeft + (contentW - w);
      return boxLeft;
    };

    // 1. Carets at 0, 1, and 2 letters into "seventeen" (Row 1) and "caterpillars" (Row 2)
    //    must land on Row 1 and Row 2 (never pulled onto the line above).
    // Row 1 visible: "seventeen huge" = 14 chars (112px). For justify, inner space stretches by +8px (doesn't affect word 1).
    for (const off of [0, 1, 2]) {
      field.selectionStart = idxSeventeen + off;
      const r = measurer.measure(field);
      assert.equal(r.y, boxTop + lineH, `${align}: seventeen+${off} sits on Row 1`);
      assert.equal(r.x, rowStart(14) + off * 8, `${align}: seventeen+${off} x`);
    }
    // Row 2 visible: "caterpillars" = 12 chars (96px).
    for (const off of [0, 1, 2]) {
      field.selectionStart = idxCaterpillars + off;
      const r = measurer.measure(field);
      assert.equal(r.y, boxTop + 2 * lineH, `${align}: caterpillars+${off} sits on Row 2`);
      assert.equal(r.x, rowStart(12) + off * 8, `${align}: caterpillars+${off} x`);
    }

    // 2. Two-place boundary at idxSeventeen (end of Row 0 after "alpha bravo " vs start of Row 1):
    field.selectionStart = idxSeventeen;
    const row0VisibleW = 11 * 8; // "alpha bravo" = 88px; justify stretches the inner space to fill 120px!
    const row0EndAfterSpace = align === "justify"
      ? boxLeft + contentW // clamped to contentRight (hanging space)
      : Math.min(boxLeft + contentW, rowStart(11) + row0VisibleW + 8);

    // Default / downstream -> start of Row 1.
    const defPos = measurer.measure(field);
    assert.equal(defPos.y, boxTop + lineH, `${align}: default at wrap boundary is start of Row 1`);
    assert.equal(defPos.x, rowStart(14), `${align}: default x at start of Row 1`);

    // Upstream (End / macOS Cmd+Right / Ctrl+E) -> end of Row 0.
    const upPos = measurer.measure(field, { affinity: { mode: "upstream" } });
    assert.equal(upPos.y, boxTop, `${align}: upstream at wrap boundary is end of Row 0`);
    assert.equal(upPos.x, row0EndAfterSpace, `${align}: upstream x at end of Row 0`);
    assert.equal(upPos.wrapAffinity, "upstream", `${align}: reports upstream wrapAffinity`);

    // Pointer clientY on Row 0 vs Row 1 (including scrolled textarea scrollTop=10).
    field.scrollTop = 10;
    const ptrRow0 = measurer.measure(field, { affinity: { mode: "pointer", clientY: boxTop - 10 + 8 } });
    assert.equal(ptrRow0.y, boxTop - 10, `${align}: pointer on Row 0 picks Row 0`);
    assert.equal(ptrRow0.x, row0EndAfterSpace, `${align}: pointer on Row 0 x`);
    const ptrRow1 = measurer.measure(field, { affinity: { mode: "pointer", clientY: boxTop - 10 + lineH + 8 } });
    assert.equal(ptrRow1.y, boxTop - 10 + lineH, `${align}: pointer on Row 1 picks Row 1`);
    assert.equal(ptrRow1.x, rowStart(14), `${align}: pointer on Row 1 x`);
    field.scrollTop = 0;

    // Key-kind Rule 2 (goal column) at idxCaterpillars (between Row 1 end and Row 2 start):
    field.selectionStart = idxCaterpillars;
    const row2StartLocal = rowStart(12) - boxLeft;
    // (a) down with goalX at left start -> downstream (Row 2 start), 0 Range reads on inline path.
    if (align === "left" || align === "start") sim.resetStats();
    const downFromLeft = measurer.measure(field, { affinity: { mode: "down", goalX: row2StartLocal } });
    assert.equal(downFromLeft.y, boxTop + 2 * lineH, `${align}: down with goalX at start picks Row 2 start`);
    assert.equal(downFromLeft.markerLeft, downFromLeft.x - boxLeft, `${align}: downstream markerLeft is the drawn place`);
    if (align === "left" || align === "start") {
      assert.equal(sim.stats().rangeRectReads, 0, `${align}: downstream on inline path takes 0 Range reads`);
    }
    // (b) down with goalX at right end -> upstream (Row 1 end).
    const downFromRight = measurer.measure(field, { affinity: { mode: "down", goalX: contentW } });
    assert.equal(downFromRight.y, boxTop + lineH, `${align}: down with goalX at right picks Row 1 end`);
    assert.equal(downFromRight.markerLeft, downFromRight.x - boxLeft, `${align}: upstream markerLeft is the end-of-row drawn place`);
    assert.ok(downFromRight.markerLeft > downFromLeft.markerLeft, `${align}: upstream end-of-row markerLeft > downstream row-start markerLeft`);
    // (c) up with goalX at right end -> upstream (Row 1 end).
    const upFromRight = measurer.measure(field, { affinity: { mode: "up", goalX: contentW } });
    assert.equal(upFromRight.y, boxTop + lineH, `${align}: up with goalX at right picks Row 1 end`);
    // (d) up with goalX at left start -> downstream (Row 2 start).
    const upFromLeft = measurer.measure(field, { affinity: { mode: "up", goalX: row2StartLocal } });
    assert.equal(upFromLeft.y, boxTop + 2 * lineH, `${align}: up with goalX at start picks Row 2 start`);
    // (e) up/down with no goalX -> downstream (Row 2 start).
    const upNoGoal = measurer.measure(field, { affinity: { mode: "up", goalX: NaN } });
    assert.equal(upNoGoal.y, boxTop + 2 * lineH, `${align}: up without goalX picks Row 2 start`);
    const downNoGoal = measurer.measure(field, { affinity: { mode: "down", goalX: NaN } });
    assert.equal(downNoGoal.y, boxTop + 2 * lineH, `${align}: down without goalX picks Row 2 start`);

    // 3. Rule 3 cases: index 0, end of text, after real newline, empty line, exact full line with no trailing space.
    field.selectionStart = 0;
    const atZero = measurer.measure(field);
    assert.equal(atZero.y, boxTop, `${align}: index 0 stays on Row 0`);
    assert.equal(atZero.x, rowStart(11), `${align}: index 0 x`);

    field.selectionStart = text.length;
    if (align === "left" || align === "start") sim.resetStats();
    const atEnd = measurer.measure(field);
    assert.equal(atEnd.y, boxTop + 3 * lineH, `${align}: end of text stays on Row 3`);
    assert.equal(atEnd.x, rowStart(5) + 40, `${align}: end of text x`);
    if (align === "left" || align === "start") {
      assert.equal(sim.stats().mirrorRectReads, 0, `${align}: end-of-paragraph typing keeps zero-overhead marker path`);
    }

    // After real newline and in empty line:
    field.value = "first\n\nsecond";
    field.selectionStart = 6; // empty middle line
    const emptyLine = measurer.measure(field);
    assert.equal(emptyLine.y, boxTop + lineH, `${align}: empty line sits on Row 1`);
    field.selectionStart = 7; // start of "second" after \n
    const afterNl = measurer.measure(field);
    assert.equal(afterNl.y, boxTop + 2 * lineH, `${align}: after real newline sits on Row 2`);

    // Exact full line with no trailing space (15 chars = 120px in 120px box):
    field.value = "x".repeat(15);
    field.selectionStart = 15;
    const exactFull = measurer.measure(field);
    assert.equal(exactFull.y, boxTop, `${align}: exact full line with no trailing space stays on Row 0`);
    assert.equal(exactFull.x, boxLeft + contentW, `${align}: exact full line end sits at contentRight`);

    // Also exact full line followed by a real newline (at index 15):
    field.value = "x".repeat(15) + "\nnext";
    field.selectionStart = 15;
    const exactBeforeNl = measurer.measure(field);
    assert.equal(exactBeforeNl.y, boxTop, `${align}: exact full line before newline stays on Row 0`);
    assert.equal(exactBeforeNl.x, boxLeft + contentW, `${align}: exact full line before newline at contentRight`);

    // Also idxCrawl boundary works:
    field.value = text;
    field.selectionStart = idxCrawl;
    assert.equal(measurer.measure(field).y, boxTop + 3 * lineH, `${align}: start of Row 3`);

    measurer.dispose();
  }
});

test("R2-F6: measureRangePos infers RTL character side from Range neighbour rects without a bidi table", () => {
  const { doc, body } = createFakeDoc();
  addTextNodeSupport(doc);
  let align = "center";
  let direction = "ltr";
  const win = {
    getComputedStyle: () => ({
      ...fakeComputed(),
      boxSizing: "border-box",
      width: "200px",
      borderLeftWidth: "0px",
      borderRightWidth: "0px",
      paddingLeft: "0px",
      paddingRight: "0px",
      paddingTop: "0px",
      lineHeight: "20px",
      textAlign: align,
      direction,
    }),
    addEventListener() {},
    removeEventListener() {},
  };
  const measurer = createCaretMeasurer({ doc, win });
  const mirror = body.children[0];
  attachBrowserMirrorLayout(doc, mirror, { charWidth: 8, glyphHeight: 15 });

  // Hebrew "שלום" (4 chars = 32px) centered inside 200px at x=100..300 -> spans 184..216.
  // Visual order left-to-right: ם(184..192) ו(192..200) ל(200..208) ש(208..216).
  const field = fakeTextEl(doc, {
    tagName: "TEXTAREA",
    value: "\u05E9\u05DC\u05D5\u05DD",
    selectionStart: 0,
    offsetWidth: 200,
    clientWidth: 200,
    offsetHeight: 60,
    getBoundingClientRect: () => ({ left: 100, top: 50, width: 200, height: 60, right: 300, bottom: 110 }),
  });

  // LTR field with centered RTL text: index 0 is before 'ש' -> visual right edge (216), not left (208).
  const idx0 = measurer.measure(field);
  assert.equal(idx0.x, 216, "LTR field + RTL word: index 0 sits at visual right edge of first RTL glyph");
  field.selectionStart = 1;
  assert.equal(measurer.measure(field).x, 208, "index 1 sits between ש and ל");
  field.selectionStart = 4;
  assert.equal(measurer.measure(field).x, 184, "index 4 sits at visual left edge of last RTL glyph");

  // RTL direction + text-align: left also works.
  direction = "rtl";
  align = "left";
  measurer.invalidate();
  field.selectionStart = 0;
  assert.equal(measurer.measure(field).x, 132, "RTL direction + left align: index 0 at right edge (100+32)");
  field.selectionStart = 4;
  assert.equal(measurer.measure(field).x, 100, "RTL direction + left align: index 4 at left edge (100)");

  measurer.dispose();
});

test("R4-1b & R3-F4: start-aligned mid-paragraph uses inline marker with 0 Range reads, 1-char text edit mid-word, half-leading y, and common-suffix trimming", () => {
  const { doc, body } = createFakeDoc();
  addTextNodeSupport(doc);
  let align = "left";
  let lineHeightCss = "19.5px";
  const win = {
    getComputedStyle: () => ({
      ...fakeComputed(),
      boxSizing: "border-box",
      width: "120px",
      borderLeftWidth: "0px",
      borderRightWidth: "0px",
      paddingLeft: "0px",
      paddingRight: "0px",
      paddingTop: "4px",
      lineHeight: lineHeightCss,
      textAlign: align,
    }),
    addEventListener() {},
    removeEventListener() {},
  };
  const measurer = createCaretMeasurer({ doc, win });
  const mirror = body.children[0];
  const sim = attachBrowserMirrorLayout(doc, mirror, { charWidth: 8, glyphHeight: 15 });

  const lineBlock = mirror.children[1];
  const [prefixNode, marker, suffixNode, glyphEl] = lineBlock.children;
  const wrapReplace = (el) => {
    const tn = el.children[0];
    const calls = [];
    const orig = tn.replaceData.bind(tn);
    tn.replaceData = (off, del, ins) => {
      calls.push({ off, del, ins });
      return orig(off, del, ins);
    };
    return calls;
  };
  const preCalls = wrapReplace(prefixNode);
  const markCalls = wrapReplace(marker);
  const sufCalls = wrapReplace(suffixNode);
  const glyphCalls = wrapReplace(glyphEl);

  const field = fakeTextEl(doc, {
    tagName: "TEXTAREA",
    value: "alpha bravo seventeen huge caterpillars",
    selectionStart: 14, // "alpha bravo se|venteen ..."
    offsetWidth: 120,
    clientWidth: 120,
    offsetHeight: 100,
    getBoundingClientRect: () => ({ left: 100, top: 50, width: 120, height: 100, right: 220, bottom: 150 }),
  });

  // Initial mid-word measure uses display: inline, 0 Range reads, 0 mirror rect reads.
  sim.resetStats();
  const r0 = measurer.measure(field);
  assert.equal(marker.style.display, "inline", "start-aligned mid-paragraph uses inline marker");
  assert.equal(sim.stats().mirrorRectReads, 0, "inline marker does 0 mirror rect reads");
  assert.equal(sim.stats().rangeRectReads, 0, "inline marker does 0 Range reads for downstream");
  assert.equal(r0.x, 116, "2 letters into wrapped word sits at x=100+16");
  assert.equal(r0.width, 8, "glyph width comes from inline marker element");
  // Half-leading correction agrees within 0.5px with the block-marker path on fractional 19.5px lines.
  assert.ok(Math.abs(r0.y - (50 + 4 + 19.5)) <= 0.5, `inline y (${r0.y}) agrees with line box top within 0.5px`);

  // Typing inside the middle of the word edits ONLY prefixNode by 1 character;
  // marker, suffixNode, and glyphEl have 0 writes, and Range/mirror rect reads stay 0.
  preCalls.length = 0;
  markCalls.length = 0;
  sufCalls.length = 0;
  glyphCalls.length = 0;
  sim.resetStats();
  field.value = "alpha bravo sexventeen huge caterpillars";
  field.selectionStart = 15;
  const r1 = measurer.measure(field);
  assert.equal(r1.x, 124, "typed char advances caret inside wrapped word");
  assert.equal(sim.stats().mirrorRectReads, 0);
  assert.equal(sim.stats().rangeRectReads, 0);
  assert.deepEqual(preCalls, [{ off: 14, del: 0, ins: "x" }], "prefix edited by 1 char");
  assert.equal(markCalls.length, 0, "marker char unchanged mid-word");
  assert.equal(sufCalls.length, 0, "rest-of-word suffix unchanged mid-word");
  assert.equal(glyphCalls.length, 0, "glyphEl untouched in inline mode");

  // Common-suffix trimming (R3-F4) on centered Range path: typing at index 10 of a 5,000-char paragraph
  // replaces 0 deleted chars and 1 inserted char (not 4,990).
  align = "center";
  lineHeightCss = "20px";
  measurer.invalidate();
  const big = "word ".repeat(1000);
  field.value = big;
  field.selectionStart = 10;
  measurer.measure(field);
  preCalls.length = 0;
  sim.resetStats();
  field.value = big.slice(0, 10) + "z" + big.slice(10);
  field.selectionStart = 11;
  measurer.measure(field);
  assert.deepEqual(preCalls, [{ off: 10, del: 0, ins: "z" }], "R3-F4: common-suffix trimming replaces only 1 char");
  // R3-F6: pure-ASCII centered paragraph takes 1 Range read for downstream and 0 neighbour reads.
  assert.equal(sim.stats().rangeRectReads, 1, "R3-F6: non-RTL paragraph takes 0 neighbour Range reads");

  measurer.dispose();
});

test("R3-F6: mixed LTR+RTL paragraph resolves bidi boundary after last Hebrew letter without a bidi table", () => {
  const { doc, body } = createFakeDoc();
  addTextNodeSupport(doc);
  const win = {
    getComputedStyle: () => ({
      ...fakeComputed(),
      boxSizing: "border-box",
      width: "240px",
      borderLeftWidth: "0px",
      borderRightWidth: "0px",
      paddingLeft: "0px",
      paddingRight: "0px",
      paddingTop: "0px",
      lineHeight: "20px",
      textAlign: "left",
      direction: "ltr",
    }),
    addEventListener() {},
    removeEventListener() {},
  };
  const measurer = createCaretMeasurer({ doc, win });
  const mirror = body.children[0];
  attachBrowserMirrorLayout(doc, mirror, { charWidth: 8, glyphHeight: 15 });

  // "Hello שלום world": "Hello " = 100..148; visual RTL word ם(148..156) ו(156..164) ל(164..172) ש(172..180); " world" = 180..228.
  const field = fakeTextEl(doc, {
    tagName: "TEXTAREA",
    value: "Hello \u05E9\u05DC\u05D5\u05DD world",
    selectionStart: 9, // before 'ם' (between 'ו' and 'ם') -> x = 156
    offsetWidth: 240,
    clientWidth: 240,
    offsetHeight: 60,
    getBoundingClientRect: () => ({ left: 100, top: 50, width: 240, height: 60, right: 340, bottom: 110 }),
  });

  const expected = [
    [6, 180], // before 'ש'
    [7, 172], // before 'ל'
    [8, 164], // before 'ו'
    [9, 156], // before 'ם' (R3-F6 regression: was 148)
    [10, 180], // before ' '
  ];
  for (const [idx, wantX] of expected) {
    field.selectionStart = idx;
    assert.equal(measurer.measure(field).x, wantX, `mixed bidi index ${idx} lands at x=${wantX}`);
  }
  measurer.dispose();
});

test("R3-F3: empty Range rect list and detached mirror return null instead of painting at (0, 0)", () => {
  const { doc, body } = createFakeDoc();
  addTextNodeSupport(doc);
  const win = {
    getComputedStyle: () => ({
      ...fakeComputed(),
      boxSizing: "border-box",
      width: "200px",
      borderLeftWidth: "0px",
      borderRightWidth: "0px",
      paddingLeft: "0px",
      paddingRight: "0px",
      paddingTop: "0px",
      lineHeight: "20px",
      textAlign: "center",
    }),
    addEventListener() {},
    removeEventListener() {},
  };
  const measurer = createCaretMeasurer({ doc, win });
  const mirror = body.children[0];
  const sim = attachBrowserMirrorLayout(doc, mirror, { charWidth: 8, glyphHeight: 15 });

  const field = fakeTextEl(doc, {
    tagName: "TEXTAREA",
    value: "centered text here",
    selectionStart: 5,
    offsetWidth: 200,
    clientWidth: 200,
    offsetHeight: 60,
    getBoundingClientRect: () => ({ left: 100, top: 50, width: 200, height: 60, right: 300, bottom: 110 }),
  });
  assert.ok(measurer.measure(field), "normal centered measure succeeds");

  // Range returns empty rect list -> measure returns null (never 0, 0).
  sim.setForceEmptyRange(true);
  assert.equal(measurer.measure(field), null, "empty Range rect list returns null");
  sim.setForceEmptyRange(false);

  // Detached mirror -> measure returns null.
  mirror.isConnected = false;
  assert.equal(measurer.measure(field), null, "detached mirror returns null");

  measurer.dispose();
});

test("R3-F7: endOfLineMarker uses lineBlock.offsetTop on zwsp-only second paragraph and rPrev skips multiple zero-rect chars", () => {
  const { doc, body } = createFakeDoc();
  addTextNodeSupport(doc);
  let align = "left";
  const win = {
    getComputedStyle: () => ({
      ...fakeComputed(),
      boxSizing: "border-box",
      width: "120px",
      borderLeftWidth: "0px",
      borderRightWidth: "0px",
      paddingLeft: "0px",
      paddingRight: "0px",
      paddingTop: "0px",
      lineHeight: "20px",
      textAlign: align,
    }),
    addEventListener() {},
    removeEventListener() {},
  };
  const measurer = createCaretMeasurer({ doc, win });
  const mirror = body.children[0];
  attachBrowserMirrorLayout(doc, mirror, { charWidth: 8, glyphHeight: 15 });

  // Second paragraph containing only \u200b: caret at index 7 must stay on Row 1 (y=70, x=100), not pull up to Row 0!
  const field = fakeTextEl(doc, {
    tagName: "TEXTAREA",
    value: "first\n\u200b",
    selectionStart: 7,
    offsetWidth: 120,
    clientWidth: 120,
    offsetHeight: 60,
    getBoundingClientRect: () => ({ left: 100, top: 50, width: 120, height: 60, right: 220, bottom: 110 }),
  });
  const zwsp = measurer.measure(field);
  assert.equal(zwsp.x, 100, "zwsp-only paragraph 2 keeps x at padLeft");
  assert.ok(Math.abs(zwsp.y - 70) <= 0.5, `zwsp-only paragraph 2 stays on Row 1 instead of jumping to Row 0 (got ${zwsp.y})`);

  // Multiple consecutive zero-rect format chars (\u200b\u200b\u200b) preceding a soft wrap:
  // upstream resolution walks back past all 3 zero-rect chars to the visible character before them.
  align = "center";
  measurer.invalidate();
  field.value = "alpha bravo\u200b\u200b\u200b seventeen";
  const idx = field.value.indexOf("seventeen");
  field.selectionStart = idx;
  const up = measurer.measure(field, { affinity: { mode: "upstream" } });
  assert.equal(up.y, 50, "upstream walks past multiple zero-rect chars onto Row 0");
  assert.equal(up.wrapAffinity, "upstream");

  measurer.dispose();
});

test("R5-1: measure() reads every field property before writing the mirror on every path", () => {
  const { doc, body } = createFakeDoc();
  addTextNodeSupport(doc);
  const log = [];
  let align = "left";

  const origCreateTextNode = doc.createTextNode;
  doc.createTextNode = (initial = "") => {
    const node = origCreateTextNode(initial);
    const origReplace = node.replaceData.bind(node);
    node.replaceData = (offset, count, val) => {
      log.push({ phase: "mirror-write", op: "replaceData" });
      return origReplace(offset, count, val);
    };
    return node;
  };

  const win = {
    devicePixelRatio: 2,
    getComputedStyle(el) {
      log.push({ phase: "field-read", op: "getComputedStyle" });
      return {
        ...fakeComputed(),
        boxSizing: "border-box",
        width: `${el._offsetW || 120}px`,
        borderLeftWidth: "0px",
        borderRightWidth: "0px",
        paddingLeft: "0px",
        paddingRight: "0px",
        paddingTop: "0px",
        lineHeight: "20px",
        textAlign: align,
      };
    },
    addEventListener() {},
    removeEventListener() {},
  };

  const measurer = createCaretMeasurer({ doc, win });
  const mirror = body.children[0];
  attachBrowserMirrorLayout(doc, mirror, { charWidth: 8, glyphHeight: 14 });

  // Instrument mirror/lineBlock/marker style writes and mirror-side reads.
  const lineBlock = mirror.children[1];
  const [, marker, , glyphEl] = lineBlock.children;
  const wrapStyle = (node, label) => {
    const raw = node.style;
    node.style = new Proxy(raw, {
      set(target, prop, value) {
        log.push({ phase: "mirror-write", op: `${label}.style.${String(prop)}` });
        target[prop] = value;
        return true;
      },
    });
  };
  wrapStyle(mirror, "mirror");
  wrapStyle(lineBlock, "lineBlock");
  wrapStyle(marker, "marker");

  const origMirrorRect = mirror.getBoundingClientRect.bind(mirror);
  mirror.getBoundingClientRect = () => {
    log.push({ phase: "mirror-read", op: "mirror.getBoundingClientRect" });
    return origMirrorRect();
  };
  const origCreateRange = doc.createRange.bind(doc);
  doc.createRange = () => {
    const r = origCreateRange();
    const origRects = r.getClientRects.bind(r);
    r.getClientRects = () => {
      log.push({ phase: "mirror-read", op: "range.getClientRects" });
      return origRects();
    };
    return r;
  };
  const wrapReadProp = (obj, prop, label) => {
    const desc = Object.getOwnPropertyDescriptor(obj, prop);
    if (desc?.get) {
      Object.defineProperty(obj, prop, {
        configurable: true,
        get() {
          log.push({ phase: "mirror-read", op: `${label}.${prop}` });
          return desc.get.call(this);
        },
      });
    } else {
      let val = obj[prop];
      Object.defineProperty(obj, prop, {
        configurable: true,
        get() {
          log.push({ phase: "mirror-read", op: `${label}.${prop}` });
          return val;
        },
        set(next) { val = next; },
      });
    }
  };
  for (const prop of ["offsetLeft", "offsetTop", "offsetWidth", "offsetHeight"]) {
    wrapReadProp(marker, prop, "marker");
  }
  wrapReadProp(glyphEl, "offsetWidth", "glyphEl");
  for (const prop of ["offsetTop", "offsetLeft", "clientWidth"]) {
    wrapReadProp(lineBlock, prop, "lineBlock");
  }

  const makeTrackedField = ({ tagName = "TEXTAREA", value = "", selectionStart = 0, offsetW = 120, offsetH = 60, clientW = 120 } = {}) => {
    const state = { tagName, value, selectionStart, offsetW, offsetH, clientW, scrollLeft: 0, scrollTop: 0 };
    const field = {
      ownerDocument: doc,
      isConnected: true,
      _offsetW: offsetW,
      style: {
        getPropertyValue(name) {
          log.push({ phase: "field-read", op: `el.style.${name}` });
          return "";
        },
      },
      get tagName() { log.push({ phase: "field-read", op: "el.tagName" }); return state.tagName; },
      get value() { log.push({ phase: "field-read", op: "el.value" }); return state.value; },
      set value(v) { state.value = v; },
      get selectionStart() { log.push({ phase: "field-read", op: "el.selectionStart" }); return state.selectionStart; },
      set selectionStart(v) { state.selectionStart = v; },
      get offsetWidth() { log.push({ phase: "field-read", op: "el.offsetWidth" }); return state.offsetW; },
      set offsetWidth(v) { state.offsetW = v; field._offsetW = v; },
      get offsetHeight() { log.push({ phase: "field-read", op: "el.offsetHeight" }); return state.offsetH; },
      get clientWidth() { log.push({ phase: "field-read", op: "el.clientWidth" }); return state.clientW; },
      set clientWidth(v) { state.clientW = v; },
      get scrollLeft() { log.push({ phase: "field-read", op: "el.scrollLeft" }); return state.scrollLeft; },
      get scrollTop() { log.push({ phase: "field-read", op: "el.scrollTop" }); return state.scrollTop; },
      getBoundingClientRect() {
        log.push({ phase: "field-read", op: "el.getBoundingClientRect" });
        return { left: 100, top: 50, width: state.offsetW, height: state.offsetH, right: 100 + state.offsetW, bottom: 50 + state.offsetH };
      },
      closest() {
        log.push({ phase: "field-read", op: "el.closest" });
        return null;
      },
    };
    return field;
  };

  const assertStrictOrder = (pathName) => {
    const firstWrite = log.findIndex((e) => e.phase === "mirror-write");
    const lastFieldRead = log.reduce((acc, e, i) => (e.phase === "field-read" ? i : acc), -1);
    const lastWrite = log.reduce((acc, e, i) => (e.phase === "mirror-write" ? i : acc), -1);
    const firstMirrorRead = log.findIndex((e) => e.phase === "mirror-read");
    assert.ok(lastFieldRead >= 0, `${pathName}: recorded field reads`);
    assert.ok(firstWrite >= 0, `${pathName}: recorded mirror writes`);
    assert.ok(firstMirrorRead >= 0, `${pathName}: recorded mirror reads`);
    assert.ok(
      lastFieldRead < firstWrite,
      `${pathName}: every field read must precede first mirror write (lastFieldRead=${lastFieldRead}, firstWrite=${firstWrite}, ops=${log.map((e) => `${e.phase}:${e.op}`).join(", ")})`,
    );
    assert.ok(
      lastWrite < firstMirrorRead,
      `${pathName}: every mirror write must precede first mirror read (lastWrite=${lastWrite}, firstMirrorRead=${firstMirrorRead})`,
    );
  };

  // Path 1: First measure after a style copy (fresh textarea).
  const ta = makeTrackedField({ value: "alpha bravo seventeen", selectionStart: 21 });
  log.length = 0;
  assert.ok(measurer.measure(ta, { verified: true }));
  assertStrictOrder("first-measure-style-copy");

  // Path 2: End-of-paragraph / block marker (cached style, typing at end).
  ta.value = "alpha bravo seventeens";
  ta.selectionStart = 22;
  log.length = 0;
  assert.ok(measurer.measure(ta, { verified: true }));
  assertStrictOrder("end-of-paragraph-marker");

  // Path 3: Inline marker (cached style, mid-paragraph start-aligned).
  ta.value = "alpha bravo xseventeens";
  ta.selectionStart = 13;
  log.length = 0;
  assert.ok(measurer.measure(ta, { verified: true }));
  assertStrictOrder("inline-marker");

  // Path 3b: Width/scrollbar change triggering style re-copy mid-session.
  ta.offsetWidth = 140;
  ta.clientWidth = 140;
  ta.value = "alpha bravo xyseventeens";
  ta.selectionStart = 14;
  log.length = 0;
  assert.ok(measurer.measure(ta, { verified: true }));
  assertStrictOrder("width-change-style-recopy");

  // Path 4: Range path (centered text, warm style cache).
  align = "center";
  measurer.invalidate();
  measurer.measure(ta, { verified: true }); // warm style copy for center
  ta.value = "alpha bravo xyzseventeens";
  ta.selectionStart = 15;
  log.length = 0;
  assert.ok(measurer.measure(ta, { verified: true }));
  assertStrictOrder("range-centered");

  // Path 5: Single-line <input> (fresh style copy + warm typing).
  align = "left";
  const input = makeTrackedField({ tagName: "INPUT", value: "search term", selectionStart: 11, offsetW: 200, offsetH: 30, clientW: 200 });
  log.length = 0;
  assert.ok(measurer.measure(input, { verified: true }));
  assertStrictOrder("single-line-input-first");
  input.value = "search terms";
  input.selectionStart = 12;
  log.length = 0;
  assert.ok(measurer.measure(input, { verified: true }));
  assertStrictOrder("single-line-input-cached");

  measurer.dispose();
});

test("R5-3 & R5-5: emoji/combining clusters stay whole in marker & nextCaretGlyph, upstream Box draws no letter, and y stays steady across paths", () => {
  // 1. nextCaretGlyph returns full clusters (never half a surrogate pair).
  assert.equal(nextCaretGlyph("😀x", 0).glyph, "😀", "astral emoji stays whole");
  assert.equal(nextCaretGlyph("👍🏽word", 0).glyph, "👍🏽", "skin-tone emoji stays whole");
  assert.equal(nextCaretGlyph("👨‍💻word", 0).glyph, "👨‍💻", "ZWJ emoji stays whole");
  assert.equal(nextCaretGlyph("👨‍👩‍👧‍👦!", 0).glyph, "👨‍👩‍👧‍👦", "multi-ZWJ family stays whole");
  assert.equal(nextCaretGlyph("🇺🇸🇬🇧", 0).glyph, "🇺🇸", "flag pair stays whole without merging next flag");
  assert.equal(nextCaretGlyph("🇺🇸🇬🇧", 4).glyph, "🇬🇧", "second flag stays whole");
  assert.equal(nextCaretGlyph("❤️word", 0).glyph, "❤️", "variation-selector emoji stays whole");
  assert.equal(nextCaretGlyph("1️⃣x", 0).glyph, "1️⃣", "keycap sequence stays whole");
  assert.equal(nextCaretGlyph("e\u0301x", 0).glyph, "e\u0301", "combining mark stays with base");

  // 2. Inline marker receives the whole cluster so prefix + marker + suffix never splits a cluster.
  const { doc, body } = createFakeDoc();
  addTextNodeSupport(doc);
  let computedLineHeight = "20px";
  const win = {
    devicePixelRatio: 2,
    getComputedStyle: () => ({
      ...fakeComputed(),
      boxSizing: "border-box",
      width: "120px",
      borderLeftWidth: "0px",
      borderRightWidth: "0px",
      paddingLeft: "0px",
      paddingRight: "0px",
      paddingTop: "0px",
      fontSize: "16px",
      lineHeight: computedLineHeight,
      textAlign: "left",
    }),
    addEventListener() {},
    removeEventListener() {},
  };
  const measurer = createCaretMeasurer({ doc, win });
  const mirror = body.children[0];
  const lineBlock = mirror.children[1];
  const [, marker, suffixNode] = lineBlock.children;

  // Check marker & suffix contents for every cluster type mid-paragraph.
  const field = fakeTextEl(doc, {
    tagName: "TEXTAREA",
    value: "",
    selectionStart: 0,
    offsetWidth: 120,
    clientWidth: 120,
    offsetHeight: 80,
    getBoundingClientRect: () => ({ left: 100, top: 50, width: 120, height: 80, right: 220, bottom: 130 }),
  });
  for (const [label, cluster] of [
    ["skin-tone", "👍🏽"],
    ["zwj", "👨‍💻"],
    ["flag", "🇺🇸"],
    ["vs16", "❤️"],
    ["combining", "e\u0301"],
  ]) {
    field.value = `alpha ${cluster}word`;
    field.selectionStart = 6;
    const r = measurer.measure(field, { verified: true });
    assert.equal(marker.children[0].data, cluster, `${label}: marker holds whole cluster`);
    assert.equal(suffixNode.children[0].data, "word", `${label}: suffix holds only rest of word`);
    assert.equal(r.glyph, cluster, `${label}: rect.glyph is whole cluster`);
  }

  // 3. R5-5a: solid Box at upstream soft-wrap end draws NO letter (rect.glyph === "").
  attachBrowserMirrorLayout(doc, mirror, { charWidth: 8, glyphHeight: 14 });
  field.value = "alpha bravo seventeen";
  const wrapIdx = field.value.indexOf("seventeen");
  field.selectionStart = wrapIdx;
  const downRect = measurer.measure(field, { verified: true });
  assert.equal(downRect.wrapAffinity, "downstream");
  assert.equal(downRect.glyph, "s", "downstream start of Row 1 keeps letter 's'");
  const upRect = measurer.measure(field, { verified: true, affinity: { mode: "upstream" } });
  assert.equal(upRect.wrapAffinity, "upstream");
  assert.equal(upRect.glyph, "", "upstream end of Row 0 draws no letter in Box");

  // 4. R5-5b: line-height: normal (font height 21px vs 1.2em = 19.2px) and tall fallback glyph
  //    produce identical y between index 0, mid-paragraph, and end of paragraph (0px step).
  computedLineHeight = "normal";
  measurer.invalidate();
  let fakeGlyphTop = 0;
  let fakeGlyphH = 21;
  Object.defineProperty(marker, "offsetTop", { configurable: true, get: () => fakeGlyphTop });
  Object.defineProperty(marker, "offsetHeight", { configurable: true, get: () => fakeGlyphH });
  field.value = "alpha bravo";
  field.selectionStart = 0;
  const yAt0 = measurer.measure(field, { verified: true }).y;
  field.selectionStart = 1;
  const yAt1 = measurer.measure(field, { verified: true }).y;
  field.selectionStart = field.value.length;
  const yAtEnd = measurer.measure(field, { verified: true }).y;
  assert.equal(yAt0, yAt1, "line-height: normal: index 0 and index 1 have identical y");
  assert.equal(yAt1, yAtEnd, "line-height: normal: mid-paragraph and end of paragraph have identical y");

  // Tall fallback glyph shifts baseline down by 5px on that line: mid-line and EOF agree to 0px.
  computedLineHeight = "20px";
  measurer.invalidate();
  fakeGlyphTop = 5;
  fakeGlyphH = 15;
  field.selectionStart = field.value.length - 1;
  const yBeforeEnd = measurer.measure(field, { verified: true }).y;
  field.selectionStart = field.value.length;
  const yAtTallEnd = measurer.measure(field, { verified: true }).y;
  assert.equal(yBeforeEnd, yAtTallEnd, "tall fallback line: mid-paragraph and end of paragraph agree to 0px");

  measurer.dispose();
});

test("R6-3: one Intl.Segmenter handles Hangul, Devanagari, and emoji on a short slice with zero calls on ASCII and fallback scan when missing", () => {
  const RealSegmenter = Intl.Segmenter;
  let ctorCalls = 0;
  const segmentedInputs = [];
  class SpySegmenter {
    constructor(locale, opts) {
      ctorCalls += 1;
      assert.equal(locale, undefined);
      assert.deepEqual(opts, { granularity: "grapheme" });
      this._inner = new RealSegmenter(locale, opts);
    }
    segment(str) {
      segmentedInputs.push(str);
      return this._inner.segment(str);
    }
  }

  const makeEnv = (intlObj) => {
    const { doc, body } = createFakeDoc();
    addTextNodeSupport(doc);
    const win = {
      devicePixelRatio: 1,
      Intl: intlObj,
      getComputedStyle: () => ({
        ...fakeComputed(),
        boxSizing: "border-box",
        width: "200px",
        borderLeftWidth: "0px",
        borderRightWidth: "0px",
        paddingLeft: "0px",
        paddingRight: "0px",
        paddingTop: "0px",
        fontSize: "16px",
        lineHeight: "20px",
        textAlign: "left",
        direction: "ltr",
      }),
      addEventListener() {},
      removeEventListener() {},
    };
    return { doc, win, body };
  };

  const { doc, win, body } = makeEnv({ Segmenter: SpySegmenter });
  const measurer = createCaretMeasurer({ doc, win });
  assert.equal(ctorCalls, 1, "creates exactly one Intl.Segmenter when the measurer is created");

  const mirror = body.children[0];
  const lineBlock = mirror.children[1];
  const [, marker, suffixNode] = lineBlock.children;

  const field = fakeTextEl(doc, {
    tagName: "TEXTAREA",
    value: "",
    selectionStart: 0,
    box: { left: 100, top: 50, width: 200, height: 80 },
  });

  // 1. Pure ASCII takes the fast path with zero segmenter calls and zero extra constructions.
  field.value = "a".repeat(2000) + " hello world " + "b".repeat(2000);
  for (const idx of [0, 50, 2005, field.value.length - 1, field.value.length]) {
    field.selectionStart = idx;
    const r = measurer.measure(field, { verified: true });
    assert.ok(r);
  }
  assert.equal(segmentedInputs.length, 0, "ASCII fast path makes 0 segmenter.segment() calls");
  assert.equal(ctorCalls, 1, "no per-key segmenter construction");

  // 2. Hangul NFD (L+V+T and LV+T), Devanagari conjunct + vowel sign, and Round 5 emoji cases
  //    all pass through the single segmenter on a short slice (never the whole paragraph).
  const longPad = "x".repeat(500);
  const cases = [
    { label: "Hangul NFD L+V+T", cluster: "\u1112\u1161\u11AB", tail: "\u1100\u1173\u11AF" },
    { label: "Hangul LV+T", cluster: "\uD558\u11AB", tail: "글" },
    { label: "Devanagari ksha", cluster: "\u0915\u094D\u0937", tail: "a" },
    { label: "Devanagari vowel sign", cluster: "\u0915\u093E", tail: "m" },
    { label: "skin-tone emoji", cluster: "\uD83D\uDC4D\uD83C\uDFFD", tail: "!" },
    { label: "ZWJ family", cluster: "\uD83D\uDC68\u200D\uD83D\uDC69\u200D\uD83D\uDC67\u200D\uD83D\uDC66", tail: "z" },
    { label: "flag", cluster: "\uD83C\uDDFA\uD83C\uDDF8", tail: "a" },
    { label: "variation selector", cluster: "\u2764\uFE0F", tail: "!" },
    { label: "keycap", cluster: "1\uFE0F\u20E3", tail: "x" },
    { label: "combining marks", cluster: "e" + "\u0301".repeat(5), tail: "y" },
  ];
  for (const c of cases) {
    segmentedInputs.length = 0;
    const full = `${longPad} ${c.cluster}${c.tail} ${longPad}`;
    const pos = longPad.length + 1;
    field.value = full;
    field.selectionStart = pos;
    const r = measurer.measure(field, { verified: true });
    assert.equal(r.glyph, c.cluster, `${c.label}: Box glyph is whole cluster`);
    assert.equal(marker.children[0].data, c.cluster, `${c.label}: marker holds whole cluster`);
    assert.equal(suffixNode.children[0].data, c.tail, `${c.label}: suffixNode starts after cluster`);
    assert.equal(segmentedInputs.length, 1, `${c.label}: calls segmenter once (not duplicated)`);
    assert.ok(segmentedInputs[0].length <= 65, `${c.label}: slice length (${segmentedInputs[0].length}) <= 65, never whole ${full.length}-char paragraph`);
    assert.equal(nextCaretGlyph(c.cluster + c.tail, 0).glyph, c.cluster, `${c.label}: standalone nextCaretGlyph matches`);
  }
  assert.equal(ctorCalls, 1, "still only the single segmenter created at init");
  measurer.dispose();

  // 3. Fallback when Intl.Segmenter is missing keeps Round 5 emoji/combining scan working.
  const fbDom = makeEnv({});
  const fbMeasurer = createCaretMeasurer({ doc: fbDom.doc, win: fbDom.win });
  const fbField = fakeTextEl(fbDom.doc, {
    tagName: "TEXTAREA",
    value: "hi \uD83D\uDC4D\uD83C\uDFFD\uD83D\uDC68\u200D\uD83D\uDC69\u200D\uD83D\uDC67!",
    selectionStart: 3,
    box: { left: 100, top: 50, width: 200, height: 80 },
  });
  const fbRect = fbMeasurer.measure(fbField, { verified: true });
  assert.equal(fbRect.glyph, "\uD83D\uDC4D\uD83C\uDFFD", "fallback scan still keeps skin-tone emoji whole when Intl.Segmenter is missing");
  fbField.selectionStart = 7;
  const fbZwj = fbMeasurer.measure(fbField, { verified: true });
  assert.equal(fbZwj.glyph, "\uD83D\uDC68\u200D\uD83D\uDC69\u200D\uD83D\uDC67", "fallback scan still keeps ZWJ sequence whole");
  fbMeasurer.dispose();
});
