import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { createCaretMeasurer, isTextTarget } from "../src/caret-measure.js";
import {
  CAMERA_EVENT,
  DIAG_REASONS,
  coveredByPanel,
  createOutcomeRecorder,
  describeField,
  hasStylesheetHiddenCaret,
  installCanvasCaret,
  installCaretFollower,
  installLiteCaret,
  installNativeCaret,
  isCaretHost,
} from "../src/caret-lite.js";
import {
  CursorEngine,
  caretCoords,
  getCaretClipRect,
  isTextCaretHost,
} from "../src/cursor-engine.js";
import { DEFAULTS } from "../src/cursor-smith.js";

function makeClassList(initial = []) {
  const names = new Set(initial);
  return {
    contains: (name) => names.has(name),
    add(...values) {
      for (const name of values) if (name) names.add(name);
    },
    remove(...values) {
      for (const name of values) names.delete(name);
    },
    toggle(name, force) {
      const on = force === undefined ? !names.has(name) : !!force;
      if (on) names.add(name);
      else names.delete(name);
      return on;
    },
  };
}

function makeStyle(initial = {}, { onWrite } = {}) {
  const props = new Map(Object.entries(initial).map(([name, value]) => [name, { value, priority: "" }]));
  return {
    setProperty(name, value, priority = "") {
      onWrite?.("setProperty", name, value, priority);
      props.set(name, { value, priority });
    },
    removeProperty(name) {
      onWrite?.("removeProperty", name);
      props.delete(name);
    },
    getPropertyValue(name) {
      return props.get(name)?.value ?? "";
    },
    getPropertyPriority(name) {
      return props.get(name)?.priority ?? "";
    },
  };
}

function containsNode(ancestor, descendant) {
  for (let cur = descendant; cur; cur = cur.parentElement || cur.parentNode) {
    if (cur === ancestor) return true;
  }
  return false;
}

function makePopoverCapable(el, { mode = "ok", log = [], topLayerStack = null, queueToggle = null } = {}) {
  el.attributes = el.attributes || {};
  el.popoverOpen = false;
  el.showPopoverCalls = 0;
  el.hidePopoverCalls = 0;
  let pendingToggleOldState = null;

  const queuePopoverToggle = (oldState) => {
    if (!queueToggle) return;
    if (pendingToggleOldState !== null) return;
    pendingToggleOldState = oldState;
    queueToggle(() => {
      const prev = pendingToggleOldState;
      pendingToggleOldState = null;
      const cur = el.popoverOpen ? "open" : "closed";
      return { target: el, oldState: prev, newState: cur, bubbles: false };
    });
  };

  el.setAttribute = (name, value) => {
    log.push(["setAttribute", name, value]);
    el.attributes[name] = value;
  };
  el.getAttribute = (name) => (name in el.attributes ? el.attributes[name] : null);
  el.hasAttribute = (name) => name in el.attributes;
  el.removeAttribute = (name) => {
    log.push(["removeAttribute", name]);
    delete el.attributes[name];
  };
  if (mode === "missing") {
    delete el.showPopover;
    delete el.hidePopover;
    return;
  }
  el.showPopover = () => {
    el.showPopoverCalls += 1;
    log.push(["showPopover"]);
    if (mode === "throw") throw new Error("NotSupportedError");
    if (el.attributes.popover !== "manual") throw new Error("missing popover attribute");
    if (el.popoverOpen) throw new Error("InvalidStateError: already open");
    el.popoverOpen = true;
    topLayerStack?.push(el);
    queuePopoverToggle("closed");
  };
  el.hidePopover = () => {
    el.hidePopoverCalls += 1;
    log.push(["hidePopover"]);
    if (!el.popoverOpen) throw new Error("InvalidStateError: not open");
    el.popoverOpen = false;
    if (topLayerStack) {
      const idx = topLayerStack.indexOf(el);
      if (idx >= 0) topLayerStack.splice(idx, 1);
    }
    queuePopoverToggle("open");
  };
}

function createFakeEnv({ innerWidth = 1200, innerHeight = 700, popoverMode = "ok", log = [] } = {}) {
  const docListeners = [];
  const winListeners = [];
  const vvListeners = [];
  const observers = [];
  const resizeObservers = [];
  const topLayerStack = [];
  const tasks = [];

  const isCapture = (opts) => opts === true || (!!opts && typeof opts === "object" && !!opts.capture);
  const fire = (bag, type, event = {}) => {
    for (const entry of [...bag]) {
      if (entry.type !== type) continue;
      if (event?.bubbles === false && !isCapture(entry.opts)) continue;
      entry.fn({ type, ...event });
    }
  };

  const queueToggle = (buildEvent) => {
    tasks.push(() => {
      fire(docListeners, "toggle", buildEvent());
    });
  };

  const flushTasks = () => {
    let ran = 0;
    while (tasks.length && ran < 50) {
      const task = tasks.shift();
      task();
      ran += 1;
    }
    return ran;
  };

  const documentElement = {
    nodeType: 1,
    tagName: "HTML",
    classList: makeClassList(),
    isConnected: true,
    matches: () => false,
    contains(target) { return containsNode(this, target); },
  };
  const body = {
    nodeType: 1,
    tagName: "BODY",
    children: [],
    classList: makeClassList(),
    parentElement: documentElement,
    parentNode: documentElement,
    isConnected: true,
    append(...nodes) {
      for (const node of nodes) {
        this.children.push(node);
        node.parentNode = this;
        node.parentElement = this;
        node.isConnected = true;
      }
    },
    appendChild(node) {
      this.append(node);
      return node;
    },
    matches: () => false,
    contains(target) { return containsNode(this, target); },
  };

  function createElement(tag) {
    const classList = makeClassList();
    const el = {
      nodeType: 1,
      tagName: String(tag).toUpperCase(),
      style: {},
      children: [],
      parentNode: null,
      parentElement: null,
      isConnected: false,
      textContent: "",
      classList,
      _className: "",
      attributes: {},
      get ownerDocument() { return doc; },
      contains(target) { return containsNode(this, target); },
      setAttribute(name, value) { this.attributes[name] = value; },
      getAttribute(name) { return name in this.attributes ? this.attributes[name] : null; },
      hasAttribute(name) { return name in this.attributes; },
      removeAttribute(name) { delete this.attributes[name]; },
      appendChild(child) {
        this.children.push(child);
        child.parentNode = this;
        child.parentElement = this;
        child.isConnected = true;
        return child;
      },
      append(...kids) {
        for (const child of kids) this.appendChild(child);
      },
      remove() {
        const parent = this.parentNode;
        if (parent?.children) {
          const i = parent.children.indexOf(this);
          if (i >= 0) parent.children.splice(i, 1);
        }
        this.parentNode = null;
        this.parentElement = null;
        this.isConnected = false;
      },
      getContext: String(tag).toLowerCase() === "canvas" ? () => ({
        setTransform() {},
        clearRect() {},
        save() {},
        restore() {},
        beginPath() {},
        moveTo() {},
        lineTo() {},
        closePath() {},
        quadraticCurveTo() {},
        roundRect() {},
        fill() {},
        stroke() {},
        fillRect() {},
        strokeRect() {},
        scale() {},
        translate() {},
        rotate() {},
        fillText() {},
        measureText: () => ({ width: 8, fontBoundingBoxAscent: 11, fontBoundingBoxDescent: 3 }),
        createLinearGradient: () => ({ addColorStop() {} }),
      }) : undefined,
    };
    Object.defineProperty(el, "className", {
      get() { return el._className || ""; },
      set(value) {
        el._className = String(value || "");
        for (const name of el._className.split(/\s+/)) if (name) classList.add(name);
      },
    });
    if (String(tag).toLowerCase() === "div") {
      makePopoverCapable(el, { mode: popoverMode, log, topLayerStack, queueToggle });
    }
    return el;
  }

  const addTo = (bag) => (type, fn, opts) => bag.push({ type, fn, opts });
  const removeFrom = (bag) => (type, fn) => {
    const idx = bag.findIndex((entry) => entry.type === type && entry.fn === fn);
    if (idx >= 0) bag.splice(idx, 1);
  };

  let topbar = null;
  let commandPalette = null;
  let modalPortal = null;
  const doc = {
    body,
    documentElement,
    activeElement: null,
    querySelectorCalls: 0,
    createElement,
    getElementById(id) {
      if (id === "rm-modal-portal") return modalPortal;
      return null;
    },
    querySelector(sel) {
      this.querySelectorCalls += 1;
      if (sel === ".rm-topbar") return topbar;
      if (sel === ".rm-command-palette") return commandPalette;
      if (sel === "#rm-modal-portal") return modalPortal;
      return null;
    },
    setTopbar(node) { topbar = node; },
    setCommandPalette(node) { commandPalette = node; },
    setModalPortal(node) { modalPortal = node; },
    addEventListener: addTo(docListeners),
    removeEventListener: removeFrom(docListeners),
    hasFocus: () => true,
  };

  const styles = new Map();
  const visualViewport = {
    addEventListener: addTo(vvListeners),
    removeEventListener: removeFrom(vvListeners),
  };

  const win = {
    innerWidth,
    innerHeight,
    devicePixelRatio: 1,
    navigator: { userAgent: "" },
    visualViewport,
    _flushTasks: flushTasks,
    getSelection: () => ({
      isCollapsed: true,
      anchorNode: body,
      anchorOffset: 0,
      focusNode: body,
      focusOffset: 0,
      toString: () => "",
    }),
    getComputedStyle: (el) => styles.get(el) || {
      position: "static",
      zIndex: "auto",
      overflowX: "visible",
      overflowY: "visible",
    },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    addEventListener: addTo(winListeners),
    removeEventListener: removeFrom(winListeners),
    MutationObserver: class {
      constructor(cb) {
        this.cb = cb;
        this.targets = [];
        this.disconnected = false;
        observers.push(this);
      }
      observe(target, opts) { this.targets.push({ target, opts }); }
      disconnect() { this.disconnected = true; }
    },
    ResizeObserver: class {
      constructor(cb) {
        this.cb = cb;
        this.targets = new Set();
        this.disconnected = false;
        resizeObservers.push(this);
      }
      observe(target) { this.targets.add(target); }
      unobserve(target) { this.targets.delete(target); }
      disconnect() { this.targets.clear(); this.disconnected = true; }
      fire(target, inlineSize, blockSize) {
        this.cb([{ target, borderBoxSize: [{ inlineSize, blockSize }] }]);
      }
    },
  };
  doc.defaultView = win;

  return {
    doc,
    win,
    body,
    documentElement,
    styles,
    topLayerStack,
    tasks,
    flushTasks,
    queueToggle,
    docListeners,
    winListeners,
    vvListeners,
    observers,
    resizeObservers,
    fireDoc: (type, ev) => fire(docListeners, type, ev),
    fireWin: (type, ev) => fire(winListeners, type, ev),
  };
}

function rafQueue(win) {
  const frames = [];
  win.requestAnimationFrame = (fn) => {
    frames.push(fn);
    return frames.length;
  };
  win.cancelAnimationFrame = () => {
    frames.length = 0;
  };
  return {
    frames,
    flush() {
      win._flushTasks?.();
      const batch = frames.splice(0);
      for (const fn of batch) fn();
      win._flushTasks?.();
      return batch.length;
    },
    drain(max = 20) {
      let runs = 0;
      win._flushTasks?.();
      while (frames.length && runs < max) {
        frames.splice(0).forEach((fn) => fn());
        win._flushTasks?.();
        runs += 1;
      }
      return runs;
    },
  };
}

function makeChainNode({ tagName = "DIV", className = "", parent = null, matches = () => false, box = null } = {}) {
  const classes = className.split(/\s+/).filter(Boolean);
  const node = {
    nodeType: 1,
    tagName,
    className,
    classList: makeClassList(classes),
    parentElement: parent,
    parentNode: parent,
    isConnected: true,
    matches,
    getBoundingClientRect: () => box || { left: 0, top: 0, right: 1200, bottom: 700, width: 1200, height: 700 },
    contains(target) {
      for (let cur = target; cur; cur = cur.parentElement || cur.parentNode) if (cur === node) return true;
      return false;
    },
    closest(sel) {
      const parts = sel.split(",").map((p) => p.trim());
      for (let cur = node; cur; cur = cur.parentElement || cur.parentNode) {
        for (const part of parts) {
          if (part.startsWith(".") && cur.classList?.contains(part.slice(1))) return cur;
        }
      }
      return null;
    },
  };
  return node;
}

function makeField({
  tagName = "INPUT",
  type = "text",
  className = "",
  id = "",
  parent = null,
  doc = null,
  box = { left: 50, top: 70, right: 450, bottom: 108, width: 400, height: 38 },
  styleInit = {},
  onStyleWrite = null,
  matches = () => false,
} = {}) {
  const classes = className.split(/\s+/).filter(Boolean);
  const field = {
    nodeType: 1,
    tagName,
    id,
    className,
    classList: makeClassList(classes),
    type: type ?? "text",
    value: "hello",
    selectionStart: 5,
    selectionEnd: 5,
    parentElement: parent,
    parentNode: parent,
    ownerDocument: doc,
    isConnected: true,
    style: makeStyle(styleInit, { onWrite: onStyleWrite }),
    getAttribute: (name) => (name === "type" ? type : null),
    matches,
    getBoundingClientRect: () => ({ ...box, right: box.right ?? box.left + box.width, bottom: box.bottom ?? box.top + box.height }),
    closest(sel) {
      const parts = sel.split(",").map((p) => p.trim());
      for (let cur = field; cur; cur = cur.parentElement || cur.parentNode) {
        for (const part of parts) {
          if (part.startsWith(".") && cur.classList?.contains(part.slice(1))) return cur;
        }
      }
      return null;
    },
  };
  return field;
}

function makeMeasurer(env, { onMeasure, color = "rgb(225, 232, 237)" } = {}) {
  let latestRect = null;
  const subs = new Set();
  return {
    measure(el) {
      onMeasure?.(el);
      const b = el.getBoundingClientRect();
      const rect = {
        x: b.left + 10,
        y: b.top + 8,
        width: 8,
        height: 19,
        visible: true,
        glyph: "",
        color,
        fontSize: "14px",
        fontFamily: "Inter",
        box: b,
        el,
        pos: el.selectionStart ?? 0,
      };
      latestRect = rect;
      for (const fn of subs) fn(rect);
      return rect;
    },
    latest() { return latestRect; },
    clear() {
      if (latestRect === null) return;
      latestRect = null;
      for (const fn of subs) fn(null);
    },
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    invalidate() {},
  };
}

function makeFakeEngine(env, measurer, { popoverMode = "ok", log = [], settings = DEFAULTS } = {}) {
  const engine = new CursorEngine({
    settings: { ...DEFAULTS, smoothEnabled: true, ...settings },
    doc: env.doc,
    measurer,
  });
  const wrap = env.doc.createElement("div");
  wrap.className = "cs-cursor-wrap";
  wrap.style.zIndex = "40";
  makePopoverCapable(wrap, { mode: popoverMode, log, topLayerStack: env.topLayerStack, queueToggle: env.queueToggle });
  env.body.appendChild(wrap);
  engine.canvasWrapper = wrap;
  engine.active = true;
  return engine;
}

// Starts a real CursorEngine with deterministic rAF control so tests can drive
// engine.frame() through its tick loop, including waking from the parked state.
function withStartedEngine(env, measurer, { settings = {} } = {}, fn) {
  const savedRaf = globalThis.requestAnimationFrame;
  const savedCancelRaf = globalThis.cancelAnimationFrame;
  const savedSetTimeout = globalThis.setTimeout;
  const savedClearTimeout = globalThis.clearTimeout;
  const engineFrames = [];
  let nextId = 1;
  globalThis.requestAnimationFrame = (cb) => {
    const id = nextId++;
    engineFrames.push({ id, cb });
    return id;
  };
  globalThis.cancelAnimationFrame = (id) => {
    const i = engineFrames.findIndex((item) => item.id === id);
    if (i >= 0) engineFrames.splice(i, 1);
  };
  globalThis.setTimeout = () => nextId++;
  globalThis.clearTimeout = () => {};

  const engine = new CursorEngine({
    settings: { ...DEFAULTS, smoothEnabled: true, blinkingEnabled: false, ...settings },
    doc: env.doc,
    measurer,
  });
  engine.start();

  const stepEngine = () => {
    engine._lastHotFrameT = 0;
    const batch = engineFrames.splice(0);
    for (const item of batch) item.cb();
    return batch.length;
  };

  const parkEngine = () => {
    engine._lastActivityT = performance.now() - 2000;
    for (let i = 0; i < 10 && !engine._parked; i += 1) {
      if (!stepEngine()) break;
    }
    assert.equal(engine._parked, true, "engine reached parked state");
  };

  try {
    return fn({ engine, engineFrames, stepEngine, parkEngine });
  } finally {
    engine.stop();
    globalThis.requestAnimationFrame = savedRaf;
    globalThis.cancelAnimationFrame = savedCancelRaf;
    globalThis.setTimeout = savedSetTimeout;
    globalThis.clearTimeout = savedClearTimeout;
  }
}

// --- B1 (Lite): top-layer promotion, call order, fallback, demotion ---

test("B1 lite: modal dialog promotes overlay via Popover API before hiding browser caret", () => {
  const log = [];
  const env = createFakeEnv({ log });
  const measurer = makeMeasurer(env);
  const lite = installLiteCaret({
    doc: env.doc,
    win: env.win,
    measurer,
    getSettings: () => ({ ...DEFAULTS, hideNativeCaret: true }),
  });

  const dialog = makeChainNode({
    tagName: "DIALOG",
    className: "strata-root",
    parent: env.body,
    matches: (sel) => sel === "dialog:modal",
  });
  const input = makeField({
    parent: dialog,
    doc: env.doc,
    styleInit: { "caret-color": "red" },
    onStyleWrite: (op, name, val) => log.push([op, name, val]),
  });
  env.doc.activeElement = input;
  env.fireDoc("focusin", { target: input });

  assert.equal(lite.overlay.attributes.popover, "manual");
  assert.equal(lite.overlay.showPopoverCalls, 1);
  assert.equal(lite.overlay.popoverOpen, true);
  assert.notEqual(lite.overlay.style.display, "none");
  assert.equal(input.style.getPropertyValue("caret-color"), "transparent");

  const showIdx = log.findIndex((entry) => entry[0] === "showPopover");
  const hideCaretIdx = log.findIndex((entry) => entry[0] === "setProperty" && entry[1] === "caret-color" && entry[2] === "transparent");
  assert.ok(showIdx >= 0 && hideCaretIdx > showIdx, `showPopover (${showIdx}) must run before hiding browser caret (${hideCaretIdx})`);

  // Plain typing inside the modal does not re-call showPopover, matches, or getComputedStyle per key.
  let matchesCalls = 0;
  let computedStyleCalls = 0;
  const origMatches = dialog.matches;
  dialog.matches = (sel) => {
    matchesCalls += 1;
    return origMatches(sel);
  };
  const origComputed = env.win.getComputedStyle;
  env.win.getComputedStyle = (el) => {
    computedStyleCalls += 1;
    return origComputed(el);
  };
  for (let i = 0; i < 3; i += 1) {
    input.value += "x";
    input.selectionStart = input.value.length;
    input.selectionEnd = input.value.length;
    env.fireDoc("input", { target: input });
    env.fireDoc("keyup", { key: "x", target: input });
    env.fireDoc("selectionchange", { target: input });
  }
  assert.equal(lite.overlay.showPopoverCalls, 1, "no per-key showPopover call");
  assert.equal(matchesCalls, 0, "no per-key matches() walk");
  assert.equal(computedStyleCalls, 0, "no per-key getComputedStyle() walk");

  lite.dispose();
  assert.equal(lite.overlay.hidePopoverCalls, 1, "dispose demotes popover");
  assert.equal(lite.overlay.attributes.popover, undefined);
});

test("B1 lite: modal dialog without showPopover or when showPopover throws leaves overlay hidden and browser caret untouched", () => {
  for (const mode of ["missing", "throw"]) {
    const env = createFakeEnv({ popoverMode: mode });
    const measurer = makeMeasurer(env);
    const lite = installLiteCaret({
      doc: env.doc,
      win: env.win,
      measurer,
      getSettings: () => ({ ...DEFAULTS, hideNativeCaret: true }),
    });
    const dialog = makeChainNode({
      tagName: "DIALOG",
      className: "strata-root",
      parent: env.body,
      matches: (sel) => sel === "dialog:modal",
    });
    const input = makeField({
      parent: dialog,
      doc: env.doc,
      styleInit: { "caret-color": "red" },
    });
    env.doc.activeElement = input;
    env.fireDoc("focusin", { target: input });

    assert.equal(lite.overlay.style.display, "none", `${mode}: overlay stays hidden`);
    assert.equal(lite.overlay.attributes.popover, undefined, `${mode}: popover attribute is not left set`);
    assert.equal(input.style.getPropertyValue("caret-color"), "red", `${mode}: browser caret stays untouched`);
    lite.dispose();
  }
});

test("B1 lite: :popover-open, inner :fullscreen, and throwing matches() promote; documentElement :fullscreen uses ordinary z-index", () => {
  const env = createFakeEnv();
  const measurer = makeMeasurer(env);
  const lite = installLiteCaret({
    doc: env.doc,
    win: env.win,
    measurer,
    getSettings: () => ({ ...DEFAULTS }),
  });

  // Throwing matches() on one selector does not break detection of others.
  const pop = makeChainNode({
    parent: env.body,
    matches: (sel) => {
      if (sel === "dialog:modal") throw new SyntaxError("unsupported");
      return sel === ":popover-open";
    },
  });
  const popInput = makeField({ parent: pop, doc: env.doc });
  env.doc.activeElement = popInput;
  env.fireDoc("focusin", { target: popInput });
  env.flushTasks();
  assert.equal(lite.overlay.popoverOpen, true, ":popover-open promotes");

  // Inner :fullscreen container inside <body> (does not contain overlay) promotes and re-promotes.
  const fsContainer = makeChainNode({
    className: "fs-stage",
    parent: env.body,
    matches: (sel) => sel === ":fullscreen",
  });
  const innerFsField = makeField({ tagName: "TEXTAREA", parent: fsContainer, doc: env.doc });
  env.doc.activeElement = innerFsField;
  env.fireDoc("focusin", { target: innerFsField });
  env.flushTasks();
  assert.equal(lite.overlay.popoverOpen, true, "inner :fullscreen promotes");
  assert.equal(lite.overlay.showPopoverCalls, 2, "re-promotes when top-layer ancestor changes");
  assert.equal(lite.overlay.hidePopoverCalls, 1);

  // Document fullscreen on documentElement already contains the overlay: demotes and uses ordinary z-index.
  env.documentElement.matches = (sel) => sel === ":fullscreen";
  const docFsField = makeField({ tagName: "TEXTAREA", parent: env.body, doc: env.doc });
  env.doc.activeElement = docFsField;
  env.fireDoc("focusin", { target: docFsField });
  env.flushTasks();
  assert.equal(lite.overlay.popoverOpen, false, "document fullscreen does not promote overlay");
  assert.notEqual(lite.overlay.style.display, "none", "caret still paints via ordinary z-index");

  lite.dispose();
});

test("B1 lite: focus leaving a modal dialog to a block demotes the popover and restores z-index 40", () => {
  const env = createFakeEnv();
  const measurer = makeMeasurer(env);
  const lite = installLiteCaret({
    doc: env.doc,
    win: env.win,
    measurer,
    getSettings: () => ({ ...DEFAULTS }),
  });

  const dialog = makeChainNode({
    tagName: "DIALOG",
    className: "strata-root",
    parent: env.body,
    matches: (sel) => sel === "dialog:modal",
  });
  env.styles.set(dialog, { position: "fixed", zIndex: "900", overflowX: "visible", overflowY: "visible" });
  const dialogInput = makeField({ parent: dialog, doc: env.doc });
  env.doc.activeElement = dialogInput;
  env.fireDoc("focusin", { target: dialogInput });
  assert.equal(lite.overlay.popoverOpen, true);
  assert.equal(lite.overlay.attributes.popover, "manual");

  const block = makeField({ tagName: "TEXTAREA", className: "rm-block__input", parent: env.body, doc: env.doc });
  env.doc.activeElement = block;
  env.fireDoc("focusout", { target: dialogInput, relatedTarget: block });
  env.fireDoc("focusin", { target: block });

  assert.equal(lite.overlay.hidePopoverCalls, 1, "hidePopover called on leaving modal");
  assert.equal(lite.overlay.popoverOpen, false);
  assert.equal(lite.overlay.attributes.popover, undefined, "popover attribute removed");
  assert.equal(lite.overlay.style.zIndex, "40", "z-index back to 40 for a block");
  lite.dispose();
});

test("B1 CSS: extension.css resets UA [popover] defaults with exact values on both lite overlay and canvas wrapper", async () => {
  const css = await readFile(new URL("../src/extension.css", import.meta.url), "utf8");
  const expected = {
    ".cs-lite-caret[popover]": [
      ["inset", "auto"],
      ["top", "0"],
      ["left", "0"],
      ["margin", "0"],
      ["padding", "0"],
      ["border", "0"],
      ["overflow", "visible"],
      ["background-color", "transparent"],
      ["color", "inherit"],
    ],
    ".cs-cursor-wrap[popover]": [
      ["inset", "auto"],
      ["top", "0"],
      ["left", "0"],
      ["margin", "0"],
      ["padding", "0"],
      ["border", "0"],
      ["overflow", "hidden"],
      ["background-color", "transparent"],
      ["color", "inherit"],
    ],
  };
  for (const [selector, rules] of Object.entries(expected)) {
    const start = css.indexOf(selector);
    assert.ok(start >= 0, `missing rule for ${selector}`);
    const block = css.slice(start, css.indexOf("}", start) + 1);
    for (const [prop, value] of rules) {
      const re = new RegExp(`${prop}\\s*:\\s*${value}\\s*;`);
      assert.match(block, re, `${selector} must declare ${prop}: ${value}`);
    }
    const insetPos = block.search(/inset\s*:\s*auto\s*;/);
    const topPos = block.search(/top\s*:\s*0\s*;/);
    const leftPos = block.search(/left\s*:\s*0\s*;/);
    assert.ok(topPos > insetPos && leftPos > insetPos, `${selector} must declare top: 0 and left: 0 after inset: auto`);
  }
});

// --- B3 (Canvas): z-index layer ---

test("B3 canvas: body-level portal at z-index 1000 raises canvas wrapper to 1001 and returns to 40 for a block", () => {
  const env = createFakeEnv();
  const measurer = makeMeasurer(env);
  const engine = makeFakeEngine(env, measurer);
  const follower = installCanvasCaret({
    doc: env.doc,
    win: env.win,
    measurer,
    getSettings: () => ({ ...DEFAULTS, smoothEnabled: true }),
    getEngine: () => engine,
  });

  // Exact Roam Depot chain from depot-log.json.
  const portal = makeChainNode({ className: "bp3-portal", parent: env.body });
  const overlay = makeChainNode({ className: "bp3-overlay bp3-overlay-open", parent: portal });
  const container = makeChainNode({ className: "bp3-dialog-container bp3-overlay-content", parent: overlay });
  env.styles.set(portal, { position: "absolute", zIndex: "1000", overflowX: "visible", overflowY: "visible" });
  env.styles.set(overlay, { position: "fixed", zIndex: "20", overflowX: "visible", overflowY: "visible" });
  env.styles.set(container, { position: "absolute", zIndex: "20", overflowX: "visible", overflowY: "visible" });

  const search = makeField({ type: null, parent: container, doc: env.doc });
  env.doc.activeElement = search;
  env.fireDoc("focusin", { target: search });
  assert.equal(engine.canvasWrapper.style.zIndex, "1001", "wrapper sits one layer above portal z 1000");

  const block = makeField({ tagName: "TEXTAREA", className: "rm-block__input", parent: env.body, doc: env.doc });
  env.doc.activeElement = block;
  env.fireDoc("focusout", { target: search, relatedTarget: block });
  env.fireDoc("focusin", { target: block });
  assert.equal(engine.canvasWrapper.style.zIndex, "40", "wrapper returns to 40 for a block");

  const demo = makeField({ tagName: "TEXTAREA", className: "cs-demo", parent: env.body, doc: env.doc });
  env.doc.activeElement = demo;
  env.fireDoc("focusin", { target: demo });
  assert.equal(engine.canvasWrapper.style.zIndex, "10003", "Studio preview raises wrapper to DEMO_Z_INDEX");

  follower.dispose();
});

// --- B1 (Canvas): top-layer promotion and demotion ---

test("B1 canvas: modal dialog promotes canvas wrapper before hiding browser caret and demotes when focus leaves", () => {
  const log = [];
  const env = createFakeEnv({ log });
  const measurer = makeMeasurer(env);
  const engine = makeFakeEngine(env, measurer, { log });
  const follower = installCanvasCaret({
    doc: env.doc,
    win: env.win,
    measurer,
    getSettings: () => ({ ...DEFAULTS, smoothEnabled: true, hideNativeCaret: true }),
    getEngine: () => engine,
  });

  const dialog = makeChainNode({
    tagName: "DIALOG",
    className: "strata-root",
    parent: env.body,
    matches: (sel) => sel === "dialog:modal",
  });
  const input = makeField({
    parent: dialog,
    doc: env.doc,
    styleInit: { "caret-color": "green" },
    onStyleWrite: (op, name, val) => log.push([op, name, val]),
  });

  env.doc.activeElement = input;
  env.fireDoc("focusin", { target: input });
  assert.equal(engine.canvasWrapper.attributes.popover, "manual");
  assert.equal(engine.canvasWrapper.showPopoverCalls, 1);
  assert.equal(engine.canvasWrapper.popoverOpen, true);
  assert.equal(input.style.getPropertyValue("caret-color"), "transparent");
  assert.ok(measurer.latest(), "canvas measurer has rect");

  const showIdx = log.findIndex((entry) => entry[0] === "showPopover");
  const hideIdx = log.findIndex((entry) => entry[0] === "setProperty" && entry[1] === "caret-color" && entry[2] === "transparent");
  assert.ok(showIdx >= 0 && hideIdx > showIdx, "showPopover must precede hiding browser caret");

  // Focus leaves: demote popover, restore browser caret, clear measurer.
  env.doc.activeElement = env.body;
  env.fireDoc("focusout", { target: input, relatedTarget: null });
  assert.equal(engine.canvasWrapper.hidePopoverCalls, 1);
  assert.equal(engine.canvasWrapper.popoverOpen, false);
  assert.equal(engine.canvasWrapper.attributes.popover, undefined);
  assert.equal(engine.canvasWrapper.style.zIndex, "40");
  assert.equal(input.style.getPropertyValue("caret-color"), "green");
  assert.equal(measurer.latest(), null);

  follower.dispose();
});

test("B1 canvas: modal dialog without showPopover or when showPopover throws leaves measurer cleared and browser caret untouched", () => {
  for (const mode of ["missing", "throw"]) {
    const env = createFakeEnv({ popoverMode: mode });
    const measurer = makeMeasurer(env);
    const engine = makeFakeEngine(env, measurer, { popoverMode: mode });
    const follower = installCanvasCaret({
      doc: env.doc,
      win: env.win,
      measurer,
      getSettings: () => ({ ...DEFAULTS, smoothEnabled: true, hideNativeCaret: true }),
      getEngine: () => engine,
    });
    const dialog = makeChainNode({
      tagName: "DIALOG",
      className: "strata-root",
      parent: env.body,
      matches: (sel) => sel === "dialog:modal",
    });
    const input = makeField({ parent: dialog, doc: env.doc, styleInit: { "caret-color": "green" } });
    env.doc.activeElement = input;
    env.fireDoc("focusin", { target: input });

    assert.equal(measurer.latest(), null, `${mode}: engine has nothing to draw`);
    assert.equal(engine.canvasWrapper.attributes.popover, undefined, `${mode}: popover attribute cleaned up`);
    assert.equal(input.style.getPropertyValue("caret-color"), "green", `${mode}: browser caret untouched`);
    follower.dispose();
  }
});

// --- B2 (Canvas): settle loop on animating field with no key event ---

test("B2 canvas: field moving over frames after focus settles on final box with no key event, wakes parked engine, updates animActive and clip, and stops after 4 stable frames", () => {
  const env = createFakeEnv({ innerWidth: 1200, innerHeight: 700 });
  const topbar = makeChainNode({
    className: "rm-topbar",
    parent: env.body,
    box: { left: 0, top: 0, right: 1200, bottom: 45, width: 1200, height: 45 },
  });
  env.doc.setTopbar(topbar);
  const raf = rafQueue(env.win);
  let measures = 0;
  const measurer = makeMeasurer(env, { onMeasure: () => { measures += 1; } });

  withStartedEngine(env, measurer, { settings: { smoothEnabled: true, ghostEnabled: true } }, ({ engine, stepEngine, parkEngine }) => {
    const follower = installCanvasCaret({
      doc: env.doc,
      win: env.win,
      measurer,
      getSettings: () => engine.settings,
      getEngine: () => engine,
    });

    // Park the started engine first to prove focus wakes it.
    parkEngine();

    // Exact palette enter animation frames from palette-log.json (0.85 -> overshoot -> settled).
    const box = { left: 346.2, top: 134.9, width: 508.1, height: 34 };
    const palette = makeChainNode({ className: "rm-command-palette", parent: env.body });
    env.doc.setCommandPalette(palette);
    const search = makeField({ parent: palette, doc: env.doc, box });
    env.doc.activeElement = search;

    env.fireDoc("focusin", { target: search });
    raf.flush();
    assert.equal(measures, 1);
    assert.equal(engine._parked, false, "measure woke parked engine");
    assert.ok(stepEngine() > 0, "engine scheduled a tick after wake");
    assert.equal(engine.animActive.x, 356.2);
    assert.equal(engine.animActive.top, 142.9);
    assert.equal(engine.canvasWrapper.style.top, "0px", "palette clip starts at 0");
    assert.equal(engine.canvasWrapper.style.height, "700px");

    // Frame 2: dialog zooms out to overshoot box (no key event).
    Object.assign(box, { left: 296.5, top: 97.2, width: 607.4, height: 41 });
    raf.flush();
    assert.equal(measures, 2);
    stepEngine();
    assert.equal(engine.animActive.x, 306.5);
    assert.equal(engine.animActive.top, 105.2);
    assert.equal(engine._ghost.x, 306.5, "R11: ghost shifts with translated box");
    assert.equal(engine._ghost.top, 105.2);

    // Frame 3: dialog settles on final box (no key event).
    Object.assign(box, { left: 300.2, top: 100, width: 600, height: 40 });
    raf.flush();
    assert.equal(measures, 3);
    stepEngine();
    assert.equal(engine.animActive.x, 310.2);
    assert.equal(engine.animActive.top, 108);
    assert.equal(engine._ghost.x, 310.2);
    assert.equal(engine._ghost.top, 108);
    assert.equal(engine._ghostMoving, false, "R11: ghost does not lag behind a translating box");

    // Next 4 frames: box holds still -> 0 extra measures, then settle loop stops.
    const stableRounds = raf.drain();
    assert.equal(stableRounds, 4, "stops after exactly 4 stable frames");
    assert.equal(measures, 3, "no extra measure while box holds still");
    assert.equal(raf.frames.length, 0, "idle once settled");

    // Plain typing adds one frame and no settle frames.
    search.value = "hello!";
    search.selectionStart = 6;
    search.selectionEnd = 6;
    env.fireDoc("input", { target: search });
    assert.equal(raf.frames.length, 1);
    raf.flush();
    assert.equal(measures, 4);
    assert.equal(raf.frames.length, 0, "plain typing queues no extra settle frame");

    follower.dispose();
  });
});

// --- B4 (Canvas): topbar clip rect ---

test("B4 canvas: field inside .rm-topbar is contained in clip rect while a block scrolled under topbar stays clipped", () => {
  for (const topbarOverflow of ["visible", "hidden"]) {
    const env = createFakeEnv({ innerWidth: 1200, innerHeight: 700 });
    const topbar = makeChainNode({
      className: "rm-topbar",
      parent: env.body,
      box: { left: 0, top: 0, right: 1200, bottom: 45, width: 1200, height: 45 },
    });
    env.styles.set(topbar, { position: "fixed", zIndex: "999", overflowX: topbarOverflow, overflowY: topbarOverflow });
    env.doc.setTopbar(topbar);

    const findWrap = makeChainNode({ className: "rm-find-or-create-wrapper", parent: topbar });
    const findBox = { left: 389.4, top: 7.5, right: 575.4, bottom: 37.5, width: 186, height: 30 };
    const findInput = makeField({ id: "find-or-create-input", type: null, parent: findWrap, doc: env.doc, box: findBox });

    const measurer = makeMeasurer(env);
    const engine = makeFakeEngine(env, measurer);
    const follower = installCanvasCaret({
      doc: env.doc,
      win: env.win,
      measurer,
      getSettings: () => ({ ...DEFAULTS, smoothEnabled: true, hideNativeCaret: true }),
      getEngine: () => engine,
    });

    env.doc.activeElement = findInput;
    const clip = getCaretClipRect(engine, env.doc);
    assert.ok(clip, `overflow=${topbarOverflow}: clip rect exists`);
    assert.ok(clip.top <= findBox.top && clip.bottom >= findBox.bottom, `overflow=${topbarOverflow}: clip y [${clip.top}, ${clip.bottom}] contains topbar input`);
    assert.ok(clip.left <= findBox.left && clip.right >= findBox.right, `overflow=${topbarOverflow}: clip x contains topbar input`);

    env.fireDoc("focusin", { target: findInput });
    assert.ok(measurer.latest(), `overflow=${topbarOverflow}: canvas follower paints inside .rm-topbar`);
    assert.equal(findInput.style.getPropertyValue("caret-color"), "transparent");

    // A normal block scrolled up under .rm-topbar stays clipped at topbar.bottom (45).
    const blockUnderTopbar = makeField({
      tagName: "TEXTAREA",
      className: "rm-block__input",
      parent: env.body,
      doc: env.doc,
      box: { left: 100, top: 5, right: 600, bottom: 30, width: 500, height: 25 },
      styleInit: { "caret-color": "orange" },
    });
    env.doc.activeElement = blockUnderTopbar;
    const blockClip = engine.getClipRect(blockUnderTopbar);
    assert.equal(blockClip.top, 45, "normal block clip stays below .rm-topbar");
    env.fireDoc("focusin", { target: blockUnderTopbar });
    assert.equal(measurer.latest(), null, "block caret scrolled above .rm-topbar is not drawn");
    assert.equal(blockUnderTopbar.style.getPropertyValue("caret-color"), "orange", "clipped block keeps browser caret");

    follower.dispose();
  }
});

// --- B5 (Canvas): one caret in palette, Blueprint dialogs, and Find or Create ---

