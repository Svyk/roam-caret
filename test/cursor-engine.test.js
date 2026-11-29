import assert from "node:assert/strict";
import test from "node:test";

import { CursorEngine, blinkWakeMs, caretCoords, draw } from "../src/cursor-engine.js";
import { DEFAULTS } from "../src/cursor-smith.js";

function makeEngine(overrides = {}) {
  let rect = null;
  const engine = new CursorEngine({
    settings: { ...DEFAULTS, moveDelayMs: 0, ...overrides },
    doc: {},
    measurer: { latest: () => rect },
  });
  const el = {};
  const set = (x, pos, useEl = el) => {
    rect = { x, y: 10, width: 8, height: 16, glyph: "a", color: "#fff", fontSize: "14px", pos, el: useEl };
  };
  return { engine, set, el };
}

test("caretCoords passes pos and el through", () => {
  const { engine, set, el } = makeEngine();
  set(5, 3);
  const c = caretCoords(engine);
  assert.equal(c.pos, 3);
  assert.equal(c.el, el);
});

test("a move with a changed pos commits a move and pushes the trail", () => {
  const { engine, set } = makeEngine();
  set(5, 3);
  engine.updateActivePoint();
  set(13, 4);
  engine.updateActivePoint();
  assert.equal(engine.lastActive.pos, 4);
  assert.equal(engine.trail.length, 1);
  assert.ok(engine.lastMoveTime > 0);
});

test("an unchanged pos with a moved box translates instead of committing", () => {
  const { engine, set } = makeEngine();
  set(5, 3);
  engine.updateActivePoint();
  engine.animActive = { x: 5, top: 10, w: 8, h: 16 };
  set(25, 3);
  engine.updateActivePoint();
  assert.equal(engine.trail.length, 0);
  assert.equal(engine.lastMoveTime, 0);
  assert.equal(engine.animActive.x, 25);
});

test("the same pos in a different element is a real move", () => {
  const { engine, set } = makeEngine();
  set(5, 0);
  engine.updateActivePoint();
  set(40, 0, {});
  engine.updateActivePoint();
  assert.equal(engine.trail.length, 1);
});

test("blinkWakeMs targets the next plateau edge", () => {
  const period = 2500 / 1.2;
  // Inside the on plateau: wake at the start of the fade-out (p1 = 0.35).
  const inOn = blinkWakeMs(0.1 * period, 1.2, 0.5);
  assert.ok(Math.abs(inOn - (0.25 * period + 4)) < 2);
  // Inside the off plateau: wake at the start of the fade-in (p3 = 0.85).
  const inOff = blinkWakeMs(0.6 * period, 1.2, 0.5);
  assert.ok(Math.abs(inOff - (0.25 * period + 4)) < 2);
  assert.equal(blinkWakeMs(0, 0, 0.5), 0);
});

test("blinking + idle arms a timer instead of parking, and stop clears it", () => {
  const { engine, set } = makeEngine({ blinkingEnabled: true, torchEffect: false });
  const target = { addEventListener() {}, removeEventListener() {} };
  engine._doc = { ...target, defaultView: { ...target, visualViewport: target } };
  engine.canvasWrapper = { isConnected: true, style: {}, remove() {} };
  const timers = [];
  const cleared = [];
  const saved = {};
  const stub = (name, fn) => {
    saved[name] = globalThis[name];
    globalThis[name] = fn;
  };
  let rafFn = null;
  stub("setTimeout", (fn, ms) => (timers.push({ fn, ms }), timers.length));
  stub("clearTimeout", (id) => cleared.push(id));
  stub("requestAnimationFrame", (fn) => ((rafFn = fn), 1));
  stub("cancelAnimationFrame", () => {});
  try {
    engine.frame = () => {
      engine._canvasGear = "idle";
    };
    engine.start();
    set(5, 3);
    engine.updateActivePoint();
    rafFn();
    assert.equal(engine._parked, false);
    assert.equal(timers.length, 1);
    assert.ok(timers[0].ms >= 16);
    assert.equal(engine._canvasIdleT, 1);
    engine.stop();
    assert.deepEqual(cleared, [1]);
    assert.equal(engine._canvasIdleT, 0);
  } finally {
    for (const [name, fn] of Object.entries(saved)) globalThis[name] = fn;
  }
});

