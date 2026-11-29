import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import extension, { getRuntime, VERSION } from "../src/extension.js";
import {
  BUILTIN_PRESETS,
  DEFAULTS,
  ENUMS,
  LOOK_KEYS,
} from "../src/cursor-smith.js";
import { OPTIONS_KEY } from "../src/settings.js";
import {
  EXTENSION_TOOLS_KEY,
  LOOK_DESCRIPTIONS,
  TOOL_LOOK_KEYS,
  createCaretExtensionTools,
  installCaretExtensionTools,
  lookSchemaProperties,
  validateLookPatch,
} from "../src/ai-tools.js";

function installMinimalDom() {
  if (typeof document !== "undefined") return;
  const allElements = [];
  const created = [];
  const classes = new Set();
  const classList = {
    contains: (name) => classes.has(name),
    add: (...names) => { for (const name of names) classes.add(name); },
    remove: (...names) => { for (const name of names) classes.delete(name); },
    toggle: (name, force) => {
      const on = force === undefined ? !classes.has(name) : !!force;
      if (on) classes.add(name);
      else classes.delete(name);
      return on;
    },
  };
  function makeContainer() {
    return {
      classList,
      className: "",
      children: [],
      isConnected: true,
      append(...kids) {
        for (const child of kids) {
          child.parentNode = this;
          child.isConnected = true;
          this.children.push(child);
        }
      },
      appendChild(child) { this.append(child); },
      remove() {},
    };
  }
  const head = makeContainer();
  const body = makeContainer();
  const documentElement = {
    classList: { contains: () => false, add() {}, remove() {} },
    className: "",
    getAttribute: () => null,
  };
  function createElement(tag) {
    const el = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      className: "",
      get ownerDocument() { return globalThis.document; },
      contains(node) {
        for (let n = node; n; n = n.parentNode) if (n === this) return true;
        return false;
      },
      style: { setProperty() {}, getPropertyValue: () => "", getPropertyPriority: () => "" },
      getContext: tag.toLowerCase() === "canvas" ? () => ({
        setTransform() {},
        clearRect() {},
        save() {},
        restore() {},
        beginPath() {},
        fill() {},
        stroke() {},
        fillRect() {},
        scale() {},
      }) : undefined,
      attributes: {},
      children: [],
      parentNode: null,
      isConnected: false,
      setAttribute(name, value) {
        this.attributes[name] = value;
        if (name === "data-cursor-smith" && this._createdRecord) {
          this._createdRecord.dataCursorSmith = value;
        }
      },
      getAttribute(name) { return this.attributes[name] ?? null; },
      addEventListener() {},
      querySelector() { return null; },
      querySelectorAll() { return []; },
      append(...kids) {
        for (const child of kids) {
          child.parentNode = this;
          child.isConnected = true;
          this.children.push(child);
        }
      },
      appendChild(child) { this.append(child); },
      remove() {
        if (this.parentNode) {
          this.parentNode.children = this.parentNode.children.filter((c) => c !== this);
        }
        this.isConnected = false;
        this.parentNode = null;
      },
      textContent: "",
    };
    const record = { tagName: el.tagName, dataCursorSmith: null };
    el._createdRecord = record;
    allElements.push(el);
    created.push(record);
    return el;
  }
  function queryStudioStyles() {
    return allElements.filter(
      (el) => el.tagName === "STYLE"
        && el.isConnected
        && el.getAttribute("data-cursor-smith") === "studio",
    );
  }
  const docListeners = [];
  globalThis.document = {
    _created: created,
    _docListeners: docListeners,
    body,
    documentElement,
    head,
    get defaultView() { return globalThis.window; },
    createElement,
    createTextNode(text) {
      return { nodeType: 3, textContent: String(text) };
    },
    querySelector: (sel) => (sel === 'style[data-cursor-smith=studio]' ? queryStudioStyles()[0] : null),
    querySelectorAll: (sel) => (sel === 'style[data-cursor-smith=studio]' ? queryStudioStyles() : []),
    addEventListener(type, fn, capture) { docListeners.push({ type, fn, capture: !!capture }); },
    removeEventListener(type, fn, capture) {
      const idx = docListeners.findIndex(
        (l) => l.type === type && l.fn === fn && l.capture === !!capture,
      );
      if (idx >= 0) docListeners.splice(idx, 1);
    },
    dispatchKeydown(ev) {
      for (const { type, fn, capture } of [...docListeners]) {
        if (type === "keydown") fn(ev, capture);
      }
    },
    activeElement: body,
  };
  if (typeof globalThis.Node === "undefined") {
    function Node() {}
    Node.ELEMENT_NODE = 1;
    Node.TEXT_NODE = 3;
    globalThis.Node = Node;
  }
  globalThis.getComputedStyle = () => new Proxy({ backgroundColor: "transparent" }, {
    get: (target, prop) => (prop in target ? target[prop] : ""),
  });
  if (typeof globalThis.window === "undefined") globalThis.window = globalThis;
  globalThis.window.innerWidth = globalThis.window.innerWidth || 800;
  globalThis.window.innerHeight = globalThis.window.innerHeight || 600;
  globalThis.window.devicePixelRatio = globalThis.window.devicePixelRatio || 1;
  globalThis.window.getComputedStyle = globalThis.getComputedStyle;
  globalThis.window.matchMedia = () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  });
  globalThis.window.addEventListener = () => {};
  globalThis.window.removeEventListener = () => {};
  globalThis.requestAnimationFrame = (fn) => {
    globalThis.__rafCount = (globalThis.__rafCount || 0) + 1;
    return 1;
  };
  globalThis.cancelAnimationFrame = () => {};
}