test("B5 canvas: browser caret is hidden while custom caret draws in command palette, bp3-dialog, and find-or-create, and restored on blur", () => {
  const env = createFakeEnv();
  const measurer = makeMeasurer(env);
  const engine = makeFakeEngine(env, measurer);
  let hideNativeCaret = true;
  const follower = installCanvasCaret({
    doc: env.doc,
    win: env.win,
    measurer,
    getSettings: () => ({ ...DEFAULTS, smoothEnabled: true, hideNativeCaret }),
    getEngine: () => engine,
  });

  const palette = makeChainNode({ className: "rm-command-palette", parent: env.body });
  const dialog = makeChainNode({ className: "bp3-dialog", parent: env.body });
  const findWrap = makeChainNode({ className: "rm-find-or-create-wrapper", parent: env.body });

  const cases = [
    ["command palette", makeField({ parent: palette, doc: env.doc, styleInit: { "caret-color": "rgb(10, 20, 30)" } }), () => env.doc.setCommandPalette(palette), () => env.doc.setCommandPalette(null)],
    ["bp3-dialog", makeField({ type: null, parent: dialog, doc: env.doc, styleInit: { "caret-color": "rgb(40, 50, 60)" } }), () => {}, () => {}],
    ["find-or-create", makeField({ id: "find-or-create-input", type: null, parent: findWrap, doc: env.doc, styleInit: { "caret-color": "rgb(70, 80, 90)" } }), () => {}, () => {}],
  ];

  for (const [label, field, setup, teardown] of cases) {
    setup();
    const initial = field.style.getPropertyValue("caret-color");
    env.doc.activeElement = field;
    env.fireDoc("focusin", { target: field });
    assert.ok(measurer.latest(), `${label}: custom caret is active`);
    assert.equal(field.style.getPropertyValue("caret-color"), "transparent", `${label}: browser caret hidden`);
    assert.equal(field.style.getPropertyPriority("caret-color"), "important", `${label}: !important beats theme`);

    env.doc.activeElement = env.body;
    env.fireDoc("focusout", { target: field, relatedTarget: null });
    assert.equal(field.style.getPropertyValue("caret-color"), initial, `${label}: restored on blur`);
    teardown();
  }

  // Respects hideNativeCaret: false.
  hideNativeCaret = false;
  const dialogField = cases[1][1];
  env.doc.activeElement = dialogField;
  env.fireDoc("focusin", { target: dialogField });
  assert.ok(measurer.latest());
  assert.equal(dialogField.style.getPropertyValue("caret-color"), "rgb(40, 50, 60)", "untouched when hideNativeCaret is false");

  follower.dispose();
});

// --- B6: hosts ---

test("B6 hosts: text fields under .rm-settings and .cs-studio are hosts; password, .rg-root, number, email and contenteditable are not", () => {
  const settings = makeChainNode({ className: "rm-settings" });
  const settingsDialog = makeChainNode({ className: "rm-modal-dialog--settings" });
  const studio = makeChainNode({ className: "cs-studio" });
  const grid = makeChainNode({ className: "rg-root" });

  assert.equal(isCaretHost(makeField({ parent: settings })), true, "text input under .rm-settings");
  assert.equal(isCaretHost(makeField({ type: null, parent: settingsDialog })), true, "typeless input under .rm-modal-dialog--settings");
  assert.equal(isCaretHost(makeField({ parent: studio })), true, "text input under .cs-studio");
  assert.equal(isCaretHost(makeField({ tagName: "TEXTAREA", parent: studio })), true, "textarea under .cs-studio");

  assert.equal(isCaretHost(makeField({ type: "password", parent: settings })), false, "password never");
  assert.equal(isCaretHost(makeField({ tagName: "TEXTAREA", parent: grid })), false, ".rg-root never");
  assert.equal(isCaretHost(makeField({ type: "number", parent: studio })), false, "number never");
  assert.equal(isCaretHost(makeField({ type: "email", parent: settings })), false, "email never");
  assert.equal(isCaretHost({ tagName: "DIV", isContentEditable: true, closest: () => null }), false, "contenteditable never");
});

// --- Parity test (Design direction) ---

test("parity: canvas mode registers every follow trigger lite mode has and follows transitions, hotkeys, drags, ResizeObserver and composition", () => {
  const liteEnv = createFakeEnv();
  const canvasEnv = createFakeEnv();
  const lite = installLiteCaret({
    doc: liteEnv.doc,
    win: liteEnv.win,
    measurer: makeMeasurer(liteEnv),
    getSettings: () => ({ ...DEFAULTS }),
  });
  const canvasMeasurer = makeMeasurer(canvasEnv);
  const engine = makeFakeEngine(canvasEnv, canvasMeasurer);
  const canvas = installCanvasCaret({
    doc: canvasEnv.doc,
    win: canvasEnv.win,
    measurer: canvasMeasurer,
    getSettings: () => ({ ...DEFAULTS, smoothEnabled: true }),
    getEngine: () => engine,
  });

  const typesOf = (bag) => [...new Set(bag.map((l) => l.type))].sort();
  assert.deepEqual(typesOf(canvasEnv.docListeners), typesOf(liteEnv.docListeners), "canvas registers every document listener lite has");
  assert.deepEqual(typesOf(canvasEnv.winListeners), typesOf(liteEnv.winListeners), "canvas registers every window listener lite has");
  assert.deepEqual(typesOf(canvasEnv.vvListeners), typesOf(liteEnv.vvListeners), "canvas registers every visualViewport listener lite has");
  assert.equal(canvasEnv.observers.length, liteEnv.observers.length, "canvas installs the same portal MutationObserver");
  assert.equal(canvasEnv.resizeObservers.length, liteEnv.resizeObservers.length, "canvas installs the same host ResizeObserver");

  // Exercise every follow trigger on canvas mode and verify measurer.latest() follows.
  const raf = rafQueue(canvasEnv.win);
  const box = { left: 100, top: 200, width: 300, height: 40 };
  const panel = makeChainNode({ className: "custom-panel", parent: canvasEnv.body });
  const field = makeField({ parent: panel, doc: canvasEnv.doc, box });
  canvasEnv.doc.activeElement = field;

  canvasEnv.fireDoc("focusin", { target: field });
  raf.drain();
  assert.equal(canvasMeasurer.latest().x, 110);

  // transitionrun on ancestor
  canvasEnv.fireDoc("transitionrun", { target: panel });
  box.top = 150;
  raf.flush();
  assert.equal(canvasMeasurer.latest().y, 158, "transitionrun moves canvas caret");
  raf.drain();

  // animationstart on ancestor
  canvasEnv.fireDoc("animationstart", { target: panel });
  box.left = 140;
  raf.flush();
  assert.equal(canvasMeasurer.latest().x, 150, "animationstart moves canvas caret");
  raf.drain();

  // modifier keyup (Alt+J)
  canvasEnv.fireDoc("keyup", { key: "j", altKey: true, target: field });
  box.top = 180;
  raf.flush();
  assert.equal(canvasMeasurer.latest().y, 188, "modifier keyup moves canvas caret");
  raf.drain();

  // pointer drag
  canvasEnv.fireDoc("pointermove", { buttons: 1 });
  box.left = 200;
  raf.flush();
  assert.equal(canvasMeasurer.latest().x, 210, "pointer drag moves canvas caret");
  raf.drain();

  // ResizeObserver on host
  box.width = 420;
  canvasEnv.resizeObservers[0].fire(field, 420, 40);
  assert.equal(canvasMeasurer.latest().box.width, 420, "ResizeObserver updates canvas caret");

  // IME composition hides custom caret and shows coloured browser caret, then restores
  canvasEnv.fireDoc("compositionstart", { target: field });
  assert.equal(canvasMeasurer.latest(), null, "composition hides canvas caret");
  assert.equal(field.style.getPropertyValue("caret-color"), DEFAULTS.colorLight);
  canvasEnv.fireDoc("compositionend", { target: field });
  raf.flush();
  assert.ok(canvasMeasurer.latest(), "compositionend restores canvas caret");
  assert.equal(field.style.getPropertyValue("caret-color"), "transparent");

  // Plexus camera event hides then remeasures
  const pxd = makeChainNode({ className: "pxd-root", parent: canvasEnv.body });
  const pxdField = makeField({ tagName: "TEXTAREA", parent: pxd, doc: canvasEnv.doc, box });
  canvasEnv.doc.activeElement = pxdField;
  canvasEnv.fireDoc("focusin", { target: pxdField });
  raf.drain();
  canvasEnv.fireWin(CAMERA_EVENT);
  assert.equal(canvasMeasurer.latest(), null, "camera hides canvas caret mid-pan");
  box.left = 260;
  raf.flush();
  assert.equal(canvasMeasurer.latest().x, 270, "camera remeasures on next frame");

  lite.dispose();
  canvas.dispose();
});

// --- Check and fix if real + Bug hunt tests ---

test("shared predicate: isTextCaretHost matches isTextTarget and canvas mode never hides browser caret on number, email or contenteditable", () => {
  const samples = [
    { tagName: "TEXTAREA" },
    { tagName: "INPUT", type: "text", getAttribute: () => "text" },
    { tagName: "INPUT", type: "text", getAttribute: () => null },
    { tagName: "INPUT", type: "search", getAttribute: () => "search" },
    { tagName: "INPUT", type: "url", getAttribute: () => "url" },
    { tagName: "INPUT", type: "tel", getAttribute: () => "tel" },
    { tagName: "INPUT", type: "number", getAttribute: () => "number" },
    { tagName: "INPUT", type: "number" },
    { tagName: "INPUT", type: "email", getAttribute: () => "email" },
    { tagName: "INPUT", type: "password", getAttribute: () => "password" },
    { tagName: "DIV", isContentEditable: true },
  ];
  for (const el of samples) {
    assert.equal(isTextCaretHost(el), isTextTarget(el), JSON.stringify(el));
  }
  assert.equal(isTextCaretHost({ tagName: "INPUT", type: "number" }), false);
  assert.equal(isTextCaretHost({ tagName: "INPUT", type: "email", getAttribute: () => "email" }), false);
  assert.equal(isTextCaretHost({ tagName: "DIV", isContentEditable: true }), false);

  // Canvas mode: moving focus from a block to number/email/contenteditable never hides their browser caret.
  const env = createFakeEnv();
  const measurer = makeMeasurer(env);
  const engine = makeFakeEngine(env, measurer);
  const follower = installCanvasCaret({
    doc: env.doc,
    win: env.win,
    measurer,
    getSettings: () => ({ ...DEFAULTS, smoothEnabled: true, hideNativeCaret: true }),
    getEngine: () => engine,
  });

  const block = makeField({ tagName: "TEXTAREA", parent: env.body, doc: env.doc });
  env.doc.activeElement = block;
  env.fireDoc("focusin", { target: block });
  engine.updateActivePoint();
  assert.ok(engine.lastActive);

  for (const nonHost of [
    makeField({ type: "number", parent: env.body, doc: env.doc, styleInit: { "caret-color": "red" } }),
    makeField({ type: "email", parent: env.body, doc: env.doc, styleInit: { "caret-color": "red" } }),
    { tagName: "DIV", isContentEditable: true, style: makeStyle({ "caret-color": "red" }), closest: () => null },
  ]) {
    env.doc.activeElement = nonHost;
    env.fireDoc("focusin", { target: nonHost });
    engine.updateActivePoint();
    assert.equal(measurer.latest(), null);
    assert.equal(nonHost.style.getPropertyValue("caret-color"), "red", "browser caret stays visible");
  }
  follower.dispose();
});

test("bug hunt: measurer.clear() notifies subscribers once when clearing a rect so a parked engine wakes to clear", () => {
  const env = createFakeEnv();
  const measurer = createCaretMeasurer({ doc: env.doc, win: env.win });
  const notifications = [];
  measurer.subscribe((rect) => notifications.push(rect));

  // Clearing when already null does not wake a parked engine.
  measurer.clear();
  assert.deepEqual(notifications, []);

  const field = makeField({ tagName: "TEXTAREA", parent: env.body, doc: env.doc });
  field.offsetWidth = 400;
  field.offsetHeight = 38;
  field.scrollLeft = 0;
  field.scrollTop = 0;
  measurer.measure(field);
  assert.equal(notifications.length, 1);
  assert.ok(notifications[0]);

  measurer.clear();
  assert.equal(notifications.length, 2, "clear() notifies subscribers once");
  assert.equal(notifications[1], null);

  measurer.clear();
  assert.equal(notifications.length, 2, "second clear() is a no-op");
  measurer.dispose();
});

test("bug hunt: focusout with relatedTarget null while activeElement is still the blurring field releases caret, selection, and popover", () => {
  const env = createFakeEnv();
  const measurer = makeMeasurer(env);
  const lite = installLiteCaret({
    doc: env.doc,
    win: env.win,
    measurer,
    getSettings: () => ({ ...DEFAULTS }),
  });

  const dialog = makeChainNode({
    tagName: "DIALOG",
    className: "strata-root",
    parent: env.body,
    matches: (sel) => sel === "dialog:modal",
  });
  const input = makeField({ parent: dialog, doc: env.doc, styleInit: { "caret-color": "purple" } });
  env.doc.activeElement = input;
  env.fireDoc("focusin", { target: input });
  assert.equal(lite.overlay.popoverOpen, true);
  assert.equal(input.classList.contains("cs-sel"), true);

  // activeElement has NOT switched away from input yet, while relatedTarget is null.
  env.fireDoc("focusout", { target: input, relatedTarget: null });
  assert.equal(lite.overlay.style.display, "none", "overlay hides");
  assert.equal(lite.overlay.popoverOpen, false, "popover demotes");
  assert.equal(input.classList.contains("cs-sel"), false, "selection class cleared");
  assert.equal(input.style.getPropertyValue("caret-color"), "purple", "browser caret restored");
  lite.dispose();
});

test("bug hunt: top-layer modal dialog is not covered by bp3-overlay-open or cs-studio-open, and mounting a modal portal hides a covered block", () => {
  const env = createFakeEnv();
  const measurer = makeMeasurer(env);
  const lite = installLiteCaret({
    doc: env.doc,
    win: env.win,
    measurer,
    getSettings: () => ({ ...DEFAULTS }),
  });

  const dialog = makeChainNode({
    tagName: "DIALOG",
    className: "strata-root",
    parent: env.body,
    matches: (sel) => sel === "dialog:modal",
  });
  const strataInput = makeField({ parent: dialog, doc: env.doc });

  for (const cls of ["bp3-overlay-open", "cs-studio-open"]) {
    env.body.classList.add(cls);
    assert.equal(coveredByPanel(strataInput, env.doc), false, `top-layer dialog sits above ${cls}`);
    env.doc.activeElement = strataInput;
    env.fireDoc("focusin", { target: strataInput });
    assert.notEqual(lite.overlay.style.display, "none", `draws inside top-layer dialog while ${cls}`);
    env.body.classList.remove(cls);
  }

  // Mounting a Blueprint modal over a still-focused block hides the block caret via portalObserver.
  const block = makeField({ tagName: "TEXTAREA", className: "rm-block__input", parent: env.body, doc: env.doc });
  env.doc.activeElement = block;
  env.fireDoc("focusin", { target: block });
  assert.notEqual(lite.overlay.style.display, "none");

  env.body.classList.add("bp3-overlay-open");
  const portal = makeChainNode({ className: "bp3-portal", parent: env.body });
  env.observers[0].cb([{ addedNodes: [portal], removedNodes: [] }]);
  assert.equal(lite.overlay.style.display, "none", "block caret hides when Blueprint modal mounts over it");
  lite.dispose();
});

test("bug hunt: open command palette hides a background block with 0 measures and stops settling after the settle window", () => {
  const env = createFakeEnv();
  let nowMs = 100;
  env.win.performance = { now: () => nowMs };
  const raf = rafQueue(env.win);
  let measures = 0;
  const measurer = makeMeasurer(env, { onMeasure: () => { measures += 1; } });
  const lite = installLiteCaret({
    doc: env.doc,
    win: env.win,
    measurer,
    getSettings: () => ({ ...DEFAULTS }),
  });

  const block = makeField({ tagName: "TEXTAREA", className: "rm-block__input", parent: env.body, doc: env.doc });
  env.doc.activeElement = block;
  env.fireDoc("focusin", { target: block });
  raf.flush();
  assert.equal(raf.frames.length, 1, "settle is active");
  measures = 0;

  // Command palette mounts while block still holds focus.
  const palette = makeChainNode({ className: "rm-command-palette", parent: env.body });
  env.doc.setCommandPalette(palette);
  env.observers[0].cb([{ addedNodes: [palette], removedNodes: [] }]);
  raf.flush();
  assert.equal(lite.overlay.style.display, "none");
  assert.equal(measures, 0, "blocked background block is not measured");

  // Once the 1 s settle window passes with the palette still open, settle stops.
  nowMs += 1100;
  raf.flush();
  assert.equal(lite.overlay.style.display, "none");
  assert.equal(measures, 0);
  assert.equal(raf.frames.length, 0, "settle stopped once the settle window expired");
  lite.dispose();
});

test("bug hunt: CursorEngine onKeyDown reads e._doc.activeElement instead of global document", () => {
  const env = createFakeEnv();
  const measurer = makeMeasurer(env);
  const engine = makeFakeEngine(env, measurer);
  const savedDoc = globalThis.document;
  const savedRaf = globalThis.requestAnimationFrame;
  const savedCancelRaf = globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
  try {
    // Remove global document to prove onKeyDown does not touch it.
    delete globalThis.document;
    engine.active = false;
    engine.start();
    const pwd = makeField({ type: "password", parent: env.body, doc: env.doc });
    env.doc.activeElement = pwd;
    env.fireWin("keydown", { key: "a", ctrlKey: false, metaKey: false, isComposing: false, repeat: false });
    assert.equal(engine._lastPrintableKey, "", "password field in e._doc does not stash printable key");

    const text = makeField({ type: "text", parent: env.body, doc: env.doc });
    env.doc.activeElement = text;
    env.fireWin("keydown", { key: "z", ctrlKey: false, metaKey: false, isComposing: false, repeat: false });
    assert.equal(engine._lastPrintableKey, "z", "text field in e._doc stashes printable key without global document");
    engine.stop();
  } finally {
    if (savedDoc !== undefined) globalThis.document = savedDoc;
    globalThis.requestAnimationFrame = savedRaf;
    globalThis.cancelAnimationFrame = savedCancelRaf;
  }
});

// --- Round 2 tests: L1 and R1..R11 ---

test("L1 lite: block and modal dialog field focused while command palette lingers in a non-body container recover on settle frames with no event", () => {
  const env = createFakeEnv();
  const raf = rafQueue(env.win);
  const measurer = makeMeasurer(env);
  const lite = installLiteCaret({
    doc: env.doc,
    win: env.win,
    measurer,
    getSettings: () => ({ ...DEFAULTS, hideNativeCaret: true }),
  });

  // Palette lives inside an unobserved non-body container (neither body nor #rm-modal-portal).
  const foreignPortal = makeChainNode({ className: "custom-portal-root", parent: env.body });
  const palette = makeChainNode({ className: "rm-command-palette", parent: foreignPortal });
  env.doc.setCommandPalette(palette);

  // 1. Escape returns focus to a block while the palette is still finishing its close transition.
  const block = makeField({ tagName: "TEXTAREA", className: "rm-block__input", parent: env.body, doc: env.doc });
  env.doc.activeElement = block;
  env.fireDoc("focusin", { target: block });
  raf.flush();
  assert.equal(lite.overlay.style.display, "none", "hidden while palette is still mounted");
  assert.equal(raf.frames.length, 1, "settle stays active while blocked by lingering palette");

  // Palette unmounts with no MutationObserver or focus event.
  env.doc.setCommandPalette(null);
  raf.flush();
  assert.notEqual(lite.overlay.style.display, "none", "caret returns in block with no further event");
  assert.equal(block.style.getPropertyValue("caret-color"), "transparent");
  assert.equal(block.style.getPropertyPriority("caret-color"), "important");
  assert.equal(raf.drain(), 4, "settles and stops after 4 stable frames");

  // Plain typing on the normal path performs 0 querySelector calls.
  env.doc.querySelectorCalls = 0;
  for (let i = 0; i < 3; i += 1) {
    block.value += "a";
    block.selectionStart = block.value.length;
    block.selectionEnd = block.value.length;
    env.fireDoc("input", { target: block });
    raf.flush();
  }
  assert.equal(env.doc.querySelectorCalls, 0, "no DOM query per key on the normal path");

  // 2. Palette command opens a modal <dialog> and focuses its input while palette is still mounted.
  // D15: top-layer elements are exempt from blockedByPalette just like coveredByPanel.
  env.doc.setCommandPalette(palette);
  const dialog = makeChainNode({
    tagName: "DIALOG",
    className: "strata-root",
    parent: env.body,
    matches: (sel) => sel === "dialog:modal",
  });
  const dialogInput = makeField({ parent: dialog, doc: env.doc });
  env.doc.activeElement = dialogInput;
  env.fireDoc("focusout", { target: block, relatedTarget: dialogInput });
  env.fireDoc("focusin", { target: dialogInput });
  raf.flush();
  assert.notEqual(lite.overlay.style.display, "none", "top-layer modal field draws immediately even while palette is still mounted");
  assert.equal(lite.overlay.popoverOpen, true, "overlay promoted into top layer");
  assert.equal(dialogInput.style.getPropertyValue("caret-color"), "transparent");

  env.doc.setCommandPalette(null);
  assert.equal(raf.drain(), 4);

  lite.dispose();
});

test("L1 canvas: block and modal dialog field focused while command palette lingers recover on settle frames and drive a started CursorEngine from parked state", () => {
  const env = createFakeEnv({ innerWidth: 1200, innerHeight: 700 });
  const topbar = makeChainNode({
    className: "rm-topbar",
    parent: env.body,
    box: { left: 0, top: 0, right: 1200, bottom: 45, width: 1200, height: 45 },
  });
  env.doc.setTopbar(topbar);
  const raf = rafQueue(env.win);
  const measurer = makeMeasurer(env);

  withStartedEngine(env, measurer, { settings: { smoothEnabled: true, hideNativeCaret: true } }, ({ engine, stepEngine, parkEngine }) => {
    const follower = installCanvasCaret({
      doc: env.doc,
      win: env.win,
      measurer,
      getSettings: () => engine.settings,
      getEngine: () => engine,
    });

    const foreignPortal = makeChainNode({ className: "custom-portal-root", parent: env.body });
    const palette = makeChainNode({ className: "rm-command-palette", parent: foreignPortal });
    env.doc.setCommandPalette(palette);

    // Park the engine while palette is still mounted.
    parkEngine();

    // 1. Escape focuses a block while the palette is still in a non-body container.
    const block = makeField({
      tagName: "TEXTAREA",
      className: "rm-block__input",
      parent: env.body,
      doc: env.doc,
      box: { left: 80, top: 120, right: 580, bottom: 156, width: 500, height: 36 },
    });
    env.doc.activeElement = block;
    env.fireDoc("focusin", { target: block });
    raf.flush();
    assert.equal(measurer.latest(), null, "hidden while palette lingers");

    // Palette disappears with no event.
    env.doc.setCommandPalette(null);
    raf.flush();
    assert.ok(measurer.latest(), "canvas follower recovers on settle frame");
    assert.equal(block.style.getPropertyValue("caret-color"), "transparent");
    assert.equal(engine._parked, false, "recovery woke parked engine");
    assert.ok(stepEngine() > 0, "engine ran a frame after waking");
    assert.equal(engine.animActive.x, 90);
    assert.equal(engine.animActive.top, 128);
    assert.equal(engine.canvasWrapper.style.top, "45px", "block clip stays below topbar");
    assert.equal(engine.canvasWrapper.style.height, "655px");
    assert.equal(raf.drain(), 4);

    // 2. Modal dialog field focused while palette lingers, then palette unmounts with no event.
    parkEngine();
    env.doc.setCommandPalette(palette);
    const dialog = makeChainNode({
      tagName: "DIALOG",
      className: "strata-root",
      parent: env.body,
      matches: (sel) => sel === "dialog:modal",
    });
    const dialogInput = makeField({
      parent: dialog,
      doc: env.doc,
      box: { left: 50, top: 20, right: 450, bottom: 58, width: 400, height: 38 },
    });
    env.doc.activeElement = dialogInput;
    env.fireDoc("focusout", { target: block, relatedTarget: dialogInput });
    env.fireDoc("focusin", { target: dialogInput });
    raf.flush();
    assert.equal(engine.canvasWrapper.popoverOpen, true, "canvas wrapper promoted immediately for top-layer modal dialog");
    assert.equal(dialogInput.style.getPropertyValue("caret-color"), "transparent");
    assert.equal(engine._parked, false, "woke parked engine for modal dialog");
    stepEngine();
    assert.equal(engine.animActive.x, 60);
    assert.equal(engine.animActive.top, 28);
    assert.equal(engine.canvasWrapper.style.top, "0px", "modal dialog ignores topbar clip");
    assert.equal(engine.canvasWrapper.style.height, "700px");

    env.doc.setCommandPalette(null);
    raf.drain();

    follower.dispose();
  });
});

test("L1 #rm-modal-portal: portalObserver watches #rm-modal-portal directly without subtree so palette unmount recovers immediately", () => {
  const env = createFakeEnv();
  const modalPortal = makeChainNode({ className: "", parent: env.body });
  modalPortal.id = "rm-modal-portal";
  env.doc.setModalPortal(modalPortal);
  const measurer = makeMeasurer(env);
  const lite = installLiteCaret({
    doc: env.doc,
    win: env.win,
    measurer,
    getSettings: () => ({ ...DEFAULTS }),
  });

  assert.equal(env.observers.length, 1);
  const targets = env.observers[0].targets;
  assert.ok(targets.some((t) => t.target === env.body && t.opts.childList && !t.opts.subtree));
  assert.ok(targets.some((t) => t.target === modalPortal && t.opts.childList && !t.opts.subtree));

  const palettePortal = makeChainNode({ className: "bp3-portal rm-modal-portal--command-palette", parent: modalPortal });
  env.doc.setCommandPalette(palettePortal);
  const block = makeField({ tagName: "TEXTAREA", className: "rm-block__input", parent: env.body, doc: env.doc });
  env.doc.activeElement = block;
  env.fireDoc("focusin", { target: block });
  assert.equal(lite.overlay.style.display, "none");

  env.doc.setCommandPalette(null);
  env.observers[0].cb([{ addedNodes: [], removedNodes: [palettePortal] }]);
  assert.notEqual(lite.overlay.style.display, "none", "removing palette from #rm-modal-portal immediately restores block caret");
  lite.dispose();
});

test("R1 fallback caret: block input and .cs-demo get inline !important non-transparent caret-color when painter returns false, cleared on paint and blur", () => {
  const env = createFakeEnv();
  const measurer = makeMeasurer(env);
  let allowPaint = false;
  const painter = {
    show: () => allowPaint,
    hide() {},
    dispose() {},
  };
  const follower = installCaretFollower({
    doc: env.doc,
    win: env.win,
    measurer,
    getSettings: () => ({ ...DEFAULTS, hideNativeCaret: true }),
    painter,
  });

  const hosts = [
    ["block class", makeField({ tagName: "TEXTAREA", className: "rm-block__input", parent: env.body, doc: env.doc })],
    ["block id", makeField({ tagName: "TEXTAREA", id: "block-input-abc", parent: env.body, doc: env.doc })],
    ["studio preview", makeField({ tagName: "TEXTAREA", className: "cs-demo", parent: env.body, doc: env.doc })],
  ];

  for (const [label, host] of hosts) {
    allowPaint = false;
    env.doc.activeElement = host;
    env.fireDoc("focusin", { target: host });
    assert.equal(host.style.getPropertyPriority("caret-color"), "important", `${label}: fallback priority is important`);
    assert.notEqual(host.style.getPropertyValue("caret-color"), "", `${label}: fallback value is set`);
    assert.notEqual(host.style.getPropertyValue("caret-color"), "transparent", `${label}: fallback is not transparent`);

    // Painting resumes -> inline fallback replaced by transparent hide, then blur removes it cleanly.
    allowPaint = true;
    follower.refresh();
    assert.equal(host.style.getPropertyValue("caret-color"), "transparent", `${label}: successful paint hides native caret`);

    env.doc.activeElement = env.body;
    env.fireDoc("focusout", { target: host, relatedTarget: null });
    assert.equal(host.style.getPropertyValue("caret-color"), "", `${label}: blur leaves no inline caret-color`);
    assert.equal(host.style.getPropertyPriority("caret-color"), "", `${label}: blur leaves no !important`);

    // Blur directly from the failed-paint state also cleans up the fallback.
    allowPaint = false;
    env.doc.activeElement = host;
    env.fireDoc("focusin", { target: host });
    assert.equal(host.style.getPropertyPriority("caret-color"), "important");
    env.doc.activeElement = env.body;
    env.fireDoc("focusout", { target: host, relatedTarget: null });
    assert.equal(host.style.getPropertyValue("caret-color"), "", `${label}: blur from failed paint removes fallback`);
  }

  // Hidden-by-design states must NOT write the fallback override.
  const block = hosts[0][1];
  allowPaint = false;
  env.doc.activeElement = block;
  // 1. Range selection
  block.selectionStart = 0;
  block.selectionEnd = 3;
  env.fireDoc("focusin", { target: block });
  assert.equal(block.style.getPropertyValue("caret-color"), "", "range selection: no fallback override");
  block.selectionStart = 3;
  // 2. Covered by panel
  env.body.classList.add("bp3-overlay-open");
  follower.refresh();
  assert.equal(block.style.getPropertyValue("caret-color"), "", "covered by panel: no fallback override");
  env.body.classList.remove("bp3-overlay-open");
  // 3. Blocked by open palette
  env.doc.setCommandPalette(makeChainNode({ className: "rm-command-palette", parent: env.body }));
  follower.refresh();
  assert.equal(block.style.getPropertyValue("caret-color"), "", "blocked by palette: no fallback override");
  env.doc.setCommandPalette(null);
  // 4. Unfocused window
  env.fireWin("blur");
  assert.equal(block.style.getPropertyValue("caret-color"), "", "window blur: no fallback override");
  follower.refresh();
  assert.equal(block.style.getPropertyValue("caret-color"), "", "refresh while window blurred: no fallback override");
  env.fireWin("focus");

  // Dispose also clears fallback override.
  assert.equal(block.style.getPropertyPriority("caret-color"), "important");
  follower.dispose();
  assert.equal(block.style.getPropertyValue("caret-color"), "", "dispose removes fallback override");
});

test("R1 + F5 CSS: every caret-color: transparent selector in src/extension.css requires cs-hide-native, targets textareas only, and matches hasStylesheetHiddenCaret", async () => {
  const raw = await readFile(new URL("../src/extension.css", import.meta.url), "utf8");
  const css = raw.replace(/\/\*[\s\S]*?\*\//g, "");
  const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
  const matchedSelectors = [];
  let m;
  while ((m = ruleRe.exec(css))) {
    const [, selList, decls] = m;
    if (!/caret-color\s*:\s*transparent\b/i.test(decls)) continue;
    for (const sel of selList.split(",").map((s) => s.trim()).filter(Boolean)) {
      matchedSelectors.push(sel);
    }
  }
  assert.equal(matchedSelectors.length, 3, "expected exactly the 3 textarea hide-native selectors");

  for (const sel of matchedSelectors) {
    assert.ok(
      sel.includes("body.cs-active.cs-hide-native"),
      `selector "${sel}" must gate on body.cs-active.cs-hide-native so Hide Roam's native caret works`,
    );
    const subject = sel.trim().split(/\s+/).pop();
    assert.match(
      subject,
      /^textarea(?:[.#\[]|$)/i,
      `selector "${sel}" must target a textarea only so rendered block divs and nested inputs never inherit transparent caret-color`,
    );
    const idPrefixMatch = /\[id\^="([^"]+)"\]/.exec(subject);
    const classes = [...subject.matchAll(/\.([a-z0-9_-]+)/gi)].map((c) => c[1]);
    const textareaEl = {
      tagName: "TEXTAREA",
      id: idPrefixMatch ? `${idPrefixMatch[1]}test` : "",
      className: classes.join(" "),
      classList: makeClassList(classes),
    };
    assert.equal(
      hasStylesheetHiddenCaret(textareaEl),
      true,
      `hasStylesheetHiddenCaret must cover "${sel}"`,
    );
    assert.equal(
      hasStylesheetHiddenCaret({ ...textareaEl, tagName: "DIV" }),
      false,
      `hasStylesheetHiddenCaret must reject non-textarea DIV for "${sel}"`,
    );
    assert.equal(
      hasStylesheetHiddenCaret({ ...textareaEl, tagName: "INPUT" }),
      false,
      `hasStylesheetHiddenCaret must reject non-textarea INPUT for "${sel}"`,
    );
  }
});

test("R3 canvas: high z-index panel in top 45px is not clipped when .rm-topbar has z-index auto (topbarZ 0), while normal blocks stay clipped", () => {
  const env = createFakeEnv({ innerWidth: 1200, innerHeight: 700 });
  const topbar = makeChainNode({
    className: "rm-topbar",
    parent: env.body,
    box: { left: 0, top: 0, right: 1200, bottom: 45, width: 1200, height: 45 },
  });
  env.styles.set(topbar, { position: "static", zIndex: "auto", overflowX: "visible", overflowY: "visible" });
  env.doc.setTopbar(topbar);

  const panel = makeChainNode({ className: "ext-floating-panel", parent: env.body });
  env.styles.set(panel, { position: "fixed", zIndex: "1000", overflowX: "visible", overflowY: "visible" });
  const panelInput = makeField({
    parent: panel,
    doc: env.doc,
    box: { left: 300, top: 8, right: 600, bottom: 38, width: 300, height: 30 },
  });

  const measurer = makeMeasurer(env);
  withStartedEngine(env, measurer, { settings: { smoothEnabled: true } }, ({ engine, stepEngine }) => {
    const follower = installCanvasCaret({
      doc: env.doc,
      win: env.win,
      measurer,
      getSettings: () => engine.settings,
      getEngine: () => engine,
    });

    env.doc.activeElement = panelInput;
    env.fireDoc("focusin", { target: panelInput });
    stepEngine();
    assert.equal(engine.getClipRect(panelInput).top, 0, "high-z panel ignores static/auto topbar");
    assert.equal(engine.canvasWrapper.style.top, "0px");
    assert.equal(engine.canvasWrapper.style.zIndex, "1001");
    assert.equal(engine.animActive.x, 310);
    assert.equal(engine.animActive.top, 16);

    // A normal block (stackingZIndex 0) stays clipped below the topbar.
    const block = makeField({
      tagName: "TEXTAREA",
      className: "rm-block__input",
      parent: env.body,
      doc: env.doc,
      box: { left: 100, top: 10, right: 500, bottom: 36, width: 400, height: 26 },
    });
    env.doc.activeElement = block;
    env.fireDoc("focusout", { target: panelInput, relatedTarget: block });
    env.fireDoc("focusin", { target: block });
    stepEngine();
    assert.equal(engine.getClipRect(block).top, 45, "normal block stays clipped below topbar");
    assert.equal(engine.canvasWrapper.style.top, "45px");
    assert.equal(measurer.latest(), null);
    assert.equal(engine.animActive, null);

    follower.dispose();
  });
});

test("R4 top-layer: entering and exiting inner :fullscreen while focused promotes and demotes without focusin; document fullscreen does not promote (lite and canvas)", () => {
  for (const mode of ["lite", "canvas"]) {
    const env = createFakeEnv();
    const raf = rafQueue(env.win);
    const measurer = makeMeasurer(env);
    let innerFullscreen = false;
    let docFullscreen = false;
    env.documentElement.matches = (sel) => sel === ":fullscreen" && docFullscreen;
    const stage = makeChainNode({
      className: "fs-stage",
      parent: env.body,
      matches: (sel) => sel === ":fullscreen" && innerFullscreen,
    });

    const engine = mode === "canvas" ? makeFakeEngine(env, measurer) : null;
    const ctrl = mode === "lite"
      ? installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => ({ ...DEFAULTS }) })
      : installCanvasCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => ({ ...DEFAULTS, smoothEnabled: true }), getEngine: () => engine });
    const overlayEl = mode === "lite" ? ctrl.overlay : engine.canvasWrapper;

    const field = makeField({ tagName: "TEXTAREA", className: "rm-block__input", parent: stage, doc: env.doc });
    env.doc.activeElement = field;
    env.fireDoc("focusin", { target: field });
    raf.drain();
    assert.equal(overlayEl.popoverOpen, false, `${mode}: not promoted before fullscreen`);

    // Enter inner-element fullscreen without blurring field.
    innerFullscreen = true;
    env.topLayerStack.push(stage);
    env.fireDoc("fullscreenchange", { target: stage });
    raf.drain();
    assert.equal(overlayEl.popoverOpen, true, `${mode}: promoted on entering inner fullscreen`);
    assert.equal(env.topLayerStack.indexOf(overlayEl) > env.topLayerStack.indexOf(stage), true);

    // Exit inner-element fullscreen without blurring field.
    innerFullscreen = false;
    env.topLayerStack.splice(env.topLayerStack.indexOf(stage), 1);
    env.fireDoc("fullscreenchange", { target: stage });
    raf.drain();
    assert.equal(overlayEl.popoverOpen, false, `${mode}: demoted on exiting inner fullscreen`);
    assert.equal(overlayEl.attributes.popover, undefined);

    // Enter document fullscreen (<html>): overlay is already inside <html>, so no popover promotion.
    docFullscreen = true;
    env.topLayerStack.push(env.documentElement);
    env.fireDoc("fullscreenchange", { target: env.documentElement });
    raf.drain();
    assert.equal(overlayEl.popoverOpen, false, `${mode}: document fullscreen does not promote`);
    assert.equal(overlayEl.attributes.popover, undefined);
    if (mode === "lite") assert.notEqual(ctrl.overlay.style.display, "none");
    else assert.ok(measurer.latest());

    ctrl.dispose();
  }
});

test("R4 top-layer: modal dialog close and reopen in the same frame keeps overlay above dialog in top-layer stack", () => {
  const env = createFakeEnv();
  const raf = rafQueue(env.win);
  const measurer = makeMeasurer(env);
  const lite = installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => ({ ...DEFAULTS }) });

  const block = makeField({ tagName: "TEXTAREA", className: "rm-block__input", parent: env.body, doc: env.doc });
  let openModal = false;
  const dialog = makeChainNode({
    tagName: "DIALOG",
    className: "strata-root",
    parent: env.body,
    matches: (sel) => sel === "dialog:modal" && openModal,
  });
  const dialogInput = makeField({ parent: dialog, doc: env.doc });

  // Open modal #1
  openModal = true;
  env.topLayerStack.push(dialog);
  env.doc.activeElement = dialogInput;
  env.fireDoc("focusin", { target: dialogInput });
  raf.drain();
  assert.deepEqual(env.topLayerStack, [dialog, lite.overlay]);

  // Close (focus returns to block) and reopen in the same frame before rAF flushes.
  openModal = false;
  env.topLayerStack.splice(env.topLayerStack.indexOf(dialog), 1);
  env.doc.activeElement = block;
  env.fireDoc("focusout", { target: dialogInput, relatedTarget: block });
  env.fireDoc("focusin", { target: block });

  openModal = true;
  env.topLayerStack.push(dialog);
  env.doc.activeElement = dialogInput;
  env.fireDoc("focusout", { target: block, relatedTarget: dialogInput });
  env.fireDoc("focusin", { target: dialogInput });
  raf.drain();
  assert.deepEqual(env.topLayerStack, [dialog, lite.overlay], "overlay re-promotes above reopened dialog");

  // Also test close + reopen via capture-phase `close` event without focus leaving dialog.
  openModal = false;
  env.topLayerStack.splice(env.topLayerStack.indexOf(dialog), 1);
  env.fireDoc("close", { target: dialog });
  assert.equal(lite.overlay.popoverOpen, false, "close event demotes overlay synchronously");
  openModal = true;
  env.topLayerStack.push(dialog);
  raf.drain();
  assert.deepEqual(env.topLayerStack, [dialog, lite.overlay], "overlay re-promotes above dialog after close event");

  lite.dispose();
});