test("without blinking or a caret the loop still parks", () => {
  const { engine } = makeEngine({ blinkingEnabled: false, torchEffect: false });
  const target = { addEventListener() {}, removeEventListener() {} };
  engine._doc = { ...target, defaultView: { ...target, visualViewport: target } };
  engine.canvasWrapper = { isConnected: true, style: {}, remove() {} };
  const timers = [];
  const saved = { setTimeout: globalThis.setTimeout, requestAnimationFrame: globalThis.requestAnimationFrame, cancelAnimationFrame: globalThis.cancelAnimationFrame };
  let rafFn = null;
  globalThis.setTimeout = (fn, ms) => (timers.push({ fn, ms }), timers.length);
  globalThis.requestAnimationFrame = (fn) => ((rafFn = fn), 1);
  globalThis.cancelAnimationFrame = () => {};
  try {
    engine.frame = () => {
      engine._canvasGear = "idle";
    };
    engine.start();
    rafFn();
    assert.equal(engine._parked, true);
    assert.equal(timers.length, 0);
    engine.stop();
  } finally {
    Object.assign(globalThis, saved);
  }
});

test("D7: canvas painters draw glow whenever glow is on (without crtEffect), and combo glow adds on top", () => {
  for (const variant of [
    { cursorStyle: "Line", boxHollow: false },
    { cursorStyle: "Underline", boxHollow: false },
    { cursorStyle: "Beam", boxHollow: false },
    { cursorStyle: "Box", boxHollow: false },
    { cursorStyle: "Box", boxHollow: true },
  ]) {
    const { engine, set } = makeEngine({
      ...variant,
      glow: true,
      crtEffect: false,
      blinkingEnabled: false,
      colorLight: "#00695e",
      cursorOpacity: 1,
    });
    const drawn = [];
    const ctx = {
      shadowColor: "",
      shadowBlur: 0,
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 0,
      lineJoin: "",
      globalAlpha: 1,
      clearRect() {},
      save() {},
      restore() {},
      beginPath() {},
      moveTo() {},
      lineTo() {},
      closePath() {},
      roundRect() {},
      fillRect() {},
      measureText: () => ({ fontBoundingBoxAscent: 10, fontBoundingBoxDescent: 3 }),
      fillText() {},
      fill() { drawn.push({ shadowColor: this.shadowColor, shadowBlur: this.shadowBlur }); },
      stroke() { drawn.push({ shadowColor: this.shadowColor, shadowBlur: this.shadowBlur }); },
    };
    engine.ctx = ctx;
    engine.canvas = { ownerDocument: { defaultView: { innerWidth: 800, innerHeight: 600 } } };
    set(20, 1);
    engine.updateActivePoint();
    engine.updateSmoothCursor();
    draw(engine);
    assert.ok(drawn.length >= 1, `${variant.cursorStyle} drew`);
    assert.equal(drawn[0].shadowBlur, 8, `${variant.cursorStyle}: glow shadowBlur matches lite painter`);
    assert.equal(drawn[0].shadowColor, "rgba(0, 105, 94, 0.3)", `${variant.cursorStyle}: glow shadowColor at 0.3 alpha`);

    // Combo glow adds on top.
    drawn.length = 0;
    engine.settings = { ...engine.settings, comboEnabled: true, comboGlow: true };
    engine.comboLevel = 0.5;
    draw(engine);
    assert.ok(drawn[0].shadowBlur > 8, `${variant.cursorStyle}: combo glow adds blur on top`);

    // With glow off, no shadow is set.
    drawn.length = 0;
    ctx.shadowBlur = 0;
    ctx.shadowColor = "";
    engine.settings = { ...engine.settings, glow: false };
    draw(engine);
    assert.equal(drawn[0].shadowBlur, 0, `${variant.cursorStyle}: glow off sets no shadowBlur`);
  }
});

