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