test("R5 coveredByPanel: documentElement :fullscreen does not exempt background blocks from Studio or Blueprint modal; inner top-layer still exempt", () => {
  const env = createFakeEnv();
  env.documentElement.matches = (sel) => sel === ":fullscreen";

  const block = makeField({ tagName: "TEXTAREA", className: "rm-block__input", parent: env.body, doc: env.doc });
  env.body.classList.add("cs-studio-open");
  assert.equal(coveredByPanel(block, env.doc), true, "block behind Studio stays covered in fullscreen");
  env.body.classList.remove("cs-studio-open");
  env.body.classList.add("bp3-overlay-open");
  assert.equal(coveredByPanel(block, env.doc), true, "block behind Blueprint modal stays covered in fullscreen");

  // A modal <dialog> inside <body> is still exempt from covering.
  const dialog = makeChainNode({
    tagName: "DIALOG",
    className: "strata-root",
    parent: env.body,
    matches: (sel) => sel === "dialog:modal",
  });
  const dialogInput = makeField({ parent: dialog, doc: env.doc });
  assert.equal(coveredByPanel(dialogInput, env.doc), false, "modal dialog inside body is not covered");

  // And normal blocks stay clipped below .rm-topbar when documentElement is :fullscreen.
  const topbar = makeChainNode({
    className: "rm-topbar",
    parent: env.body,
    box: { left: 0, top: 0, right: 1200, bottom: 45, width: 1200, height: 45 },
  });
  env.doc.setTopbar(topbar);
  const engine = makeFakeEngine(env, makeMeasurer(env));
  assert.equal(engine.getClipRect(block).top, 45, "normal block stays below topbar when html is :fullscreen");
});

test("R6 composition: refresh() mid-composition does not paint, does not corrupt saved browser caret, and leaks nothing on blur/dispose", () => {
  for (const mode of ["lite", "canvas"]) {
    const env = createFakeEnv();
    const raf = rafQueue(env.win);
    const measurer = makeMeasurer(env);
    const engine = mode === "canvas" ? makeFakeEngine(env, measurer) : null;
    const settings = { ...DEFAULTS, smoothEnabled: mode === "canvas", colorLight: "#123456", hideNativeCaret: true };
    const ctrl = mode === "lite"
      ? installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings })
      : installCanvasCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings, getEngine: () => engine });

    const input = makeField({ parent: env.body, doc: env.doc });
    env.doc.activeElement = input;
    env.fireDoc("focusin", { target: input });
    raf.drain();
    assert.equal(input.style.getPropertyValue("caret-color"), "transparent");

    env.fireDoc("compositionstart", { target: input });
    assert.equal(input.style.getPropertyValue("caret-color"), "#123456");
    if (mode === "lite") assert.equal(ctrl.overlay.style.display, "none");
    else assert.equal(measurer.latest(), null);

    // External refresh mid-composition (e.g. settings change, engine load, Studio toggle).
    ctrl.refresh();
    if (mode === "lite") assert.equal(ctrl.overlay.style.display, "none", "lite stays hidden on mid-composition refresh");
    else assert.equal(measurer.latest(), null, "canvas stays cleared on mid-composition refresh");
    assert.equal(input.style.getPropertyValue("caret-color"), "#123456", "compose caret stays visible");

    env.fireDoc("compositionend", { target: input });
    raf.drain();
    assert.equal(input.style.getPropertyValue("caret-color"), "transparent", `${mode}: single custom caret after compositionend`);

    env.doc.activeElement = env.body;
    env.fireDoc("focusout", { target: input, relatedTarget: null });
    ctrl.dispose();
    assert.equal(input.style.getPropertyValue("caret-color"), "", `${mode}: no leaked caret-color`);
    assert.equal(input.style.getPropertyPriority("caret-color"), "", `${mode}: no leaked !important`);
  }
});

test("R7 range selection: non-collapsed selection hides the caret in both lite and canvas modes even when selectionColorEnabled is true", () => {
  for (const mode of ["lite", "canvas"]) {
    const env = createFakeEnv();
    const measurer = makeMeasurer(env);
    const settings = { ...DEFAULTS, smoothEnabled: mode === "canvas", selectionColorEnabled: true };
    const engine = mode === "canvas" ? makeFakeEngine(env, measurer, { settings }) : null;
    const ctrl = mode === "lite"
      ? installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings })
      : installCanvasCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings, getEngine: () => engine });

    const input = makeField({ parent: env.body, doc: env.doc });
    input.selectionStart = 1;
    input.selectionEnd = 4;
    env.doc.activeElement = input;
    env.fireDoc("focusin", { target: input });

    if (mode === "lite") assert.equal(ctrl.overlay.style.display, "none", "lite hides on range selection");
    else assert.equal(measurer.latest(), null, "canvas hides on range selection");

    ctrl.dispose();
  }
});

test("R8 B8 canvas (body child): removing a modal dialog with a focused field clears measurer, demotes wrapper, wakes parked CursorEngine, and clears animActive", () => {
  const env = createFakeEnv();
  const measurer = makeMeasurer(env);
  withStartedEngine(env, measurer, { settings: { smoothEnabled: true } }, ({ engine, stepEngine, parkEngine }) => {
    const follower = installCanvasCaret({
      doc: env.doc,
      win: env.win,
      measurer,
      getSettings: () => engine.settings,
      getEngine: () => engine,
    });

    const dialog = makeChainNode({
      tagName: "DIALOG",
      className: "strata-root",
      parent: env.body,
      matches: (sel) => sel === "dialog:modal",
    });
    const input = makeField({ parent: dialog, doc: env.doc });
    env.doc.activeElement = input;
    env.fireDoc("focusin", { target: input });
    stepEngine();
    assert.ok(engine.animActive, "engine draws modal field");
    assert.equal(engine.canvasWrapper.popoverOpen, true);

    // Park the engine, then remove the dialog without firing focusout.
    parkEngine();
    input.isConnected = false;
    dialog.isConnected = false;
    env.doc.activeElement = env.body;
    env.observers[0].cb([{ addedNodes: [], removedNodes: [dialog] }]);

    assert.equal(measurer.latest(), null, "measurer cleared");
    assert.equal(engine.canvasWrapper.popoverOpen, false, "wrapper demoted");
    assert.equal(engine.canvasWrapper.style.zIndex, "40");
    assert.equal(engine._parked, false, "measurer.clear() woke parked engine");
    assert.ok(stepEngine() > 0);
    assert.equal(engine.animActive, null, "engine cleared animActive");

    follower.dispose();
  });
});

test("R8 B8 canvas (nested unobserved container + mid-composition): ResizeObserver releases disconnected field, resets composing, wakes parked engine, and caretCoords rejects disconnected el", () => {
  const env = createFakeEnv();
  const measurer = makeMeasurer(env);
  withStartedEngine(env, measurer, { settings: { smoothEnabled: true } }, ({ engine, stepEngine, parkEngine }) => {
    const follower = installCanvasCaret({
      doc: env.doc,
      win: env.win,
      measurer,
      getSettings: () => engine.settings,
      getEngine: () => engine,
    });

    const container = makeChainNode({ className: "nested-modal", parent: env.body });
    const input = makeField({ parent: container, doc: env.doc });
    env.doc.activeElement = input;
    env.fireDoc("focusin", { target: input });
    stepEngine();
    assert.ok(engine.animActive);

    // Direct caretCoords guard: disconnected rect.el returns null even before measurer.clear().
    input.isConnected = false;
    assert.equal(caretCoords(engine), null, "caretCoords returns null when rect.el is disconnected");
    input.isConnected = true;
    assert.ok(caretCoords(engine));

    // Park engine, then unmount nested input (not observed by portalObserver) via ResizeObserver.
    parkEngine();
    input.isConnected = false;
    env.doc.activeElement = env.body;
    env.resizeObservers[0].fire(input, 0, 0);
    assert.equal(follower.active, null);
    assert.equal(measurer.latest(), null);
    assert.equal(engine._parked, false, "unmount woke parked engine");
    stepEngine();
    assert.equal(engine.animActive, null);

    // Repeat mid-composition (Probe 8): onHostResize must release before the composing guard and reset composing.
    const input2 = makeField({ parent: container, doc: env.doc });
    env.doc.activeElement = input2;
    env.fireDoc("focusin", { target: input2 });
    env.fireDoc("compositionstart", { target: input2 });
    input2.isConnected = false;
    env.doc.activeElement = env.body;
    env.resizeObservers[0].fire(input2, 0, 0);
    assert.equal(follower.active, null, "mid-composition unmount released active target");

    // Subsequent typing in a new field works (proving composing was reset to false).
    const nextField = makeField({ parent: env.body, doc: env.doc });
    env.doc.activeElement = nextField;
    env.fireDoc("input", { target: nextField });
    assert.ok(measurer.latest(), "composing was reset so subsequent input measures");
    stepEngine();
    assert.ok(engine.animActive);

    follower.dispose();
  });
});

test("R9 clip: empty clip intersection returns a zero rect instead of falling back to the full viewport", () => {
  const env = createFakeEnv({ innerWidth: 1200, innerHeight: 700 });
  const scroller = makeChainNode({
    className: "dialog-scroll",
    parent: env.body,
    box: { left: 100, top: 200, right: 500, bottom: 180, width: 400, height: 0 },
  });
  env.styles.set(scroller, { position: "relative", zIndex: "auto", overflowX: "hidden", overflowY: "auto" });
  const field = makeField({
    parent: scroller,
    doc: env.doc,
    box: { left: 120, top: 220, right: 420, bottom: 250, width: 300, height: 30 },
  });
  env.doc.activeElement = field;

  const measurer = makeMeasurer(env);
  withStartedEngine(env, measurer, { settings: { smoothEnabled: true } }, ({ engine, stepEngine }) => {
    const rawClip = getCaretClipRect(engine, env.doc, field);
    assert.deepEqual(rawClip, { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 });
    const curClip = engine.getClipRect(field);
    assert.deepEqual(curClip, { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }, "currentClipRect does not fall back to full viewport");

    stepEngine();
    assert.equal(engine.canvasWrapper.style.width, "0px", "wrapper collapses to 0 width on empty clip");
    assert.equal(engine.canvasWrapper.style.height, "0px", "wrapper collapses to 0 height on empty clip");
  });
});

// --- Round 3 tests: F1..F6 ---

test("F1 fullscreen idle loop: document fullscreen (html or body) does not promote or loop across 30 idle frames (lite and canvas)", () => {
  for (const mode of ["lite", "canvas"]) {
    for (const fsHost of ["documentElement", "body"]) {
      const env = createFakeEnv();
      let nowMs = 100;
      env.win.performance = { now: () => nowMs };
      const raf = rafQueue(env.win);
      let measures = 0;
      const measurer = makeMeasurer(env, { onMeasure: () => { measures += 1; } });

      const run = ({ engine = null, stepEngine = () => 0 } = {}) => {
        const ctrl = mode === "lite"
          ? installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => ({ ...DEFAULTS, hideNativeCaret: true }) })
          : installCanvasCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => engine.settings, getEngine: () => engine });
        const overlayEl = mode === "lite" ? ctrl.overlay : engine.canvasWrapper;

        env[fsHost].matches = (sel) => sel === ":fullscreen";
        env.topLayerStack.push(env[fsHost]);
        assert.equal(env[fsHost].contains(overlayEl), true, `${fsHost} contains our overlay`);

        const block = makeField({ tagName: "TEXTAREA", className: "rm-block__input", parent: env.body, doc: env.doc });
        env.doc.activeElement = block;
        env.fireDoc("focusin", { target: block });

        // First settle window (5 frames: initial measure + 4 stable frames).
        for (let i = 0; i < 10; i += 1) {
          nowMs += 16;
          raf.flush();
          stepEngine();
        }
        const measuresAfterSettle = measures;
        const showsAfterSettle = overlayEl.showPopoverCalls;
        const hidesAfterSettle = overlayEl.hidePopoverCalls;

        // Run 30 completely idle frames: nothing may grow and no follower rAF may stay queued.
        for (let i = 0; i < 30; i += 1) {
          nowMs += 16;
          raf.flush();
          stepEngine();
        }

        assert.equal(measuresAfterSettle, 1, `${mode}/${fsHost}: measured once on focus`);
        assert.equal(measures, measuresAfterSettle, `${mode}/${fsHost}: 0 idle measures across 30 frames`);
        assert.equal(showsAfterSettle, 0, `${mode}/${fsHost}: no showPopover in document fullscreen`);
        assert.equal(overlayEl.showPopoverCalls, 0, `${mode}/${fsHost}: showPopover stays 0`);
        assert.equal(hidesAfterSettle, 0, `${mode}/${fsHost}: no hidePopover in document fullscreen`);
        assert.equal(overlayEl.hidePopoverCalls, 0, `${mode}/${fsHost}: hidePopover stays 0`);
        assert.equal(raf.frames.length, 0, `${mode}/${fsHost}: follower is idle with 0 pending frames`);
        assert.equal(block.style.getPropertyValue("caret-color"), "transparent", `${mode}/${fsHost}: custom caret painted`);
        if (mode === "lite") assert.notEqual(ctrl.overlay.style.display, "none");
        else assert.ok(engine.animActive);

        ctrl.dispose();
      };

      if (mode === "canvas") {
        withStartedEngine(env, measurer, { settings: { smoothEnabled: true, hideNativeCaret: true } }, run);
      } else {
        run();
      }
    }
  }
});

test("F1 own popover toggle: queued toggle event from the caret's own popover never demotes or loops in a modal dialog (lite and canvas)", () => {
  for (const mode of ["lite", "canvas"]) {
    const env = createFakeEnv();
    let nowMs = 100;
    env.win.performance = { now: () => nowMs };
    const raf = rafQueue(env.win);
    let measures = 0;
    const measurer = makeMeasurer(env, { onMeasure: () => { measures += 1; } });
    const engine = mode === "canvas" ? makeFakeEngine(env, measurer) : null;
    const ctrl = mode === "lite"
      ? installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => ({ ...DEFAULTS }) })
      : installCanvasCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => ({ ...DEFAULTS, smoothEnabled: true }), getEngine: () => engine });
    const overlayEl = mode === "lite" ? ctrl.overlay : engine.canvasWrapper;

    const dialog = makeChainNode({
      tagName: "DIALOG",
      className: "strata-root",
      parent: env.body,
      matches: (sel) => sel === "dialog:modal",
    });
    env.topLayerStack.push(dialog);
    const input = makeField({ parent: dialog, doc: env.doc });
    env.doc.activeElement = input;
    env.fireDoc("focusin", { target: input });

    // Even if a synthetic toggle fires directly on our overlay, onTopLayerEvent ignores it.
    for (let i = 0; i < 30; i += 1) {
      nowMs += 16;
      raf.flush();
    }
    env.fireDoc("toggle", { target: overlayEl, oldState: "closed", newState: "open", bubbles: false });
    assert.equal(overlayEl.popoverOpen, true, `${mode}: own toggle event does not demote overlay`);
    assert.equal(overlayEl.showPopoverCalls, 1, `${mode}: promoted once`);
    assert.equal(overlayEl.hidePopoverCalls, 0, `${mode}: never demoted by own toggle`);
    assert.equal(measures, 1, `${mode}: measured once`);
    assert.equal(raf.frames.length, 0, `${mode}: idle after settle`);

    ctrl.dispose();
  }
});

test("F2 scenario A: field focused while body.bp3-overlay-open and command palette linger recovers both within and after the settle window (lite and canvas)", () => {
  for (const mode of ["lite", "canvas"]) {
    const env = createFakeEnv({ innerWidth: 1200, innerHeight: 700 });
    let nowMs = 100;
    env.win.performance = { now: () => nowMs };
    const raf = rafQueue(env.win);
    let measures = 0;
    const measurer = makeMeasurer(env, { onMeasure: () => { measures += 1; } });

    const run = ({ engine = null, stepEngine = () => 0, parkEngine = () => {} } = {}) => {
      const modalPortal = makeChainNode({ className: "", parent: env.body });
      modalPortal.id = "rm-modal-portal";
      env.doc.setModalPortal(modalPortal);
      const persistentShell = makeChainNode({ className: "bp3-portal", parent: modalPortal });
      const palette = makeChainNode({ className: "rm-command-palette", parent: persistentShell });

      const ctrl = mode === "lite"
        ? installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => ({ ...DEFAULTS, hideNativeCaret: true }) })
        : installCanvasCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => engine.settings, getEngine: () => engine });

      const bodyObserver = env.observers.find((o) => o.targets.some((t) => t.target === env.body));
      assert.ok(
        bodyObserver.targets.some((t) => t.target === env.body && t.opts.attributes && t.opts.attributeFilter?.join() === "class" && !t.opts.subtree),
        `${mode}: observes body class attribute without subtree`,
      );

      // Sub-case 1: cover clears within the settle window with NO observer or input event (Probe C).
      parkEngine();
      env.body.classList.add("bp3-overlay-open");
      env.doc.setCommandPalette(palette);
      const block = makeField({ tagName: "TEXTAREA", className: "rm-block__input", parent: env.body, doc: env.doc });
      env.doc.activeElement = block;
      env.fireDoc("focusin", { target: block });
      nowMs += 16;
      raf.flush();
      assert.equal(measures, 0, `${mode}: 0 measures while covered by bp3-overlay-open`);
      if (mode === "lite") assert.equal(ctrl.overlay.style.display, "none");
      else assert.equal(measurer.latest(), null);
      assert.equal(raf.frames.length, 1, `${mode}: settle loop stays active while covered`);

      // Palette finishes closing (no MutationObserver event fired because portal shell is persistent).
      env.body.classList.remove("bp3-overlay-open");
      env.doc.setCommandPalette(null);
      nowMs += 16;
      raf.flush();
      stepEngine();
      if (mode === "lite") assert.notEqual(ctrl.overlay.style.display, "none", `${mode}: recovers within settle window`);
      else assert.ok(measurer.latest() && engine.animActive, `${mode}: canvas recovers and draws within settle window`);
      assert.equal(block.style.getPropertyValue("caret-color"), "transparent");
      assert.equal(raf.drain(), 4, `${mode}: settles after 4 stable frames`);

      // Sub-case 2: cover clears AFTER the 1s settle window expires (body class attribute mutation).
      const findWrap = makeChainNode({ className: "rm-find-or-create-wrapper", parent: env.body });
      const findInput = makeField({ id: "find-or-create-input", type: null, parent: findWrap, doc: env.doc });
      env.body.classList.add("bp3-overlay-open");
      env.doc.setCommandPalette(palette);
      env.doc.activeElement = findInput;
      env.fireDoc("focusout", { target: block, relatedTarget: findInput });
      env.fireDoc("focusin", { target: findInput });
      nowMs += 16;
      raf.flush();
      assert.equal(raf.frames.length, 1);

      // Let the 1s settle window expire while cover stays open.
      nowMs += 1100;
      raf.flush();
      assert.equal(raf.frames.length, 0, `${mode}: settle stopped after 1s window`);
      if (mode === "lite") assert.equal(ctrl.overlay.style.display, "none");
      else assert.equal(measurer.latest(), null);

      // Now cover closes via body class change with NO further input event.
      env.body.classList.remove("bp3-overlay-open");
      env.doc.setCommandPalette(null);
      bodyObserver.cb([{ type: "attributes", target: env.body, attributeName: "class" }]);
      nowMs += 16;
      raf.flush();
      stepEngine();
      if (mode === "lite") assert.notEqual(ctrl.overlay.style.display, "none", `${mode}: recovers after settle window on body class change`);
      else assert.ok(measurer.latest() && engine.animActive, `${mode}: canvas recovers after settle window on body class change`);
      assert.equal(findInput.style.getPropertyValue("caret-color"), "transparent");

      ctrl.dispose();
    };

    if (mode === "canvas") {
      withStartedEngine(env, measurer, { settings: { smoothEnabled: true, hideNativeCaret: true } }, run);
    } else {
      run();
    }
  }
});

test("F2 scenario B: closing a non-palette Blueprint modal over a focused block recovers via childList removal, body class change, or Escape/mouseup even after settle expires (lite and canvas)", () => {
  for (const mode of ["lite", "canvas"]) {
    const env = createFakeEnv({ innerWidth: 1200, innerHeight: 700 });
    let nowMs = 100;
    env.win.performance = { now: () => nowMs };
    const raf = rafQueue(env.win);
    const measurer = makeMeasurer(env);

    const run = ({ engine = null, stepEngine = () => 0 } = {}) => {
      const ctrl = mode === "lite"
        ? installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => ({ ...DEFAULTS, hideNativeCaret: true }) })
        : installCanvasCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => engine.settings, getEngine: () => engine });

      const block = makeField({ tagName: "TEXTAREA", className: "rm-block__input", parent: env.body, doc: env.doc });
      env.doc.activeElement = block;
      env.fireDoc("focusin", { target: block });
      raf.drain();
      stepEngine();
      if (mode === "lite") assert.notEqual(ctrl.overlay.style.display, "none");
      else assert.ok(engine.animActive);

      const bodyObserver = env.observers.find((o) => o.targets.some((t) => t.target === env.body));
      const mountAndExpireCover = () => {
        env.body.classList.add("bp3-overlay-open");
        const settingsPortal = makeChainNode({ className: "bp3-portal rm-modal-portal--settings", parent: env.body });
        bodyObserver.cb([{ addedNodes: [settingsPortal], removedNodes: [] }]);
        if (mode === "lite") assert.equal(ctrl.overlay.style.display, "none", `${mode}: hides when modal covers block`);
        else assert.equal(measurer.latest(), null, `${mode}: clears measurer when modal covers block`);
        nowMs += 1100;
        raf.flush();
        assert.equal(raf.frames.length, 0, `${mode}: idle after settle window expires`);
        return settingsPortal;
      };

      // Path 1: modal closes via childList removal from <body> (Probe D without even needing input events).
      const portal1 = mountAndExpireCover();
      env.body.classList.remove("bp3-overlay-open");
      bodyObserver.cb([{ addedNodes: [], removedNodes: [portal1] }]);
      nowMs += 16;
      raf.flush();
      stepEngine();
      if (mode === "lite") assert.notEqual(ctrl.overlay.style.display, "none", `${mode}: childList removal recovers caret`);
      else assert.ok(measurer.latest() && engine.animActive, `${mode}: childList removal recovers canvas caret`);
      raf.drain();

      // Path 2: modal closes via body class attribute change alone (persistent portal stays mounted).
      mountAndExpireCover();
      env.body.classList.remove("bp3-overlay-open");
      bodyObserver.cb([{ type: "attributes", target: env.body, attributeName: "class" }]);
      nowMs += 16;
      raf.flush();
      stepEngine();
      if (mode === "lite") assert.notEqual(ctrl.overlay.style.display, "none", `${mode}: body class removal recovers caret`);
      else assert.ok(measurer.latest() && engine.animActive, `${mode}: body class removal recovers canvas caret`);
      raf.drain();

      // Path 3: cover clears with no observer callback, then mouseup at the exact same caret index (proves lastSig was not cached while hidden).
      mountAndExpireCover();
      env.body.classList.remove("bp3-overlay-open");
      env.fireDoc("mouseup", { target: block });
      nowMs += 16;
      raf.flush();
      stepEngine();
      if (mode === "lite") assert.notEqual(ctrl.overlay.style.display, "none", `${mode}: mouseup at same index recovers caret`);
      else assert.ok(measurer.latest() && engine.animActive, `${mode}: mouseup at same index recovers canvas caret`);
      assert.equal(block.style.getPropertyValue("caret-color"), "transparent");

      ctrl.dispose();
    };

    if (mode === "canvas") {
      withStartedEngine(env, measurer, { settings: { smoothEnabled: true, hideNativeCaret: true } }, run);
    } else {
      run();
    }
  }
});

test("F3 empty palette portal shell: appending .rm-modal-portal--command-palette without .rm-command-palette does not hide or latch paletteOpen (lite and canvas)", () => {
  for (const mode of ["lite", "canvas"]) {
    const env = createFakeEnv();
    const raf = rafQueue(env.win);
    const modalPortal = makeChainNode({ className: "", parent: env.body });
    modalPortal.id = "rm-modal-portal";
    env.doc.setModalPortal(modalPortal);
    const measurer = makeMeasurer(env);
    const engine = mode === "canvas" ? makeFakeEngine(env, measurer) : null;
    const ctrl = mode === "lite"
      ? installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => ({ ...DEFAULTS }) })
      : installCanvasCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => ({ ...DEFAULTS, smoothEnabled: true }), getEngine: () => engine });

    const block = makeField({ tagName: "TEXTAREA", className: "rm-block__input", parent: env.body, doc: env.doc });
    env.doc.activeElement = block;
    env.fireDoc("focusin", { target: block });
    raf.drain();
    if (mode === "lite") assert.notEqual(ctrl.overlay.style.display, "none");
    else assert.ok(measurer.latest());

    // Blueprint appends an empty portal shell with no .rm-command-palette inside yet.
    const emptyShell = makeChainNode({ className: "bp3-portal rm-modal-portal--command-palette", parent: modalPortal });
    const portalObs = env.observers.find((o) => o.targets.some((t) => t.target === modalPortal));
    portalObs.cb([{ addedNodes: [emptyShell], removedNodes: [] }]);
    raf.drain();
    if (mode === "lite") assert.notEqual(ctrl.overlay.style.display, "none", `${mode}: empty shell does not hide caret`);
    else assert.ok(measurer.latest(), `${mode}: empty shell does not clear canvas caret`);

    // refresh() and typing still show the caret (paletteTrustQuery stayed true).
    ctrl.refresh();
    block.value += "x";
    block.selectionStart = block.value.length;
    block.selectionEnd = block.value.length;
    env.fireDoc("input", { target: block });
    raf.flush();
    if (mode === "lite") assert.notEqual(ctrl.overlay.style.display, "none", `${mode}: caret stays visible after refresh and typing`);
    else assert.ok(measurer.latest(), `${mode}: canvas caret stays visible after refresh and typing`);

    ctrl.dispose();
  }
});

test("F4 top-layer event filtering: <details> toggle and non-dialog close inside a modal dialog do not demote the caret; real [popover] toggle still does (lite and canvas)", () => {
  for (const mode of ["lite", "canvas"]) {
    const env = createFakeEnv();
    const raf = rafQueue(env.win);
    const measurer = makeMeasurer(env);
    const engine = mode === "canvas" ? makeFakeEngine(env, measurer) : null;
    const ctrl = mode === "lite"
      ? installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => ({ ...DEFAULTS, hideNativeCaret: true }) })
      : installCanvasCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => ({ ...DEFAULTS, smoothEnabled: true, hideNativeCaret: true }), getEngine: () => engine });
    const overlayEl = mode === "lite" ? ctrl.overlay : engine.canvasWrapper;

    const dialog = makeChainNode({
      tagName: "DIALOG",
      className: "strata-root",
      parent: env.body,
      matches: (sel) => sel === "dialog:modal",
    });
    env.topLayerStack.push(dialog);
    const details = makeChainNode({ tagName: "DETAILS", parent: dialog });
    const nonDialog = makeChainNode({ tagName: "DIV", parent: dialog });
    const dialogInput = makeField({ parent: dialog, doc: env.doc });

    env.doc.activeElement = dialogInput;
    env.fireDoc("focusin", { target: dialogInput });
    raf.drain();
    assert.equal(overlayEl.popoverOpen, true);
    assert.equal(dialogInput.style.getPropertyValue("caret-color"), "transparent");

    // <details> toggle inside modal dialog must be ignored.
    env.fireDoc("toggle", { target: details, bubbles: false });
    assert.equal(overlayEl.popoverOpen, true, `${mode}: <details> toggle does not demote caret`);
    assert.equal(overlayEl.hidePopoverCalls, 0);

    // Non-<dialog> close event must be ignored.
    env.fireDoc("close", { target: nonDialog, bubbles: false });
    assert.equal(overlayEl.popoverOpen, true, `${mode}: non-dialog close does not demote caret`);
    assert.equal(overlayEl.hidePopoverCalls, 0);

    // A real [popover] element toggling inside the dialog still demotes and re-promotes.
    const innerPop = makeChainNode({ tagName: "DIV", parent: dialog });
    innerPop.hasAttribute = (name) => name === "popover";
    env.fireDoc("toggle", { target: innerPop, bubbles: false });
    assert.equal(overlayEl.popoverOpen, false, `${mode}: real [popover] toggle demotes synchronously`);
    raf.drain();
    assert.equal(overlayEl.popoverOpen, true, `${mode}: re-promotes on next frame`);

    ctrl.dispose();
  }
});

test("F5 hasStylesheetHiddenCaret: matches block and demo textareas only, never rendered block divs or nested inputs", () => {
  const blockDiv = makeChainNode({ tagName: "DIV", className: "rm-block__input" });
  const nestedInput = makeField({ tagName: "INPUT", type: "text", parent: blockDiv });
  const blockInputEl = makeField({ tagName: "INPUT", type: "text", className: "rm-block__input" });
  const blockTextarea = makeField({ tagName: "TEXTAREA", className: "rm-block__input" });
  const blockById = makeField({ tagName: "TEXTAREA", id: "block-input-abc" });
  const demoTextarea = makeField({ tagName: "TEXTAREA", className: "cs-demo" });
  const demoInput = makeField({ tagName: "INPUT", className: "cs-demo" });

  assert.equal(hasStylesheetHiddenCaret(blockTextarea), true);
  assert.equal(hasStylesheetHiddenCaret(blockById), true);
  assert.equal(hasStylesheetHiddenCaret(demoTextarea), true);
  assert.equal(hasStylesheetHiddenCaret(blockDiv), false, "rendered block div is not hidden by stylesheet");
  assert.equal(hasStylesheetHiddenCaret(nestedInput), false, "input inside rendered block div is not hidden by stylesheet");
  assert.equal(hasStylesheetHiddenCaret(blockInputEl), false, "non-textarea with rm-block__input class is not hidden by stylesheet");
  assert.equal(hasStylesheetHiddenCaret(demoInput), false, "non-textarea with cs-demo class is not hidden by stylesheet");
});

test("F6 canvas range selection: reads measurer.latest() before hide() so --cs-selection-text keeps the host text colour without rewriting", () => {
  const env = createFakeEnv();
  const raf = rafQueue(env.win);
  // Dark text rgb(20,20,20) on dark box #1e293b -> glyphColorOn picks inverted rgb(235, 235, 235),
  // whereas missing text color would fall back to rgb(255, 255, 255).
  const measurer = makeMeasurer(env, { color: "rgb(20, 20, 20)" });
  const engine = makeFakeEngine(env, measurer, { settings: { smoothEnabled: true, colorLight: "#1e293b" } });

  const writes = [];
  const input = makeField({
    parent: env.body,
    doc: env.doc,
    onStyleWrite: (_op, k, v) => { if (k === "--cs-selection-text") writes.push(v); },
  });

  const follower = installCanvasCaret({
    doc: env.doc,
    win: env.win,
    measurer,
    getSettings: () => ({ ...DEFAULTS, smoothEnabled: true, colorLight: "#1e293b" }),
    getEngine: () => engine,
  });

  env.doc.activeElement = input;
  env.fireDoc("focusin", { target: input });
  raf.drain();
  assert.equal(input.style.getPropertyValue("--cs-selection-text"), "rgb(235, 235, 235)");
  assert.equal(writes.length, 1);

  input.selectionStart = 1;
  input.selectionEnd = 4;
  env.fireDoc("selectionchange", { target: input });
  raf.flush();
  assert.equal(measurer.latest(), null, "canvas hides on range selection");
  assert.equal(input.style.getPropertyValue("--cs-selection-text"), "rgb(235, 235, 235)", "selection text colour preserved");
  assert.equal(writes.length, 1, "no redundant --cs-selection-text rewrite");

  // A subsequent mouseup while selection stays 1..4 also preserves the text colour.
  env.fireDoc("mouseup", { target: input });
  raf.flush();
  assert.equal(input.style.getPropertyValue("--cs-selection-text"), "rgb(235, 235, 235)");
  assert.equal(writes.length, 1);

  follower.dispose();
});

test("N1 range selection: clears followed so unmounting the previous field or body mutations keep selection styling and active, and collapsing selection restores the caret (lite and canvas)", () => {
  for (const mode of ["lite", "canvas"]) {
    const env = createFakeEnv();
    const raf = rafQueue(env.win);
    const measurer = makeMeasurer(env);
    const engine = mode === "canvas" ? makeFakeEngine(env, measurer) : null;
    const ctrl = mode === "lite"
      ? installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => ({ ...DEFAULTS, hideNativeCaret: true }) })
      : installCanvasCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => ({ ...DEFAULTS, smoothEnabled: true, hideNativeCaret: true }), getEngine: () => engine });

    // 1. Focus blockA so followed === blockA.
    const blockA = makeField({ tagName: "TEXTAREA", className: "rm-block__input", parent: env.body, doc: env.doc });
    env.doc.activeElement = blockA;
    env.fireDoc("focusin", { target: blockA });
    raf.drain();
    assert.equal(ctrl.active, blockA);

    // 2. Focus inputB whose text is already selected (0..5).
    const inputB = makeField({ tagName: "INPUT", type: "text", parent: env.body, doc: env.doc });
    inputB.selectionStart = 0;
    inputB.selectionEnd = 5;
    env.doc.activeElement = inputB;
    env.fireDoc("focusout", { target: blockA, relatedTarget: inputB });
    env.fireDoc("focusin", { target: inputB });
    raf.flush();

    assert.equal(inputB.classList.contains("cs-sel"), true, `${mode}: inputB gets selection class`);
    assert.notEqual(inputB.style.getPropertyValue("--cs-selection"), "", `${mode}: inputB gets --cs-selection`);
    assert.equal(ctrl.active, inputB);
    if (mode === "lite") assert.equal(ctrl.overlay.style.display, "none");
    else assert.equal(measurer.latest(), null);

    // 3. Roam unmounts blockA; ResizeObserver fires for the disconnected previous field.
    blockA.isConnected = false;
    env.resizeObservers[0].fire(blockA, 0, 0);

    assert.equal(inputB.classList.contains("cs-sel"), true, `${mode}: selection class on inputB survives blockA unmount`);
    assert.notEqual(inputB.style.getPropertyValue("--cs-selection"), "", `${mode}: --cs-selection on inputB survives blockA unmount`);
    assert.notEqual(inputB.style.getPropertyValue("--cs-selection-text"), "", `${mode}: --cs-selection-text on inputB survives blockA unmount`);
    assert.equal(ctrl.active, inputB, `${mode}: active stays on inputB after blockA unmount`);

    // 4. Collapsing the selection in inputB brings the caret back.
    inputB.selectionStart = 5;
    inputB.selectionEnd = 5;
    env.fireDoc("selectionchange", { target: inputB });
    raf.flush();
    if (mode === "lite") assert.notEqual(ctrl.overlay.style.display, "none", `${mode}: caret returns when selection collapses`);
    else assert.notEqual(measurer.latest(), null, `${mode}: canvas caret returns when selection collapses`);
    assert.equal(inputB.style.getPropertyValue("caret-color"), "transparent");

    // 5. Connected previous field + Blueprint modal input with range selection + body class mutation.
    const blockC = makeField({ tagName: "TEXTAREA", className: "rm-block__input", parent: env.body, doc: env.doc });
    env.doc.activeElement = blockC;
    env.fireDoc("focusout", { target: inputB, relatedTarget: blockC });
    env.fireDoc("focusin", { target: blockC });
    raf.drain();

    const dialog = makeChainNode({ className: "bp3-dialog", parent: env.body });
    const modalInput = makeField({ parent: dialog, doc: env.doc });
    modalInput.selectionStart = 0;
    modalInput.selectionEnd = 5;
    env.body.classList.add("bp3-overlay-open");
    env.doc.activeElement = modalInput;
    env.fireDoc("focusout", { target: blockC, relatedTarget: modalInput });
    env.fireDoc("focusin", { target: modalInput });
    raf.flush();
    assert.equal(ctrl.active, modalInput);

    const bodyObserver = env.observers.find((o) => o.targets.some((t) => t.target === env.body));
    bodyObserver.cb([{ type: "attributes", target: env.body, attributeName: "class" }]);
    assert.equal(ctrl.active, modalInput, `${mode}: portalObserver does not clobber active to stale followed field`);

    ctrl.dispose();
  }
});

test("N2 portalObserver: resolves host context before coveredByPanel and acts on followed only when it is activeElement (lite and canvas)", () => {
  for (const mode of ["lite", "canvas"]) {
    const env = createFakeEnv();
    let nowMs = 100;
    env.win.performance = { now: () => nowMs };
    const raf = rafQueue(env.win);
    let inObserver = false;
    let syncMeasuresInObserver = 0;
    const measurer = makeMeasurer(env, {
      onMeasure: () => { if (inObserver) syncMeasuresInObserver += 1; },
    });
    const engine = mode === "canvas" ? makeFakeEngine(env, measurer) : null;
    const ctrl = mode === "lite"
      ? installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => ({ ...DEFAULTS, hideNativeCaret: true }) })
      : installCanvasCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => ({ ...DEFAULTS, smoothEnabled: true, hideNativeCaret: true }), getEngine: () => engine });

    const bodyObserver = env.observers.find((o) => o.targets.some((t) => t.target === env.body));

    // N2a: top-layer dialog field is exempt from blockedByPalette and coveredByPanel while Settings keeps bp3-overlay-open on body.
    env.body.classList.add("bp3-overlay-open");
    const palette = makeChainNode({ className: "rm-command-palette", parent: env.body });
    env.doc.setCommandPalette(palette);

    const strataDialog = makeChainNode({
      tagName: "DIALOG",
      className: "strata-root",
      parent: env.body,
      matches: (sel) => sel === "dialog:modal",
    });
    const innerPopover = env.doc.createElement("div");
    innerPopover.setAttribute("popover", "auto");
    innerPopover.parentElement = strataDialog;
    innerPopover.parentNode = strataDialog;
    const strataInput = makeField({ parent: strataDialog, doc: env.doc });

    env.doc.activeElement = strataInput;
    env.fireDoc("focusin", { target: strataInput });
    nowMs += 16;
    raf.flush();
    if (mode === "lite") assert.notEqual(ctrl.overlay.style.display, "none", `${mode}: top-layer dialog paints despite lingering palette`);
    else assert.notEqual(measurer.latest(), null, `${mode}: canvas top-layer dialog paints despite lingering palette`);
    env.doc.setCommandPalette(null);
    raf.drain();

    // N2b: painted top-layer field over bp3-overlay-open after resetHostCaches() gets no sync measure in portalObserver.
    env.fireDoc("toggle", { target: innerPopover, bubbles: false });
    inObserver = true;
    bodyObserver.cb([{ type: "attributes", target: env.body, attributeName: "class" }]);
    inObserver = false;
    assert.equal(syncMeasuresInObserver, 0, `${mode}: no synchronous measure inside portalObserver for top-layer field`);
    raf.drain();

    // N2c: synchronous focus move block -> palInput in same commit as palette mount does not clobber active.
    env.body.classList.remove("bp3-overlay-open");
    const block = makeField({ tagName: "TEXTAREA", className: "rm-block__input", parent: env.body, doc: env.doc });
    env.doc.activeElement = block;
    env.fireDoc("focusout", { target: strataInput, relatedTarget: block });
    env.fireDoc("focusin", { target: block });
    raf.drain();
    assert.equal(ctrl.active, block);

    const palInput = makeField({ parent: palette, doc: env.doc });
    env.doc.setCommandPalette(palette);
    env.body.classList.add("bp3-overlay-open");
    env.doc.activeElement = palInput;
    env.fireDoc("focusout", { target: block, relatedTarget: palInput });
    env.fireDoc("focusin", { target: palInput });
    assert.equal(ctrl.active, palInput);

    bodyObserver.cb([
      { addedNodes: [palette], removedNodes: [] },
      { type: "attributes", target: env.body, attributeName: "class" },
    ]);
    assert.equal(ctrl.active, palInput, `${mode}: portalObserver ignores stale followed when focus already moved`);

    ctrl.dispose();
  }
});