test("D8: idle Stardust and Idle fade arm one wake timer when blinking is off, pick earliest, clear on activity/stop, and park once done", () => {
  const { engine, set } = makeEngine({
    blinkingEnabled: false,
    stardustEnabled: true,
    stardustAlwaysOn: false,
    stardustDelayMs: 2000,
    idleFadeEnabled: true,
    idleFadeDelayMs: 4000,
    torchEffect: false,
  });
  const target = { addEventListener() {}, removeEventListener() {} };
  engine._doc = { ...target, defaultView: { ...target, visualViewport: target } };
  engine.canvasWrapper = { isConnected: true, style: {}, remove() {} };

  let now = 1000;
  const origNow = performance.now;
  const timers = [];
  const cleared = [];
  const saved = {
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
  };
  let rafFn = null;
  performance.now = () => now;
  globalThis.setTimeout = (fn, ms) => (timers.push({ fn, ms }), timers.length);
  globalThis.clearTimeout = (id) => cleared.push(id);
  globalThis.requestAnimationFrame = (fn) => ((rafFn = fn), 1);
  globalThis.cancelAnimationFrame = () => {};

  try {
    engine.frame = () => {
      engine._canvasGear = "idle";
    };
    engine.start();
    set(5, 3);
    engine.updateActivePoint();
    engine._lastActivityT = 1000;

    // At 1.2s after activity, both Stardust (2s) and Idle fade (4s) are pending: one timer for Stardust (~804ms).
    now = 2200;
    rafFn();
    assert.equal(engine._parked, false);
    assert.equal(timers.length, 1);
    assert.equal(timers[0].ms, 804, "picks earliest pending idle start (Stardust before Idle fade)");

    // Activity clears the timer.
    engine.markActivity();
    assert.deepEqual(cleared, [1], "activity clears pending idle timer");
    assert.equal(engine._canvasIdleT, 0);

    // Only Idle fade enabled: schedules timer to fade ramp start (delay - 120 = 3880ms from activity).
    timers.length = 0;
    cleared.length = 0;
    engine.settings = { ...engine.settings, stardustEnabled: false };
    engine._lastActivityT = 1000;
    now = 2200;
    rafFn();
    assert.equal(engine._parked, false);
    assert.equal(timers.length, 1);
    assert.equal(timers[0].ms, 2684, "arms timer for Idle fade start");

    // After Idle fade finishes (past delay + 1200ms), no more timers: parks cleanly.
    timers.length = 0;
    engine._canvasIdleT = 0;
    now = 6500;
    rafFn();
    assert.equal(engine._parked, true, "parks permanently after idle fade completes");
    assert.equal(timers.length, 0);

    // Unfocused/no caret parks without arming a timer.
    engine.lastActive = null;
    now = 2200;
    rafFn();
    assert.equal(engine._parked, true);
    assert.equal(timers.length, 0);

    engine.stop();
  } finally {
    performance.now = origNow;
    Object.assign(globalThis, saved);
  }
});