function fakeExtensionApi() {
  const values = new Map();
  const calls = [];
  const commands = new Map();
  return {
    calls,
    commands,
    settings: {
      canSet: true,
      get: (key) => values.get(key) ?? null,
      set: async (key, value) => { values.set(key, value); calls.push(["setting:set", key, value]); return null; },
      panel: {
        create: async (config) => { calls.push(["panel:create", config]); return null; },
      },
    },
    ui: {
      commandPalette: {
        addCommand: async ({ label, callback }) => {
          calls.push(["command:add", label]);
          commands.set(label, callback);
          return null;
        },
        removeCommand: async ({ label }) => { calls.push(["command:remove", label]); return null; },
      },
    },
  };
}

const EXTENSION_SRC = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "../src/extension.js"),
  "utf8",
);

const DESTRUCTIVE = new Set(["delete", "remove", "clear", "drop", "destroy", "purge", "wipe", "reset", "restore", "archive", "bulk"]);

async function withRuntime(fn) {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  try {
    const runtime = getRuntime();
    const registration = globalThis.window.RoamExtensionTools[EXTENSION_TOOLS_KEY];
    const tools = Object.fromEntries(registration.tools.map((t) => [t.name, t]));
    await fn({ api, runtime, tools, registration });
  } finally {
    await cleanup();
    await extension.onunload();
  }
}

function snapshot(runtime) {
  return JSON.stringify(runtime._settings);
}

test("every look key has a description and a schema property", () => {
  const props = lookSchemaProperties();
  assert.deepEqual(Object.keys(LOOK_DESCRIPTIONS).sort(), [...TOOL_LOOK_KEYS].sort());
  assert.deepEqual(Object.keys(props).sort(), [...TOOL_LOOK_KEYS].sort());
  for (const key of TOOL_LOOK_KEYS) {
    assert.equal(typeof LOOK_DESCRIPTIONS[key], "string");
    assert.ok(LOOK_DESCRIPTIONS[key].length > 0, key);
    assert.equal(props[key].description, LOOK_DESCRIPTIONS[key]);
  }
  assert.deepEqual(
    LOOK_KEYS.filter((key) => !TOOL_LOOK_KEYS.includes(key)),
    ["overlayFlicker", "idleDrift", "rowTypeTint", "rowTypeTintAmount"],
  );
  assert.notEqual(lookSchemaProperties(), props);
});