test("N3 window blur: cover recovery and refresh stay hidden while blurred without caching lastSig, window focus or disabling hideOnWindowBlur restores caret, and desktop app workaround stays intact (lite and canvas)", () => {
  for (const mode of ["lite", "canvas"]) {
    const env = createFakeEnv();
    let nowMs = 100;
    env.win.performance = { now: () => nowMs };
    const raf = rafQueue(env.win);
    let docHasFocus = true;
    env.doc.hasFocus = () => docHasFocus;
    let measures = 0;
    const measurer = makeMeasurer(env, { onMeasure: () => { measures += 1; } });
    const settings = { ...DEFAULTS, hideNativeCaret: true, hideOnWindowBlur: true, smoothEnabled: mode === "canvas" };
    const engine = mode === "canvas" ? makeFakeEngine(env, measurer, { settings }) : null;
    const ctrl = mode === "lite"
      ? installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings })
      : installCanvasCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings, getEngine: () => engine });

    // 1. Focus block while covered by bp3-overlay-open (settle active).
    env.body.classList.add("bp3-overlay-open");
    const block = makeField({ tagName: "TEXTAREA", className: "rm-block__input", parent: env.body, doc: env.doc });
    env.doc.activeElement = block;
    env.fireDoc("focusin", { target: block });
    nowMs += 16;
    raf.flush();
    assert.equal(measures, 0);

    // 2. Window blurs while cover is still closing.
    docHasFocus = false;
    env.fireWin("blur");

    // 3. Cover finishes closing while window is still blurred -> settle recovery must NOT paint.
    env.body.classList.remove("bp3-overlay-open");
    nowMs += 16;
    raf.flush();
    if (mode === "lite") assert.equal(ctrl.overlay.style.display, "none", `${mode}: stays hidden after cover closes while blurred`);
    else assert.equal(measurer.latest(), null, `${mode}: canvas stays hidden after cover closes while blurred`);
    assert.equal(block.style.getPropertyValue("caret-color"), "", `${mode}: no native hide or fallback override while blurred`);
    assert.equal(raf.frames.length, 0, `${mode}: settle stops while blurred`);
    assert.equal(measures, 0, `${mode}: does not measure while blurred`);

    // 4. refresh() while blurred also stays hidden and does not cache lastSig.
    ctrl.refresh();
    if (mode === "lite") assert.equal(ctrl.overlay.style.display, "none", `${mode}: refresh stays hidden while blurred`);
    else assert.equal(measurer.latest(), null, `${mode}: canvas refresh stays hidden while blurred`);
    assert.equal(measures, 0);

    // 5. Window focus restores the caret without skipping on a cached signature.
    docHasFocus = true;
    env.fireWin("focus");
    nowMs += 16;
    raf.flush();
    if (mode === "lite") assert.notEqual(ctrl.overlay.style.display, "none", `${mode}: window focus paints caret`);
    else assert.notEqual(measurer.latest(), null, `${mode}: window focus paints canvas caret`);
    assert.equal(block.style.getPropertyValue("caret-color"), "transparent");

    // 6. Turning hideOnWindowBlur off while blurred and calling refresh() paints immediately.
    docHasFocus = false;
    env.fireWin("blur");
    settings.hideOnWindowBlur = false;
    if (engine) engine.settings.hideOnWindowBlur = false;
    ctrl.refresh();
    if (mode === "lite") assert.notEqual(ctrl.overlay.style.display, "none", `${mode}: disabling hideOnWindowBlur paints on refresh`);
    else assert.notEqual(measurer.latest(), null, `${mode}: disabling hideOnWindowBlur paints canvas on refresh`);

    // 7. Electron desktop app workaround: document.hasFocus() === false while visible & not blurred still paints.
    settings.hideOnWindowBlur = true;
    if (engine) engine.settings.hideOnWindowBlur = true;
    env.fireWin("focus");
    env.body.classList.add("is-desktop-app");
    docHasFocus = false;
    ctrl.refresh();
    if (mode === "lite") assert.notEqual(ctrl.overlay.style.display, "none", `${mode}: desktop app paints despite doc.hasFocus() === false`);
    else assert.notEqual(measurer.latest(), null, `${mode}: desktop app canvas paints despite doc.hasFocus() === false`);

    ctrl.dispose();
  }
});

test("window blur safety net: a real key or click while the window is still marked blurred brings the caret back; an untrusted event and a selectionchange do not (lite and canvas)", () => {
  for (const mode of ["lite", "canvas"]) {
    const env = createFakeEnv();
    let nowMs = 100;
    env.win.performance = { now: () => nowMs };
    const raf = rafQueue(env.win);
    const measurer = makeMeasurer(env);
    const settings = { ...DEFAULTS, hideNativeCaret: true, hideOnWindowBlur: true, smoothEnabled: mode === "canvas" };
    const engine = mode === "canvas" ? makeFakeEngine(env, measurer, { settings }) : null;
    const ctrl = mode === "lite"
      ? installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings })
      : installCanvasCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings, getEngine: () => engine });
    const shown = () => (mode === "lite" ? ctrl.overlay.style.display !== "none" : measurer.latest() !== null);
    const frame = () => {
      nowMs += 16;
      raf.flush();
    };

    const block = makeField({ tagName: "TEXTAREA", className: "rm-block__input", parent: env.body, doc: env.doc });
    env.doc.activeElement = block;
    env.fireDoc("focusin", { target: block });
    frame();
    assert.equal(shown(), true, `${mode}: caret shows in the focused block`);

    // The window reports blur and no focus event ever follows.
    env.fireWin("blur");
    assert.equal(shown(), false, `${mode}: hidden on window blur`);

    env.fireDoc("selectionchange", { isTrusted: true });
    frame();
    assert.equal(shown(), false, `${mode}: a selectionchange is not proof of focus`);

    env.fireDoc("keyup", { key: "ArrowLeft", target: block });
    frame();
    assert.equal(shown(), false, `${mode}: an untrusted keyup does not clear the blur`);

    env.fireDoc("keyup", { key: "ArrowLeft", target: block, isTrusted: true });
    frame();
    assert.equal(shown(), true, `${mode}: a real keyup brings the caret back`);
    assert.equal(block.style.getPropertyValue("caret-color"), "transparent", `${mode}: one caret, the browser caret is hidden again`);

    env.fireWin("blur");
    assert.equal(shown(), false);
    env.fireDoc("input", { target: block, isTrusted: true });
    frame();
    assert.equal(shown(), true, `${mode}: a real input event brings the caret back`);

    env.fireWin("blur");
    assert.equal(shown(), false);
    env.fireDoc("mouseup", { target: block, isTrusted: true });
    frame();
    assert.equal(shown(), true, `${mode}: a real click brings the caret back`);

    ctrl.dispose();
  }
});

test("Part A: selectionColorEnabled applies selection colour (with opacity) in native, lite and canvas modes, and follows theme and settings changes while selected", () => {
  for (const mode of ["native", "lite", "canvas"]) {
    const env = createFakeEnv();
    const raf = rafQueue(env.win);
    const measurer = makeMeasurer(env);
    let settings = {
      ...DEFAULTS,
      cursorStyle: mode === "native" ? "Line" : "Box",
      glow: mode !== "native",
      smoothEnabled: mode === "canvas",
      colorDark: "#39ff14",
      colorLight: "#112233",
      selectionColorEnabled: false,
      selectionColorDark: "#ff2d55",
      selectionColorLight: "#0055cc",
      cursorOpacity: 1,
    };
    const engine = mode === "canvas" ? makeFakeEngine(env, measurer, { settings }) : null;
    const ctrl = mode === "native"
      ? installNativeCaret({ doc: env.doc, win: env.win, getSettings: () => settings })
      : mode === "lite"
        ? installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings })
        : installCanvasCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings, getEngine: () => engine });

    const field = makeField({ tagName: "TEXTAREA", className: "rm-block__input", parent: env.body, doc: env.doc });
    field.value = "abcdef";
    field.selectionStart = 3;
    field.selectionEnd = 6;
    env.doc.activeElement = field;
    env.fireDoc("focusin", { target: field });
    raf.flush();

    assert.equal(field.style.getPropertyValue("--cs-selection"), "#112233", `${mode}: off uses light caret colour`);

    // Enable selection colour via settings update without a new selection.
    settings = { ...settings, selectionColorEnabled: true };
    ctrl.refresh();
    raf.flush();
    assert.equal(field.style.getPropertyValue("--cs-selection"), "#0055cc", `${mode}: on uses selectionColorLight`);

    // Apply opacity to selection colour the same way caret colour gets it.
    settings = { ...settings, cursorOpacity: 0.5 };
    ctrl.refresh();
    raf.flush();
    assert.equal(field.style.getPropertyValue("--cs-selection"), "rgba(0, 85, 204, 0.5)", `${mode}: opacity applied to light selection colour`);

    const fireThemeMutation = (target) => {
      let delivered = false;
      for (const obs of env.observers) {
        if (obs.targets.some((t) => t.target === target && t.opts?.attributes)) {
          obs.cb([{ type: "attributes", target, attributeName: "class", addedNodes: [], removedNodes: [] }]);
          delivered = true;
        }
      }
      assert.equal(delivered, true, `${mode}: theme observer watches ${target === env.documentElement ? "documentElement" : "body"}`);
    };

    // Theme flip on documentElement (bp3-dark) while text remains selected.
    env.documentElement.classList.add("bp3-dark");
    fireThemeMutation(env.documentElement);
    raf.flush();
    assert.equal(field.style.getPropertyValue("--cs-selection"), "rgba(255, 45, 85, 0.5)", `${mode}: theme flip to dark updates selection colour without new selection`);

    // Theme flip back to light via body class removal/addition.
    env.documentElement.classList.remove("bp3-dark");
    env.body.classList.add("rm-dark-theme");
    fireThemeMutation(env.documentElement);
    raf.flush();
    assert.equal(field.style.getPropertyValue("--cs-selection"), "rgba(255, 45, 85, 0.5)", `${mode}: still dark via body class`);

    env.body.classList.remove("rm-dark-theme");
    fireThemeMutation(env.body);
    raf.flush();
    assert.equal(field.style.getPropertyValue("--cs-selection"), "rgba(0, 85, 204, 0.5)", `${mode}: body class removal flips back to light`);

    // Turning selectionColorEnabled back off returns to caret colour with opacity.
    settings = { ...settings, selectionColorEnabled: false };
    ctrl.refresh();
    raf.flush();
    assert.equal(field.style.getPropertyValue("--cs-selection"), "rgba(17, 34, 51, 0.5)", `${mode}: off restores caret colour with opacity`);

    ctrl.dispose();
  }
});

test("F2: low-alpha selection blends over theme surface for text contrast, and gradient first stop drives selection and compose caret when selectionColorEnabled is off", () => {
  for (const mode of ["native", "lite", "canvas"]) {
    const env = createFakeEnv();
    env.documentElement.classList.add("bp3-dark");
    const raf = rafQueue(env.win);
    const measurer = makeMeasurer(env);
    let settings = {
      ...DEFAULTS,
      cursorStyle: mode === "native" ? "Line" : "Box",
      glow: mode !== "native",
      smoothEnabled: mode === "canvas",
      colorDark: "#39ff14",
      colorLight: "#112233",
      gradientEnabled: false,
      gradientDark1: "#ff2e88",
      gradientLight1: "#0077cc",
      selectionColorEnabled: true,
      selectionColorDark: "#ffd166",
      selectionColorLight: "#111111",
      cursorOpacity: 0.15,
    };
    const engine = mode === "canvas" ? makeFakeEngine(env, measurer, { settings }) : null;
    const ctrl = mode === "native"
      ? installNativeCaret({ doc: env.doc, win: env.win, getSettings: () => settings })
      : mode === "lite"
        ? installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings })
        : installCanvasCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings, getEngine: () => engine });

    const field = makeField({ tagName: "TEXTAREA", className: "rm-block__input", parent: env.body, doc: env.doc });
    field.value = "abcdef";
    field.selectionStart = 0;
    field.selectionEnd = 4;
    env.doc.activeElement = field;
    env.fireDoc("focusin", { target: field });
    raf.flush();

    // Dark theme + low opacity bright yellow (#ffd166 at 0.15): blended surface is dark, so text stays light!
    assert.equal(field.style.getPropertyValue("--cs-selection"), "rgba(255, 209, 102, 0.15)", `${mode}: low-alpha dark selection bg`);
    const darkSelText = field.style.getPropertyValue("--cs-selection-text");
    assert.notEqual(darkSelText, "rgb(0, 0, 0)", `${mode}: dark low-alpha text must not be black`);
    assert.notEqual(darkSelText, "rgb(30, 23, 18)", `${mode}: dark low-alpha text must not invert to near-black`);
    const darkRgb = darkSelText.match(/\d+/g).map(Number);
    assert.ok(darkRgb[0] > 200 && darkRgb[1] > 200 && darkRgb[2] > 200, `${mode}: dark low-alpha text stays bright (${darkSelText})`);

    // Light theme + low opacity dark highlight (#111111 at 0.15): blended surface is light, so text stays dark!
    env.documentElement.classList.remove("bp3-dark");
    ctrl.refresh();
    raf.flush();
    assert.equal(field.style.getPropertyValue("--cs-selection"), "rgba(17, 17, 17, 0.15)", `${mode}: low-alpha light selection bg`);
    const lightSelText = field.style.getPropertyValue("--cs-selection-text");
    const lightRgb = lightSelText.match(/\d+/g).map(Number);
    assert.ok(lightRgb[0] < 60 && lightRgb[1] < 60 && lightRgb[2] < 60, `${mode}: light low-alpha text stays dark (${lightSelText})`);

    // Gradient on + selectionColorEnabled off: uses gradient's first stop for the theme (and selectionColorEnabled still wins when on).
    env.documentElement.classList.add("bp3-dark");
    settings = { ...settings, cursorOpacity: 1, gradientEnabled: true, selectionColorEnabled: false };
    ctrl.refresh();
    raf.flush();
    assert.equal(field.style.getPropertyValue("--cs-selection"), "#ff2e88", `${mode}: dark gradient first stop drives selection`);

    env.documentElement.classList.remove("bp3-dark");
    ctrl.refresh();
    raf.flush();
    assert.equal(field.style.getPropertyValue("--cs-selection"), "#0077cc", `${mode}: light gradient first stop drives selection`);

    // Selection colour enabled beats gradient first stop.
    settings = { ...settings, selectionColorEnabled: true };
    ctrl.refresh();
    raf.flush();
    assert.equal(field.style.getPropertyValue("--cs-selection"), "#111111", `${mode}: selectionColorEnabled overrides gradient first stop`);

    // IME compose caret in lite/canvas uses gradient first stop when gradientEnabled is on.
    if (mode !== "native") {
      env.documentElement.classList.add("bp3-dark");
      settings = { ...settings, selectionColorEnabled: false };
      field.selectionStart = 2;
      field.selectionEnd = 2;
      env.fireDoc("compositionstart", { target: field });
      assert.equal(field.style.getPropertyValue("caret-color"), "#ff2e88", `${mode}: IME compose caret uses gradient first stop`);
      env.fireDoc("compositionend", { target: field });
    }

    ctrl.dispose();
  }
});

test("Part B2: occlusion guard checks elementFromPoint on field's root once per update, falls back when covered, recovers without a key, and skips probe when blocked", () => {
  for (const mode of ["lite", "canvas"]) {
    const env = createFakeEnv();
    const raf = rafQueue(env.win);
    const measurer = makeMeasurer(env);
    let overlayWritesThisUpdate = 0;
    let overlayEl = null;
    const origCreateEl = env.doc.createElement.bind(env.doc);
    env.doc.createElement = (tag) => {
      const el = origCreateEl(tag);
      const baseStyle = el.style;
      el.style = new Proxy(baseStyle, {
        set(target, prop, value) {
          if (overlayEl && el === overlayEl) overlayWritesThisUpdate += 1;
          target[prop] = value;
          return true;
        },
      });
      return el;
    };
    const settings = { ...DEFAULTS, hideNativeCaret: true, hideOnWindowBlur: true, smoothEnabled: mode === "canvas" };
    const engine = mode === "canvas" ? makeFakeEngine(env, measurer, { settings }) : null;
    const ctrl = mode === "lite"
      ? installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings })
      : installCanvasCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings, getEngine: () => engine });
    overlayEl = mode === "lite" ? ctrl.overlay : null;
    const shown = () => (mode === "lite" ? ctrl.overlay.style.display !== "none" : measurer.latest() !== null);

    const blockBox = { left: 100, top: 200, width: 300, height: 30, right: 400, bottom: 230 };
    const block = makeField({
      tagName: "TEXTAREA",
      className: "rm-block__input",
      parent: env.body,
      doc: env.doc,
      box: blockBox,
    });
    const childOfBlock = { nodeType: 1, parentNode: block, parentElement: block, style: {} };
    block.contains = (node) => node === block || node === childOfBlock;
    const cover = makeChainNode({ className: "cs-studio-preview", parent: env.body });
    const transparentOverlay = { nodeType: 1, style: { pointerEvents: "none" } };

    // Coordinate-aware elementFromPoint honoring viewport bounds, bounding boxes, and pointer-events: none.
    const layers = [];
    const probeCalls = [];
    let writesBeforeProbe = 0;
    const containsPoint = (b, x, y) => x >= b.left && x <= b.right && y >= b.top && y <= b.bottom;
    env.doc.elementFromPoint = (x, y) => {
      writesBeforeProbe = overlayWritesThisUpdate;
      probeCalls.push({ x, y });
      if (x < 0 || y < 0 || x >= env.win.innerWidth || y >= env.win.innerHeight) return null;
      for (let i = layers.length - 1; i >= 0; i -= 1) {
        const entry = layers[i];
        if (!entry.active) continue;
        if (entry.el.style?.pointerEvents === "none") continue;
        const b = typeof entry.box === "function" ? entry.box() : entry.box;
        if (containsPoint(b, x, y)) return entry.el;
      }
      return null;
    };

    const blockLayer = { el: block, box: () => block.getBoundingClientRect(), active: true };
    const childLayer = { el: childOfBlock, box: () => block.getBoundingClientRect(), active: false };
    const coverLayer = { el: cover, box: { left: 80, top: 180, right: 420, bottom: 250 }, active: false };
    const transparentLayer = { el: transparentOverlay, box: { left: 0, top: 0, right: 1200, bottom: 700 }, active: true };
    layers.push(blockLayer, childLayer, coverLayer, transparentLayer);

    // 1. elementFromPoint skips pointer-events: none overlay and hits field at caret point -> painted, 1 probe, read-before-write.
    overlayWritesThisUpdate = 0;
    env.doc.activeElement = block;
    env.fireDoc("focusin", { target: block });
    raf.flush();
    assert.equal(shown(), true, `${mode}: paints when elementFromPoint returns field`);
    assert.equal(probeCalls.length, 1, `${mode}: exactly one elementFromPoint per update`);
    assert.equal(writesBeforeProbe, 0, `${mode}: elementFromPoint runs in read phase before overlay style writes`);
    if (mode === "lite") assert.ok(overlayWritesThisUpdate > 0, "lite: overlay style writes occurred after the hit test");
    assert.ok(probeCalls[0].x >= blockBox.left + 1 && probeCalls[0].x <= blockBox.right - 1, `${mode}: probe x clamped inside field`);
    assert.ok(probeCalls[0].y >= blockBox.top + 1 && probeCalls[0].y <= blockBox.bottom - 1, `${mode}: probe y clamped inside field`);
    assert.equal(block.style.getPropertyValue("caret-color"), "transparent");

    // 2. elementFromPoint hits a child inside the field -> painted.
    probeCalls.length = 0;
    childLayer.active = true;
    ctrl.refresh();
    assert.equal(shown(), true, `${mode}: paints when elementFromPoint returns a child of the field`);
    assert.equal(probeCalls.length, 1);
    childLayer.active = false;

    // 3. Cover box positioned over the caret point -> hidden, fallback caret shown.
    probeCalls.length = 0;
    coverLayer.active = true;
    ctrl.refresh();
    assert.equal(shown(), false, `${mode}: hidden when covered by another element`);
    assert.equal(block.style.getPropertyValue("caret-color"), "auto", `${mode}: fallback caret shown when covered`);
    assert.equal(probeCalls.length, 1);

    // 4. Point outside viewport -> elementFromPoint returns null -> treated as covered, fallback caret shown.
    probeCalls.length = 0;
    coverLayer.active = false;
    blockLayer.active = false;
    ctrl.refresh();
    assert.equal(shown(), false, `${mode}: null treated as covered`);
    assert.equal(block.style.getPropertyValue("caret-color"), "auto");
    assert.equal(probeCalls.length, 1);
    blockLayer.active = true;

    // 5. Recovery when scrolled out from under the cover (cover stays at top 180..250, block moves to top 300..330).
    coverLayer.active = true;
    ctrl.refresh();
    assert.equal(shown(), false);
    probeCalls.length = 0;
    block.getBoundingClientRect = () => ({ left: 100, top: 300, width: 300, height: 30, right: 400, bottom: 330 });
    env.fireWin("scroll", { target: env.doc });
    raf.flush();
    assert.equal(shown(), true, `${mode}: recovers when scrolled out from under cover without a key press`);
    assert.equal(block.style.getPropertyValue("caret-color"), "transparent", `${mode}: fallback caret removed when uncovered`);
    assert.equal(probeCalls.length, 1);
    assert.ok(probeCalls[0].y >= 301 && probeCalls[0].y <= 329, `${mode}: probe tracks scrolled field coordinates`);

    // 6. Recovery when a cover mounted on body is removed (no key press needed).
    block.getBoundingClientRect = () => blockBox;
    ctrl.refresh();
    assert.equal(shown(), false);
    assert.equal(block.style.getPropertyValue("caret-color"), "auto");
    probeCalls.length = 0;
    coverLayer.active = false;
    const bodyObserver = env.observers.find((o) => o.targets.some((t) => t.target === env.body));
    bodyObserver.cb([{ addedNodes: [], removedNodes: [cover] }]);
    raf.flush();
    assert.equal(shown(), true, `${mode}: recovers when cover is removed from body without a key press`);
    assert.equal(block.style.getPropertyValue("caret-color"), "transparent");
    assert.equal(probeCalls.length, 1);

    // 7. No elementFromPoint reading when blocked for another reason:
    // (a) covered by panel (Studio open)
    probeCalls.length = 0;
    env.body.classList.add("cs-studio-open");
    ctrl.refresh();
    assert.equal(probeCalls.length, 0, `${mode}: no probe when covered by panel`);
    env.body.classList.remove("cs-studio-open");

    // (b) command palette open
    const palette = makeChainNode({ className: "rm-command-palette", parent: env.body });
    env.doc.setCommandPalette(palette);
    probeCalls.length = 0;
    ctrl.refresh();
    assert.equal(probeCalls.length, 0, `${mode}: no probe when command palette is open`);
    env.doc.setCommandPalette(null);

    // (c) range selection
    block.selectionStart = 1;
    block.selectionEnd = 3;
    probeCalls.length = 0;
    ctrl.refresh();
    assert.equal(probeCalls.length, 0, `${mode}: no probe during range selection`);
    block.selectionStart = 1;
    block.selectionEnd = 1;

    // (d) composition
    env.fireDoc("compositionstart", { target: block });
    probeCalls.length = 0;
    env.fireDoc("input", { target: block });
    raf.flush();
    assert.equal(probeCalls.length, 0, `${mode}: no probe during composition`);
    env.fireDoc("compositionend", { target: block });
    raf.flush();

    // (e) window in background
    env.fireWin("blur");
    probeCalls.length = 0;
    ctrl.refresh();
    assert.equal(probeCalls.length, 0, `${mode}: no probe while window is blurred`);
    env.fireWin("focus");
    raf.flush();

    // 8. Shadow root: uses field.getRootNode().elementFromPoint, not document.elementFromPoint, and clamps probe 1px inside box.
    const shadowCalls = [];
    const shadowBox = { left: 50, top: 80, width: 100, height: 24, right: 150, bottom: 104 };
    const shadowRoot = {
      elementFromPoint(x, y) {
        shadowCalls.push({ x, y });
        return containsPoint(shadowBox, x, y) ? shadowField : null;
      },
    };
    const shadowField = makeField({
      tagName: "INPUT",
      parent: env.body,
      doc: env.doc,
      box: shadowBox,
    });
    shadowField.getRootNode = () => shadowRoot;
    const origMeasure = measurer.measure.bind(measurer);
    measurer.measure = (el) => {
      const r = origMeasure(el);
      if (el === shadowField) return { ...r, x: 50, y: 80, width: 0, height: 0 };
      return r;
    };
    probeCalls.length = 0;
    env.doc.activeElement = shadowField;
    env.fireDoc("focusin", { target: shadowField });
    raf.flush();
    assert.equal(shown(), true, `${mode}: shadow root field paints when shadowRoot.elementFromPoint returns field`);
    assert.equal(probeCalls.length, 0, `${mode}: document.elementFromPoint not called for shadow-root field`);
    assert.equal(shadowCalls.length, 1);
    assert.deepEqual(shadowCalls[0], { x: 51, y: 81 }, `${mode}: probe point clamped 1px inside field box`);

    // 9. Studio colour field scrolled under pinned preview + Studio preview itself.
    measurer.measure = origMeasure;
    const studio = makeChainNode({ className: "cs-studio", parent: env.body });
    const previewCard = makeChainNode({ className: "cs-studio-preview", parent: studio });
    const previewDemoBox = { left: 100, top: 40, width: 300, height: 70, right: 400, bottom: 110 };
    const previewDemo = makeField({ tagName: "TEXTAREA", className: "cs-demo", parent: previewCard, doc: env.doc, box: previewDemoBox });
    const hexFieldBox = { left: 100, top: 80, width: 180, height: 28, right: 280, bottom: 108 };
    const hexField = makeField({ tagName: "INPUT", parent: studio, doc: env.doc, box: hexFieldBox });
    env.body.classList.add("cs-studio-open");

    layers.push(
      { el: hexField, box: hexFieldBox, active: true },
      { el: previewCard, box: { left: 80, top: 20, right: 440, bottom: 130 }, active: true },
      { el: previewDemo, box: previewDemoBox, active: true },
    );
    env.doc.activeElement = previewDemo;
    env.fireDoc("focusin", { target: previewDemo });
    raf.flush();
    assert.equal(shown(), true, `${mode}: Studio preview paints when uncovered`);

    // Focus hexField scrolled under previewCard (top 80..108 sits under previewCard 20..130 and previewDemo 40..110) -> hidden.
    env.doc.activeElement = hexField;
    env.fireDoc("focusin", { target: hexField });
    raf.flush();
    assert.equal(shown(), false, `${mode}: Studio hex field scrolled under pinned preview does not paint over preview`);
    assert.equal(hexField.style.getPropertyValue("caret-color"), "", `${mode}: hex field keeps browser caret`);

    ctrl.dispose();
  }
});

test("D2: stackingZIndex counts static flex/grid items with z-index in lite, canvas, and shouldIgnoreTopbar, and ignores static non-flex/grid items", () => {
  for (const display of ["flex", "inline-flex", "grid", "inline-grid"]) {
    const env = createFakeEnv();
    const raf = rafQueue(env.win);
    const measurer = makeMeasurer(env);
    const container = makeChainNode({ className: "ext-layout", parent: env.body });
    const item = makeChainNode({ className: "ext-panel", parent: container });
    env.styles.set(container, { display, position: "static", zIndex: "auto", overflowX: "visible", overflowY: "visible" });
    env.styles.set(item, { display: "block", position: "static", zIndex: "500", overflowX: "visible", overflowY: "visible" });
    const input = makeField({ parent: item, doc: env.doc, box: { left: 20, top: 10, width: 200, height: 24 } });

    // Lite mode raises overlay to 501.
    const lite = installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => ({ ...DEFAULTS }) });
    env.doc.activeElement = input;
    env.fireDoc("focusin", { target: input });
    raf.flush();
    assert.equal(lite.overlay.style.zIndex, "501", `${display}: lite overlay raised above static flex/grid item`);
    lite.dispose();

    // Canvas mode raises wrapper to 501 and ignores topbar (z-index 10 < 500).
    const topbar = makeChainNode({
      className: "rm-topbar",
      parent: env.body,
      box: { left: 0, top: 0, width: 800, height: 45 },
    });
    env.styles.set(topbar, { position: "fixed", zIndex: "10", overflowX: "visible", overflowY: "visible" });
    env.doc.setTopbar(topbar);
    const engine = new CursorEngine({ settings: { ...DEFAULTS, smoothEnabled: true }, doc: env.doc, measurer });
    const clip = getCaretClipRect(engine, env.doc, input);
    assert.equal(clip.top, 0, `${display}: canvas ignores topbar when static flex/grid item z-index exceeds topbar`);
  }

  // Static item inside display:block does NOT count z-index.
  const env = createFakeEnv();
  const raf = rafQueue(env.win);
  const measurer = makeMeasurer(env);
  const blockContainer = makeChainNode({ className: "plain-block", parent: env.body });
  const staticChild = makeChainNode({ className: "ignored-z", parent: blockContainer });
  env.styles.set(blockContainer, { display: "block", position: "static", zIndex: "auto", overflowX: "visible", overflowY: "visible" });
  env.styles.set(staticChild, { display: "block", position: "static", zIndex: "500", overflowX: "visible", overflowY: "visible" });
  const input = makeField({ parent: staticChild, doc: env.doc });
  const lite = installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => ({ ...DEFAULTS }) });
  env.doc.activeElement = input;
  env.fireDoc("focusin", { target: input });
  raf.flush();
  assert.equal(lite.overlay.style.zIndex, "40", "static non-flex/grid z-index is ignored");
  lite.dispose();
});

test("D4: readonly and disabled fields are not caret hosts, and a field becoming readonly while focused stops painting and restores caret-color and selection", () => {
  assert.equal(isTextTarget({ tagName: "INPUT", type: "text", readOnly: true }), false);
  assert.equal(isTextTarget({ tagName: "INPUT", type: "text", disabled: true }), false);
  assert.equal(isTextTarget({ tagName: "TEXTAREA", readOnly: true }), false);
  assert.equal(isTextTarget({ tagName: "TEXTAREA", disabled: true }), false);
  // Property-only check on the hot path: never calls hasAttribute or matches.
  let domQueries = 0;
  assert.equal(isTextTarget({
    tagName: "TEXTAREA",
    readOnly: false,
    disabled: false,
    hasAttribute: () => { domQueries += 1; return false; },
    matches: () => { domQueries += 1; return false; },
  }), true);
  assert.equal(domQueries, 0, "isTextTarget uses property reads, never hasAttribute or matches");

  for (const mode of ["native", "lite", "canvas"]) {
    const env = createFakeEnv();
    const raf = rafQueue(env.win);
    const measurer = makeMeasurer(env);
    const settings = { ...DEFAULTS, cursorStyle: mode === "native" ? "Line" : "Box", glow: mode !== "native", smoothEnabled: mode === "canvas" };
    const engine = mode === "canvas" ? makeFakeEngine(env, measurer, { settings }) : null;
    const ctrl = mode === "native"
      ? installNativeCaret({ doc: env.doc, win: env.win, getSettings: () => settings })
      : mode === "lite"
        ? installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings })
        : installCanvasCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings, getEngine: () => engine });

    // Focusing an already-readonly input does not paint, hide caret-color, or tint selection.
    const ro = makeField({ tagName: "INPUT", parent: env.body, doc: env.doc });
    ro.readOnly = true;
    env.doc.activeElement = ro;
    env.fireDoc("focusin", { target: ro });
    raf.flush();
    assert.equal(ro.style.getPropertyValue("caret-color"), "", `${mode}: readonly caret-color untouched`);
    assert.equal(ro.style.getPropertyValue("--cs-selection"), "", `${mode}: readonly selection untouched`);
    if (mode === "lite") assert.equal(ctrl.overlay.style.display, "none");
    if (mode === "canvas") assert.equal(measurer.latest(), null);

    // Focus an editable input, then mark it readonly while focused -> next update stops painting and clears styles.
    const field = makeField({ tagName: "INPUT", parent: env.body, doc: env.doc });
    env.doc.activeElement = field;
    env.fireDoc("focusin", { target: field });
    raf.flush();
    assert.ok(field.style.getPropertyValue("--cs-selection"), `${mode}: editable field gets selection tint`);

    field.readOnly = true;
    if (mode === "native") {
      ctrl.refresh();
    } else {
      env.fireDoc("keyup", { key: "ArrowRight", target: field });
      raf.flush();
    }
    assert.equal(field.style.getPropertyValue("caret-color"), "", `${mode}: becoming readonly clears caret-color`);
    assert.equal(field.style.getPropertyValue("--cs-selection"), "", `${mode}: becoming readonly clears selection tint`);
    if (mode === "lite") assert.equal(ctrl.overlay.style.display, "none", `${mode}: becoming readonly hides lite overlay`);
    if (mode === "canvas") assert.equal(measurer.latest(), null, `${mode}: becoming readonly clears canvas measurer`);

    ctrl.dispose();
  }
});

test("D10: canvas mode draws a keystroke in the same frame as the measure with 1 measure, 1 draw, and 1 scroller clip read", () => {
  const env = createFakeEnv();
  let nowMs = 1000;
  const origNow = performance.now;
  const origRaf = globalThis.requestAnimationFrame;
  const origCaf = globalThis.cancelAnimationFrame;

  // Strict FIFO rAF queue shared by both windowRef (follower) and globalThis (CursorEngine).
  let nextId = 1;
  const queue = new Map();
  const cancelled = new Set();
  const enqueue = (fn) => {
    const id = nextId++;
    queue.set(id, fn);
    return id;
  };
  const cancel = (id) => {
    queue.delete(id);
    cancelled.add(id);
  };
  const runOneFrame = (stepMs = 16) => {
    nowMs += stepMs;
    const entries = [...queue.entries()];
    queue.clear();
    cancelled.clear();
    for (const [id, fn] of entries) {
      if (!cancelled.has(id)) fn();
    }
  };

  env.win.requestAnimationFrame = enqueue;
  env.win.cancelAnimationFrame = cancel;
  env.win.performance = { now: () => nowMs };
  globalThis.requestAnimationFrame = enqueue;
  globalThis.cancelAnimationFrame = cancel;
  performance.now = () => nowMs;

  let scrollerReads = 0;
  const scroller = makeChainNode({
    className: "roam-article",
    parent: env.body,
    box: { left: 0, top: 45, right: 1000, bottom: 700, width: 1000, height: 655 },
  });
  const baseScrollerBox = scroller.getBoundingClientRect;
  scroller.getBoundingClientRect = () => {
    scrollerReads += 1;
    return baseScrollerBox();
  };
  env.styles.set(scroller, { position: "relative", zIndex: "auto", overflowX: "auto", overflowY: "auto" });

  const block = makeField({
    tagName: "TEXTAREA",
    className: "rm-block__input",
    parent: scroller,
    doc: env.doc,
    box: { left: 100, top: 100, width: 400, height: 40 },
  });
  block.value = "a";
  block.selectionStart = 1;
  block.selectionEnd = 1;

  let measureCount = 0;
  let latestRect = null;
  const subs = new Set();
  const measurer = {
    measure(el) {
      measureCount += 1;
      const b = el.getBoundingClientRect();
      const rect = {
        x: b.left + (el.selectionStart || 0) * 12,
        y: b.top + 8,
        width: 8,
        height: 19,
        visible: true,
        glyph: "",
        color: "rgb(225, 232, 237)",
        fontSize: "14px",
        fontFamily: "Inter",
        box: b,
        el,
        pos: el.selectionStart ?? 0,
      };
      latestRect = rect;
      for (const fn of subs) fn(rect);
      return rect;
    },
    latest() { return latestRect; },
    clear() { latestRect = null; for (const fn of subs) fn(null); },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    invalidate() {},
  };

  const drawnX = [];
  const engine = new CursorEngine({
    settings: { ...DEFAULTS, cursorStyle: "Box", smoothEnabled: false, flameTrail: true, blinkingEnabled: false },
    doc: env.doc,
    measurer,
  });
  const origCreate = env.doc.createElement.bind(env.doc);
  env.doc.createElement = (tag) => {
    const el = origCreate(tag);
    if (tag.toLowerCase() === "canvas") {
      const baseGetCtx = el.getContext.bind(el);
      el.getContext = (kind) => {
        const ctx = baseGetCtx(kind);
        let curX = null;
        const origMoveTo = ctx.moveTo.bind(ctx);
        const origFill = ctx.fill.bind(ctx);
        ctx.moveTo = (x, y) => { curX = x; return origMoveTo(x, y); };
        ctx.fill = () => { if (curX != null) drawnX.push(curX); return origFill(); };
        return ctx;
      };
    }
    return el;
  };

  try {
    // Register follower before engine.start(), matching CursorSmithRuntime.startEngine(),
    // so selectionchange wakes run follower.flush ahead of engine.tick.
    const follower = installCanvasCaret({
      doc: env.doc,
      win: env.win,
      measurer,
      getSettings: () => engine.settings,
      getEngine: () => engine,
    });
    engine.start();

    // Focus and let settle finish so no follower frame is queued ahead of the keystroke.
    env.doc.activeElement = block;
    env.fireDoc("focusin", { target: block });
    for (let i = 0; i < 6; i += 1) runOneFrame();
    assert.equal(measurer.latest().x, 112);
    assert.equal(drawnX[drawnX.length - 1], 112);

    // Steady typing (engine.tick is registered FIRST in rAF, follower.flush SECOND on input):
    measureCount = 0;
    scrollerReads = 0;
    drawnX.length = 0;
    env.fireWin("keydown", { key: "b", target: block });
    block.value = "ab";
    block.selectionStart = 2;
    block.selectionEnd = 2;
    env.fireDoc("input", { target: block });

    // One frame later: drawn x MUST equal the newly measured x (124), with 1 measure, 1 draw, 1 clip read.
    runOneFrame();
    assert.equal(measureCount, 1, "exactly one measure per key");
    assert.equal(drawnX.length, 1, "at most one engine draw per frame");
    assert.equal(measurer.latest().x, 124, "measured new x");
    assert.equal(drawnX[0], 124, "drawn x matches measured x in the same frame");
    assert.equal(scrollerReads, 1, "clip chain read once per update, shared between follower, painter, and engine");

    // Also when engine was parked (no hot frame queued): keydown wakes engine first, input queues follower second.
    nowMs += 2000;
    runOneFrame();
    runOneFrame();
    assert.equal(engine._parked, true, "engine parked while idle");
    measureCount = 0;
    scrollerReads = 0;
    drawnX.length = 0;
    env.fireWin("keydown", { key: "c", target: block });
    block.value = "abc";
    block.selectionStart = 3;
    block.selectionEnd = 3;
    env.fireDoc("input", { target: block });
    runOneFrame();
    assert.equal(measureCount, 1, "parked wake: 1 measure");
    assert.equal(drawnX.length, 1, "parked wake: 1 draw");
    assert.equal(drawnX[0], 136, "parked wake: drawn x matches measured x in the same frame");
    assert.equal(scrollerReads, 1, "parked wake: 1 scroller clip read");

    // F8 (120 Hz): warm one hot frame so _lastHotFrameT is set at `nowMs`, then
    // send a keystroke 8.33ms later (< 14ms throttle). It must still draw on
    // Vsync 1 with 1 measure and 1 scroller clip read (no double clip read on Vsync 2).
    runOneFrame(16);
    measureCount = 0;
    scrollerReads = 0;
    drawnX.length = 0;
    env.fireWin("keydown", { key: "d", target: block });
    block.value = "abcd";
    block.selectionStart = 4;
    block.selectionEnd = 4;
    env.fireDoc("input", { target: block });
    runOneFrame(8.33);
    assert.equal(measureCount, 1, "120 Hz vsync 1: 1 measure");
    assert.equal(drawnX[0], 148, "120 Hz vsync 1: drawn x matches measured x immediately");
    assert.equal(scrollerReads, 1, "120 Hz vsync 1: 1 scroller clip read");
    runOneFrame(8.34);
    assert.equal(scrollerReads, 1, "120 Hz vsync 2: no redundant scroller clip read");

    // F8 (selectionchange wake from parked): even when follower flushes ahead of engine.frame(),
    // engine reuses _frameClip instead of reading the clip chain a second time.
    nowMs += 2000;
    runOneFrame();
    runOneFrame();
    assert.equal(engine._parked, true, "engine parked again");
    measureCount = 0;
    scrollerReads = 0;
    block.selectionStart = 1;
    block.selectionEnd = 1;
    env.fireDoc("selectionchange", {});
    runOneFrame();
    assert.equal(measureCount, 1, "selectionchange wake: 1 measure");
    assert.equal(scrollerReads, 1, "selectionchange wake: 1 scroller clip read");

    follower.dispose();
    engine.stop();
  } finally {
    performance.now = origNow;
    globalThis.requestAnimationFrame = origRaf;
    globalThis.cancelAnimationFrame = origCaf;
  }
});