test("D9: torch parks when settled and not pulsing, wakes on activity/mousemove; chromeInsets caches .rm-topbar; no-caret wheel/scroll/pointer does not spin canvas", () => {
  const winListeners = new Map();
  const docListeners = new Map();
  const addTo = (bag) => (type, fn) => {
    if (!bag.has(type)) bag.set(type, []);
    bag.get(type).push(fn);
  };
  const removeFrom = (bag) => (type, fn) => {
    const arr = bag.get(type);
    if (!arr) return;
    const i = arr.indexOf(fn);
    if (i >= 0) arr.splice(i, 1);
  };

  let topbarQueries = 0;
  let topbarConnected = true;
  const topbar = {
    get isConnected() { return topbarConnected; },
    getBoundingClientRect: () => ({ top: 0, bottom: 45, height: 45, left: 0, right: 800, width: 800 }),
  };

  const makeEl = (tag) => {
    const props = new Map();
    const classes = new Set();
    return {
      tagName: tag.toUpperCase(),
      isConnected: true,
      className: "",
      classList: {
        contains: (c) => classes.has(c),
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        toggle: (c, f) => (f ? classes.add(c) : classes.delete(c)),
      },
      style: {
        setProperty: (k, v) => props.set(k, v),
        getPropertyValue: (k) => props.get(k) || "",
      },
      appendChild() {},
      remove() { this.isConnected = false; },
      getContext: () => ({
        setTransform() {},
        clearRect() {},
        save() {},
        restore() {},
      }),
      get ownerDocument() { return doc; },
    };
  };

  let docFocused = true;
  let nextTimerId = 1;
  let nextRafId = 1;
  const timers = new Map();
  const rafs = new Map();
  const cancelledRafs = new Set();
  const scheduleTimer = (fn, ms) => {
    const id = nextTimerId++;
    timers.set(id, { fn, ms });
    return id;
  };
  const cancelTimer = (id) => {
    timers.delete(id);
  };
  const scheduleRaf = (fn) => {
    const id = nextRafId++;
    rafs.set(id, fn);
    return id;
  };
  const cancelRaf = (id) => {
    rafs.delete(id);
    cancelledRafs.add(id);
  };
  const win = {
    innerWidth: 800,
    innerHeight: 600,
    devicePixelRatio: 1,
    navigator: { userAgent: "" },
    getComputedStyle: () => ({ position: "fixed", zIndex: "10", overflowX: "visible", overflowY: "visible" }),
    addEventListener: addTo(winListeners),
    removeEventListener: removeFrom(winListeners),
    setTimeout: scheduleTimer,
    clearTimeout: cancelTimer,
    visualViewport: { addEventListener() {}, removeEventListener() {} },
  };
  const doc = {
    body: { classList: { contains: () => false }, appendChild() {} },
    documentElement: { classList: { contains: () => false } },
    defaultView: win,
    hidden: false,
    visibilityState: "visible",
    hasFocus: () => docFocused,
    activeElement: null,
    createElement: makeEl,
    querySelector(sel) {
      if (sel === ".rm-topbar") {
        topbarQueries += 1;
        return topbar;
      }
      return null;
    },
    addEventListener: addTo(docListeners),
    removeEventListener: removeFrom(docListeners),
  };

  const saved = {
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
  };
  globalThis.setTimeout = scheduleTimer;
  globalThis.clearTimeout = cancelTimer;
  globalThis.requestAnimationFrame = scheduleRaf;
  globalThis.cancelAnimationFrame = cancelRaf;

  const drainRafs = (limit = 10) => {
    let steps = 0;
    while (rafs.size && steps++ < limit) {
      const batch = [...rafs.entries()];
      rafs.clear();
      cancelledRafs.clear();
      for (const [id, fn] of batch) {
        if (!cancelledRafs.has(id)) fn();
      }
    }
    return steps;
  };

  try {
    const engine = new CursorEngine({
      settings: {
        ...DEFAULTS,
        torchEffect: true,
        overlayFollowMode: "caret",
        overlayBlinkSync: false,
        blinkingEnabled: false,
        hideOnWindowBlur: true,
      },
      doc,
      measurer: { latest: () => null },
    });

    engine.start();
    // Run initial frames; with no caret, both canvas loop and torch loop settle and park with 0 timers.
    let now = performance.now() + 200;
    const origNow = performance.now;
    performance.now = () => (now += 20);
    try {
      drainRafs(20);
      assert.equal(engine._parked, true, "canvas loop parks immediately with no caret");
      assert.equal(engine._torchParked, true, "torch loop parks when settled and not pulsing");
      assert.equal(timers.size, 0, "no 150ms idle polling timer is armed");
      assert.equal(topbarQueries, 1, "chromeInsets queries .rm-topbar once");

      // Repeated getClipRect calls do not re-query .rm-topbar.
      engine.getClipRect();
      engine.getClipRect();
      assert.equal(topbarQueries, 1, "cached .rm-topbar reused across calls");

      // Disconnecting topbar or resizing re-queries once.
      topbarConnected = false;
      engine.getClipRect();
      assert.equal(topbarQueries, 2, "re-queries when cached .rm-topbar is disconnected");
      topbarConnected = true;
      for (const fn of winListeners.get("resize") || []) fn();
      drainRafs(5);
      assert.equal(topbarQueries, 3, "re-queries after resize");

      // With no caret (lastActive === null), wheel/scroll/pointer do NOT wake the canvas loop.
      assert.equal(engine._parked, true, "canvas loop parked after resize with no caret");
      assert.equal(engine._torchParked, true, "torch parked after resize");
      rafs.clear();
      for (const type of ["wheel", "scroll", "pointerdown", "pointerup", "mouseup"]) {
        for (const fn of winListeners.get(type) || []) fn({});
      }
      assert.equal(engine._parked, true, "wheel/scroll/pointer must not unpark canvas loop when lastActive is null");

      // Drain the torch wake from pointer/scroll, then test mousemove waking parked torch.
      drainRafs(5);
      assert.equal(engine._torchParked, true);
      rafs.clear();
      for (const fn of winListeners.get("mousemove") || []) fn({ clientX: 120, clientY: 90 });
      assert.equal(engine._torchParked, false, "mousemove wakes parked torch");
      assert.equal(rafs.size, 1, "torch schedules one rAF on wake");

      // Unfocused window hides and parks torch without timers.
      docFocused = false;
      timers.clear();
      drainRafs(5);
      assert.equal(engine._torchParked, true, "unfocused window parks torch");
      assert.equal(timers.size, 0);
    } finally {
      performance.now = origNow;
    }

    engine.stop();
    assert.equal(timers.size, 0, "stop cancels any pending timers");
    assert.equal(rafs.size, 0, "stop cancels any pending rAFs");
  } finally {
    Object.assign(globalThis, saved);
  }
});