test("the tools list only settings the caret code reads", () => {
  const dir = join(dirname(fileURLToPath(import.meta.url)), "../src");
  const text = ["cursor-engine.js", "caret-lite.js", "caret-measure.js", "extension.js", "theme.js"]
    .map((file) => readFileSync(join(dir, file), "utf8"))
    .join("\n");
  for (const key of TOOL_LOOK_KEYS) {
    assert.ok(new RegExp("\\b" + key + "\\b").test(text), key);
  }
  for (const key of ["overlayFlicker", "idleDrift", "rowTypeTint", "rowTypeTintAmount"]) {
    assert.equal(new RegExp("\\b" + key + "\\b").test(text), false, `${key} is read now; expose it in ai-tools.js`);
  }
});

test("schema shapes follow the defaults and specs", () => {
  const props = lookSchemaProperties();
  assert.deepEqual(props.cursorStyle.enum, ENUMS.cursorStyle);
  assert.equal(props.caretWidthPx.type, "number");
  assert.equal(props.caretWidthPx.minimum, 1);
  assert.equal(props.caretWidthPx.maximum, 12);
  assert.equal(props.glow.type, "boolean");
  assert.equal(props.colorDark.type, "string");
});

test("registry entry has the expected shape and limits", () => {
  const entry = createCaretExtensionTools({ runtime: null, version: "x" });
  assert.equal(EXTENSION_TOOLS_KEY, "roam-caret");
  assert.equal(entry.name, "Roam Caret");
  assert.ok(entry.description.length <= 140);
  assert.ok(entry.guide.length <= 900);
  assert.deepEqual(entry.tools.map((t) => t.name), ["caret_get_look", "caret_set_look"]);
  const [get, set] = entry.tools;
  assert.equal(get.readOnly, true);
  assert.notEqual(set.readOnly, true);
  for (const tool of entry.tools) {
    for (const token of tool.name.split(/[^a-z0-9]+/i)) assert.ok(!DESTRUCTIVE.has(token.toLowerCase()), tool.name);
  }
  assert.equal(set.parameters.additionalProperties, false);
  for (const key of ["style", "from_default", "save_as", "replace_saved", "enabled", ...TOOL_LOOK_KEYS]) {
    assert.ok(key in set.parameters.properties, key);
  }
  assert.ok(JSON.stringify(set.parameters).length < 20000);
});

test("validateLookPatch accepts, clamps, snaps and normalizes", () => {
  const good = validateLookPatch({ cursorStyle: "Beam", glow: true, colorDark: "#ff00aa" });
  assert.equal(good.ok, true);
  assert.deepEqual(good.values, { cursorStyle: "Beam", glow: true, colorDark: "#ff00aa" });
  assert.deepEqual(good.adjusted, []);

  const clamped = validateLookPatch({ caretWidthPx: 99 });
  assert.equal(clamped.values.caretWidthPx, 12);
  assert.deepEqual(clamped.adjusted, [{ key: "caretWidthPx", requested: 99, applied: 12 }]);

  assert.equal(validateLookPatch({ caretWidthPx: 2.2 }).values.caretWidthPx, 2);
  assert.equal(validateLookPatch({ colorDark: "F0A" }).values.colorDark, "#ff00aa");
  assert.equal(validateLookPatch({ cursorStyle: "beam" }).values.cursorStyle, "Beam");

  for (const [patch, key] of [
    [{ colorDark: "pink" }, "colorDark"],
    [{ glow: "yes" }, "glow"],
    [{ caretWidthPx: "3" }, "caretWidthPx"],
    [{ cursorStyle: "Blob" }, "cursorStyle"],
  ]) {
    const bad = validateLookPatch(patch);
    assert.equal(bad.ok, false);
    assert.equal(bad.errors.length, 1);
    assert.equal(bad.errors[0].key, key);
    assert.ok(bad.errors[0].expected);
  }

  const unknown = validateLookPatch({ nope: 1 });
  assert.equal(unknown.ok, false);
  assert.deepEqual(unknown.unknown, ["nope"]);
});