test("D15: top-layer dialog field is exempt from blockedByPalette, and mid-composition input with isComposing enters composing mode", () => {
  for (const mode of ["lite", "canvas"]) {
    const env = createFakeEnv();
    const raf = rafQueue(env.win);
    let measures = 0;
    const measurer = makeMeasurer(env, { onMeasure: () => { measures += 1; } });
    const settings = { ...DEFAULTS, hideNativeCaret: true, smoothEnabled: mode === "canvas" };
    const engine = mode === "canvas" ? makeFakeEngine(env, measurer, { settings }) : null;
    const ctrl = mode === "lite"
      ? installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings })
      : installCanvasCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings, getEngine: () => engine });
    const shown = () => (mode === "lite" ? ctrl.overlay.style.display !== "none" : measurer.latest() !== null);

    // 1. Top-layer modal <dialog> field stays painted even while .rm-command-palette is mounted.
    const palette = makeChainNode({ className: "rm-command-palette", parent: env.body });
    env.doc.setCommandPalette(palette);
    const dialog = makeChainNode({
      tagName: "DIALOG",
      parent: env.body,
      matches: (sel) => sel === "dialog:modal",
    });
    const dialogField = makeField({ tagName: "INPUT", parent: dialog, doc: env.doc });
    env.doc.activeElement = dialogField;
    env.fireDoc("focusin", { target: dialogField });
    raf.flush();
    assert.equal(shown(), true, `${mode}: top-layer modal dialog field is exempt from blockedByPalette`);

    // 2. Follower started mid-composition: input with isComposing hides custom caret and shows compose caret without measuring.
    env.doc.setCommandPalette(null);
    const block = makeField({ tagName: "TEXTAREA", className: "rm-block__input", parent: env.body, doc: env.doc });
    env.doc.activeElement = block;
    measures = 0;
    env.fireDoc("input", { target: block, isComposing: true });
    raf.flush();
    assert.equal(measures, 0, `${mode}: isComposing input does not measure`);
    assert.equal(shown(), false, `${mode}: isComposing input hides custom caret`);
    assert.notEqual(block.style.getPropertyValue("caret-color"), "transparent", `${mode}: compose caret shown instead of transparent`);
    assert.ok(block.style.getPropertyValue("caret-color"), `${mode}: compose caret colour set`);

    env.fireDoc("compositionend", { target: block });
    raf.flush();
    assert.equal(shown(), true, `${mode}: compositionend resumes custom caret`);

    ctrl.dispose();
  }
});

test("C6 diagnostics: describeField leaks no graph content, caps label at 40 chars, and maps where", () => {
  const env = createFakeEnv();
  const sidebar = makeChainNode({ className: "rm-right-sidebar", parent: env.body });
  const block = makeField({
    tagName: "TEXTAREA",
    className: "rm-block__input secret-class",
    parent: sidebar,
    doc: env.doc,
  });
  block.id = "block-input-secret-uid";
  block.value = "Top secret note contents";
  block.setAttribute = () => {};
  block.getAttribute = (name) => (name === "aria-label"
    ? "A very long accessible label that exceeds forty characters easily"
    : null);

  const info = describeField(block, env.doc);
  assert.equal(info.kind, "block");
  assert.equal(info.where, "right sidebar");
  assert.equal(info.topLayer, false);
  assert.equal([...info.label].length, 40);
  const serialized = JSON.stringify(info);
  assert.equal(serialized.includes("secret-uid"), false);
  assert.equal(serialized.includes("secret-class"), false);
  assert.equal(serialized.includes("Top secret"), false);

  const topbar = makeChainNode({ className: "rm-topbar", parent: env.body });
  const search = makeField({ tagName: "INPUT", parent: topbar, doc: env.doc });
  search.type = "search";
  const topInfo = describeField(search, env.doc);
  assert.equal(topInfo.kind, "input");
  assert.equal(topInfo.type, "search");
  assert.equal(topInfo.where, "top bar");
});

test("C6 diagnostics: outcome recorder tracks up to 8 distinct field outcomes and all three modes report via diagnose()", () => {
  const env = createFakeEnv();
  const raf = rafQueue(env.win);
  const recorder = createOutcomeRecorder();

  // Fill more than 8 distinct fields; recent stays capped at 8, newest first, no null-field entries.
  for (let i = 0; i < 10; i++) {
    const f = makeField({ tagName: "INPUT", parent: env.body, doc: env.doc });
    f.placeholder = `Field ${i}`;
    recorder.record(f, "roam-caret", DIAG_REASONS.DRAWN, env.doc);
    recorder.record(f, "roam-caret", DIAG_REASONS.DRAWN, env.doc); // duplicate ignored
  }
  recorder.recordNonHost(env.body, env.doc); // NO_FIELD updates now, not recent
  const snap = recorder.snapshot(env.body, env.doc);
  assert.equal(snap.now.caret, "none");
  assert.equal(snap.now.reason, DIAG_REASONS.NO_FIELD);
  assert.equal(snap.recent.length, 8);
  assert.equal(snap.recent[0].field.label, "Field 9");
  assert.equal(snap.recent[7].field.label, "Field 2");

  // Browser-caret mode reports BROWSER_MODE.
  const nativeRec = createOutcomeRecorder();
  const nativeCtrl = installNativeCaret({
    doc: env.doc,
    win: env.win,
    getSettings: () => ({ ...DEFAULTS, cursorStyle: "Line", glow: false }),
    recorder: nativeRec,
  });
  const block = makeField({ tagName: "TEXTAREA", className: "rm-block__input", parent: env.body, doc: env.doc });
  env.doc.activeElement = block;
  env.fireDoc("focusin", { target: block });
  const nativeSnap = nativeCtrl.diagnose();
  assert.equal(nativeSnap.now.caret, "browser");
  assert.equal(nativeSnap.now.reason, DIAG_REASONS.BROWSER_MODE);
  assert.equal(nativeSnap.now.field.kind, "block");
  nativeCtrl.dispose();

  // Lite and canvas modes report drawn, selection, password, and occluded reasons.
  for (const mode of ["lite", "canvas"]) {
    const modeEnv = createFakeEnv();
    const modeRaf = rafQueue(modeEnv.win);
    const measurer = makeMeasurer(modeEnv);
    const settings = { ...DEFAULTS, hideNativeCaret: true, smoothEnabled: mode === "canvas" };
    const engine = mode === "canvas" ? makeFakeEngine(modeEnv, measurer, { settings }) : null;
    const ctrl = mode === "lite"
      ? installLiteCaret({ doc: modeEnv.doc, win: modeEnv.win, measurer, getSettings: () => settings })
      : installCanvasCaret({ doc: modeEnv.doc, win: modeEnv.win, measurer, getSettings: () => settings, getEngine: () => engine });

    const field = makeField({ tagName: "TEXTAREA", className: "rm-block__input", parent: modeEnv.body, doc: modeEnv.doc });
    modeEnv.doc.activeElement = field;
    modeEnv.fireDoc("focusin", { target: field });
    modeRaf.flush();
    assert.equal(ctrl.diagnose().now.caret, "roam-caret", `${mode}: drawn caret`);
    assert.equal(ctrl.diagnose().now.reason, DIAG_REASONS.DRAWN, `${mode}: drawn reason`);

    field.selectionStart = 0;
    field.selectionEnd = 2;
    modeEnv.fireDoc("selectionchange", {});
    modeRaf.flush();
    assert.equal(ctrl.diagnose().now.caret, "none", `${mode}: selection caret`);
    assert.equal(ctrl.diagnose().now.reason, DIAG_REASONS.SELECTION, `${mode}: selection reason`);

    const pw = makeField({ tagName: "INPUT", parent: modeEnv.body, doc: modeEnv.doc });
    pw.type = "password";
    modeEnv.doc.activeElement = pw;
    modeEnv.fireDoc("focusin", { target: pw });
    const pwSnap = ctrl.diagnose();
    assert.equal(pwSnap.now.caret, "browser", `${mode}: password caret`);
    assert.equal(pwSnap.now.reason, DIAG_REASONS.PASSWORD, `${mode}: password reason`);
    assert.ok(pwSnap.recent.length >= 3, `${mode}: recent keeps prior outcomes`);

    ctrl.dispose();
  }
});

test("H2: per-key DOM call counts stay within budget in browser, lite, and canvas modes", () => {
  const results = {};

  for (const mode of ["browser", "lite", "canvas"]) {
    const env = createFakeEnv();
    let nowMs = 1000;
    const origNow = performance.now;
    const origRaf = globalThis.requestAnimationFrame;
    const origCaf = globalThis.cancelAnimationFrame;

    let nextId = 1;
    const queue = new Map();
    const cancelled = new Set();
    const enqueue = (fn) => { const id = nextId++; queue.set(id, fn); return id; };
    const cancel = (id) => { queue.delete(id); cancelled.add(id); };
    const runFrame = () => {
      nowMs += 16;
      const entries = [...queue.entries()];
      queue.clear();
      cancelled.clear();
      for (const [id, fn] of entries) {
        if (!cancelled.has(id)) fn();
      }
    };
    env.win.requestAnimationFrame = enqueue;
    env.win.cancelAnimationFrame = cancel;
    env.win.performance = { now: () => nowMs };
    globalThis.requestAnimationFrame = enqueue;
    globalThis.cancelAnimationFrame = cancel;
    performance.now = () => nowMs;

    try {
      const counts = {
        hasAttribute: 0,
        matches: 0,
        getAttribute: 0,
        closest: 0,
        elementFromPoint: 0,
        getRootNode: 0,
        getBoundingClientRect: 0,
      };
      const instrument = (node) => {
        if (!node || typeof node !== "object") return node;
        for (const fnName of ["hasAttribute", "matches", "getAttribute", "closest", "getRootNode", "getBoundingClientRect"]) {
          const orig = typeof node[fnName] === "function" ? node[fnName].bind(node) : null;
          node[fnName] = (...args) => {
            counts[fnName] += 1;
            return orig ? orig(...args) : (fnName === "getRootNode" ? env.doc : fnName === "getBoundingClientRect" ? { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 } : null);
          };
        }
        return node;
      };
      const origCreate = env.doc.createElement.bind(env.doc);
      env.doc.createElement = (tag) => instrument(origCreate(tag));

      // Plain dialog textarea (matches the live benchmark: .bp3-dialog with bp3-overlay-open on body).
      env.body.classList.add("bp3-overlay-open");
      const dialog = instrument(makeChainNode({
        className: "bp3-dialog",
        parent: env.body,
        box: { left: 200, top: 100, right: 700, bottom: 500, width: 500, height: 400 },
      }));
      env.styles.set(dialog, { position: "relative", zIndex: "1000", overflowX: "auto", overflowY: "auto" });
      const field = instrument(makeField({
        tagName: "TEXTAREA",
        parent: dialog,
        doc: env.doc,
        box: { left: 220, top: 140, width: 460, height: 120 },
      }));
      field.value = "hello";
      field.selectionStart = 5;
      field.selectionEnd = 5;
      env.doc.elementFromPoint = () => {
        counts.elementFromPoint += 1;
        return field;
      };

      const measurer = createCaretMeasurer({ doc: env.doc, win: env.win });
      const settings = mode === "browser"
        ? { ...DEFAULTS, cursorStyle: "Line", glow: false }
        : mode === "lite"
          ? { ...DEFAULTS, cursorStyle: "Box", glow: true }
          : { ...DEFAULTS, cursorStyle: "Box", smoothEnabled: true, blinkingEnabled: false };

      let engine = null;
      let ctrl;
      if (mode === "browser") {
        ctrl = installNativeCaret({ doc: env.doc, win: env.win, getSettings: () => settings });
      } else if (mode === "lite") {
        ctrl = installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings });
      } else {
        engine = new CursorEngine({ settings, doc: env.doc, measurer });
        engine.start();
        ctrl = installCanvasCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings, getEngine: () => engine });
      }

      // Focus and let settle finish.
      env.doc.activeElement = field;
      env.fireDoc("focusin", { target: field });
      for (let i = 0; i < 6; i += 1) runFrame();

      // Reset counts, then simulate one full keystroke (keydown -> input -> selectionchange -> rAF -> keyup).
      for (const k of Object.keys(counts)) counts[k] = 0;
      env.fireWin("keydown", { key: "a", target: field });
      field.value = "helloa";
      field.selectionStart = 6;
      field.selectionEnd = 6;
      env.fireDoc("input", { target: field, isTrusted: true });
      env.fireDoc("selectionchange", {});
      runFrame();
      env.fireDoc("keyup", { key: "a", target: field, isTrusted: true });

      results[mode] = { ...counts };

      assert.equal(counts.hasAttribute, 0, `${mode}: hasAttribute must be 0`);
      assert.equal(counts.matches, 0, `${mode}: matches must be 0`);
      assert.ok(counts.getAttribute <= 2, `${mode}: getAttribute (${counts.getAttribute}) <= 2`);
      assert.ok(counts.closest <= 4, `${mode}: closest (${counts.closest}) <= 4`);
      assert.equal(counts.getRootNode, 0, `${mode}: getRootNode must be 0 per key`);
      if (mode === "browser") {
        assert.equal(counts.elementFromPoint, 0, "browser: elementFromPoint must be 0");
        assert.equal(counts.getBoundingClientRect, 0, "browser: getBoundingClientRect must be 0");
      } else if (mode === "lite") {
        assert.equal(counts.elementFromPoint, 0, "lite: elementFromPoint must be 0 on same line");
        assert.ok(counts.getBoundingClientRect <= 2, `lite: getBoundingClientRect (${counts.getBoundingClientRect}) <= 2`);
      } else {
        assert.equal(counts.elementFromPoint, 0, "canvas: elementFromPoint must be 0 on same line");
        assert.ok(counts.getBoundingClientRect <= 2, `canvas: getBoundingClientRect (${counts.getBoundingClientRect}) <= 2`);
      }

      // R2-F1: typing in non-host fields (CodeMirror code block at depth 25 and Roam Grid cell)
      // must perform 0 closest, 0 matches, 0 hasAttribute, 0 getAttribute, 0 getRootNode, 0 elementFromPoint.
      let parent = env.body;
      for (let d = 0; d < 24; d += 1) {
        const wrap = instrument(makeChainNode({ className: d === 0 ? "roam-article" : "", parent }));
        parent = wrap;
      }
      const cmContent = instrument(makeChainNode({ tagName: "DIV", className: "cm-content", parent }));
      cmContent.isContentEditable = true;
      cmContent.isConnected = true;
      cmContent.getAttribute = (k) => {
        counts.getAttribute += 1;
        return k === "contenteditable" ? "true" : null;
      };
      env.doc.activeElement = cmContent;
      env.fireDoc("focusin", { target: cmContent });
      env.fireWin("focusin", { target: cmContent });
      runFrame();

      for (const k of Object.keys(counts)) counts[k] = 0;
      env.fireWin("keydown", { key: "x", target: cmContent });
      env.fireDoc("input", { target: cmContent, isTrusted: true });
      env.fireDoc("selectionchange", {});
      env.fireWin("keyup", { key: "x", target: cmContent, isTrusted: true });
      env.fireDoc("keyup", { key: "x", target: cmContent, isTrusted: true });
      runFrame();
      results[`${mode}:codeblock`] = { ...counts };
      assert.equal(counts.closest, 0, `${mode} codeblock: closest must be 0 per key`);
      assert.equal(counts.matches, 0, `${mode} codeblock: matches must be 0 per key`);
      assert.equal(counts.hasAttribute, 0, `${mode} codeblock: hasAttribute must be 0 per key`);
      assert.equal(counts.getAttribute, 0, `${mode} codeblock: getAttribute must be 0 per key`);
      assert.equal(counts.getRootNode, 0, `${mode} codeblock: getRootNode must be 0 per key`);
      assert.equal(counts.elementFromPoint, 0, `${mode} codeblock: elementFromPoint must be 0 per key`);
      assert.equal(counts.getBoundingClientRect, 0, `${mode} codeblock: getBoundingClientRect must be 0 per key`);

      const gridRoot = instrument(makeChainNode({ className: "rg-root", parent: env.body }));
      const gridCell = instrument(makeField({ tagName: "TEXTAREA", parent: gridRoot, doc: env.doc }));
      gridCell.value = "cell";
      gridCell.selectionStart = 4;
      gridCell.selectionEnd = 4;
      env.doc.activeElement = gridCell;
      env.fireDoc("focusin", { target: gridCell });
      env.fireWin("focusin", { target: gridCell });
      runFrame();
      // Warm one key so engine's _keyNonHost is also populated for steady-state typing.
      env.fireWin("keydown", { key: "1", target: gridCell });
      env.fireDoc("input", { target: gridCell, isTrusted: true });
      runFrame();

      for (const k of Object.keys(counts)) counts[k] = 0;
      env.fireWin("keydown", { key: "2", target: gridCell });
      gridCell.value = "cell2";
      gridCell.selectionStart = 5;
      gridCell.selectionEnd = 5;
      env.fireDoc("input", { target: gridCell, isTrusted: true });
      env.fireDoc("selectionchange", {});
      env.fireWin("keyup", { key: "2", target: gridCell, isTrusted: true });
      env.fireDoc("keyup", { key: "2", target: gridCell, isTrusted: true });
      runFrame();
      results[`${mode}:grid`] = { ...counts };
      assert.equal(counts.closest, 0, `${mode} grid: closest must be 0 per key`);
      assert.equal(counts.matches, 0, `${mode} grid: matches must be 0 per key`);
      assert.equal(counts.hasAttribute, 0, `${mode} grid: hasAttribute must be 0 per key`);
      assert.equal(counts.getAttribute, 0, `${mode} grid: getAttribute must be 0 per key`);
      assert.equal(counts.getRootNode, 0, `${mode} grid: getRootNode must be 0 per key`);
      assert.equal(counts.elementFromPoint, 0, `${mode} grid: elementFromPoint must be 0 per key`);
      assert.equal(counts.getBoundingClientRect, 0, `${mode} grid: getBoundingClientRect must be 0 per key`);

      ctrl.dispose();
      engine?.stop();
      measurer.dispose();
    } finally {
      performance.now = origNow;
      globalThis.requestAnimationFrame = origRaf;
      globalThis.cancelAnimationFrame = origCaf;
    }
  }
  assert.ok(results.lite && results.canvas && results.browser);
});

test("F5: a block that becomes readonly while focused and later unlocks repaints on click at the same offset", () => {
  const env = createFakeEnv();
  const raf = rafQueue(env.win);
  const measurer = makeMeasurer(env);
  const settings = { ...DEFAULTS, hideNativeCaret: true };
  const lite = installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings });

  const block = makeField({ tagName: "TEXTAREA", className: "rm-block__input", parent: env.body, doc: env.doc });
  block.value = "hello";
  block.selectionStart = 2;
  block.selectionEnd = 2;
  env.doc.activeElement = block;
  env.fireDoc("focusin", { target: block });
  raf.flush();
  assert.notEqual(lite.overlay.style.display, "none", "initial editable block paints");

  // Lock readonly while focused -> hides custom caret and does NOT remember target.
  block.readOnly = true;
  lite.refresh();
  assert.equal(lite.overlay.style.display, "none", "readonly hides custom caret");

  // Unlock readonly while still focused and click at the exact same offset -> must repaint!
  block.readOnly = false;
  env.fireDoc("mouseup", { target: block, isTrusted: true });
  raf.flush();
  assert.notEqual(lite.overlay.style.display, "none", "unlocked block repaints on click at same offset");
  assert.equal(block.style.getPropertyValue("caret-color"), "transparent", "native caret hidden only while custom caret paints");

  lite.dispose();
});

test("R2-F7: blurring a field to body and refocusing the same field before its first frame reports Not measured yet", () => {
  for (const mode of ["lite", "canvas"]) {
    const env = createFakeEnv();
    const raf = rafQueue(env.win);
    const measurer = makeMeasurer(env);
    const settings = { ...DEFAULTS, hideNativeCaret: true, smoothEnabled: mode === "canvas" };
    const engine = mode === "canvas" ? makeFakeEngine(env, measurer, { settings }) : null;
    const ctrl = mode === "lite"
      ? installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings })
      : installCanvasCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings, getEngine: () => engine });

    const block = makeField({ tagName: "TEXTAREA", className: "rm-block__input", parent: env.body, doc: env.doc });
    block.value = "hello";
    block.selectionStart = 0;
    block.selectionEnd = 3;
    env.doc.activeElement = block;
    env.fireDoc("focusin", { target: block });
    raf.flush();
    assert.equal(ctrl.diagnose().now.reason, DIAG_REASONS.SELECTION, `${mode}: initial selection recorded`);

    // Blur to document.body (relatedTarget null, no focusin on body).
    env.doc.activeElement = env.body;
    env.fireDoc("focusout", { target: block, relatedTarget: null });
    assert.equal(ctrl.diagnose().now.reason, DIAG_REASONS.NO_FIELD, `${mode}: blurred to body reports no field`);

    // Refocus the SAME block with collapsed selection, diagnose BEFORE rAF runs.
    block.selectionStart = 3;
    block.selectionEnd = 3;
    env.doc.activeElement = block;
    env.fireDoc("focusin", { target: block });
    const beforeRaf = ctrl.diagnose();
    assert.equal(beforeRaf.now.caret, "browser", `${mode}: refocused before rAF uses browser caret`);
    assert.equal(beforeRaf.now.reason, DIAG_REASONS.NOT_MEASURED, `${mode}: refocused before rAF reports Not measured yet`);

    // After rAF, reports Drawn.
    raf.flush();
    assert.equal(ctrl.diagnose().now.caret, "roam-caret", `${mode}: after rAF drawn`);
    assert.equal(ctrl.diagnose().now.reason, DIAG_REASONS.DRAWN, `${mode}: after rAF reason Drawn`);

    ctrl.dispose();
  }
});

test("R4-2: position-based two-place soft-wrap rule replaces key guessing and fixes R3-F1, R3-F2, R3-F3, and R3-F5", () => {
  // 4-line wrapped textarea:
  // Row 0 (top 0, y 100):  "alpha bravo "      (0..12)
  // Row 1 (top 20, y 120): "seventeen huge "   (12..27)
  // Row 2 (top 40, y 140): "caterpillars "     (27..40)
  // Row 3 (top 60, y 160): "crawl"             (40..45)
  const text = "alpha bravo seventeen huge caterpillars crawl";
  const lineH = 20;
  const boxLeft = 100;
  let boxTop = 100;
  const contentW = 120;
  const idxRow1 = text.indexOf("seventeen");     // 12 (Row 0 / Row 1)
  const idxRow2 = text.indexOf("caterpillars");  // 27 (Row 1 / Row 2)
  const idxRow3 = text.indexOf("crawl");         // 40 (Row 2 / Row 3)

  const makeWrappingMeasurer = (align) => {
    const rowStart = (chars) => {
      const w = chars * 8;
      if (align === "center") return boxLeft + (contentW - w) / 2;
      if (align === "right") return boxLeft + (contentW - w);
      return boxLeft;
    };
    const rows = [
      { start: 0, end: 12, vis: 11, top: 0 },
      { start: 12, end: 27, vis: 14, top: 20 },
      { start: 27, end: 40, vis: 12, top: 40 },
      { start: 40, end: 45, vis: 5, top: 60 },
    ];
    let latest = null;
    let failMeasure = false;
    let measureCalls = 0;
    const subs = new Set();
    return {
      setFail(v) { failMeasure = !!v; },
      get calls() { return measureCalls; },
      resetCalls() { measureCalls = 0; },
      measure(el, opts) {
        measureCalls += 1;
        if (failMeasure) return null;
        const pos = el.selectionStart ?? 0;
        const box = el.getBoundingClientRect();
        const boundary = rows.findIndex((r, idx) => idx > 0 && r.start === pos);
        let rowIdx;
        let x;
        let wrapAffinity = null;
        if (boundary > 0) {
          const upRow = rows[boundary - 1];
          const downRow = rows[boundary];
          const upTop = upRow.top;
          const downTop = downRow.top;
          const upX = Math.min(boxLeft + contentW, rowStart(upRow.vis) + (upRow.vis + 1) * 8);
          const downX = rowStart(downRow.vis);
          const upLocalX = upX - boxLeft;
          const downLocalX = downX - boxLeft;
          const aff = opts?.affinity;
          let pickUp = false;
          if (aff?.mode === "upstream") {
            pickUp = true;
          } else if (aff?.mode === "pointer" && Number.isFinite(aff.clientY)) {
            const upCenter = box.top + upTop + lineH / 2;
            const downCenter = box.top + downTop + lineH / 2;
            pickUp = Math.abs(aff.clientY - upCenter) < Math.abs(aff.clientY - downCenter);
          } else if ((aff?.mode === "down" || aff?.mode === "up") && Number.isFinite(aff.goalX)) {
            pickUp = Math.abs(aff.goalX - upLocalX) < Math.abs(aff.goalX - downLocalX);
          }
          if (pickUp) {
            rowIdx = boundary - 1;
            x = upX;
            wrapAffinity = "upstream";
          } else {
            rowIdx = boundary;
            x = downX;
            wrapAffinity = "downstream";
          }
        } else {
          rowIdx = rows.findIndex((r) => pos >= r.start && pos < r.end);
          if (rowIdx < 0) rowIdx = rows.length - 1;
          const r = rows[rowIdx];
          x = rowStart(r.vis) + (pos - r.start) * 8;
        }
        const markerTop = rows[rowIdx].top;
        const rect = {
          x,
          y: box.top + markerTop,
          width: 8,
          height: lineH,
          visible: true,
          glyph: text[pos] || "",
          color: "rgb(225, 232, 237)",
          fontSize: "14px",
          fontFamily: "Inter",
          box,
          el,
          pos,
          markerLeft: x - boxLeft,
          markerTop,
          wrapAffinity,
        };
        latest = rect;
        for (const fn of subs) fn(rect);
        return rect;
      },
      latest() { return latest; },
      clear() { latest = null; for (const fn of subs) fn(null); },
      subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
      invalidate() {},
    };
  };

  for (const align of ["left", "center"]) {
    boxTop = 100;
    const env = createFakeEnv();
    const raf = rafQueue(env.win);
    const measurer = makeWrappingMeasurer(align);
    const settings = { ...DEFAULTS, cursorStyle: "Box", hideNativeCaret: true };
    const lite = installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings });

    const keydownEntries = env.docListeners.filter((l) => l.type === "keydown");
    assert.equal(keydownEntries.length, 1, "exactly one keydown listener on document");
    assert.equal(keydownEntries[0].opts?.capture, true, "keydown listener is capture phase");
    assert.equal(keydownEntries[0].opts?.passive, true, "keydown listener is passive");

    const block = makeField({
      tagName: "TEXTAREA",
      className: "rm-block__input",
      parent: env.body,
      doc: env.doc,
      box: { left: boxLeft, top: boxTop, width: contentW, height: 100 },
    });
    block.getBoundingClientRect = () => ({ left: boxLeft, top: boxTop, right: boxLeft + contentW, bottom: boxTop + 100, width: contentW, height: 100 });
    block.value = text;
    block.selectionStart = idxRow1;
    block.selectionEnd = idxRow1;
    env.doc.activeElement = block;
    env.fireDoc("focusin", { target: block });
    raf.flush();
    // Rule 3: first measure in a field at k -> downstream (Row 1 start).
    assert.equal(measurer.latest().y, boxTop + lineH, `${align}: first measure at k is downstream (Row 1)`);

    // Cmd+ArrowLeft / Home on Row 1 -> downstream (Row 1 start, no flip).
    block.selectionStart = idxRow1 + 3;
    block.selectionEnd = idxRow1 + 3;
    env.fireDoc("selectionchange", {});
    raf.flush();
    assert.equal(measurer.latest().y, boxTop + lineH);
    env.fireDoc("keydown", { key: "ArrowLeft", metaKey: true, ctrlKey: false, altKey: false, shiftKey: false, isComposing: false });
    block.selectionStart = idxRow1;
    block.selectionEnd = idxRow1;
    env.fireDoc("selectionchange", {});
    env.fireDoc("keyup", { key: "Meta", target: block, isTrusted: true });
    raf.flush();
    assert.equal(measurer.latest().y, boxTop + lineH, `${align}: R3-F2 Cmd+ArrowLeft on Row 1 stays on Row 1 (no flip)`);

    // line-end (End) from Row 0 -> upstream (Row 0 end).
    block.selectionStart = 2;
    block.selectionEnd = 2;
    env.fireDoc("selectionchange", {});
    raf.flush();
    assert.equal(measurer.latest().y, boxTop);
    env.fireDoc("keydown", { key: "End", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, isComposing: false });
    block.selectionStart = idxRow1;
    block.selectionEnd = idxRow1;
    env.fireDoc("selectionchange", {});
    raf.flush();
    assert.equal(measurer.latest().y, boxTop, `${align}: line-end jump from Row 0 lands on Row 0 end`);

    // Line-end command twice in a row: stays upstream at same index!
    env.fireDoc("keydown", { key: "End", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, isComposing: false });
    env.fireDoc("keyup", { key: "End", target: block, isTrusted: true });
    raf.flush();
    assert.equal(measurer.latest().y, boxTop, `${align}: second line-end command stays upstream`);
    lite.refresh();
    assert.equal(measurer.latest().y, boxTop, `${align}: refresh preserves upstream at unchanged (el, len, pos)`);

    // ArrowRight over last space -> other -> downstream (Row 1 start).
    block.selectionStart = idxRow1 - 1;
    block.selectionEnd = idxRow1 - 1;
    env.fireDoc("selectionchange", {});
    raf.flush();
    assert.equal(measurer.latest().y, boxTop);
    env.fireDoc("keydown", { key: "ArrowRight", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, isComposing: false });
    block.selectionStart = idxRow1;
    block.selectionEnd = idxRow1;
    env.fireDoc("selectionchange", {});
    env.fireDoc("keyup", { key: "ArrowRight", target: block, isTrusted: true });
    raf.flush();
    assert.equal(measurer.latest().y, boxTop + lineH, `${align}: ArrowRight from k-1 lands downstream on Row 1`);

    // R3-F2 misfire 1: fast ArrowRight onto k followed by Cmd+C / Cmd+S / bare Cmd -> no flip!
    env.fireDoc("keydown", { key: "Meta", metaKey: true, ctrlKey: false, altKey: false, shiftKey: false, isComposing: false });
    env.fireDoc("keydown", { key: "c", metaKey: true, ctrlKey: false, altKey: false, shiftKey: false, isComposing: false });
    env.fireDoc("keyup", { key: "c", metaKey: true, target: block, isTrusted: true });
    env.fireDoc("keyup", { key: "Meta", target: block, isTrusted: true });
    env.fireDoc("keydown", { key: "Meta", metaKey: true, ctrlKey: false, altKey: false, shiftKey: false, isComposing: false });
    env.fireDoc("keydown", { key: "s", metaKey: true, ctrlKey: false, altKey: false, shiftKey: false, isComposing: false });
    env.fireDoc("keyup", { key: "s", metaKey: true, target: block, isTrusted: true });
    env.fireDoc("keyup", { key: "Meta", target: block, isTrusted: true });
    raf.flush();
    assert.equal(measurer.latest().y, boxTop + lineH, `${align}: R3-F2 Cmd+C / Cmd+S after ArrowRight never flips`);

    // R3-F2 misfire 2: Cmd+Tab window blur and return -> no flip!
    env.fireWin("blur", {});
    env.fireWin("focus", {});
    env.fireDoc("keyup", { key: "Meta", target: block, isTrusted: true });
    raf.flush();
    assert.equal(measurer.latest().y, boxTop + lineH, `${align}: R3-F2 Cmd+Tab back into window never flips`);

    // ArrowDown from right side of Row 1 into Row 2 end (goal column near right edge): upstream (Row 2 end).
    block.selectionStart = idxRow2 - 2;
    block.selectionEnd = idxRow2 - 2;
    env.fireDoc("selectionchange", {});
    raf.flush();
    env.fireDoc("keydown", { key: "ArrowDown", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, isComposing: false });
    block.selectionStart = idxRow3;
    block.selectionEnd = idxRow3;
    env.fireDoc("selectionchange", {});
    raf.flush();
    assert.equal(measurer.latest().y, boxTop + 2 * lineH, `${align}: ArrowDown from right side of Row 1 picks Row 2 end (goal column)`);

    // PageDown from right side of Row 0 into Row 2 end (goal column near right edge): upstream (Row 2 end).
    block.selectionStart = idxRow1 - 2;
    block.selectionEnd = idxRow1 - 2;
    env.fireDoc("selectionchange", {});
    raf.flush();
    env.fireDoc("keydown", { key: "PageDown", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, isComposing: false });
    block.selectionStart = idxRow3;
    block.selectionEnd = idxRow3;
    env.fireDoc("selectionchange", {});
    raf.flush();
    assert.equal(measurer.latest().y, boxTop + 2 * lineH, `${align}: PageDown from right side of Row 0 picks Row 2 end (goal column)`);

    // ArrowUp onto idxRow1 (between Row 0 top=0 and Row 1 top=20):
    // From left side of Row 2 (goal column near left edge): downstream (Row 1 start).
    block.selectionStart = idxRow2;
    block.selectionEnd = idxRow2;
    env.fireDoc("selectionchange", {});
    raf.flush();
    env.fireDoc("keydown", { key: "ArrowUp", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, isComposing: false });
    block.selectionStart = idxRow1;
    block.selectionEnd = idxRow1;
    env.fireDoc("selectionchange", {});
    raf.flush();
    assert.equal(measurer.latest().y, boxTop + lineH, `${align}: ArrowUp from left side of Row 2 picks Row 1 start (goal column)`);

    // PageUp from left side of Row 3 (goal column near left edge): downstream (Row 1 start).
    block.selectionStart = idxRow3;
    block.selectionEnd = idxRow3;
    env.fireDoc("selectionchange", {});
    raf.flush();
    env.fireDoc("keydown", { key: "PageUp", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, isComposing: false });
    block.selectionStart = idxRow1;
    block.selectionEnd = idxRow1;
    env.fireDoc("selectionchange", {});
    raf.flush();
    assert.equal(measurer.latest().y, boxTop + lineH, `${align}: PageUp from left side of Row 3 picks Row 1 start (goal column)`);

    // Rule 1: click at end of line N when caret is ALREADY at k (drawn on line N+1) -> moves to end of line N!
    measurer.resetCalls();
    env.fireDoc("pointerdown", { target: block, clientY: boxTop + 8, isTrusted: true });
    env.fireDoc("mousedown", { target: block, clientY: boxTop + 8, isTrusted: true });
    env.fireDoc("pointerup", { target: block, clientY: boxTop + 8, isTrusted: true });
    env.fireDoc("mouseup", { target: block, clientY: boxTop + 8, isTrusted: true });
    raf.flush();
    assert.equal(measurer.calls, 1, `${align}: pointerdown+mousedown+pointerup+mouseup coalesces to 1 measure`);
    assert.equal(measurer.latest().y, boxTop, `${align}: click at end of line N moves caret from line N+1 to line N at same index`);

    // Touch pointerdown + pointerup (no mouseup) while settle is active (pointermove armed settle): still moves to line N+1!
    env.fireDoc("pointerdown", { target: block, clientY: boxTop + lineH + 8, isTrusted: true });
    env.fireDoc("pointermove", { target: block, buttons: 1 });
    env.fireDoc("pointerup", { target: block, clientY: boxTop + lineH + 8, isTrusted: true });
    raf.flush();
    assert.equal(measurer.latest().y, boxTop + lineH, `${align}: R3-F1 touch pointerup during settle moves to line N+1`);

    // R3-F1: unmoved click on Row 1, then scroll -> no stale pointer hint, stays on Row 1!
    env.fireDoc("pointerdown", { target: block, clientY: boxTop + lineH + 8, isTrusted: true });
    env.fireDoc("mousedown", { target: block, clientY: boxTop + lineH + 8, isTrusted: true });
    env.fireDoc("pointerup", { target: block, clientY: boxTop + lineH + 8, isTrusted: true });
    env.fireDoc("mouseup", { target: block, clientY: boxTop + lineH + 8, isTrusted: true });
    raf.flush();
    boxTop = 120; // page scrolled down by 20px (Row 0 is now 120..140, Row 1 is 140..160)
    env.fireWin("scroll", { target: env.doc });
    raf.flush();
    assert.equal(measurer.latest().y, 120 + lineH, `${align}: R3-F1 unmoved click then scroll stays on Row 1`);
    boxTop = 100;
    env.fireWin("scroll", { target: env.doc });
    raf.flush();

    // R3-F5: multi-line range selection collapse onto idxRow3 -> downstream (Row 3 start), NOT Row 2 end!
    block.selectionStart = 2;
    block.selectionEnd = 2;
    env.fireDoc("selectionchange", {});
    raf.flush();
    assert.equal(measurer.latest().y, boxTop);
    block.selectionStart = 2;
    block.selectionEnd = idxRow2 + 2;
    env.fireDoc("selectionchange", {});
    raf.flush();
    env.fireDoc("keydown", { key: "ArrowDown", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, isComposing: false });
    block.selectionStart = idxRow3;
    block.selectionEnd = idxRow3;
    env.fireDoc("selectionchange", {});
    raf.flush();
    assert.equal(measurer.latest().y, boxTop + 3 * lineH, `${align}: R3-F5 range selection collapse onto k lands downstream`);

    // Rule 3: typing (input) drops upstream and lands downstream.
    block.selectionStart = 2;
    block.selectionEnd = 2;
    env.fireDoc("selectionchange", {});
    raf.flush();
    env.fireDoc("keydown", { key: "End", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, isComposing: false });
    block.selectionStart = idxRow1;
    block.selectionEnd = idxRow1;
    env.fireDoc("selectionchange", {});
    raf.flush();
    assert.equal(measurer.latest().y, boxTop, `${align}: upstream before typing`);
    env.fireDoc("input", { target: block, isTrusted: true });
    raf.flush();
    assert.equal(measurer.latest().y, boxTop + lineH, `${align}: input resets to downstream`);

    // R3-F3: when measure() returns null (empty Range / detached mirror), follower hides custom caret and shows browser fallback.
    env.body.classList.add("cs-hide-native");
    measurer.setFail(true);
    lite.refresh();
    assert.equal(lite.overlay.style.display, "none", `${align}: R3-F3 failed measure hides custom overlay`);
    assert.equal(block.style.getPropertyValue("caret-color"), "auto", `${align}: R3-F3 failed measure keeps browser caret visible`);
    assert.equal(lite.diagnose().now.caret, "browser", `${align}: R3-F3 diagnose reports browser caret`);
    measurer.setFail(false);

    lite.dispose();
  }
});