test("D11: typing effects fire only for real typing keys into a caret host, never on shortcuts, passwords, non-hosts, or IME composition, and _lastPrintableKey expires", () => {
  const winListeners = new Map();
  const win = {
    innerWidth: 800,
    innerHeight: 600,
    devicePixelRatio: 1,
    navigator: { userAgent: "" },
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const arr = winListeners.get(type);
      if (arr) {
        const i = arr.indexOf(fn);
        if (i >= 0) arr.splice(i, 1);
      }
    },
    visualViewport: { addEventListener() {}, removeEventListener() {} },
  };
  const body = { tagName: "BODY", classList: { contains: () => false }, appendChild() {} };
  const doc = {
    body,
    documentElement: { classList: { contains: () => false } },
    defaultView: win,
    activeElement: body,
    addEventListener() {},
    removeEventListener() {},
    createElement() {
      return {
        isConnected: true,
        style: {},
        appendChild() {},
        remove() {},
        getContext: () => ({ setTransform() {}, clearRect() {}, save() {}, restore() {} }),
        get ownerDocument() { return doc; },
      };
    },
  };
  const fireKey = (ev) => {
    for (const fn of winListeners.get("keydown") || []) fn(ev);
  };
  const fireWin = (type, ev = {}) => {
    for (const fn of winListeners.get(type) || []) fn(ev);
  };

  let now = 5000;
  const origNow = performance.now;
  const origRaf = globalThis.requestAnimationFrame;
  const origCaf = globalThis.cancelAnimationFrame;
  const origWindow = globalThis.window;
  let audioCreated = 0;
  globalThis.window = {
    AudioContext: class {
      constructor() { audioCreated += 1; }
    },
  };
  performance.now = () => now;
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};

  try {
    const engine = new CursorEngine({
      settings: {
        ...DEFAULTS,
        speedDemon: true,
        comboEnabled: true,
        soundEnabled: true,
        shakeEnabled: true,
        popLetters: true,
        flameTrail: true,
        thunderstrike: true,
      },
      doc,
      measurer: { latest: () => null },
    });
    engine.start();

    const assertNoEffects = (label) => {
      assert.equal(engine.heat, 0, `${label}: no heat`);
      assert.equal(engine.combo, 0, `${label}: no combo`);
      assert.equal(audioCreated, 0, `${label}: no sound`);
      assert.equal(engine._lastPrintableKey, "", `${label}: no _lastPrintableKey`);
      assert.equal(engine._enterPending, 0, `${label}: no _enterPending`);
      assert.equal(engine._deletePending, 0, `${label}: no _deletePending`);
      assert.equal(engine._shakeUntil, 0, `${label}: no shake`);
    };

    // 1. No caret host (document.body).
    doc.activeElement = body;
    fireKey({ key: "j" });
    fireKey({ key: "Enter" });
    fireKey({ key: "Backspace" });
    assertNoEffects("body focused");

    // 2. Password field.
    doc.activeElement = { tagName: "INPUT", type: "password", getAttribute: () => "password" };
    fireKey({ key: "s" });
    assertNoEffects("password field");

    // 3. Roam Grid textarea (.rg-root).
    doc.activeElement = { tagName: "TEXTAREA", closest: (sel) => (sel === ".rg-root" ? {} : null) };
    fireKey({ key: "x" });
    assertNoEffects("roam grid");

    // 4. Valid caret host, but shortcuts (Cmd, Ctrl, Ctrl+Alt) and IME composition.
    const ta = { tagName: "TEXTAREA", closest: () => null };
    doc.activeElement = ta;
    fireKey({ key: "p", metaKey: true });
    fireKey({ key: "c", ctrlKey: true });
    fireKey({ key: "a", ctrlKey: true, altKey: true });
    fireKey({ key: "Enter", isComposing: true });
    fireKey({ key: "a", keyCode: 229 });
    fireKey({ key: "Backspace", isComposing: true });
    assertNoEffects("shortcuts and IME composition");

    // 5. Real typing into caret host fires effects.
    fireKey({ key: "z" });
    assert.ok(engine.heat > 0, "real key adds heat");
    assert.equal(engine.combo, 1, "real key bumps combo");
    assert.equal(audioCreated, 1, "real key triggers sound");
    assert.equal(engine._lastPrintableKey, "z");

    // Focus change drops _lastPrintableKey.
    fireWin("focusout");
    assert.equal(engine._lastPrintableKey, "", "focus change drops _lastPrintableKey");

    // Expiry drops _lastPrintableKey after 250ms.
    fireKey({ key: "q" });
    engine.lastActive = { x: 10, top: 10, w: 8, h: 16, char: "a", el: ta, textColor: "#fff", fontSize: 14, fontFamily: "Inter" };
    now += 300;
    assert.equal(engine.resolveHoldChar(), "a", "expired _lastPrintableKey does not pop");
    assert.equal(engine.particles.length, 0);

    engine.stop();
  } finally {
    performance.now = origNow;
    globalThis.requestAnimationFrame = origRaf;
    globalThis.cancelAnimationFrame = origCaf;
    globalThis.window = origWindow;
  }
});