test("caret_get_look reports only non-default keys unless asked", async () => {
  await withRuntime(async ({ tools }) => {
    const out = await tools.caret_get_look.execute({});
    assert.equal(out.ok, true);
    for (const [key, value] of Object.entries(out.look)) assert.notEqual(value, DEFAULTS[key], key);
    assert.deepEqual(out.styles.builtin, Object.keys(BUILTIN_PRESETS));
    const all = await tools.caret_get_look.execute({ include_defaults: true });
    assert.deepEqual(Object.keys(all.look).sort(), [...TOOL_LOOK_KEYS].sort());
  });
});

test("caret_set_look applies live and persists", async () => {
  await withRuntime(async ({ api, runtime, tools }) => {
    const out = await tools.caret_set_look.execute({ cursorStyle: "Beam", colorDark: "#ff00aa", glow: true });
    assert.equal(out.ok, true);
    assert.equal(runtime._settings.cursorStyle, "Beam");
    assert.equal(runtime._settings.colorDark, "#ff00aa");
    assert.equal(runtime._settings.glow, true);
    assert.ok(api.calls.some(([name, key]) => name === "setting:set" && key === OPTIONS_KEY));
  });
});

test("caret_set_look is all or nothing", async () => {
  await withRuntime(async ({ runtime, tools }) => {
    const before = snapshot(runtime);
    const out = await tools.caret_set_look.execute({ cursorStyle: "Beam", colorDark: "pink" });
    assert.equal(out.ok, false);
    assert.equal(out.code, "invalid-value");
    assert.equal(snapshot(runtime), before);
  });
});

test("caret_set_look refuses unknown settings, empty calls, unknown styles and reserved names", async () => {
  await withRuntime(async ({ runtime, tools }) => {
    const before = snapshot(runtime);
    const unknown = await tools.caret_set_look.execute({ nope: 1 });
    assert.equal(unknown.code, "unknown-setting");
    assert.deepEqual(unknown.unknown, ["nope"]);
    const inert = await tools.caret_set_look.execute({ overlayFlicker: true });
    assert.equal(inert.code, "unknown-setting");
    assert.deepEqual(inert.unknown, ["overlayFlicker"]);
    assert.equal((await tools.caret_set_look.execute({})).code, "nothing-to-do");
    const style = await tools.caret_set_look.execute({ style: "Nope" });
    assert.equal(style.code, "unknown-style");
    assert.deepEqual(style.styles.builtin, Object.keys(BUILTIN_PRESETS));
    assert.deepEqual(style.styles.saved, []);
    const reserved = await tools.caret_set_look.execute({ glow: true, save_as: "Custom" });
    assert.equal(reserved.code, "cannot-save-style");
    assert.equal((await tools.caret_set_look.execute("x")).code, "invalid-arguments");
    assert.equal(snapshot(runtime), before);
  });
});

test("style starts from a named look and keeps it active only when untouched", async () => {
  await withRuntime(async ({ tools }) => {
    const out = await tools.caret_set_look.execute({ style: "Jell-O" });
    assert.equal(out.ok, true);
    assert.equal(out.activeStyle, "Jell-O");
    const lower = await tools.caret_set_look.execute({ style: "jell-o" });
    assert.equal(lower.ok, true);
    assert.equal(lower.activeStyle, "Jell-O");

    const tweaked = await tools.caret_set_look.execute({ style: "Jell-O", colorDark: "#112233" });
    assert.equal(tweaked.ok, true);
    assert.equal(tweaked.activeStyle, null);
    assert.equal(tweaked.applied.colorDark, "#112233");
  });
});

test("from_default returns the look to the defaults", async () => {
  await withRuntime(async ({ runtime, tools }) => {
    await tools.caret_set_look.execute({ cursorStyle: "Beam", glow: true });
    const out = await tools.caret_set_look.execute({ from_default: true });
    assert.equal(out.ok, true);
    assert.equal(out.activeStyle, null);
    for (const key of LOOK_KEYS) assert.deepEqual(runtime._settings[key], DEFAULTS[key], key);
  });
});

test("save_as keeps the look under a name", async () => {
  await withRuntime(async ({ tools }) => {
    const out = await tools.caret_set_look.execute({ cursorStyle: "Underline", save_as: "Neon" });
    assert.equal(out.ok, true);
    assert.equal(out.saved, "Neon");
    const look = await tools.caret_get_look.execute({});
    assert.ok(look.styles.saved.includes("Neon"));
    assert.equal(look.activeStyle, "Neon");
  });
});