test("R4-1a: hit test reuses cached result while typing on one line and re-reads on line change, scroll, resize, settle, and cover signals", () => {
  for (const mode of ["lite", "canvas"]) {
    const env = createFakeEnv();
    const raf = rafQueue(env.win);
    let currentY = 200;
    let probeCount = 0;
    let covered = false;

    const blockBox = { left: 100, top: 190, width: 320, height: 100, right: 420, bottom: 290 };
    const block = makeField({
      tagName: "TEXTAREA",
      className: "rm-block__input",
      parent: env.body,
      doc: env.doc,
      box: blockBox,
    });
    const cover = makeChainNode({ tagName: "DIV", className: "sticky-bar", parent: env.body });
    env.doc.elementFromPoint = () => {
      probeCount += 1;
      return covered ? cover : block;
    };

    const subs = new Set();
    let latestRect = null;
    const measurer = {
      measure(el) {
        const b = el.getBoundingClientRect();
        const rect = {
          x: b.left + 8 + (el.selectionStart || 0) * 6,
          y: currentY,
          width: 8,
          height: 19,
          visible: true,
          glyph: "",
          color: "rgb(225, 232, 237)",
          fontSize: "14px",
          fontFamily: "Inter",
          box: b,
          el,
          pos: el.selectionStart ?? 0,
        };
        latestRect = rect;
        for (const fn of subs) fn(rect);
        return rect;
      },
      latest() { return latestRect; },
      clear() { latestRect = null; for (const fn of subs) fn(null); },
      subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
      invalidate() {},
    };

    const settings = { ...DEFAULTS, hideNativeCaret: true, smoothEnabled: mode === "canvas" };
    const engine = mode === "canvas" ? makeFakeEngine(env, measurer, { settings }) : null;
    const ctrl = mode === "lite"
      ? installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings })
      : installCanvasCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings, getEngine: () => engine });
    const shown = () => (mode === "lite" ? ctrl.overlay.style.display !== "none" : measurer.latest() !== null);

    // Focus takes 1 initial hit-test reading.
    block.value = "";
    block.selectionStart = 0;
    block.selectionEnd = 0;
    env.doc.activeElement = block;
    env.fireDoc("focusin", { target: block });
    raf.flush();
    assert.equal(shown(), true, `${mode}: initial focus paints`);
    assert.equal(probeCount, 1, `${mode}: focus takes 1 initial hit-test reading`);

    // 20 keys on the same line take 0 hit-test readings.
    probeCount = 0;
    for (let i = 1; i <= 20; i += 1) {
      block.value += "a";
      block.selectionStart = i;
      block.selectionEnd = i;
      env.fireDoc("input", { target: block, isTrusted: true });
      raf.flush();
    }
    assert.equal(probeCount, 0, `${mode}: 20 keys on one line take 0 hit-test readings after the first`);
    assert.equal(shown(), true, `${mode}: caret stays painted across 20 keys`);

    // A key moving the caret to the next line (y changes) takes 1 reading.
    currentY = 219;
    block.value += "\n";
    block.selectionStart = 21;
    block.selectionEnd = 21;
    env.fireDoc("input", { target: block, isTrusted: true });
    raf.flush();
    assert.equal(probeCount, 1, `${mode}: moving to the next line takes 1 hit-test reading`);

    // A scroll takes 1 reading (even if y stays the same in viewport).
    probeCount = 0;
    env.fireWin("scroll", { target: env.doc });
    raf.flush();
    assert.equal(probeCount, 1, `${mode}: scroll takes 1 hit-test reading`);

    // While covered, body child removal recovers without any key press.
    const bodyObserver = env.observers.find((o) => o.targets.some((t) => t.target === env.body));
    covered = true;
    probeCount = 0;
    bodyObserver.cb([{ addedNodes: [cover], removedNodes: [] }]);
    raf.flush();
    assert.equal(probeCount, 1, `${mode}: child addition triggers 1 hit test`);
    assert.equal(shown(), false, `${mode}: hidden when covered`);

    covered = false;
    probeCount = 0;
    bodyObserver.cb([{ addedNodes: [], removedNodes: [cover] }]);
    raf.flush();
    assert.equal(probeCount, 1, `${mode}: child removal triggers 1 hit test`);
    assert.equal(shown(), true, `${mode}: recovers when cover removed without a key`);

    ctrl.dispose();
  }
});

test("R4-1c: canvas mode reads clip chain only before style writes, reuses it across smooth frames, and does 0 getBoundingClientRect in non-host fields", () => {
  const env = createFakeEnv();
  let nowMs = 1000;
  const origNow = performance.now;
  const origRaf = globalThis.requestAnimationFrame;
  const origCaf = globalThis.cancelAnimationFrame;

  let nextId = 1;
  const queue = new Map();
  const cancelled = new Set();
  const enqueue = (fn) => {
    const id = nextId++;
    queue.set(id, fn);
    return id;
  };
  const cancel = (id) => {
    queue.delete(id);
    cancelled.add(id);
  };
  const runOneFrame = (stepMs = 16) => {
    nowMs += stepMs;
    const entries = [...queue.entries()];
    queue.clear();
    cancelled.clear();
    for (const [id, fn] of entries) {
      if (!cancelled.has(id)) fn();
    }
  };

  env.win.requestAnimationFrame = enqueue;
  env.win.cancelAnimationFrame = cancel;
  env.win.performance = { now: () => nowMs };
  globalThis.requestAnimationFrame = enqueue;
  globalThis.cancelAnimationFrame = cancel;
  performance.now = () => nowMs;

  let scrollerReads = 0;
  let readsAfterWrite = 0;
  let wroteThisFrame = false;
  let scrollerTop = 45;
  const scroller = makeChainNode({
    className: "roam-article",
    parent: env.body,
    box: { left: 0, top: 45, right: 1000, bottom: 700, width: 1000, height: 655 },
  });
  scroller.getBoundingClientRect = () => {
    scrollerReads += 1;
    if (wroteThisFrame) readsAfterWrite += 1;
    return { left: 0, top: scrollerTop, right: 1000, bottom: 700, width: 1000, height: 700 - scrollerTop };
  };
  env.styles.set(scroller, { position: "relative", zIndex: "auto", overflowX: "auto", overflowY: "auto" });

  const block = makeField({
    tagName: "TEXTAREA",
    className: "rm-block__input",
    parent: scroller,
    doc: env.doc,
    box: { left: 100, top: 100, width: 400, height: 40 },
  });
  block.value = "a";
  block.selectionStart = 1;
  block.selectionEnd = 1;

  const subs = new Set();
  let latestRect = null;
  const measurer = {
    measure(el) {
      const b = el.getBoundingClientRect();
      const rect = {
        x: b.left + (el.selectionStart || 0) * 12,
        y: b.top + 8,
        width: 8,
        height: 19,
        visible: true,
        glyph: "",
        color: "rgb(225, 232, 237)",
        fontSize: "14px",
        fontFamily: "Inter",
        box: b,
        el,
        pos: el.selectionStart ?? 0,
      };
      latestRect = rect;
      for (const fn of subs) fn(rect);
      return rect;
    },
    latest() { return latestRect; },
    clear() { latestRect = null; for (const fn of subs) fn(null); },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    invalidate() {},
  };

  const engine = new CursorEngine({
    settings: { ...DEFAULTS, cursorStyle: "Box", smoothEnabled: true, ghostEnabled: true, blinkingEnabled: false },
    doc: env.doc,
    measurer,
  });

  try {
    const follower = installCanvasCaret({
      doc: env.doc,
      win: env.win,
      measurer,
      getSettings: () => engine.settings,
      getEngine: () => engine,
    });
    engine.start();

    // Observe wrapper style writes.
    const origWrapStyle = engine.canvasWrapper.style;
    engine.canvasWrapper.style = new Proxy(origWrapStyle, {
      set(target, prop, value) {
        wroteThisFrame = true;
        target[prop] = value;
        return true;
      },
    });

    env.doc.activeElement = block;
    env.fireDoc("focusin", { target: block });
    env.fireWin("focusin", { target: block });
    for (let i = 0; i < 6; i += 1) {
      wroteThisFrame = false;
      runOneFrame();
    }

    // Type a key and run the key frame + 4 smooth-animation frames:
    // exactly 1 scroller clip read (before any style writes), and 0 on the 4 follow-up animation frames.
    scrollerReads = 0;
    readsAfterWrite = 0;
    wroteThisFrame = false;
    env.fireWin("keydown", { key: "b", target: block });
    block.value = "ab";
    block.selectionStart = 2;
    block.selectionEnd = 2;
    env.fireDoc("input", { target: block, isTrusted: true });
    env.fireDoc("selectionchange", {});
    env.fireWin("keyup", { key: "b", target: block, isTrusted: true });
    runOneFrame();
    assert.equal(scrollerReads, 1, "keystroke frame reads scroller clip chain once");
    assert.equal(readsAfterWrite, 0, "no scroller clip read after wrapper style writes in the same frame");

    for (let f = 0; f < 4; f += 1) {
      wroteThisFrame = false;
      runOneFrame();
    }
    assert.equal(scrollerReads, 1, "smooth animation frames between keys reuse cached clip with 0 extra reads");

    // Scroll invalidates the cached clip so the next frame picks up the new clip top.
    scrollerTop = 80;
    env.fireWin("scroll", { target: scroller });
    wroteThisFrame = false;
    runOneFrame();
    assert.equal(scrollerReads, 2, "scroll triggers 1 fresh clip read");
    assert.equal(engine._clipTop, 80, "engine wrapper clip updates to scrolled scroller top");

    // Non-host contenteditable field inside the scrolling container: 0 getBoundingClientRect calls per key.
    const cm = makeChainNode({ tagName: "DIV", className: "cm-content", parent: scroller });
    cm.isContentEditable = true;
    cm.isConnected = true;
    env.doc.activeElement = cm;
    env.fireDoc("focusin", { target: cm });
    env.fireWin("focusin", { target: cm });
    runOneFrame();
    runOneFrame();

    scrollerReads = 0;
    for (let i = 0; i < 10; i += 1) {
      env.fireWin("keydown", { key: "x", target: cm });
      env.fireDoc("input", { target: cm, isTrusted: true });
      env.fireDoc("selectionchange", {});
      env.fireWin("keyup", { key: "x", target: cm, isTrusted: true });
      env.fireDoc("keyup", { key: "x", target: cm, isTrusted: true });
      runOneFrame();
    }
    assert.equal(scrollerReads, 0, "canvas engine makes 0 getBoundingClientRect calls per key in a non-host field");

    follower.dispose();
    engine.stop();
  } finally {
    performance.now = origNow;
    globalThis.requestAnimationFrame = origRaf;
    globalThis.cancelAnimationFrame = origCaf;
  }
});

test("R5-1: canvas and lite modes read the clip chain and field before writing the mirror and keep same-frame draw", () => {
  for (const mode of ["canvas", "lite"]) {
    const env = createFakeEnv();
    const origNow = performance.now;
    const origRaf = globalThis.requestAnimationFrame;
    const origCaf = globalThis.cancelAnimationFrame;
    let fakeNow = 1000;
    let nextId = 1;
    const queue = new Map();
    performance.now = () => fakeNow;
    env.win.performance = { now: () => fakeNow };
    env.win.requestAnimationFrame = (cb) => { const id = nextId++; queue.set(id, cb); return id; };
    env.win.cancelAnimationFrame = (id) => { queue.delete(id); };
    globalThis.requestAnimationFrame = env.win.requestAnimationFrame;
    globalThis.cancelAnimationFrame = env.win.cancelAnimationFrame;

    const runOneFrame = () => {
      fakeNow += 16;
      const batch = [...queue.entries()];
      queue.clear();
      for (const [, cb] of batch) cb(fakeNow);
    };

    try {
      const log = [];
      const scroller = makeChainNode({
        tagName: "DIV",
        className: "rm-article-wrapper",
        parent: env.body,
        style: { overflowY: "auto", overflowX: "visible", position: "static" },
        box: { left: 0, top: 40, width: 800, height: 600, right: 800, bottom: 640 },
      });
      const origScrollerRect = scroller.getBoundingClientRect;
      scroller.getBoundingClientRect = () => {
        log.push("clip-read");
        return origScrollerRect();
      };

      const block = makeField({
        tagName: "TEXTAREA",
        className: "rm-block__input",
        parent: scroller,
        doc: env.doc,
        box: { left: 80, top: 120, width: 300, height: 60 },
      });
      block.value = "hello";
      block.selectionStart = 5;
      block.selectionEnd = 5;
      const origBlockRect = block.getBoundingClientRect;
      block.getBoundingClientRect = () => {
        log.push("field-read");
        return origBlockRect();
      };

      // Use the real createCaretMeasurer with an instrumented mirror text node and marker.
      env.doc.createTextNode = (initial = "") => ({
        nodeType: 3,
        data: String(initial),
        replaceData(offset, count, val) {
          log.push("mirror-write");
          this.data = this.data.slice(0, offset) + val + this.data.slice(offset + count);
        },
      });
      env.win.getComputedStyle = (el) => {
        if (el === scroller) return { overflowX: "visible", overflowY: "auto", position: "static", zIndex: "auto", display: "block" };
        return {
          boxSizing: "border-box",
          width: "300px",
          paddingTop: "0px",
          paddingRight: "0px",
          paddingBottom: "0px",
          paddingLeft: "0px",
          borderTopWidth: "0px",
          borderRightWidth: "0px",
          borderBottomWidth: "0px",
          borderLeftWidth: "0px",
          fontFamily: "Inter",
          fontSize: "14px",
          fontWeight: "400",
          fontStyle: "normal",
          fontVariant: "normal",
          letterSpacing: "0px",
          wordSpacing: "0px",
          textAlign: "left",
          textTransform: "none",
          textIndent: "0px",
          lineHeight: "20px",
          tabSize: "4",
          direction: "ltr",
          color: "rgb(20, 20, 20)",
          overflowX: "visible",
          overflowY: "visible",
          position: "static",
          zIndex: "auto",
          display: "block",
        };
      };

      const measurer = createCaretMeasurer({ doc: env.doc, win: env.win });
      const mirror = env.body.children[env.body.children.length - 1];
      const lineBlock = mirror.children[1];
      const [, marker, , glyphEl] = lineBlock.children;
      Object.defineProperty(marker, "offsetLeft", { get() { log.push("mirror-read"); return 40; } });
      Object.defineProperty(marker, "offsetTop", { get() { log.push("mirror-read"); return 0; } });
      Object.defineProperty(marker, "offsetWidth", { get() { log.push("mirror-read"); return 8; } });
      Object.defineProperty(marker, "offsetHeight", { get() { log.push("mirror-read"); return 14; } });
      Object.defineProperty(glyphEl, "offsetWidth", { get() { log.push("mirror-read"); return 8; } });
      Object.defineProperty(lineBlock, "clientWidth", { get() { log.push("mirror-read"); return 300; } });
      Object.defineProperty(lineBlock, "offsetLeft", { get() { log.push("mirror-read"); return 0; } });

      const settings = { ...DEFAULTS, cursorStyle: "Box", smoothEnabled: mode === "canvas", hideNativeCaret: true };
      const engine = mode === "canvas" ? new CursorEngine({ settings, doc: env.doc, measurer }) : null;
      const ctrl = mode === "canvas"
        ? installCanvasCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings, getEngine: () => engine })
        : installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings });
      if (engine) engine.start();

      env.doc.activeElement = block;
      env.fireDoc("focusin", { target: block });
      if (engine) env.fireWin("focusin", { target: block });
      runOneFrame();
      runOneFrame();

      // Measure one keystroke: clip-read and field-read must BOTH happen before mirror-write!
      log.length = 0;
      let paintedInSameFrame = false;
      if (engine) {
        const origDecide = engine.decideGear.bind(engine);
        engine.decideGear = () => { paintedInSameFrame = true; return origDecide(); };
      }
      block.value = "hello!";
      block.selectionStart = 6;
      block.selectionEnd = 6;
      if (engine) env.fireWin("keydown", { key: "!", target: block });
      env.fireDoc("input", { target: block, isTrusted: true });
      env.fireDoc("selectionchange", {});
      runOneFrame();

      const firstWrite = log.indexOf("mirror-write");
      const lastClipRead = log.lastIndexOf("clip-read");
      const lastFieldRead = log.lastIndexOf("field-read");
      const firstMirrorRead = log.indexOf("mirror-read");
      assert.ok(lastClipRead >= 0, `${mode}: clip chain was read`);
      assert.ok(lastFieldRead >= 0, `${mode}: field was read`);
      assert.ok(firstWrite >= 0, `${mode}: mirror was written`);
      assert.ok(firstMirrorRead > firstWrite, `${mode}: mirror reads follow mirror writes`);
      assert.ok(lastClipRead < firstWrite, `${mode}: clip chain read precedes mirror write (${log.join(", ")})`);
      assert.ok(lastFieldRead < firstWrite, `${mode}: field read precedes mirror write (${log.join(", ")})`);
      if (engine) {
        assert.equal(paintedInSameFrame, true, "canvas mode still draws the keystroke in the same frame");
        assert.ok(engine.lastActive, "canvas engine updated lastActive in the same frame");
      }

      ctrl.dispose();
      engine?.stop();
      measurer.dispose();
    } finally {
      performance.now = origNow;
      globalThis.requestAnimationFrame = origRaf;
      globalThis.cancelAnimationFrame = origCaf;
    }
  }
});

test("R5-2: passive capture keydown listener reads only allowed event fields and disambiguates soft-wrap boundaries, pointer press/release, IME, and sub-frame range", () => {
  // 5-row wrapped paragraph with varying line lengths:
  // Row 0 (top 0, y 100):  "short one "        (0..10, vis 9, x 100..180)
  // Row 1 (top 20, y 120): "longer second "    (10..24, vis 13, x 100..212)
  // Row 2 (top 40, y 140): "tiny "             (24..29, vis 4, x 100..140)
  // Row 3 (top 60, y 160): "extraordinary "    (29..43, vis 13, x 100..212)
  // Row 4 (top 80, y 180): "final"             (43..48, vis 5, x 100..140)
  const text = "short one longer second tiny extraordinary final";
  const rows = [
    { start: 0, end: 10, vis: 9, top: 0 },
    { start: 10, end: 24, vis: 13, top: 20 },
    { start: 24, end: 29, vis: 4, top: 40 },
    { start: 29, end: 43, vis: 13, top: 60 },
    { start: 43, end: 48, vis: 5, top: 80 },
  ];
  const lineH = 20;
  const boxLeft = 100;
  const boxTop = 100;
  const contentW = 120;

  const makeStrictKeyEvent = (fields) => {
    const allowed = new Set(["key", "metaKey", "ctrlKey", "altKey", "shiftKey", "isComposing"]);
    const base = {
      key: "",
      metaKey: false,
      ctrlKey: false,
      altKey: false,
      shiftKey: false,
      isComposing: false,
      ...fields,
    };
    return new Proxy(base, {
      get(target, prop) {
        if (!allowed.has(prop)) {
          throw new Error(`keydown listener read forbidden event property: ${String(prop)}`);
        }
        return target[prop];
      },
    });
  };

  const makeFiveRowMeasurer = () => {
    let latest = null;
    const subs = new Set();
    return {
      measure(el, opts) {
        const pos = el.selectionStart ?? 0;
        const box = el.getBoundingClientRect();
        const boundary = rows.findIndex((r, idx) => idx > 0 && r.start === pos);
        let rowIdx;
        let x;
        let wrapAffinity = null;
        if (boundary > 0) {
          const upRow = rows[boundary - 1];
          const downRow = rows[boundary];
          const upTop = upRow.top;
          const downTop = downRow.top;
          const upX = Math.min(boxLeft + contentW, boxLeft + (upRow.vis + 1) * 8);
          const downX = boxLeft;
          const upLocalX = upX - boxLeft;
          const downLocalX = downX - boxLeft;
          const aff = opts?.affinity;
          let pickUp = false;
          if (aff?.mode === "upstream") {
            pickUp = true;
          } else if (aff?.mode === "pointer" && Number.isFinite(aff.clientY)) {
            const upCenter = box.top + upTop - (el.scrollTop || 0) + lineH / 2;
            const downCenter = box.top + downTop - (el.scrollTop || 0) + lineH / 2;
            pickUp = Math.abs(aff.clientY - upCenter) < Math.abs(aff.clientY - downCenter);
          } else if ((aff?.mode === "down" || aff?.mode === "up") && Number.isFinite(aff.goalX)) {
            pickUp = Math.abs(aff.goalX - upLocalX) < Math.abs(aff.goalX - downLocalX);
          }
          if (pickUp) {
            rowIdx = boundary - 1;
            x = upX;
            wrapAffinity = "upstream";
          } else {
            rowIdx = boundary;
            x = downX;
            wrapAffinity = "downstream";
          }
        } else {
          rowIdx = rows.findIndex((r) => pos >= r.start && pos < r.end);
          if (rowIdx < 0) rowIdx = rows.length - 1;
          x = boxLeft + (pos - rows[rowIdx].start) * 8;
        }
        const markerTop = rows[rowIdx].top;
        const rect = {
          x,
          y: box.top + markerTop - (el.scrollTop || 0),
          width: 8,
          height: lineH,
          visible: true,
          glyph: wrapAffinity === "upstream" ? "" : (text[pos] || ""),
          color: "rgb(20, 20, 20)",
          fontSize: "14px",
          fontFamily: "Inter",
          box,
          el,
          pos,
          markerLeft: x - boxLeft,
          markerTop,
          wrapAffinity,
        };
        latest = rect;
        for (const fn of subs) fn(rect);
        return rect;
      },
      latest() { return latest; },
      clear() { latest = null; for (const fn of subs) fn(null); },
      subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
      invalidate() {},
    };
  };

  for (const platform of ["MacIntel", "Win32"]) {
    const isMac = platform === "MacIntel";
    const env = createFakeEnv();
    env.win.navigator = { platform };
    const raf = rafQueue(env.win);
    const measurer = makeFiveRowMeasurer();
    const settings = { ...DEFAULTS, cursorStyle: "Box", hideNativeCaret: true };
    const lite = installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings });

    const keydownListener = env.docListeners.find((l) => l.type === "keydown");
    assert.ok(keydownListener, `${platform}: keydown listener installed`);
    assert.deepEqual(keydownListener.opts, { capture: true, passive: true }, `${platform}: keydown is capture passive`);

    // 0. Strict proxy event while inactive (no caret host focused): returns without touching event or scheduling!
    keydownListener.fn(makeStrictKeyEvent({ key: "End" }));
    assert.equal(raf.frames.length, 0, `${platform}: keydown never calls schedule()`);

    const block = makeField({
      tagName: "TEXTAREA",
      className: "rm-block__input",
      parent: env.body,
      doc: env.doc,
      box: { left: boxLeft, top: boxTop, width: contentW, height: 120 },
    });
    block.value = text;
    block.selectionStart = 0;
    block.selectionEnd = 0;
    env.doc.activeElement = block;
    env.fireDoc("focusin", { target: block });
    for (let i = 0; i < 6; i += 1) raf.flush();
    assert.equal(measurer.latest().y, boxTop, `${platform}: starts at Row 0`);
    assert.equal(raf.frames.length, 0, `${platform}: settled before strict keydown check`);

    // Strict proxy event while active: every kind must read ONLY allowed properties and never schedule!
    for (const ev of [
      { key: "End" },
      { key: "Home" },
      { key: "ArrowRight", metaKey: true },
      { key: "ArrowLeft", metaKey: true },
      { key: "e", ctrlKey: true },
      { key: "a", ctrlKey: true },
      { key: "ArrowUp" },
      { key: "PageUp" },
      { key: "ArrowDown" },
      { key: "PageDown" },
      { key: "x" },
      { key: "ArrowDown", isComposing: true },
    ]) {
      keydownListener.fn(makeStrictKeyEvent(ev));
      assert.equal(raf.frames.length, 0, `${platform}: keydown(${ev.key}) never schedules`);
    }

    // 1. ArrowDown held from index 0 down all 5 rows lands at the start of EACH row (Row 0 -> 1 -> 2 -> 3 -> 4).
    block.selectionStart = 0;
    block.selectionEnd = 0;
    env.fireDoc("selectionchange", {});
    raf.flush();
    assert.equal(measurer.latest().y, boxTop);
    for (let r = 1; r < rows.length; r += 1) {
      keydownListener.fn(makeStrictKeyEvent({ key: "ArrowDown" }));
      block.selectionStart = rows[r].start;
      block.selectionEnd = rows[r].start;
      env.fireDoc("selectionchange", {});
      raf.flush();
      assert.equal(measurer.latest().y, boxTop + r * lineH, `${platform}: ArrowDown #${r} lands on Row ${r} start`);
      assert.equal(measurer.latest().x, boxLeft, `${platform}: ArrowDown #${r} sits at left margin`);
    }

    // 2. Ambiguous pair 1 from start of Row 0 (pos=0):
    //    (a) ArrowDown -> Row 1 start (pos=10, y=120, x=100)
    //    (b) End (and on macOS Cmd+ArrowRight / Ctrl+E) -> Row 0 end (pos=10, y=100, x=180)
    for (const endEv of isMac
      ? [{ key: "End" }, { key: "ArrowRight", metaKey: true }, { key: "e", ctrlKey: true }]
      : [{ key: "End" }]) {
      block.selectionStart = 0;
      block.selectionEnd = 0;
      env.fireDoc("selectionchange", {});
      raf.flush();
      keydownListener.fn(makeStrictKeyEvent(endEv));
      block.selectionStart = rows[1].start;
      block.selectionEnd = rows[1].start;
      env.fireDoc("selectionchange", {});
      raf.flush();
      assert.equal(measurer.latest().y, boxTop, `${platform}: line-end (${endEv.key}) from Row 0 start lands on Row 0 end`);
      assert.equal(measurer.latest().x, boxLeft + (rows[0].vis + 1) * 8);
      // Pressing line-end twice stays on Row 0 end.
      keydownListener.fn(makeStrictKeyEvent(endEv));
      env.fireDoc("keyup", { key: endEv.key, target: block, isTrusted: true });
      raf.flush();
      assert.equal(measurer.latest().y, boxTop, `${platform}: line-end (${endEv.key}) pressed twice stays on Row 0 end`);
    }
    if (!isMac) {
      // On non-Mac, Cmd+ArrowRight and Ctrl+E are "other" -> downstream (Row 1 start).
      for (const nonMacEv of [{ key: "ArrowRight", metaKey: true }, { key: "e", ctrlKey: true }]) {
        block.selectionStart = 0;
        block.selectionEnd = 0;
        env.fireDoc("selectionchange", {});
        raf.flush();
        keydownListener.fn(makeStrictKeyEvent(nonMacEv));
        block.selectionStart = rows[1].start;
        block.selectionEnd = rows[1].start;
        env.fireDoc("selectionchange", {});
        raf.flush();
        assert.equal(measurer.latest().y, boxTop + lineH, `Win32: ${nonMacEv.key} is not macOS line-end, lands downstream`);
      }
    }

    // 3. Ambiguous pair 2 from right part of Row 3 ("extraordinary ", long) into shorter Row 2 ("tiny "):
    //    (a) ArrowUp -> Row 2 end (pos=29, y=140), and NEXT ArrowUp continues from Row 2 into Row 1 end (pos=24) or Row 0 end (pos=10)!
    //    (b) Home (and on macOS Cmd+ArrowLeft / Ctrl+A) -> Row 3 start (pos=29, y=160, x=100)
    block.selectionStart = 41; // right part of Row 3
    block.selectionEnd = 41;
    env.fireDoc("selectionchange", {});
    raf.flush();
    assert.equal(measurer.latest().y, boxTop + 3 * lineH);
    keydownListener.fn(makeStrictKeyEvent({ key: "ArrowUp" }));
    block.selectionStart = rows[3].start; // 29 (Row 2 end / Row 3 start)
    block.selectionEnd = rows[3].start;
    env.fireDoc("selectionchange", {});
    raf.flush();
    assert.equal(measurer.latest().y, boxTop + 2 * lineH, `${platform}: ArrowUp from right of Row 3 into shorter Row 2 lands on Row 2 end`);
    assert.equal(measurer.latest().x, boxLeft + (rows[2].vis + 1) * 8);

    // Next ArrowUp from Row 2 end continues upward onto Row 1 end (pos=24)!
    keydownListener.fn(makeStrictKeyEvent({ key: "ArrowUp" }));
    block.selectionStart = rows[2].start; // 24 (Row 1 end / Row 2 start)
    block.selectionEnd = rows[2].start;
    env.fireDoc("selectionchange", {});
    raf.flush();
    assert.equal(measurer.latest().y, boxTop + lineH, `${platform}: second ArrowUp continues from Row 2 onto Row 1 end`);

    // Next ArrowUp from Row 1 end into shorter Row 0 continues onto Row 0 end (pos=10)!
    keydownListener.fn(makeStrictKeyEvent({ key: "ArrowUp" }));
    block.selectionStart = rows[1].start; // 10 (Row 0 end / Row 1 start)
    block.selectionEnd = rows[1].start;
    env.fireDoc("selectionchange", {});
    raf.flush();
    assert.equal(measurer.latest().y, boxTop, `${platform}: third ArrowUp continues onto Row 0 end`);

    // Now the other half of pair 2: Home / Cmd+ArrowLeft / Ctrl+A from right of Row 3 -> Row 3 start!
    for (const startEv of isMac
      ? [{ key: "Home" }, { key: "ArrowLeft", metaKey: true }, { key: "a", ctrlKey: true }]
      : [{ key: "Home" }]) {
      block.selectionStart = 41;
      block.selectionEnd = 41;
      env.fireDoc("selectionchange", {});
      raf.flush();
      keydownListener.fn(makeStrictKeyEvent(startEv));
      block.selectionStart = rows[3].start;
      block.selectionEnd = rows[3].start;
      env.fireDoc("selectionchange", {});
      raf.flush();
      assert.equal(measurer.latest().y, boxTop + 3 * lineH, `${platform}: line-start (${startEv.key}) from Row 3 lands on Row 3 start`);
      assert.equal(measurer.latest().x, boxLeft);
    }

    // 4. ArrowDown from above row N (Row 1 -> Row 2 end, pos=29) -> end of Row 2!
    block.selectionStart = 22; // right side of Row 1
    block.selectionEnd = 22;
    env.fireDoc("selectionchange", {});
    raf.flush();
    keydownListener.fn(makeStrictKeyEvent({ key: "ArrowDown" }));
    block.selectionStart = rows[3].start; // 29 (end of shorter Row 2 / start of Row 3)
    block.selectionEnd = rows[3].start;
    env.fireDoc("selectionchange", {});
    raf.flush();
    assert.equal(measurer.latest().y, boxTop + 2 * lineH, `${platform}: ArrowDown from Row 1 into shorter Row 2 lands on Row 2 end`);

    // 5. ArrowUp/ArrowDown with NO previous place (fresh focus) -> start of Row N+1!
    env.fireDoc("focusin", { target: block });
    raf.flush();
    env.fireDoc("input", { target: block, isTrusted: true }); // clears lastPlaced
    keydownListener.fn(makeStrictKeyEvent({ key: "ArrowUp" }));
    block.selectionStart = rows[1].start;
    block.selectionEnd = rows[1].start;
    env.fireDoc("selectionchange", {});
    raf.flush();
    assert.equal(measurer.latest().y, boxTop + lineH, `${platform}: ArrowUp with no previous place lands on Row 1 start`);

    // 6. Quick ArrowRight onto k followed by Cmd+C, Cmd+S, or Cmd+Tab does nothing to the place.
    block.selectionStart = rows[1].start - 1;
    block.selectionEnd = rows[1].start - 1;
    env.fireDoc("selectionchange", {});
    raf.flush();
    keydownListener.fn(makeStrictKeyEvent({ key: "ArrowRight" }));
    block.selectionStart = rows[1].start;
    block.selectionEnd = rows[1].start;
    env.fireDoc("selectionchange", {});
    raf.flush();
    assert.equal(measurer.latest().y, boxTop + lineH, `${platform}: ArrowRight onto k lands on Row 1 start`);
    for (const chord of [{ key: "c", metaKey: true }, { key: "s", metaKey: true }]) {
      keydownListener.fn(makeStrictKeyEvent({ key: "Meta", metaKey: true }));
      keydownListener.fn(makeStrictKeyEvent(chord));
      env.fireDoc("keyup", { key: chord.key, metaKey: true, target: block, isTrusted: true });
      env.fireDoc("keyup", { key: "Meta", target: block, isTrusted: true });
      raf.flush();
      assert.equal(measurer.latest().y, boxTop + lineH, `${platform}: Cmd+${chord.key} does nothing to place`);
    }
    env.fireWin("blur", {});
    env.fireWin("focus", {});
    raf.flush();
    assert.equal(measurer.latest().y, boxTop + lineH, `${platform}: Cmd+Tab does nothing to place`);

    // 7. Pointer press at start of Row 1 when caret is on Row 0: right on FIRST frame (during hold) AND after release 2px outside!
    block.selectionStart = 2;
    block.selectionEnd = 2;
    env.fireDoc("selectionchange", {});
    raf.flush();
    assert.equal(measurer.latest().y, boxTop);
    // Also check even if End was pressed right before the click (pointer press clears key kind!).
    keydownListener.fn(makeStrictKeyEvent({ key: "End" }));
    env.fireDoc("pointerdown", { target: block, clientX: boxLeft + 2, clientY: boxTop + lineH + 8, isTrusted: true });
    env.fireDoc("mousedown", { target: block, clientX: boxLeft + 2, clientY: boxTop + lineH + 8, isTrusted: true });
    block.selectionStart = rows[1].start;
    block.selectionEnd = rows[1].start;
    env.fireDoc("selectionchange", {});
    raf.flush(); // FIRST frame while button is still held!
    assert.equal(measurer.latest().y, boxTop + lineH, `${platform}: R4-F2 press on Row 1 start is right on first frame before release`);
    // Release 2px outside the field onto body: stays on Row 1 start!
    env.fireDoc("pointerup", { target: env.body, clientX: boxLeft - 2, clientY: boxTop + lineH + 8, isTrusted: true });
    env.fireDoc("mouseup", { target: env.body, clientX: boxLeft - 2, clientY: boxTop + lineH + 8, isTrusted: true });
    raf.flush();
    assert.equal(measurer.latest().y, boxTop + lineH, `${platform}: R4-F2 release 2px outside field keeps Row 1 start`);

    // 8. R4-F4: IME composition start/end clears key kind and lastPlaced (same-length commit lands downstream).
    block.selectionStart = 2;
    block.selectionEnd = 2;
    env.fireDoc("selectionchange", {});
    raf.flush();
    keydownListener.fn(makeStrictKeyEvent({ key: "End" }));
    env.fireDoc("compositionstart", { target: block });
    block.selectionStart = rows[1].start;
    block.selectionEnd = rows[1].start;
    env.fireDoc("input", { target: block, isComposing: true, isTrusted: true });
    env.fireDoc("compositionend", { target: block });
    raf.flush();
    assert.equal(measurer.latest().y, boxTop + lineH, `${platform}: R4-F4 IME commit clears key kind and lands downstream`);

    // 9. R4-F4: sub-frame range selection made and collapsed before rAF clears lastPlaced on selectionchange.
    block.selectionStart = 2;
    block.selectionEnd = 2;
    env.fireDoc("selectionchange", {});
    raf.flush();
    assert.equal(measurer.latest().y, boxTop);
    block.selectionStart = 2;
    block.selectionEnd = 20;
    env.fireDoc("selectionchange", {}); // range seen mid-frame -> clears lastPlaced!
    keydownListener.fn(makeStrictKeyEvent({ key: "ArrowDown" }));
    block.selectionStart = rows[3].start; // collapse onto Row 2/3 boundary
    block.selectionEnd = rows[3].start;
    env.fireDoc("selectionchange", {});
    raf.flush();
    assert.equal(measurer.latest().y, boxTop + 3 * lineH, `${platform}: R4-F4 sub-frame range selection clears lastPlaced so ArrowDown collapse lands downstream`);

    // 10. Rule 3: script selection (no key, no pointer) lands downstream if index changed, keeps place if unchanged.
    block.selectionStart = 0;
    block.selectionEnd = 0;
    env.fireDoc("selectionchange", {});
    raf.flush();
    block.selectionStart = rows[1].start;
    block.selectionEnd = rows[1].start;
    env.fireDoc("selectionchange", {});
    raf.flush();
    assert.equal(measurer.latest().y, boxTop + lineH, `${platform}: script selection onto k lands downstream`);

    lite.dispose();
    assert.equal(env.docListeners.some((l) => l.type === "keydown"), false, `${platform}: dispose removes keydown listener`);
  }
});

test("R5-4: existing ResizeObserver watches focused field's clip chain on focus, unobserves on blur, does nothing per key, and drops _frameClip when scroller shrinks or grows", () => {
  const env = createFakeEnv();
  const origNow = performance.now;
  const origRaf = globalThis.requestAnimationFrame;
  const origCaf = globalThis.cancelAnimationFrame;
  let fakeNow = 1000;
  let nextId = 1;
  const queue = new Map();
  performance.now = () => fakeNow;
  env.win.performance = { now: () => fakeNow };
  env.win.requestAnimationFrame = (cb) => { const id = nextId++; queue.set(id, cb); return id; };
  env.win.cancelAnimationFrame = (id) => { queue.delete(id); };
  globalThis.requestAnimationFrame = env.win.requestAnimationFrame;
  globalThis.cancelAnimationFrame = env.win.cancelAnimationFrame;

  const runOneFrame = () => {
    fakeNow += 16;
    const batch = [...queue.entries()];
    queue.clear();
    for (const [, cb] of batch) cb(fakeNow);
  };

  try {
    let scrollerBottom = 500;
    const scroller = makeChainNode({
      tagName: "DIV",
      className: "rm-article-wrapper",
      parent: env.body,
    });
    scroller.getBoundingClientRect = () => ({
      left: 0,
      top: 50,
      right: 800,
      bottom: scrollerBottom,
      width: 800,
      height: scrollerBottom - 50,
    });
    const flow = makeChainNode({
      tagName: "DIV",
      className: "rm-block-children",
      parent: scroller,
    });
    const origComputed = env.win.getComputedStyle;
    env.win.getComputedStyle = (el) => {
      if (el === scroller) return { overflowX: "visible", overflowY: "auto", position: "static", zIndex: "auto", display: "block" };
      return origComputed ? origComputed(el) : { overflowX: "visible", overflowY: "visible", position: "static", zIndex: "auto", display: "block" };
    };
    const block = makeField({
      tagName: "TEXTAREA",
      className: "rm-block__input",
      parent: flow,
      doc: env.doc,
      box: { left: 100, top: 200, width: 300, height: 40 },
    });
    block.value = "hello";
    block.selectionStart = 5;
    block.selectionEnd = 5;

    const subs = new Set();
    let latestRect = null;
    const measurer = {
      measure(el) {
        const b = el.getBoundingClientRect();
        const rect = {
          x: b.left + (el.selectionStart || 0) * 8,
          y: b.top + 4,
          width: 8,
          height: 19,
          visible: true,
          glyph: "",
          color: "rgb(20, 20, 20)",
          fontSize: "14px",
          fontFamily: "Inter",
          box: b,
          el,
          pos: el.selectionStart ?? 0,
        };
        latestRect = rect;
        for (const fn of subs) fn(rect);
        return rect;
      },
      latest() { return latestRect; },
      clear() { latestRect = null; for (const fn of subs) fn(null); },
      subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
      invalidate() {},
    };

    const settings = { ...DEFAULTS, cursorStyle: "Box", smoothEnabled: true, energyEffect: true, hideNativeCaret: true };
    const engine = new CursorEngine({ settings, doc: env.doc, measurer });
    const follower = installCanvasCaret({
      doc: env.doc,
      win: env.win,
      measurer,
      getSettings: () => settings,
      getEngine: () => engine,
    });
    engine.start();

    assert.equal(env.resizeObservers.length, 1, "still uses the single existing ResizeObserver");
    const ro = env.resizeObservers[0];
    let observeCalls = 0;
    const origObserve = ro.observe.bind(ro);
    ro.observe = (...args) => { observeCalls += 1; return origObserve(...args); };

    // Focus observes field, flow root, and clip chain (scroller).
    env.doc.activeElement = block;
    env.fireDoc("focusin", { target: block });
    env.fireWin("focusin", { target: block });
    runOneFrame();
    runOneFrame();

    assert.ok(ro.targets.has(block), "observes focused field");
    assert.ok(ro.targets.has(flow), "observes flow root");
    assert.ok(ro.targets.has(scroller), "observes clip chain scroller");
    assert.equal(engine.canvasWrapper.style.height, "450px", "initial clip wrapper height is 450px");

    // Typing does 0 ResizeObserver.observe calls.
    observeCalls = 0;
    for (let i = 0; i < 5; i += 1) {
      block.value += "a";
      block.selectionStart = block.value.length;
      block.selectionEnd = block.value.length;
      env.fireDoc("input", { target: block, isTrusted: true });
      env.fireDoc("selectionchange", {});
      runOneFrame();
    }
    assert.equal(observeCalls, 0, "typing does 0 ResizeObserver.observe calls per key");

    // 1. Scroller shrinks to bottom=300 (caret at y=204 still visible, field box unchanged!):
    //    _frameClip drops and canvas wrapper shrinks from 450px to 250px!
    scrollerBottom = 300;
    ro.fire(scroller, 800, 250);
    runOneFrame();
    assert.equal(engine.canvasWrapper.style.height, "250px", "canvas clip updates immediately when scroller shrinks without moving field");

    // 2. Scroller shrinks further to bottom=180 (above caret at y=204, field box unchanged!):
    //    custom caret hides (measurer cleared) and browser fallback takes over!
    scrollerBottom = 180;
    ro.fire(scroller, 800, 130);
    runOneFrame();
    assert.equal(measurer.latest(), null, "custom caret hides when scroller shrinks past caret");

    // 3. Scroller grows back to bottom=600 (field box still unchanged!):
    //    _frameClip drops, caret reappears, and wrapper expands to 550px!
    scrollerBottom = 600;
    ro.fire(scroller, 800, 550);
    runOneFrame();
    assert.ok(measurer.latest(), "custom caret reappears when scroller grows back");
    assert.equal(engine.canvasWrapper.style.height, "550px", "canvas clip expands immediately when scroller grows");

    // 4. Blur unobserves field, flow root, and clip chain.
    env.doc.activeElement = env.body;
    env.fireDoc("focusout", { target: block, relatedTarget: null });
    assert.equal(ro.targets.size, 0, "blur unobserves field, flow root, and all clip chain nodes");

    follower.dispose();
    engine.stop();
  } finally {
    performance.now = origNow;
    globalThis.requestAnimationFrame = origRaf;
    globalThis.cancelAnimationFrame = origCaf;
  }
});

test("R6-1: vertical moves use goal column across rows and keep key kind through the move's own scroll", () => {
  // Six soft-wrapped rows (8px/char, 120px box, lineH=20):
  // Row 0 (top   0): "alpha bravo "      ( 0..12, end localX  96)
  // Row 1 (top  20): "charlie delta "    (12..26, end localX 112)
  // Row 2 (top  40): "to "               (26..29, end localX  24 — very short! < half of Row 1's 112)
  // Row 3 (top  60): "extraordinary "    (29..43, end localX 112)
  // Row 4 (top  80): "tiny "             (43..48, end localX  40)
  // Row 5 (top 100): "final"             (48..53, end localX  40)
  const text = "alpha bravo charlie delta to extraordinary tiny final";
  const rows = [
    { start: 0, end: 12, endX: 96, top: 0 },
    { start: 12, end: 26, endX: 112, top: 20 },
    { start: 26, end: 29, endX: 24, top: 40 },
    { start: 29, end: 43, endX: 112, top: 60 },
    { start: 43, end: 48, endX: 40, top: 80 },
    { start: 48, end: 53, endX: 40, top: 100 },
  ];
  const lineH = 20;
  const boxLeft = 100;
  const boxTop = 100;
  const contentW = 120;

  const makeSixRowMeasurer = () => {
    let latest = null;
    const subs = new Set();
    return {
      measure(el, opts) {
        const pos = el.selectionStart ?? 0;
        const box = el.getBoundingClientRect();
        const scrollTop = el.scrollTop || 0;
        const boundary = rows.findIndex((r, idx) => idx > 0 && r.start === pos);
        let rowIdx;
        let localX;
        let wrapAffinity = null;
        if (boundary > 0) {
          const upRow = rows[boundary - 1];
          const downRow = rows[boundary];
          const upLocalX = upRow.endX;
          const downLocalX = 0;
          const aff = opts?.affinity;
          let pickUp = false;
          if (aff?.mode === "upstream") {
            pickUp = true;
          } else if (aff?.mode === "pointer" && Number.isFinite(aff.clientY)) {
            const upCenter = box.top + upRow.top - scrollTop + lineH / 2;
            const downCenter = box.top + downRow.top - scrollTop + lineH / 2;
            pickUp = Math.abs(aff.clientY - upCenter) < Math.abs(aff.clientY - downCenter);
          } else if ((aff?.mode === "up" || aff?.mode === "down") && Number.isFinite(aff.goalX)) {
            pickUp = Math.abs(aff.goalX - upLocalX) < Math.abs(aff.goalX - downLocalX);
          }
          if (pickUp) {
            rowIdx = boundary - 1;
            localX = upLocalX;
            wrapAffinity = "upstream";
          } else {
            rowIdx = boundary;
            localX = downLocalX;
            wrapAffinity = "downstream";
          }
        } else {
          rowIdx = rows.findIndex((r) => pos >= r.start && pos < r.end);
          if (rowIdx < 0) rowIdx = rows.length - 1;
          localX = (pos - rows[rowIdx].start) * 8;
        }
        const markerTop = rows[rowIdx].top;
        const rect = {
          x: box.left + localX,
          y: box.top + markerTop - scrollTop,
          width: 8,
          height: lineH,
          visible: true,
          glyph: wrapAffinity === "upstream" ? "" : (text[pos] || ""),
          color: "rgb(20, 20, 20)",
          fontSize: "14px",
          fontFamily: "Inter",
          box,
          el,
          pos,
          markerLeft: localX,
          markerTop,
          wrapAffinity,
        };
        latest = rect;
        for (const fn of subs) fn(rect);
        return rect;
      },
      latest() { return latest; },
      clear() { latest = null; for (const fn of subs) fn(null); },
      subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
      invalidate() {},
    };
  };

  const env = createFakeEnv();
  env.win.navigator = { platform: "MacIntel" };
  const raf = rafQueue(env.win);
  const measurer = makeSixRowMeasurer();
  const settings = { ...DEFAULTS, cursorStyle: "Box", hideNativeCaret: true };
  const lite = installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings });

  const block = makeField({
    tagName: "TEXTAREA",
    className: "rm-block__input",
    parent: env.body,
    doc: env.doc,
    box: { left: boxLeft, top: boxTop, width: contentW, height: 120 },
  });
  block.value = text;
  block.selectionStart = 0;
  block.selectionEnd = 0;
  block.scrollTop = 0;
  env.doc.activeElement = block;
  env.fireDoc("focusin", { target: block });
  for (let i = 0; i < 6; i += 1) raf.flush();

  const pressKeyBrowserOrder = (key, newPos, { scrollTop = null, flush = true, keyup = true, metaKey = false } = {}) => {
    env.fireDoc("keydown", { key, metaKey, ctrlKey: false, altKey: false, shiftKey: false, isComposing: false });
    if (newPos != null) {
      block.selectionStart = newPos;
      block.selectionEnd = newPos;
      env.fireDoc("selectionchange", {});
    }
    if (scrollTop != null) {
      block.scrollTop = scrollTop;
      env.fireWin("scroll", { target: block });
    }
    if (flush) raf.flush();
    if (keyup) env.fireDoc("keyup", { key, metaKey, target: block, isTrusted: true });
  };

  // 1. ArrowDown held from index 0 down five rows with 1, 2, and 3 presses per frame: always start of row.
  for (const batch of [1, 2, 3]) {
    block.selectionStart = 0;
    block.selectionEnd = 0;
    env.fireDoc("selectionchange", {});
    raf.flush();
    let row = 0;
    while (row < rows.length - 1) {
      const steps = Math.min(batch, rows.length - 1 - row);
      for (let s = 0; s < steps; s += 1) {
        row += 1;
        pressKeyBrowserOrder("ArrowDown", rows[row].start, { flush: false, keyup: false });
      }
      raf.flush();
      assert.equal(measurer.latest().x, boxLeft, `batch=${batch} ArrowDown to row ${row} stays at left edge`);
      assert.equal(measurer.latest().y, boxTop + row * lineH, `batch=${batch} ArrowDown lands on row ${row}`);
    }
    env.fireDoc("keyup", { key: "ArrowDown", target: block, isTrusted: true });
  }

  // Also coalesced 2 ArrowUp presses in one frame from index at left edge (Row 5 -> Row 3) and from right end (Row 3 -> Row 1).
  block.selectionStart = rows[5].start;
  block.selectionEnd = rows[5].start;
  env.fireDoc("selectionchange", {});
  raf.flush();
  pressKeyBrowserOrder("ArrowUp", rows[4].start, { flush: false, keyup: false });
  pressKeyBrowserOrder("ArrowUp", rows[3].start, { flush: false, keyup: false });
  raf.flush();
  env.fireDoc("keyup", { key: "ArrowUp", target: block, isTrusted: true });
  assert.equal(measurer.latest().x, boxLeft, "2 coalesced ArrowUp from left edge stays at Row 3 start");
  assert.equal(measurer.latest().y, boxTop + 3 * lineH);

  // 2. Goal column kept through a very short row and back to a long row, then reversed with ArrowDown:
  //    Start at right end of long Row 3 (pos=41, localX=96).
  //    ArrowUp #1 -> Row 2 ("to ", end localX=24): lands on Row 2 end (x=124, y=140).
  //    ArrowUp #2 -> Row 1 ("charlie delta ", end localX=112): goal column is STILL 96 (NOT 24!),
  //      so |96-112|=16 < |96-0|=96 -> lands on Row 1 end (x=212, y=120), NOT Row 2 start!
  //    ArrowDown #1 -> Row 2 end (x=124, y=140).
  //    ArrowDown #2 -> Row 3 end (pos=43, end localX=112 -> x=212, y=160).
  block.selectionStart = 41; // Row 3 localX = 96
  block.selectionEnd = 41;
  env.fireDoc("selectionchange", {});
  raf.flush();
  assert.equal(measurer.latest().x, boxLeft + 96);

  pressKeyBrowserOrder("ArrowUp", rows[3].start); // boundary 29 (Row 2 end vs Row 3 start)
  assert.equal(measurer.latest().y, boxTop + 2 * lineH, "ArrowUp into short Row 2 lands on Row 2 end");
  assert.equal(measurer.latest().x, boxLeft + 24);

  pressKeyBrowserOrder("ArrowUp", rows[2].start); // boundary 26 (Row 1 end vs Row 2 start)
  assert.equal(measurer.latest().y, boxTop + 1 * lineH, "ArrowUp into long Row 1 keeps goal column 96 (lands on Row 1 end, not Row 2 start)");
  assert.equal(measurer.latest().x, boxLeft + 112);

  pressKeyBrowserOrder("ArrowDown", rows[3].start); // back to boundary 29 (Row 2 end)
  assert.equal(measurer.latest().y, boxTop + 2 * lineH, "ArrowDown back into short Row 2 lands on Row 2 end");
  assert.equal(measurer.latest().x, boxLeft + 24);

  pressKeyBrowserOrder("ArrowDown", rows[4].start); // boundary 43 (Row 3 end vs Row 4 start)
  assert.equal(measurer.latest().y, boxTop + 3 * lineH, "second ArrowDown into long Row 3 lands on Row 3 end");
  assert.equal(measurer.latest().x, boxLeft + 112);

  // 3. PageDown and PageUp across 3 rows from left edge AND from x past the end of the landing row:
  //    (a) PageDown from left edge Row 0 (pos=0, goalX=0) -> Row 3 start (pos=29): lands on Row 3 start!
  block.selectionStart = 0;
  block.selectionEnd = 0;
  env.fireDoc("selectionchange", {});
  raf.flush();
  pressKeyBrowserOrder("PageDown", rows[3].start);
  assert.equal(measurer.latest().y, boxTop + 3 * lineH, "PageDown 3 rows from left edge lands on Row 3 start");
  assert.equal(measurer.latest().x, boxLeft);

  //    (b) PageUp from left edge Row 4 (pos=43 downstream, goalX=0) -> Row 1 start (pos=12): lands on Row 1 start!
  block.selectionStart = rows[4].start;
  block.selectionEnd = rows[4].start;
  env.fireDoc("selectionchange", {});
  raf.flush();
  pressKeyBrowserOrder("PageUp", rows[1].start);
  assert.equal(measurer.latest().y, boxTop + lineH, "PageUp 3 rows from left edge lands on Row 1 start");
  assert.equal(measurer.latest().x, boxLeft);

  //    (c) PageDown from right side of Row 1 (pos=24, localX=96) across 3 rows into short Row 4 end (pos=48, endX=40): lands on Row 4 end!
  block.selectionStart = 24;
  block.selectionEnd = 24;
  env.fireDoc("selectionchange", {});
  raf.flush();
  pressKeyBrowserOrder("PageDown", rows[5].start);
  assert.equal(measurer.latest().y, boxTop + 4 * lineH, "PageDown 3 rows from right side lands on Row 4 end");
  assert.equal(measurer.latest().x, boxLeft + 40);

  //    (d) PageUp from right side of Row 3 (pos=41, localX=96) across 3 rows into Row 0 end (pos=12, endX=96): lands on Row 0 end!
  block.selectionStart = 41;
  block.selectionEnd = 41;
  env.fireDoc("selectionchange", {});
  raf.flush();
  pressKeyBrowserOrder("PageUp", rows[1].start);
  assert.equal(measurer.latest().y, boxTop, "PageUp 3 rows from right side lands on Row 0 end");
  assert.equal(measurer.latest().x, boxLeft + 96);

  // 4. ArrowUp that scrolls the field by 1px and by a whole row (20px), plus End/PageUp that scrolls:
  //    (a) 1px scroll during ArrowUp from right side of Row 1 (pos=24) into Row 0 end (pos=12):
  block.scrollTop = 1;
  block.selectionStart = 24;
  block.selectionEnd = 24;
  env.fireWin("scroll", { target: block });
  env.fireDoc("selectionchange", {});
  raf.flush();
  pressKeyBrowserOrder("ArrowUp", rows[1].start, { scrollTop: 0 });
  assert.equal(measurer.latest().y, boxTop, "ArrowUp with 1px scroll keeps key kind and lands on Row 0 end");
  assert.equal(measurer.latest().x, boxLeft + 96);

  //    (b) Whole-row (20px) scroll during ArrowUp from right side of Row 1 (pos=24) into Row 0 end (pos=12):
  block.scrollTop = 20;
  block.selectionStart = 24;
  block.selectionEnd = 24;
  env.fireWin("scroll", { target: block });
  env.fireDoc("selectionchange", {});
  raf.flush();
  pressKeyBrowserOrder("ArrowUp", rows[1].start, { scrollTop: 0 });
  assert.equal(measurer.latest().y, boxTop, "ArrowUp with whole-row scroll keeps key kind and lands on Row 0 end");
  assert.equal(measurer.latest().x, boxLeft + 96);

  //    (c) Line-end key (End) that scrolls by 1px keeps line-end key kind:
  block.scrollTop = 1;
  block.selectionStart = 0;
  block.selectionEnd = 0;
  env.fireWin("scroll", { target: block });
  env.fireDoc("selectionchange", {});
  raf.flush();
  pressKeyBrowserOrder("End", rows[1].start, { scrollTop: 0 });
  assert.equal(measurer.latest().y, boxTop, "End with 1px scroll keeps line-end kind and lands on Row 0 end");
  assert.equal(measurer.latest().x, boxLeft + 96);

  //    (d) PageUp that scrolls by 20px keeps up key kind:
  block.scrollTop = 20;
  block.selectionStart = 41;
  block.selectionEnd = 41;
  env.fireWin("scroll", { target: block });
  env.fireDoc("selectionchange", {});
  raf.flush();
  pressKeyBrowserOrder("PageUp", rows[1].start, { scrollTop: 0 });
  assert.equal(measurer.latest().y, boxTop, "PageUp with scroll keeps up kind and lands on Row 0 end");
  assert.equal(measurer.latest().x, boxLeft + 96);

  // 5. Scroll with NO key pending changes nothing (keeps upstream wrap affinity AND goal column):
  //    Put caret at Row 2 end (upstream) during a vertical run with goal column 96, scroll, then ArrowUp to Row 1 end!
  block.scrollTop = 0;
  block.selectionStart = 41;
  block.selectionEnd = 41;
  env.fireDoc("selectionchange", {});
  raf.flush();
  pressKeyBrowserOrder("ArrowUp", rows[3].start); // Row 2 end (x=124, y=140), goalColumn=96
  assert.equal(measurer.latest().x, boxLeft + 24);
  assert.equal(measurer.latest().y, boxTop + 2 * lineH);
  block.scrollTop = 5;
  env.fireWin("scroll", { target: block });
  raf.flush();
  assert.equal(measurer.latest().x, boxLeft + 24, "scroll with no key pending preserves upstream place");
  assert.equal(measurer.latest().y, boxTop + 2 * lineH - 5, "scroll shifts y by scrollTop only");
  pressKeyBrowserOrder("ArrowUp", rows[2].start, { scrollTop: 0 }); // Row 1 end (goal column STILL 96!)
  assert.equal(measurer.latest().y, boxTop + lineH, "goal column survived idle scroll and still lands on Row 1 end");
  assert.equal(measurer.latest().x, boxLeft + 112);

  lite.dispose();
});

test("R6-2: pointer hint belongs to the press field, clamps release y into the box, and survives touch taps without mouse events", () => {
  // Two wrapped rows:
  // Row 0 (top 0):  "alpha bravo "   (0..12, end localX 96)
  // Row 1 (top 20): "charlie delta " (12..26, end localX 112)
  const text = "alpha bravo charlie delta ";
  const lineH = 20;
  const makeTwoRowMeasurer = () => {
    let latest = null;
    const subs = new Set();
    return {
      measure(el, opts) {
        const pos = el.selectionStart ?? 0;
        const box = el.getBoundingClientRect();
        const scrollTop = el.scrollTop || 0;
        const boxBottom = box.bottom ?? box.top + box.height;
        let rowIdx = pos < 12 ? 0 : 1;
        let localX = pos < 12 ? pos * 8 : (pos - 12) * 8;
        let wrapAffinity = null;
        if (pos === 12) {
          const aff = opts?.affinity;
          let pickUp = false;
          if (aff?.mode === "upstream") {
            pickUp = true;
          } else if (aff?.mode === "pointer" && Number.isFinite(aff.clientY)) {
            const lo = box.top + 1;
            const hi = boxBottom - 1;
            const clampedY = lo > hi ? (box.top + boxBottom) / 2 : Math.min(hi, Math.max(lo, aff.clientY));
            const upCenter = box.top - scrollTop + lineH / 2;
            const downCenter = box.top + lineH - scrollTop + lineH / 2;
            pickUp = Math.abs(clampedY - upCenter) < Math.abs(clampedY - downCenter);
          }
          if (pickUp) {
            rowIdx = 0;
            localX = 96;
            wrapAffinity = "upstream";
          } else {
            rowIdx = 1;
            localX = 0;
            wrapAffinity = "downstream";
          }
        }
        const markerTop = rowIdx * lineH;
        const rect = {
          x: box.left + localX,
          y: box.top + markerTop - scrollTop,
          width: 8,
          height: lineH,
          visible: true,
          glyph: wrapAffinity === "upstream" ? "" : (text[pos] || ""),
          color: "rgb(20, 20, 20)",
          fontSize: "14px",
          fontFamily: "Inter",
          box,
          el,
          pos,
          markerLeft: localX,
          markerTop,
          wrapAffinity,
        };
        latest = rect;
        for (const fn of subs) fn(rect);
        return rect;
      },
      latest() { return latest; },
      clear() { latest = null; for (const fn of subs) fn(null); },
      subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
      invalidate() {},
    };
  };

  for (const inputKind of ["mouse", "pointer-only"]) {
    const env = createFakeEnv();
    const raf = rafQueue(env.win);
    const measurer = makeTwoRowMeasurer();
    const settings = { ...DEFAULTS, cursorStyle: "Box", hideNativeCaret: true };
    const lite = installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings });

    const gutter = makeChainNode({ tagName: "DIV", className: "rm-multibar", parent: env.body });
    const block = makeField({
      tagName: "TEXTAREA",
      className: "rm-block__input",
      parent: env.body,
      doc: env.doc,
      box: { left: 100, top: 100, width: 120, height: 60 },
    });
    block.value = text;
    const block2 = makeField({
      tagName: "TEXTAREA",
      className: "rm-block__input",
      parent: env.body,
      doc: env.doc,
      box: { left: 100, top: 300, width: 120, height: 60 },
    });
    block2.value = text;

    const fireDown = (target, clientX, clientY) => {
      env.fireDoc("pointerdown", { target, clientX, clientY, buttons: 1, isTrusted: true });
      if (inputKind === "mouse") {
        env.fireDoc("mousedown", { target, clientX, clientY, buttons: 1, isTrusted: true });
      }
    };
    const fireUp = (target, clientX, clientY) => {
      env.fireDoc("pointerup", { target, clientX, clientY, buttons: 0, isTrusted: true });
      if (inputKind === "mouse") {
        env.fireDoc("mouseup", { target, clientX, clientY, buttons: 0, isTrusted: true });
      }
    };

    // Focus block and put caret at Row 0 end (pos=12, upstream: x=196, y=100).
    block.selectionStart = 0;
    block.selectionEnd = 0;
    env.doc.activeElement = block;
    env.fireDoc("focusin", { target: block });
    for (let i = 0; i < 6; i += 1) raf.flush();
    env.fireDoc("keydown", { key: "End", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, isComposing: false });
    block.selectionStart = 12;
    block.selectionEnd = 12;
    env.fireDoc("selectionchange", {});
    raf.flush();
    env.fireDoc("keyup", { key: "End", target: block, isTrusted: true });
    assert.equal(measurer.latest().y, 100, `${inputKind}: caret starts at Row 0 end`);
    assert.equal(measurer.latest().x, 196);

    // Case 1: Press OUTSIDE field (gutter), drag inside, release INSIDE block at Row 1 (clientY=128):
    //         must give NO hint and keep caret at Row 0 end (196, 100)!
    fireDown(gutter, 80, 108);
    raf.flush();
    fireUp(block, 105, 128);
    raf.flush();
    assert.equal(measurer.latest().y, 100, `${inputKind}: press outside + release inside keeps Row 0 end`);
    assert.equal(measurer.latest().x, 196);

    // Case 2: Press INSIDE block at Row 0 end (clientY=108), hold across frame, drag across wrap,
    //         release OUTSIDE on body at Row 1 y=128 (and also far below box at y=400, clamped into box):
    //         moves caret to Row 1 start (100, 120)!
    fireDown(block, 200, 108);
    raf.flush();
    assert.equal(measurer.latest().y, 100, `${inputKind}: press at Row 0 end holds Row 0 end`);
    env.fireDoc("pointermove", { target: env.body, clientX: 98, clientY: 128, buttons: 1 });
    fireUp(env.body, 98, 128);
    raf.flush();
    assert.equal(measurer.latest().y, 120, `${inputKind}: drag from Row 0 end and release outside at Row 1 moves to Row 1 start`);
    assert.equal(measurer.latest().x, 100);

    // Release far above box (y=20 -> clamped into box top) moves back to Row 0 end (196, 100):
    fireDown(block, 102, 128);
    raf.flush();
    fireUp(env.body, 98, 20);
    raf.flush();
    assert.equal(measurer.latest().y, 100, `${inputKind}: release far above field clamps into box and picks Row 0 end`);

    // Case 3a: Tap focusing DIFFERENT field block2 at Row 0 end (clientY=308) with frame during touch hold
    //          and focusin/selectionchange arriving AFTER release!
    fireDown(block2, 200, 308);
    raf.flush();
    fireUp(block2, 200, 308);
    env.doc.activeElement = block2;
    env.fireDoc("focusout", { target: block, relatedTarget: block2 });
    env.fireDoc("focusin", { target: block2, relatedTarget: block });
    block2.selectionStart = 12;
    block2.selectionEnd = 12;
    env.fireDoc("selectionchange", {});
    raf.flush();
    assert.equal(measurer.latest().y, 300, `${inputKind}: tap focusing another field uses press hint after focusin`);
    assert.equal(measurer.latest().x, 196);

    // Case 3b: Tap collapsing a range selection (0..26 -> 12) on focused block2 at Row 0 end (clientY=308):
    block2.selectionStart = 0;
    block2.selectionEnd = 26;
    env.fireDoc("selectionchange", {});
    raf.flush();
    fireDown(block2, 200, 308);
    raf.flush();
    fireUp(block2, 200, 308);
    block2.selectionStart = 12;
    block2.selectionEnd = 12;
    env.fireDoc("selectionchange", {});
    raf.flush();
    assert.equal(measurer.latest().y, 300, `${inputKind}: tap collapsing a range selection keeps hint until measure`);
    assert.equal(measurer.latest().x, 196);

    // Hint cleared by idle scroll (no measure pending) and by blur of that field:
    block2.selectionStart = 2;
    block2.selectionEnd = 2;
    env.fireDoc("selectionchange", {});
    raf.flush();
    fireDown(block2, 200, 308);
    fireUp(block2, 200, 308);
    env.fireWin("scroll", { target: block2 }); // no measure was pending before scroll -> clears hint
    raf.flush();
    block2.selectionStart = 12;
    block2.selectionEnd = 12;
    env.fireDoc("selectionchange", {});
    raf.flush();
    assert.equal(measurer.latest().y, 320, `${inputKind}: scroll with no pending measure clears unused pointer hint`);

    lite.dispose();
  }
});

test("R6-4: clip-chain resize drops kept clip and re-applies clip without measuring or hit-testing unless the field moves, shared with settle loop", () => {
  for (const mode of ["lite", "canvas"]) {
    const env = createFakeEnv();
    const origNow = performance.now;
    const origRaf = globalThis.requestAnimationFrame;
    const origCaf = globalThis.cancelAnimationFrame;
    let fakeNow = 1000;
    let nextId = 1;
    const queue = new Map();
    performance.now = () => fakeNow;
    env.win.performance = { now: () => fakeNow };
    env.win.requestAnimationFrame = (cb) => { const id = nextId++; queue.set(id, cb); return id; };
    env.win.cancelAnimationFrame = (id) => { queue.delete(id); };
    globalThis.requestAnimationFrame = env.win.requestAnimationFrame;
    globalThis.cancelAnimationFrame = env.win.cancelAnimationFrame;

    const runOneFrame = () => {
      fakeNow += 16.67;
      const batch = [...queue.entries()];
      queue.clear();
      for (const [, cb] of batch) cb(fakeNow);
    };

    try {
      let scrollerBox = { left: 0, top: 50, right: 800, bottom: 500, width: 800, height: 450 };
      let clipReads = 0;
      const scroller = makeChainNode({ tagName: "DIV", className: "rm-article-wrapper", parent: env.body });
      scroller.getBoundingClientRect = () => {
        clipReads += 1;
        return { ...scrollerBox };
      };
      const flow = makeChainNode({ tagName: "DIV", className: "rm-block-children", parent: scroller });
      const origComputed = env.win.getComputedStyle;
      env.win.getComputedStyle = (el) => {
        if (el === scroller) return { overflowX: "visible", overflowY: "auto", position: "static", zIndex: "auto", display: "block" };
        return origComputed ? origComputed(el) : { overflowX: "visible", overflowY: "visible", position: "static", zIndex: "auto", display: "block" };
      };
      let fieldBox = { left: 100, top: 200, width: 300, height: 40, right: 400, bottom: 240 };
      const block = makeField({
        tagName: "TEXTAREA",
        className: "rm-block__input",
        parent: flow,
        doc: env.doc,
        box: fieldBox,
      });
      block.getBoundingClientRect = () => ({ ...fieldBox });
      block.value = "hello";
      block.selectionStart = 5;
      block.selectionEnd = 5;

      let hitTests = 0;
      env.doc.elementFromPoint = () => {
        hitTests += 1;
        return block;
      };

      const subs = new Set();
      let latestRect = null;
      let measureCalls = 0;
      const measurer = {
        measure(el) {
          measureCalls += 1;
          const b = el.getBoundingClientRect();
          const rect = {
            x: b.left + (el.selectionStart || 0) * 8,
            y: b.top + 4,
            width: 8,
            height: 19,
            visible: true,
            glyph: "",
            color: "rgb(20, 20, 20)",
            fontSize: "14px",
            fontFamily: "Inter",
            box: b,
            el,
            pos: el.selectionStart ?? 0,
            markerLeft: (el.selectionStart || 0) * 8,
            markerTop: 4,
          };
          latestRect = rect;
          for (const fn of subs) fn(rect);
          return rect;
        },
        latest() { return latestRect; },
        clear() { latestRect = null; for (const fn of subs) fn(null); },
        restore(r) { latestRect = r; for (const fn of subs) fn(r); },
        subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
        invalidate() {},
      };

      const settings = {
        ...DEFAULTS,
        cursorStyle: "Box",
        smoothEnabled: mode === "canvas",
        energyEffect: mode === "canvas",
        hideNativeCaret: true,
      };
      const engine = mode === "canvas" ? new CursorEngine({ settings, doc: env.doc, measurer }) : null;
      const follower = mode === "canvas"
        ? installCanvasCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings, getEngine: () => engine })
        : installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings });
      if (engine) engine.start();

      const ro = env.resizeObservers[0];
      env.doc.activeElement = block;
      env.fireDoc("focusin", { target: block });
      if (engine) env.fireWin("focusin", { target: block });
      for (let i = 0; i < 6; i += 1) runOneFrame();

      // 1. 18 frames of scroller shrinking (500 -> 320) next to a non-moving field (with transitionrun active):
      //    0 measures, 0 hit tests, at most 18 clip reads!
      measureCalls = 0;
      hitTests = 0;
      clipReads = 0;
      env.fireDoc("transitionrun", { target: scroller });
      for (let f = 1; f <= 18; f += 1) {
        const bottom = 500 - f * 10;
        scrollerBox = { left: 0, top: 50, right: 800, bottom, width: 800, height: bottom - 50 };
        runOneFrame();
        ro.fire(scroller, 800, bottom - 50);
      }
      if (engine) runOneFrame();
      assert.equal(measureCalls, 0, `${mode}: 18 frames of non-moving field + scroller resize run 0 measures`);
      assert.equal(hitTests, 0, `${mode}: 18 frames of scroller resize run 0 hit tests`);
      assert.ok(clipReads <= 18, `${mode}: clip reads (${clipReads}) <= 18 across 18 frames`);
      if (engine) assert.equal(engine.canvasWrapper.style.height, "270px", "canvas wrapper reflects final scroller height");

      // 2. Scroller shrinks past caret (bottom=180 < caret y=204) then grows back (bottom=500):
      //    hides and restores with 0 measures and 0 hit tests!
      measureCalls = 0;
      hitTests = 0;
      scrollerBox = { left: 0, top: 50, right: 800, bottom: 180, width: 800, height: 130 };
      ro.fire(scroller, 800, 130);
      runOneFrame();
      if (mode === "canvas") {
        assert.equal(measurer.latest(), null, "canvas hides caret when scroller shrinks past it");
        assert.equal(engine.canvasWrapper.style.height, "130px");
      } else {
        assert.equal(follower.overlay.style.display, "none", "lite hides caret when scroller shrinks past it");
      }
      scrollerBox = { left: 0, top: 50, right: 800, bottom: 500, width: 800, height: 450 };
      ro.fire(scroller, 800, 450);
      runOneFrame();
      if (mode === "canvas") {
        assert.ok(measurer.latest(), "canvas restores caret when scroller grows back");
        assert.equal(engine.canvasWrapper.style.height, "450px");
      } else {
        assert.equal(follower.overlay.style.display, "", "lite restores caret when scroller grows back");
      }
      assert.equal(measureCalls, 0, `${mode}: clip-hide and clip-restore run 0 measures`);
      assert.equal(hitTests, 0, `${mode}: clip-hide and clip-restore run 0 hit tests`);

      // 3. Field that DOES move with scroller during CSS transitionrun (18 frames):
      //    followed every frame, shared with settle loop -> 18 measures (NOT 36!).
      for (let i = 0; i < 6; i += 1) runOneFrame();
      measureCalls = 0;
      env.fireDoc("transitionrun", { target: scroller });
      for (let f = 1; f <= 18; f += 1) {
        const left = f * 10;
        scrollerBox = { left, top: 50, right: 800, bottom: 500, width: 800 - left, height: 450 };
        fieldBox = { left: 100 + left, top: 200, width: 300, height: 40, right: 400 + left, bottom: 240 };
        runOneFrame();
        ro.fire(scroller, 800 - left, 450);
      }
      assert.equal(measureCalls, 18, `${mode}: moving field during transitionrun shares update with settle (18, not 36)`);
      assert.equal(measurer.latest().x, 100 + 180 + 40, `${mode}: moving field is followed to final position`);

      // 4. Command-palette style shrink on a keystroke (10 keys, box shrinks 456 -> 240 on key 5):
      //    exactly 10 measures, 0 extra measures from the clip-chain shrink!
      for (let i = 0; i < 6; i += 1) runOneFrame();
      measureCalls = 0;
      for (let k = 1; k <= 10; k += 1) {
        block.value += "a";
        block.selectionStart = block.value.length;
        block.selectionEnd = block.value.length;
        env.fireDoc("input", { target: block, isTrusted: true });
        env.fireDoc("selectionchange", {});
        runOneFrame();
        if (k === 5) {
          scrollerBox = { left: 180, top: 50, right: 800, bottom: 290, width: 620, height: 240 };
          ro.fire(scroller, 620, 240);
        }
      }
      assert.equal(measureCalls, 10, `${mode}: 10 keys with palette clip shrink give exactly 10 measures`);

      follower.dispose();
      if (engine) engine.stop();
    } finally {
      performance.now = origNow;
      globalThis.requestAnimationFrame = origRaf;
      globalThis.cancelAnimationFrame = origCaf;
    }
  }
});