test("save_as does not replace a saved style unless replace_saved is true", async () => {
  await withRuntime(async ({ tools, runtime }) => {
    await tools.caret_set_look.execute({ cursorStyle: "Underline", save_as: "Neon" });
    const savedBefore = JSON.stringify(runtime._settings.presets.Neon);

    const refused = await tools.caret_set_look.execute({ cursorStyle: "Beam", save_as: "Neon" });
    assert.equal(refused.ok, false);
    assert.equal(refused.code, "style-exists");
    assert.equal(runtime._settings.cursorStyle, "Underline");
    assert.equal(JSON.stringify(runtime._settings.presets.Neon), savedBefore);

    const replaced = await tools.caret_set_look.execute({ cursorStyle: "Beam", save_as: "Neon", replace_saved: true });
    assert.equal(replaced.ok, true);
    assert.equal(replaced.saved, "Neon");
    assert.equal(runtime._settings.presets.Neon.cursorStyle, "Beam");

    const alone = await tools.caret_set_look.execute({ replace_saved: true });
    assert.equal(alone.code, "nothing-to-do");
  });
});

test("notes explain effects that cannot show", async () => {
  await withRuntime(async ({ tools }) => {
    const sub = await tools.caret_set_look.execute({ thunderstrike: true });
    assert.ok(sub.notes.some((n) => n.includes("thunderstrike has no effect until flameTrail is on.")));
    assert.equal(sub.usesCanvas, false);
    assert.ok(!sub.notes.some((n) => n.includes("canvas engine")));
    const off = await tools.caret_set_look.execute({ enabled: false });
    assert.ok(off.notes.includes("Roam Caret is off. Pass enabled true to show the caret."));
    assert.equal(off.enabled, false);
    const canvas = await tools.caret_set_look.execute({ enabled: true, flameTrail: true });
    assert.equal(canvas.usesCanvas, true);
    assert.ok(canvas.notes.includes("This look uses the canvas engine (effects on)."));
  });
});

test("installCaretExtensionTools registers and removes only its own entry", () => {
  const win = { RoamExtensionTools: { other: { name: "Other" } } };
  const first = { name: "first" };
  const uninstall = installCaretExtensionTools(win, first);
  assert.equal(win.RoamExtensionTools[EXTENSION_TOOLS_KEY], first);
  assert.ok(win.RoamExtensionTools.other);
  uninstall();
  assert.equal(EXTENSION_TOOLS_KEY in win.RoamExtensionTools, false);
  assert.ok(win.RoamExtensionTools.other);

  const second = { name: "second" };
  const uninstallFirst = installCaretExtensionTools(win, first);
  installCaretExtensionTools(win, second);
  uninstallFirst();
  assert.equal(win.RoamExtensionTools[EXTENSION_TOOLS_KEY], second);

  assert.equal(typeof installCaretExtensionTools(null, first), "function");
});

test("onload registers the tools and unload removes them", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  assert.equal(globalThis.window.RoamExtensionTools[EXTENSION_TOOLS_KEY].tools.length, 2);
  assert.ok(EXTENSION_SRC.includes("installCaretExtensionTools("));
  await cleanup();
  await extension.onunload();
  assert.equal(globalThis.window.RoamExtensionTools?.[EXTENSION_TOOLS_KEY], undefined);
});

test("tools report not-running without a runtime", async () => {
  const entry = createCaretExtensionTools({ runtime: null, version: "x" });
  for (const tool of entry.tools) {
    const out = await tool.execute({ glow: true });
    assert.equal(out.ok, false);
    assert.equal(out.code, "not-running");
  }
});