test("R7-1: goal column matches Chromium across all truth-r6 sequences (lazy set, kept through no-op keys/clicks/clamped ends/scrolls, unset on real non-vertical moves)", () => {
  const lineH = 22.5;
  const boxLeft = 100;
  const boxTop = 100;

  // Fixture B / B2 geometry from truth-r6.md:
  // Row 0 (visible row 1):  0..9   endX 64.6  (short row above long row)
  // Row 1 (visible row 2):  9..36  endX 251.6 (pos 16 -> x 65.0)
  // Row 2 (visible row 3): 36..78  endX 250.0 (pos 44 -> x 66.4)
  // Row 3 (visible row 4): 78..86  endX 62.8  (EOF 86 -> x 62.8)
  const textB = "aa bb cc ddddddddddddddddddddddddddddd eeeee fffff ggggg hhhhh iiiii jjjjj kkkkk lllll";
  const rowsB = [
    { start: 0, end: 9, endX: 64.6, top: 0 },
    { start: 9, end: 36, endX: 251.6, top: lineH },
    { start: 36, end: 78, endX: 250.0, top: lineH * 2 },
    { start: 78, end: 86, endX: 62.8, top: lineH * 3 },
  ];

  // Fixture C geometry from truth-r6.md (3 rows tall, 8 rows of text, scrolls on vertical moves):
  const sentence = "The quick brown fox jumps over the lazy dog near the riverbank while seventeen extraordinarily long caterpillars promenade past.";
  const textC = `${sentence} ${sentence}`;
  const rowsC = [
    { start: 0, end: 35, endX: 253.4, top: 0 },
    { start: 35, end: 69, endX: 239.2, top: lineH },
    { start: 69, end: 100, endX: 218.2, top: lineH * 2 },
    { start: 100, end: 133, endX: 237.8, top: lineH * 3 },
    { start: 133, end: 164, endX: 225.8, top: lineH * 4 },
    { start: 164, end: 198, endX: 239.1, top: lineH * 5 },
    { start: 198, end: 229, endX: 218.1, top: lineH * 6 },
    { start: 229, end: 257, endX: 202.2, top: lineH * 7 },
  ];

  const makeTruthFixture = ({ text, rows, fieldHeight }) => {
    const env = createFakeEnv();
    let fakeNow = 1000;
    env.win.performance = { now: () => fakeNow };
    env.win.navigator = { platform: "MacIntel" };
    const raf = rafQueue(env.win);
    let latest = null;
    const subs = new Set();
    const measurer = {
      measure(el, opts) {
        const pos = el.selectionStart ?? 0;
        const box = el.getBoundingClientRect();
        const scrollTop = el.scrollTop || 0;
        const boundary = rows.findIndex((r, idx) => idx > 0 && r.start === pos);
        let rowIdx;
        let localX;
        let wrapAffinity = null;
        if (boundary > 0) {
          const upRow = rows[boundary - 1];
          const downRow = rows[boundary];
          const upLocalX = upRow.endX;
          const downLocalX = 0;
          const aff = opts?.affinity;
          let pickUp = false;
          if (aff?.mode === "upstream") {
            pickUp = true;
          } else if (aff?.mode === "pointer" && Number.isFinite(aff.clientY)) {
            const upCenter = box.top + upRow.top - scrollTop + lineH / 2;
            const downCenter = box.top + downRow.top - scrollTop + lineH / 2;
            pickUp = Math.abs(aff.clientY - upCenter) < Math.abs(aff.clientY - downCenter);
          } else if ((aff?.mode === "up" || aff?.mode === "down") && Number.isFinite(aff.goalX)) {
            pickUp = Math.abs(aff.goalX - upLocalX) < Math.abs(aff.goalX - downLocalX);
          }
          if (pickUp) {
            rowIdx = boundary - 1;
            localX = upLocalX;
            wrapAffinity = "upstream";
          } else {
            rowIdx = boundary;
            localX = downLocalX;
            wrapAffinity = "downstream";
          }
        } else {
          rowIdx = rows.findIndex((r) => pos >= r.start && pos < r.end);
          if (rowIdx < 0) rowIdx = rows.length - 1;
          const row = rows[rowIdx];
          if (pos === text.length) localX = row.endX;
          else if (row === rowsB[1] && pos === 16) localX = 65.0;
          else if (row === rowsB[2] && pos === 44) localX = 66.4;
          else localX = ((pos - row.start) / Math.max(1, row.end - row.start)) * row.endX;
        }
        const markerTop = rows[rowIdx].top;
        const rect = {
          x: box.left + localX,
          y: box.top + markerTop - scrollTop,
          width: 8,
          height: lineH,
          visible: true,
          glyph: wrapAffinity === "upstream" ? "" : (text[pos] || ""),
          color: "rgb(20, 20, 20)",
          fontSize: "15px",
          fontFamily: "Inter",
          box,
          el,
          pos,
          markerLeft: localX,
          markerTop,
          wrapAffinity,
        };
        latest = rect;
        for (const fn of subs) fn(rect);
        return rect;
      },
      latest() { return latest; },
      clear() { latest = null; for (const fn of subs) fn(null); },
      subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
      invalidate() {},
    };
    const settings = { ...DEFAULTS, cursorStyle: "Box", hideNativeCaret: true };
    const lite = installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings });
    const block = makeField({
      tagName: "TEXTAREA",
      className: "rm-block__input",
      parent: env.body,
      doc: env.doc,
      box: { left: boxLeft, top: boxTop, width: 270, height: fieldHeight },
    });
    block.value = text;
    block.selectionStart = 0;
    block.selectionEnd = 0;
    block.scrollTop = 0;
    env.doc.activeElement = block;
    env.fireDoc("focusin", { target: block });
    for (let i = 0; i < 6; i += 1) {
      fakeNow += 16;
      raf.flush();
    }

    const clickAt = (pos, clientY, { flush = true } = {}) => {
      env.fireDoc("pointerdown", { target: block, button: 0, isPrimary: true, clientY, isTrusted: true });
      env.fireDoc("mousedown", { target: block, button: 0, clientY, isTrusted: true });
      if (pos !== block.selectionStart || pos !== block.selectionEnd) {
        block.selectionStart = pos;
        block.selectionEnd = pos;
        env.fireDoc("selectionchange", {});
      }
      env.fireDoc("pointerup", { target: block, button: 0, isPrimary: true, clientY, isTrusted: true });
      env.fireDoc("mouseup", { target: block, button: 0, clientY, isTrusted: true });
      if (flush) {
        fakeNow += 16;
        raf.flush();
      }
    };

    const sendKey = (key, newPos, { metaKey = false, shiftKey = false, scrollTop = null, flush = true, keyup = true } = {}) => {
      env.fireDoc("keydown", { key, metaKey, ctrlKey: false, altKey: false, shiftKey, isComposing: false });
      if (newPos != null) {
        block.selectionStart = newPos;
        block.selectionEnd = newPos;
        env.fireDoc("selectionchange", {});
      }
      if (scrollTop != null) {
        block.scrollTop = scrollTop;
        env.fireWin("scroll", { target: block });
      }
      if (keyup) env.fireDoc("keyup", { key, metaKey, shiftKey, target: block, isTrusted: true });
      if (flush) {
        fakeNow += 16;
        raf.flush();
      }
    };

    const advance = (ms) => { fakeNow += ms; };
    const flushFrame = () => { fakeNow += 16; raf.flush(); };

    return { env, block, measurer, lite, clickAt, sendKey, advance, flushFrame };
  };

  // --- Table row 1, 2, 3 (both with frame AND with no frame between chained keys, matching rc-candidate.mjs) ---
  for (const subFrame of [false, true]) {
    const f = makeTruthFixture({ text: textB, rows: rowsB, fieldHeight: lineH * 7 });

    // Row 1: click in row 2 (x ~ 28 < 32.3), line-end key -> pos 36 (row 2 end, 251.6), ArrowUp -> pos 9 (end of row 1, 64.6).
    f.clickAt(12, boxTop + lineH * 1.5);
    assert.ok(f.measurer.latest().markerLeft < 32.3, "click in row 2 is left of row 1 midpoint");
    f.sendKey("ArrowRight", 36, { metaKey: true, flush: !subFrame });
    f.sendKey("ArrowUp", 9);
    assert.equal(f.measurer.latest().y, boxTop, `subFrame=${subFrame}: click row 2, line-end, ArrowUp -> end of row 1`);
    assert.equal(f.measurer.latest().x, boxLeft + 64.6);

    // Row 2: then a Shift tap (moves nothing), then ArrowDown -> end of row 2 (251.6).
    f.sendKey("Shift", null, { shiftKey: true, flush: !subFrame });
    f.sendKey("ArrowDown", 36);
    assert.equal(f.measurer.latest().y, boxTop + lineH, `subFrame=${subFrame}: Shift tap leaves goalX untouched -> end of row 2`);
    assert.equal(f.measurer.latest().x, boxLeft + 251.6);

    // Row 3: ArrowUp -> end of row 1, Cmd+C (moves nothing), ArrowDown -> end of row 2 (251.6).
    f.sendKey("ArrowUp", 9, { flush: !subFrame });
    f.sendKey("c", null, { metaKey: true });
    f.sendKey("ArrowDown", 36);
    assert.equal(f.measurer.latest().y, boxTop + lineH, `subFrame=${subFrame}: ArrowUp, Cmd+C, ArrowDown -> end of row 2`);
    assert.equal(f.measurer.latest().x, boxLeft + 251.6);

    // Click on the caret's own place during a vertical run leaves goalX alone too:
    f.sendKey("ArrowUp", 9);
    f.clickAt(9, boxTop + lineH * 0.5); // click on row 1 end (caret's own place)
    f.sendKey("ArrowDown", 36);
    assert.equal(f.measurer.latest().y, boxTop + lineH, `subFrame=${subFrame}: click on caret's own place leaves goalX untouched -> end of row 2`);
    assert.equal(f.measurer.latest().x, boxLeft + 251.6);

    // Additional truth-r6 sequence: line-start then line-end in the short row, then ArrowDown -> row 2 at short row's end x (65.0).
    f.sendKey("ArrowUp", 9, { flush: !subFrame });
    f.sendKey("ArrowLeft", 0, { metaKey: true, flush: !subFrame });
    f.sendKey("ArrowRight", 9, { metaKey: true, flush: !subFrame });
    f.sendKey("ArrowDown", 16);
    assert.equal(f.measurer.latest().y, boxTop + lineH, `subFrame=${subFrame}: Home+End in short row, ArrowDown -> row 2`);
    assert.equal(f.measurer.latest().x, boxLeft + 65.0);

    // ArrowDown again -> row 3 at the same x (66.4).
    f.sendKey("ArrowDown", 44);
    assert.equal(f.measurer.latest().y, boxTop + lineH * 2, `subFrame=${subFrame}: ArrowDown again -> row 3`);
    assert.equal(f.measurer.latest().x, boxLeft + 66.4);

    // Two ArrowUp back to row 1 -> row 1 end (64.6).
    f.sendKey("ArrowUp", 16, { flush: !subFrame });
    f.sendKey("ArrowUp", 9);
    assert.equal(f.measurer.latest().y, boxTop, `subFrame=${subFrame}: two ArrowUp back to row 1 -> row 1 end`);
    assert.equal(f.measurer.latest().x, boxLeft + 64.6);

    // ArrowLeft and ArrowRight, then ArrowDown -> ArrowRight lands at start of row 2, so ArrowDown goes to start of row 3 (x 0).
    f.sendKey("ArrowLeft", 8, { flush: !subFrame });
    f.sendKey("ArrowRight", 9, { flush: !subFrame });
    f.sendKey("ArrowDown", 36);
    assert.equal(f.measurer.latest().y, boxTop + lineH * 2, `subFrame=${subFrame}: ArrowLeft+ArrowRight resets goalX -> start of row 3`);
    assert.equal(f.measurer.latest().x, boxLeft);

    f.lite.dispose();
  }

  // --- Table row 4 (B2): from left edge ArrowDown 6x (clamps to EOF 86, x=62.8), no-op line-end, ArrowUp, ArrowUp -> row 3 start, row 2 start ---
  {
    const f = makeTruthFixture({ text: textB, rows: rowsB, fieldHeight: lineH * 7 });
    f.sendKey("ArrowDown", 9);
    f.sendKey("ArrowDown", 36);
    f.sendKey("ArrowDown", 78);
    f.sendKey("ArrowDown", 86); // clamped to EOF (row 4, x 62.8) — keeps goalX = 0!
    f.sendKey("ArrowDown", null); // already at EOF
    f.sendKey("ArrowDown", null); // already at EOF
    assert.equal(f.measurer.latest().x, boxLeft + 62.8);
    f.sendKey("ArrowRight", null, { metaKey: true }); // line-end at EOF moves nothing!
    f.sendKey("ArrowUp", 36);
    assert.equal(f.measurer.latest().y, boxTop + lineH * 2, "B2: first ArrowUp lands on start of row 3");
    assert.equal(f.measurer.latest().x, boxLeft);
    f.sendKey("ArrowUp", 9);
    assert.equal(f.measurer.latest().y, boxTop + lineH, "B2: second ArrowUp keeps goalX=0 -> start of row 2 (NOT end of row 1)");
    assert.equal(f.measurer.latest().x, boxLeft);
    f.lite.dispose();
  }

  // --- Two ArrowDown presses with no frame between, from start of row 1 (A sequence from truth-r6.md) ---
  {
    const f = makeTruthFixture({ text: sentence, rows: rowsC.slice(0, 4), fieldHeight: lineH * 7 });
    f.sendKey("ArrowDown", 35, { flush: false });
    f.sendKey("ArrowDown", 69, { flush: true });
    assert.equal(f.measurer.latest().y, boxTop + lineH * 2, "two ArrowDown with no frame between -> start of row 3");
    assert.equal(f.measurer.latest().x, boxLeft);
    f.sendKey("ArrowDown", 100);
    assert.equal(f.measurer.latest().y, boxTop + lineH * 3, "one more ArrowDown -> start of row 4");
    assert.equal(f.measurer.latest().x, boxLeft);
    f.lite.dispose();
  }

  // --- Table row 5 (C, scrolling field): 5 ArrowDown along left edge to EOF, no-op line-end, 4 ArrowUp -> start of each row ---
  {
    const f = makeTruthFixture({ text: textC, rows: rowsC, fieldHeight: lineH * 3 });
    // Start at row 5 start (pos 164, scrolled so row 5 is visible at top) and move down along left edge:
    f.block.scrollTop = lineH * 5;
    f.clickAt(164, boxTop + lineH * 0.5);
    assert.equal(f.measurer.latest().x, boxLeft);

    f.sendKey("ArrowDown", 198, { scrollTop: lineH * 5 });
    assert.equal(f.measurer.latest().x, boxLeft, "C: ArrowDown 1 stays at left edge");
    f.sendKey("ArrowDown", 229, { scrollTop: lineH * 5 });
    assert.equal(f.measurer.latest().x, boxLeft, "C: ArrowDown 2 stays at left edge");
    f.sendKey("ArrowDown", 257, { scrollTop: lineH * 5 });
    assert.equal(f.measurer.latest().x, boxLeft + 202.2, "C: ArrowDown 3 clamps to EOF");
    f.sendKey("ArrowDown", null); // ArrowDown 4 (already at EOF)
    f.sendKey("ArrowDown", null); // ArrowDown 5 (already at EOF)
    f.sendKey("ArrowRight", null, { metaKey: true }); // no-op line-end at EOF

    const upSteps = [
      { pos: 198, row: 6, scrollTop: lineH * 5 },
      { pos: 164, row: 5, scrollTop: lineH * 5 },
      { pos: 133, row: 4, scrollTop: lineH * 4 },
      { pos: 100, row: 3, scrollTop: lineH * 2 },
    ];
    for (let i = 0; i < upSteps.length; i += 1) {
      const step = upSteps[i];
      f.sendKey("ArrowUp", step.pos, { scrollTop: step.scrollTop });
      assert.equal(f.measurer.latest().x, boxLeft, `C: ArrowUp ${i + 1} stays at start of row (goalX=0)`);
      assert.equal(f.measurer.latest().y, boxTop + step.row * lineH - step.scrollTop, `C: ArrowUp ${i + 1} lands on row ${step.row}`);
    }
    // PageDown / PageUp that scroll without changing selection preserve downstream place and goalX:
    f.sendKey("PageDown", null, { scrollTop: lineH * 5 });
    f.sendKey("PageUp", null, { scrollTop: lineH * 2 });
    assert.equal(f.measurer.latest().x, boxLeft, "C: PageUp after PageDown stays at start of row");
    assert.equal(f.measurer.latest().y, boxTop + 3 * lineH - lineH * 2);

    f.lite.dispose();
  }

  // --- A real move keeps its key kind however late the browser reports it (no time-based expiry) ---
  // Live, round 7 dropped the kind when selectionchange arrived 16 ms or more after keydown.
  {
    const f = makeTruthFixture({ text: textB, rows: rowsB, fieldHeight: lineH * 7 });
    const down = (key, metaKey = false) => f.env.fireDoc("keydown", { key, metaKey, ctrlKey: false, altKey: false, shiftKey: false, isComposing: false });
    const up = (key, metaKey = false) => f.env.fireDoc("keyup", { key, metaKey, target: f.block, isTrusted: true });
    const moveTo = (pos) => { f.block.selectionStart = pos; f.block.selectionEnd = pos; };

    f.clickAt(12, boxTop + lineH * 1.5);
    down("ArrowRight", true);
    moveTo(36);
    f.advance(40);
    f.env.fireDoc("selectionchange", {});
    up("ArrowRight", true);
    f.flushFrame();
    assert.equal(f.measurer.latest().y, boxTop + lineH, "line-end key reported 40 ms late still lands at the end of row 2");
    assert.equal(f.measurer.latest().x, boxLeft + 251.6);

    down("ArrowDown");
    moveTo(78);
    f.advance(40);
    f.env.fireDoc("selectionchange", {});
    up("ArrowDown");
    f.flushFrame();
    assert.equal(f.measurer.latest().y, boxTop + lineH * 2, "ArrowDown reported 40 ms late keeps the column: end of row 3");
    assert.equal(f.measurer.latest().x, boxLeft + 250.0);
    f.lite.dispose();
  }

  // --- Two keys before the browser dispatches any selectionchange (keydown, keydown, then the events) ---
  // Live, round 7 handled these only when a frame was already pending at the second keydown.
  {
    const f = makeTruthFixture({ text: textB, rows: rowsB, fieldHeight: lineH * 7 });
    const down = (key, metaKey = false) => f.env.fireDoc("keydown", { key, metaKey, ctrlKey: false, altKey: false, shiftKey: false, isComposing: false });
    const up = (key, metaKey = false) => f.env.fireDoc("keyup", { key, metaKey, target: f.block, isTrusted: true });
    const moveTo = (pos) => { f.block.selectionStart = pos; f.block.selectionEnd = pos; };

    // Table row 1: click in row 2, line-end, ArrowUp -> end of row 1.
    f.clickAt(12, boxTop + lineH * 1.5);
    down("ArrowRight", true);
    moveTo(36);
    down("ArrowUp");
    moveTo(9);
    f.env.fireDoc("selectionchange", {});
    up("ArrowRight", true);
    up("ArrowUp");
    f.flushFrame();
    assert.equal(f.measurer.latest().y, boxTop, "line-end then ArrowUp with no event between -> end of row 1");
    assert.equal(f.measurer.latest().x, boxLeft + 64.6);

    // Table row 3: ArrowDown back, then ArrowUp and Cmd+C with no event between, then ArrowDown -> end of row 2.
    f.sendKey("ArrowDown", 36);
    assert.equal(f.measurer.latest().x, boxLeft + 251.6);
    down("ArrowUp");
    moveTo(9);
    down("c", true);
    f.env.fireDoc("selectionchange", {});
    up("ArrowUp");
    up("c", true);
    f.flushFrame();
    assert.equal(f.measurer.latest().y, boxTop, "ArrowUp then Cmd+C with no event between -> end of row 1");
    assert.equal(f.measurer.latest().x, boxLeft + 64.6);
    f.sendKey("ArrowDown", 36);
    assert.equal(f.measurer.latest().y, boxTop + lineH, "Cmd+C left the column alone -> end of row 2");
    assert.equal(f.measurer.latest().x, boxLeft + 251.6);

    // ArrowLeft then ArrowRight back to the same index with no event between: a real change, so the
    // caret is at the start of row 2 and the column restarts there.
    f.sendKey("ArrowUp", 9);
    assert.equal(f.measurer.latest().x, boxLeft + 64.6);
    down("ArrowLeft");
    moveTo(8);
    down("ArrowRight");
    moveTo(9);
    f.env.fireDoc("selectionchange", {});
    up("ArrowLeft");
    up("ArrowRight");
    f.flushFrame();
    assert.equal(f.measurer.latest().y, boxTop + lineH, "ArrowLeft, ArrowRight back to the same index -> start of row 2");
    assert.equal(f.measurer.latest().x, boxLeft);
    f.sendKey("ArrowDown", 36);
    assert.equal(f.measurer.latest().y, boxTop + lineH * 2, "column restarted at the left edge -> start of row 3");
    assert.equal(f.measurer.latest().x, boxLeft);
    f.lite.dispose();
  }

  // --- Typing reads nothing at keydown: the boundary check runs only for navigation state ---
  {
    const f = makeTruthFixture({ text: textB, rows: rowsB, fieldHeight: lineH * 7 });
    f.clickAt(12, boxTop + lineH * 1.5);
    f.env.fireDoc("input", { target: f.block, isTrusted: true });
    f.flushFrame();
    let reads = 0;
    const realStart = f.block.selectionStart;
    Object.defineProperty(f.block, "selectionStart", { configurable: true, get() { reads += 1; return realStart; }, set() {} });
    for (const key of ["a", "b", " ", "Backspace", "Shift"]) {
      f.env.fireDoc("keydown", { key, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, isComposing: false });
    }
    assert.equal(reads, 0, "typing keys read no selection at keydown");
    f.lite.dispose();
  }
});

test("R7-2 (R6-F1): pointer hint records only primary button/pointer and clears on pointercancel; right-click leaves caret place unchanged", () => {
  const text = "alpha bravo charlie delta ";
  const lineH = 20;
  const env = createFakeEnv();
  const raf = rafQueue(env.win);
  let latest = null;
  let measureCalls = 0;
  const subs = new Set();
  const measurer = {
    measure(el, opts) {
      measureCalls += 1;
      const pos = el.selectionStart ?? 0;
      const box = el.getBoundingClientRect();
      let rowIdx = pos < 12 ? 0 : 1;
      let localX = pos < 12 ? pos * 8 : (pos - 12) * 8;
      let wrapAffinity = null;
      if (pos === 12) {
        const aff = opts?.affinity;
        let pickUp = false;
        if (aff?.mode === "upstream") pickUp = true;
        else if (aff?.mode === "pointer" && Number.isFinite(aff.clientY)) {
          const upCenter = box.top + lineH / 2;
          const downCenter = box.top + lineH + lineH / 2;
          pickUp = Math.abs(aff.clientY - upCenter) < Math.abs(aff.clientY - downCenter);
        }
        if (pickUp) {
          rowIdx = 0;
          localX = 96;
          wrapAffinity = "upstream";
        } else {
          rowIdx = 1;
          localX = 0;
          wrapAffinity = "downstream";
        }
      }
      const rect = {
        x: box.left + localX,
        y: box.top + rowIdx * lineH,
        width: 8,
        height: lineH,
        visible: true,
        glyph: wrapAffinity === "upstream" ? "" : (text[pos] || ""),
        color: "rgb(20, 20, 20)",
        fontSize: "14px",
        fontFamily: "Inter",
        box,
        el,
        pos,
        markerLeft: localX,
        markerTop: rowIdx * lineH,
        wrapAffinity,
      };
      latest = rect;
      for (const fn of subs) fn(rect);
      return rect;
    },
    latest() { return latest; },
    clear() { latest = null; for (const fn of subs) fn(null); },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    invalidate() {},
  };
  const settings = { ...DEFAULTS, cursorStyle: "Box", hideNativeCaret: true };
  const lite = installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings });
  const block = makeField({
    tagName: "TEXTAREA",
    className: "rm-block__input",
    parent: env.body,
    doc: env.doc,
    box: { left: 100, top: 100, width: 120, height: 60 },
  });
  block.value = text;
  block.selectionStart = 12;
  block.selectionEnd = 12;
  env.doc.activeElement = block;
  env.fireDoc("focusin", { target: block });
  for (let i = 0; i < 6; i += 1) raf.flush();
  assert.equal(measurer.latest().y, 120, "starts on Row 1 start (downstream)");
  assert.equal(measurer.latest().x, 100);

  // 1. Right-click (button: 2) over Row 0 leaves caret on Row 1 start and schedules no measure:
  measureCalls = 0;
  env.fireDoc("pointerdown", { target: block, button: 2, isPrimary: true, clientY: 105, isTrusted: true });
  env.fireDoc("mousedown", { target: block, button: 2, clientY: 105, isTrusted: true });
  raf.flush();
  env.fireDoc("pointerup", { target: block, button: 2, isPrimary: true, clientY: 105, isTrusted: true });
  env.fireDoc("mouseup", { target: block, button: 2, clientY: 105, isTrusted: true });
  raf.flush();
  assert.equal(measureCalls, 0, "right-click does not measure or disturb caret");
  assert.equal(measurer.latest().y, 120, "right-click leaves caret on Row 1 start");
  assert.equal(measurer.latest().x, 100);

  // 2. Middle-click (button: 1) and secondary touch (isPrimary: false) over Row 0 leave caret on Row 1 start:
  env.fireDoc("pointerdown", { target: block, button: 1, isPrimary: true, clientY: 105, isTrusted: true });
  env.fireDoc("mousedown", { target: block, button: 1, clientY: 105, isTrusted: true });
  env.fireDoc("pointerup", { target: block, button: 1, isPrimary: true, clientY: 105, isTrusted: true });
  env.fireDoc("mouseup", { target: block, button: 1, clientY: 105, isTrusted: true });
  env.fireDoc("pointerdown", { target: block, button: 0, isPrimary: false, clientY: 105, isTrusted: true });
  env.fireDoc("pointerup", { target: block, button: 0, isPrimary: false, clientY: 105, isTrusted: true });
  raf.flush();
  assert.equal(measureCalls, 0, "middle-click and non-primary pointer do not measure");
  assert.equal(measurer.latest().y, 120, "middle-click and non-primary pointer keep Row 1 start");

  // 3. Cancelled primary touch press (pointercancel) drops the pointer hint before a later script selection:
  block.selectionStart = 0;
  block.selectionEnd = 0;
  env.fireDoc("selectionchange", {});
  raf.flush();
  env.fireDoc("pointerdown", { target: block, button: 0, isPrimary: true, pointerType: "touch", clientY: 105, isTrusted: true });
  env.fireDoc("pointercancel", { target: block, isPrimary: true, pointerType: "touch", isTrusted: true });
  raf.flush();
  block.selectionStart = 12;
  block.selectionEnd = 12;
  env.fireDoc("selectionchange", {});
  raf.flush();
  assert.equal(measurer.latest().y, 120, "cancelled touch press drops pointer hint so later selection lands downstream");
  assert.equal(measurer.latest().x, 100);

  lite.dispose();
  assert.equal(env.docListeners.some((l) => l.type === "pointercancel"), false, "dispose removes pointercancel listener");
});

test("R7-3 (R6-F2): reapplyClip measures when index or text length changed, and onHostResize runs 0.6.9 box check on <0.5px size delta", () => {
  for (const mode of ["lite", "canvas"]) {
    const env = createFakeEnv();
    const origNow = performance.now;
    const origRaf = globalThis.requestAnimationFrame;
    const origCaf = globalThis.cancelAnimationFrame;
    let fakeNow = 1000;
    let nextId = 1;
    const queue = new Map();
    performance.now = () => fakeNow;
    env.win.performance = { now: () => fakeNow };
    env.win.requestAnimationFrame = (cb) => { const id = nextId++; queue.set(id, cb); return id; };
    env.win.cancelAnimationFrame = (id) => { queue.delete(id); };
    globalThis.requestAnimationFrame = env.win.requestAnimationFrame;
    globalThis.cancelAnimationFrame = env.win.cancelAnimationFrame;

    const runOneFrame = () => {
      fakeNow += 16.67;
      const batch = [...queue.entries()];
      queue.clear();
      for (const [, cb] of batch) cb(fakeNow);
    };

    try {
      let scrollerBox = { left: 0, top: 50, right: 800, bottom: 500, width: 800, height: 450 };
      const scroller = makeChainNode({ tagName: "DIV", className: "rm-article-wrapper", parent: env.body });
      scroller.getBoundingClientRect = () => ({ ...scrollerBox });
      const flow = makeChainNode({ tagName: "DIV", className: "rm-block-children", parent: scroller });
      const origComputed = env.win.getComputedStyle;
      env.win.getComputedStyle = (el) => {
        if (el === scroller) return { overflowX: "visible", overflowY: "auto", position: "static", zIndex: "auto", display: "block" };
        return origComputed ? origComputed(el) : { overflowX: "visible", overflowY: "visible", position: "static", zIndex: "auto", display: "block" };
      };
      let fieldBox = { left: 100, top: 200, width: 300, height: 40, right: 400, bottom: 240 };
      const block = makeField({
        tagName: "TEXTAREA",
        className: "rm-block__input",
        parent: flow,
        doc: env.doc,
        box: fieldBox,
      });
      block.getBoundingClientRect = () => ({ ...fieldBox });
      block.value = "hello";
      block.selectionStart = 5;
      block.selectionEnd = 5;

      const subs = new Set();
      let latestRect = null;
      let measureCalls = 0;
      const measurer = {
        measure(el) {
          measureCalls += 1;
          const b = el.getBoundingClientRect();
          const rect = {
            x: b.left + (el.selectionStart || 0) * 8,
            y: b.top + 4,
            width: 8,
            height: 19,
            visible: true,
            glyph: "",
            color: "rgb(20, 20, 20)",
            fontSize: "14px",
            fontFamily: "Inter",
            box: b,
            el,
            pos: el.selectionStart ?? 0,
            markerLeft: (el.selectionStart || 0) * 8,
            markerTop: 4,
          };
          latestRect = rect;
          for (const fn of subs) fn(rect);
          return rect;
        },
        latest() { return latestRect; },
        clear() { latestRect = null; for (const fn of subs) fn(null); },
        restore(r) { latestRect = r; for (const fn of subs) fn(r); },
        subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
        invalidate() {},
      };

      const settings = {
        ...DEFAULTS,
        cursorStyle: "Box",
        smoothEnabled: mode === "canvas",
        energyEffect: mode === "canvas",
        hideNativeCaret: true,
      };
      const engine = mode === "canvas" ? new CursorEngine({ settings, doc: env.doc, measurer }) : null;
      const follower = mode === "canvas"
        ? installCanvasCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings, getEngine: () => engine })
        : installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings });
      if (engine) engine.start();

      const ro = env.resizeObservers[0];
      env.doc.activeElement = block;
      env.fireDoc("focusin", { target: block });
      if (engine) env.fireWin("focusin", { target: block });
      for (let i = 0; i < 6; i += 1) runOneFrame();
      assert.equal(measurer.latest().x, 140);
      assert.equal(measurer.latest().y, 204);

      // 1. Caret moved (ArrowLeft updates selectionStart 5 -> 4 before queued selectionchange) right before ResizeObserver on scroller:
      //    reapplyClip delegates to normal measure instead of painting old x=140 and marking pos=4 as measured!
      measureCalls = 0;
      env.fireDoc("keydown", { key: "ArrowLeft", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, isComposing: false });
      block.selectionStart = 4;
      block.selectionEnd = 4;
      scrollerBox = { left: 0, top: 50, right: 800, bottom: 480, width: 800, height: 430 };
      ro.fire(scroller, 800, 430);
      assert.equal(measureCalls, 1, `${mode}: reapplyClip measures when index differs from last measured`);
      assert.equal(measurer.latest().x, 132, `${mode}: caret updated to pos=4 immediately`);
      env.fireDoc("selectionchange", {});
      env.fireDoc("keyup", { key: "ArrowLeft", target: block, isTrusted: true });
      runOneFrame();
      assert.equal(measurer.latest().x, 132);

      // 2. Text length changed right before ResizeObserver on scroller (same selectionStart=4, value grows):
      measureCalls = 0;
      block.value = "hello world";
      scrollerBox = { left: 0, top: 50, right: 800, bottom: 460, width: 800, height: 410 };
      ro.fire(scroller, 800, 410);
      assert.equal(measureCalls, 1, `${mode}: reapplyClip measures when text length differs from last measured`);

      // 3. Sibling resize shifts field top (200 -> 320) while ResizeObserver batch includes followed with <0.5px width delta (300 -> 300.25):
      measureCalls = 0;
      fieldBox = { left: 100, top: 320, width: 300.25, height: 40, right: 400.25, bottom: 360 };
      scrollerBox = { left: 0, top: 50, right: 800, bottom: 520, width: 800, height: 470 };
      ro.cb([
        { target: block, borderBoxSize: [{ inlineSize: 300.25, blockSize: 40 }] },
        { target: flow, borderBoxSize: [{ inlineSize: 800, blockSize: 400 }] },
        { target: scroller, borderBoxSize: [{ inlineSize: 800, blockSize: 470 }] },
      ]);
      assert.equal(measureCalls, 1, `${mode}: <0.5px size delta still runs 0.6.9 box check and measures moved field`);
      assert.equal(measurer.latest().y, 324, `${mode}: caret moved immediately to new field top`);

      // 4. Same <0.5px RO entry when field did NOT move at all still runs 0 measures:
      measureCalls = 0;
      scrollerBox = { left: 0, top: 50, right: 800, bottom: 500, width: 800, height: 450 };
      ro.cb([
        { target: block, borderBoxSize: [{ inlineSize: 300.25, blockSize: 40 }] },
        { target: scroller, borderBoxSize: [{ inlineSize: 800, blockSize: 450 }] },
      ]);
      assert.equal(measureCalls, 0, `${mode}: unchanged box with <0.5px RO entry still runs 0 measures`);

      follower.dispose();
      if (engine) engine.stop();
    } finally {
      performance.now = origNow;
      globalThis.requestAnimationFrame = origRaf;
      globalThis.cancelAnimationFrame = origCaf;
    }
  }
});

function keyProbeEnv() {
  const env = createFakeEnv();
  const raf = rafQueue(env.win);
  const timers = new Map();
  let nextId = 1;
  let cleared = 0;
  env.win.setTimeout = (fn, ms) => {
    assert.equal(ms, 0, "key probe uses a zero-delay timeout");
    timers.set(nextId, fn);
    return nextId++;
  };
  env.win.clearTimeout = (id) => {
    if (timers.delete(id)) cleared += 1;
  };
  const modes = [];
  const measurer = {
    measure(el, opts) {
      modes.push(opts?.affinity?.mode ?? "none");
      const box = el.getBoundingClientRect();
      return {
        x: box.left, y: box.top, width: 8, height: 20, visible: true, glyph: "a",
        color: "rgb(225, 232, 237)", fontSize: "14px", fontFamily: "Inter",
        box, el, pos: el.selectionStart ?? 0, markerLeft: 0, markerTop: 0, wrapAffinity: null,
      };
    },
    latest() { return null; },
    clear() {},
    subscribe() { return () => {}; },
    invalidate() {},
  };
  const settings = { ...DEFAULTS, cursorStyle: "Box", hideNativeCaret: true };
  const lite = installLiteCaret({ doc: env.doc, win: env.win, measurer, getSettings: () => settings });
  const block = makeField({
    tagName: "TEXTAREA", className: "rm-block__input", parent: env.body, doc: env.doc,
    box: { left: 100, top: 100, width: 120, height: 100 },
  });
  block.value = "alpha bravo seventeen huge caterpillars crawl";
  block.selectionStart = 12;
  block.selectionEnd = 12;
  env.doc.activeElement = block;
  env.fireDoc("focusin", { target: block });
  raf.flush();
  return {
    env, raf, lite, block, modes, timers,
    get cleared() { return cleared; },
    runTimers() {
      const run = [...timers.values()];
      timers.clear();
      run.forEach((fn) => fn());
    },
    key(key, extra = {}) {
      env.fireDoc("keydown", { key, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, isComposing: false, ...extra });
    },
    select(pos) {
      block.selectionStart = pos;
      block.selectionEnd = pos;
      env.fireDoc("selectionchange", {});
      raf.flush();
    },
  };
}

test("0.9.1: a held navigation key that moves nothing does not tag a later script selection", () => {
  const t = keyProbeEnv();
  t.modes.length = 0;
  t.key("ArrowUp");
  t.runTimers();
  t.select(27);
  assert.equal(t.modes.at(-1), "none", "a script selection after a no-move key is not treated as Arrow Up");
  t.lite.dispose();
});

test("0.9.1: a navigation key that moves keeps its kind, before or after the timeout", () => {
  for (const timeoutFirst of [false, true]) {
    const t = keyProbeEnv();
    t.modes.length = 0;
    t.key("ArrowUp");
    t.block.selectionStart = 27;
    t.block.selectionEnd = 27;
    if (timeoutFirst) t.runTimers();
    t.env.fireDoc("selectionchange", {});
    t.raf.flush();
    assert.notEqual(t.modes.at(-1), "none", `timeoutFirst=${timeoutFirst}: key kind reaches the measure`);
    if (!timeoutFirst) t.runTimers();
    t.select(5);
    assert.equal(t.modes.at(-1), "none", `timeoutFirst=${timeoutFirst}: kind is consumed once`);
    t.lite.dispose();
  }
});

test("0.9.1: repeated keydowns re-arm one timeout, typing arms none, dispose clears it", () => {
  const t = keyProbeEnv();
  t.key("ArrowUp");
  t.key("ArrowUp");
  t.key("ArrowUp");
  assert.equal(t.timers.size, 1, "one pending timeout for a held key");
  assert.equal(t.cleared, 2, "each repeat cancels the previous timeout");
  t.runTimers();
  t.key("a");
  assert.equal(t.timers.size, 0, "typing arms no timeout");
  t.key("ArrowDown");
  assert.equal(t.timers.size, 1);
  t.lite.dispose();
  assert.equal(t.timers.size, 0, "dispose cancels the pending timeout");
});

test("0.9.1: a same-kind repeat that moves nothing keeps the unmeasured move's kind", () => {
  for (const [key, extra] of [["ArrowUp", {}], ["ArrowDown", {}], ["End", {}]]) {
    const t = keyProbeEnv();
    t.modes.length = 0;
    t.key(key, extra);
    t.block.selectionStart = 27;
    t.block.selectionEnd = 27;
    t.key(key, extra);
    t.runTimers();
    t.env.fireDoc("selectionchange", {});
    t.raf.flush();
    assert.notEqual(t.modes.at(-1), "none", `${key}: the first key's move is measured with its kind`);
    t.lite.dispose();
  }
});

test("0.9.1: composition keydown cancels the pending key probe", () => {
  const t = keyProbeEnv();
  t.key("ArrowUp");
  assert.equal(t.timers.size, 1);
  t.key("Process", { isComposing: true });
  assert.equal(t.timers.size, 0, "an isComposing keydown cancels the probe");
  t.lite.dispose();
});

test("0.9.1: a no-move End after an unmeasured move of another kind flushes that move first", () => {
  const t = keyProbeEnv();
  t.modes.length = 0;
  t.key("ArrowRight");
  t.block.selectionStart = 45;
  t.block.selectionEnd = 45;
  t.key("End");
  t.runTimers();
  t.select(27);
  assert.equal(t.modes.at(-1), "none", "the script selection is not read as End");
  t.lite.dispose();
});

test("0.9.1: a key pressed while the field is covered does not tag the selection after the cover goes", () => {
  const t = keyProbeEnv();
  t.env.body.classList.add("bp3-overlay-open");
  const portal = makeChainNode({ className: "bp3-portal", parent: t.env.body });
  t.env.observers[0].cb([{ addedNodes: [portal], removedNodes: [] }]);
  t.raf.flush();
  t.block.selectionStart = 0;
  t.block.selectionEnd = 0;
  t.env.fireDoc("selectionchange", {});
  t.raf.flush();
  t.key("ArrowUp");
  t.runTimers();
  t.env.body.classList.remove("bp3-overlay-open");
  t.modes.length = 0;
  t.select(27);
  assert.equal(t.modes.at(-1), "none", "the selection after the cover is not read as Arrow Up");
  t.lite.dispose();
});

test("0.9.1: a move and a no-move repeat before the first frame after focus keep the move's kind", () => {
  const t = keyProbeEnv();
  t.block.selectionStart = 12;
  t.block.selectionEnd = 12;
  t.env.fireDoc("focusout", { target: t.block, relatedTarget: null });
  t.env.fireDoc("focusin", { target: t.block });
  t.modes.length = 0;
  t.key("End");
  t.block.selectionStart = 45;
  t.block.selectionEnd = 45;
  t.key("End");
  t.runTimers();
  t.env.fireDoc("selectionchange", {});
  t.raf.flush();
  assert.notEqual(t.modes.at(-1), "none", "the End move is measured as End");
  t.lite.dispose();
});