test("D12: save_as refuses prototype keys, is atomic on storage failure, handles concurrent calls, matches case-insensitively, and every execute accepts null/undefined with error strings", async () => {
  await withRuntime(async ({ api, runtime, tools }) => {
    // Prototype keys and case-insensitive reserved/built-in names refused.
    for (const bad of ["__proto__", "constructor", "prototype", "fast", "JELL-O", "custom", "current"]) {
      const res = await tools.caret_set_look.execute({ cursorStyle: "Beam", save_as: bad });
      assert.equal(res.ok, false, `refuses ${bad}`);
      assert.equal(res.code, "cannot-save-style", bad);
      assert.equal(typeof res.error, "string", `${bad} has error`);
      assert.ok(res.error.length > 0);
    }

    // Atomic on storage failure: look stays untouched.
    const beforeSnap = snapshot(runtime);
    const origSet = api.settings.set;
    api.settings.set = async (key, value) => {
      if (key === "cs-style-name" || key === OPTIONS_KEY) throw new Error("disk full");
      return origSet(key, value);
    };
    const failedSave = await tools.caret_set_look.execute({ cursorStyle: "Beam", colorDark: "#ff00aa", save_as: "AtomicTest" });
    assert.equal(failedSave.ok, false);
    assert.equal(typeof failedSave.error, "string");
    assert.equal(snapshot(runtime), beforeSnap, "look is unchanged when storage rejects");
    api.settings.set = origSet;

    // Concurrent calls close together: second sees first's style.
    const slowSet = api.settings.set;
    api.settings.set = async (key, value) => {
      await new Promise((r) => setTimeout(r, 5));
      return slowSet(key, value);
    };
    const [r1, r2] = await Promise.all([
      tools.caret_set_look.execute({ colorDark: "#ff0000", save_as: "Red" }),
      tools.caret_set_look.execute({ colorDark: "#0000ff", save_as: "Blue" }),
    ]);
    assert.equal(r1.ok, true);
    assert.equal(r2.ok, true);
    const afterConcurrent = await tools.caret_get_look.execute();
    assert.ok(afterConcurrent.styles.saved.includes("Red"), "Red persisted");
    assert.ok(afterConcurrent.styles.saved.includes("Blue"), "Blue persisted");

    // Concurrent duplicate name: second hits style-exists.
    const [d1, d2] = await Promise.all([
      tools.caret_set_look.execute({ colorDark: "#111111", save_as: "Twin" }),
      tools.caret_set_look.execute({ colorDark: "#222222", save_as: "twin" }),
    ]);
    assert.equal(d1.ok, true);
    assert.equal(d2.ok, false);
    assert.equal(d2.code, "style-exists");
    assert.equal(typeof d2.error, "string");
    api.settings.set = slowSet;

    // Case-insensitive replace_saved replaces the one style and takes the new spelling.
    const savedNeon = await tools.caret_set_look.execute({ cursorStyle: "Underline", save_as: "Neon" });
    assert.equal(savedNeon.ok, true);
    const dupCase = await tools.caret_set_look.execute({ cursorStyle: "Beam", save_as: "neon" });
    assert.equal(dupCase.ok, false);
    assert.equal(dupCase.code, "style-exists");
    assert.equal(typeof dupCase.error, "string");

    const repCase = await tools.caret_set_look.execute({ cursorStyle: "Beam", save_as: "neon", replace_saved: true });
    assert.equal(repCase.ok, true);
    assert.equal(repCase.saved, "neon");
    const stylesNow = (await tools.caret_get_look.execute(null)).styles.saved;
    assert.equal(stylesNow.includes("Neon"), false, "old spelling removed");
    assert.equal(stylesNow.includes("neon"), true, "new spelling stored");

    // execute(null) and execute() accepted by every tool; every { ok: false } carries error.
    assert.equal((await tools.caret_get_look.execute(null)).ok, true);
    assert.equal((await tools.caret_get_look.execute()).ok, true);
    for (const errRes of [
      await tools.caret_set_look.execute(null),
      await tools.caret_set_look.execute(),
      await tools.caret_set_look.execute({ colorDark: "not-a-hex" }),
      await tools.caret_set_look.execute({ style: "NoSuchStyle" }),
      await tools.caret_set_look.execute({ save_as: "" }),
    ]) {
      assert.equal(errRes.ok, false);
      assert.equal(typeof errRes.error, "string");
      assert.ok(errRes.error.length > 0, `code ${errRes.code} has non-empty error`);
    }
  });
});
