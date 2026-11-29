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
import { DIAG_REASONS } from "../src/caret-lite.js";
import { OPTIONS_KEY } from "../src/settings.js";
import {
  DESCRIBE_ENUM,
  DESCRIBE_GROUPS,
  EXTENSION_TOOLS_KEY,
  LOOK_DESCRIPTIONS,
  LOOK_GROUPS,
  TOOL_LOOK_KEYS,
  createCaretExtensionTools,
  describeLookSettings,
  installCaretExtensionTools,
  suggestLookKeys,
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
      style: { setProperty() {}, removeProperty() {}, getPropertyValue: () => "", getPropertyPriority: () => "" },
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
  globalThis.requestAnimationFrame = () => {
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
const BANNED_PARAM_TOKENS = new Set([
  "idle", "speed", "line", "color", "colour", "gradient", "glow", "blink",
  "smooth", "sound", "torch", "trail", "ghost", "combo", "shake", "energy",
  "selection", "opacity", "width", "shape",
]);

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
    globalThis.document.activeElement = globalThis.document.body;
    await cleanup();
    await extension.onunload();
  }
}

function snapshot(runtime) {
  return JSON.stringify(runtime._settings);
}

test("every look key has a description, belongs to exactly one describe group, and no group is empty", () => {
  assert.deepEqual(Object.keys(LOOK_DESCRIPTIONS).sort(), [...TOOL_LOOK_KEYS].sort());
  assert.deepEqual(Object.keys(LOOK_GROUPS).sort(), [...TOOL_LOOK_KEYS].sort());

  const groupCounts = Object.fromEntries(DESCRIBE_GROUPS.map((g) => [g, 0]));
  for (const key of TOOL_LOOK_KEYS) {
    assert.equal(typeof LOOK_DESCRIPTIONS[key], "string");
    assert.ok(LOOK_DESCRIPTIONS[key].length > 0, key);
    const group = LOOK_GROUPS[key];
    assert.ok(DESCRIBE_GROUPS.includes(group), `${key} has valid group ${group}`);
    groupCounts[group] += 1;
  }
  for (const group of DESCRIBE_GROUPS) {
    assert.ok(groupCounts[group] > 0, `group ${group} is non-empty`);
  }

  assert.deepEqual(
    LOOK_KEYS.filter((key) => !TOOL_LOOK_KEYS.includes(key)),
    ["overlayFlicker", "idleDrift", "rowTypeTint", "rowTypeTintAmount"],
  );
});

test("the describe catalogue lists only settings the caret code reads", () => {
  const dir = join(dirname(fileURLToPath(import.meta.url)), "../src");
  const text = ["cursor-engine.js", "caret-lite.js", "caret-measure.js", "extension.js", "theme.js"]
    .map((file) => readFileSync(join(dir, file), "utf8"))
    .join("\n");
  const catalogue = describeLookSettings("all", DEFAULTS);
  assert.deepEqual(catalogue.map((s) => s.key).sort(), [...TOOL_LOOK_KEYS].sort());
  for (const entry of catalogue) {
    assert.ok(new RegExp("\\b" + entry.key + "\\b").test(text), entry.key);
  }
  for (const key of ["overlayFlicker", "idleDrift", "rowTypeTint", "rowTypeTintAmount"]) {
    assert.equal(new RegExp("\\b" + key + "\\b").test(text), false, `${key} is read now; expose it in ai-tools.js`);
  }
});

test("describe catalogue shapes follow defaults, specs, and enums", () => {
  const byKey = Object.fromEntries(describeLookSettings("all", DEFAULTS).map((s) => [s.key, s]));
  assert.deepEqual(byKey.cursorStyle.options, ENUMS.cursorStyle);
  assert.equal(byKey.cursorStyle.group, "shape");
  assert.equal(byKey.caretWidthPx.type, "number");
  assert.equal(byKey.caretWidthPx.min, 1);
  assert.equal(byKey.caretWidthPx.max, 12);
  assert.equal(byKey.caretWidthPx.step, 0.5);
  assert.equal(byKey.glow.type, "boolean");
  assert.equal(byKey.colorDark.type, "string");
  assert.equal(byKey.colorDark.group, "colour");
});

test("registry entry has the 0.9 shape, limits, guide keys, and banned-token hygiene", () => {
  const entry = createCaretExtensionTools({ runtime: null, version: "x" });
  assert.equal(EXTENSION_TOOLS_KEY, "roam-caret");
  assert.equal(entry.name, "Roam Caret (text cursor)");
  assert.equal(entry.group, "Appearance");
  assert.ok(entry.description.length <= 140, `description length ${entry.description.length}`);
  assert.ok(entry.guide.length <= 900, `guide length ${entry.guide.length}`);

  // Every camelCase setting key named in GUIDE must exist in TOOL_LOOK_KEYS.
  const guideCamelKeys = entry.guide.match(/\b[a-z]+[A-Z][A-Za-z0-9]*\b/g) || [];
  assert.ok(guideCamelKeys.length >= 9, "guide names everyday keys");
  for (const key of guideCamelKeys) {
    assert.ok(TOOL_LOOK_KEYS.includes(key), `guide key ${key} exists in TOOL_LOOK_KEYS`);
  }

  assert.deepEqual(
    entry.tools.map((t) => t.name),
    ["caret_get_look", "caret_set_look", "caret_diagnose", "caret_delete_style"],
  );
  const [get, set, diag, del] = entry.tools;
  assert.equal(get.readOnly, true);
  assert.notEqual(set.readOnly, true);
  assert.equal(diag.readOnly, true);
  assert.notEqual(del.readOnly, true);

  // Every tool description <= 300 chars and contains "text cursor (caret)" once.
  for (const tool of entry.tools) {
    assert.ok(tool.description.length <= 300, `${tool.name} description is ${tool.description.length} chars`);
    const matches = tool.description.match(/text cursor \(caret\)/g) || [];
    assert.equal(matches.length, 1, `${tool.name} mentions "text cursor (caret)" once`);
  }

  // Only caret_delete_style carries a destructive token in its name.
  for (const tool of [get, set, diag]) {
    for (const token of tool.name.split(/[^a-z0-9]+/i)) {
      assert.ok(!DESTRUCTIVE.has(token.toLowerCase()), tool.name);
    }
  }
  assert.ok(del.name.includes("delete"));

  // Serialized registration of all four tools < 4,000 chars.
  const serialized = JSON.stringify(
    entry.tools.map(({ name, description, parameters }) => ({ name, description, parameters })),
  );
  assert.ok(serialized.length < 4000, `serialized registration is ${serialized.length} chars`);

  // caret_set_look top-level schema: only the 7 params, no additionalProperties: false, no maxLength on save_as.
  assert.deepEqual(
    Object.keys(set.parameters.properties),
    ["look", "style", "from_default", "save_as", "replace_saved", "enabled", "undo"],
  );
  assert.notEqual(set.parameters.additionalProperties, false);
  assert.equal("maxLength" in set.parameters.properties.save_as, false);
  assert.deepEqual(Object.keys(set.parameters.properties.look), ["type", "description"]);

  // C8: top-level parameter names of the four tools contain none of the banned tokens.
  for (const tool of entry.tools) {
    for (const paramName of Object.keys(tool.parameters.properties || {})) {
      for (const token of paramName.toLowerCase().split("_")) {
        assert.equal(
          BANNED_PARAM_TOKENS.has(token),
          false,
          `banned parameter token "${token}" in ${tool.name}.${paramName}`,
        );
      }
    }
  }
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

test("suggestLookKeys orders case-insensitive exact first, then substring/superstring, then edit distance", () => {
  assert.deepEqual(suggestLookKeys("cursorstyle"), ["cursorStyle"]);
  assert.deepEqual(suggestLookKeys("cursor_style"), ["cursorStyle"]);
  const colorHits = suggestLookKeys("color");
  assert.ok(colorHits.length > 0 && colorHits.length <= 3);
  assert.ok(colorHits.includes("colorDark"));
  assert.ok(colorHits.includes("colorLight"));
  const typoHits = suggestLookKeys("glwo");
  assert.equal(typoHits[0], "glow");
});

test("caret_get_look reports theme, canvasBecause, defaults, and describe catalogue under 16,000 chars", async () => {
  await withRuntime(async ({ tools }) => {
    const out = await tools.caret_get_look.execute({});
    assert.equal(out.ok, true);
    assert.ok(out.theme === "dark" || out.theme === "light");
    assert.deepEqual(out.canvasBecause, []);
    assert.equal(out.usesCanvas, false);
    for (const [key, value] of Object.entries(out.look)) assert.notEqual(value, DEFAULTS[key], key);
    assert.deepEqual(out.styles.builtin, Object.keys(BUILTIN_PRESETS));

    const allDefaults = await tools.caret_get_look.execute({ include_defaults: true });
    assert.deepEqual(Object.keys(allDefaults.look).sort(), [...TOOL_LOOK_KEYS].sort());

    await tools.caret_set_look.execute({ look: { glow: true, smoothEnabled: true } });
    const shape = await tools.caret_get_look.execute({ describe: "shape" });
    assert.equal(shape.ok, true);
    assert.deepEqual(shape.canvasBecause, ["smoothEnabled"]);
    assert.equal(shape.usesCanvas, true);
    assert.ok(shape.settings.every((s) => s.group === "shape"));
    const glowItem = shape.settings.find((s) => s.key === "glow");
    assert.equal(glowItem.value, true);
    assert.equal(glowItem.default, DEFAULTS.glow);

    const allDesc = await tools.caret_get_look.execute({ describe: "all" });
    assert.equal(allDesc.ok, true);
    assert.equal(allDesc.settings.length, TOOL_LOOK_KEYS.length);
    const size = JSON.stringify(allDesc).length;
    assert.ok(size < 16000, `describe: all serialized to ${size} chars`);

    for (const group of DESCRIBE_ENUM) {
      const gOut = await tools.caret_get_look.execute({ describe: group });
      assert.equal(gOut.ok, true, group);
      assert.ok(gOut.settings.length > 0, group);
    }

    const badDesc = await tools.caret_get_look.execute({ describe: "bogus" });
    assert.equal(badDesc.ok, false);
    assert.equal(badDesc.code, "invalid-value");
    assert.ok(badDesc.error.length > 0);
  });
});

test("caret_set_look accepts look object and legacy top-level keys, returns previous and canvasBecause, and flags conflicts", async () => {
  await withRuntime(async ({ api, runtime, tools }) => {
    const out = await tools.caret_set_look.execute({
      look: { cursorStyle: "beam", colorDark: "f0a", glow: true, caretWidthPx: 99 },
    });
    assert.equal(out.ok, true);
    assert.equal(runtime._settings.cursorStyle, "Beam");
    assert.equal(runtime._settings.colorDark, "#ff00aa");
    assert.equal(runtime._settings.glow, true);
    assert.equal(runtime._settings.caretWidthPx, 12);
    assert.deepEqual(out.adjusted, [{ key: "caretWidthPx", requested: 99, applied: 12 }]);
    assert.equal(out.previous.cursorStyle, DEFAULTS.cursorStyle);
    assert.equal(out.previous.colorDark, DEFAULTS.colorDark);
    assert.equal(out.previous.caretWidthPx, DEFAULTS.caretWidthPx);
    assert.deepEqual(out.canvasBecause, []);
    assert.ok(api.calls.some(([name, key]) => name === "setting:set" && key === OPTIONS_KEY));

    // Legacy 0.7/0.8 top-level look keys still work.
    const legacy = await tools.caret_set_look.execute({ cursorStyle: "Box", smoothEnabled: true });
    assert.equal(legacy.ok, true);
    assert.equal(runtime._settings.cursorStyle, "Box");
    assert.equal(legacy.previous.cursorStyle, "Beam");
    assert.equal(legacy.previous.smoothEnabled, false);
    assert.deepEqual(legacy.canvasBecause, ["smoothEnabled"]);

    // Identical key in both places succeeds; differing values return invalid-value naming the key.
    const same = await tools.caret_set_look.execute({ look: { glow: true }, glow: true });
    assert.equal(same.ok, true);
    assert.deepEqual(same.previous, {});

    const conflict = await tools.caret_set_look.execute({ look: { cursorStyle: "Line" }, cursorStyle: "Box" });
    assert.equal(conflict.ok, false);
    assert.equal(conflict.code, "invalid-value");
    assert.equal(conflict.errors[0].key, "cursorStyle");
    assert.ok(conflict.error.includes("cursorStyle"));
  });
});

test("caret_set_look is all or nothing", async () => {
  await withRuntime(async ({ runtime, tools }) => {
    const before = snapshot(runtime);
    const out = await tools.caret_set_look.execute({ look: { cursorStyle: "Beam", colorDark: "pink" } });
    assert.equal(out.ok, false);
    assert.equal(out.code, "invalid-value");
    assert.equal(snapshot(runtime), before);
  });
});

test("caret_set_look refuses unknown settings with did_you_mean, empty calls, unknown styles, and reserved names", async () => {
  await withRuntime(async ({ runtime, tools }) => {
    const before = snapshot(runtime);
    const unknown = await tools.caret_set_look.execute({ look: { cursor_style: "Beam", glwo: true } });
    assert.equal(unknown.ok, false);
    assert.equal(unknown.code, "unknown-setting");
    assert.deepEqual(unknown.unknown, ["cursor_style", "glwo"]);
    assert.deepEqual(unknown.did_you_mean.cursor_style, ["cursorStyle"]);
    assert.equal(unknown.did_you_mean.glwo[0], "glow");
    assert.ok(unknown.error.includes("caret_get_look"));
    assert.ok(unknown.error.includes("describe"));

    const topUnknown = await tools.caret_set_look.execute({ nope: 1 });
    assert.equal(topUnknown.code, "unknown-setting");
    assert.deepEqual(topUnknown.unknown, ["nope"]);
    assert.ok(Array.isArray(topUnknown.did_you_mean.nope));

    const inert = await tools.caret_set_look.execute({ look: { overlayFlicker: true } });
    assert.equal(inert.code, "unknown-setting");
    assert.deepEqual(inert.unknown, ["overlayFlicker"]);

    assert.equal((await tools.caret_set_look.execute({})).code, "nothing-to-do");
    assert.equal((await tools.caret_set_look.execute({ look: {} })).code, "nothing-to-do");

    const style = await tools.caret_set_look.execute({ style: "Nope" });
    assert.equal(style.code, "unknown-style");
    assert.deepEqual(style.styles.builtin, Object.keys(BUILTIN_PRESETS));
    assert.deepEqual(style.styles.saved, []);

    const reserved = await tools.caret_set_look.execute({ look: { glow: true }, save_as: "Custom" });
    assert.equal(reserved.code, "cannot-save-style");

    // save_as counts Unicode code points: 48 emoji OK, 49 refused.
    const fortyEightEmoji = "🔥".repeat(48);
    const fortyNineEmoji = "🔥".repeat(49);
    const tooLong = await tools.caret_set_look.execute({ look: { glow: true }, save_as: fortyNineEmoji });
    assert.equal(tooLong.ok, false);
    assert.equal(tooLong.code, "invalid-value");
    assert.equal(snapshot(runtime), before);

    const exact48 = await tools.caret_set_look.execute({ look: { glow: true }, save_as: fortyEightEmoji });
    assert.equal(exact48.ok, true);
    assert.equal(exact48.saved, fortyEightEmoji);

    assert.equal((await tools.caret_set_look.execute("x")).code, "invalid-arguments");
  });
});

test("caret_set_look undo restores previous look/style/enabled, redoes on second undo, and notes kept saved style", async () => {
  await withRuntime(async ({ runtime, tools }) => {
    const empty = await tools.caret_set_look.execute({ undo: true });
    assert.equal(empty.ok, false);
    assert.equal(empty.code, "nothing-to-undo");
    assert.ok(empty.error.length > 0);

    const mixed = await tools.caret_set_look.execute({ undo: true, look: { glow: false } });
    assert.equal(mixed.ok, false);
    assert.equal(mixed.code, "invalid-value");
    assert.ok(mixed.error.length > 0);

    // First change: start from a style and save as a new style.
    const origStyle = runtime._settings.cursorStyle;
    const origColor = runtime._settings.colorDark;
    const changed = await tools.caret_set_look.execute({
      look: { cursorStyle: "Underline", colorDark: "#123456" },
      enabled: false,
      save_as: "SavedBeforeUndo",
    });
    assert.equal(changed.ok, true);
    assert.equal(changed.saved, "SavedBeforeUndo");

    // No-op call must not overwrite the undo snapshot.
    const noop = await tools.caret_set_look.execute({ look: { cursorStyle: "Underline" } });
    assert.equal(noop.ok, true);
    assert.deepEqual(noop.previous, {});

    // Undo restores look, activeStyle, and enabled, keeps the saved style, and notes it.
    const undone = await tools.caret_set_look.execute({ undo: true });
    assert.equal(undone.ok, true);
    assert.equal(undone.undone, true);
    assert.equal(runtime._settings.cursorStyle, origStyle);
    assert.equal(runtime._settings.colorDark, origColor);
    assert.equal(runtime._settings.enabled, true);
    assert.equal(undone.activeStyle, null);
    assert.ok(undone.notes.some((n) => n.includes("SavedBeforeUndo")));
    assert.ok("SavedBeforeUndo" in runtime._settings.presets, "undo does not delete the saved style");

    // Second undo redoes the undone change.
    const redone = await tools.caret_set_look.execute({ undo: true });
    assert.equal(redone.ok, true);
    assert.equal(runtime._settings.cursorStyle, "Underline");
    assert.equal(runtime._settings.colorDark, "#123456");
    assert.equal(runtime._settings.enabled, false);
    assert.equal(redone.activeStyle, "SavedBeforeUndo");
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

    const tweaked = await tools.caret_set_look.execute({ style: "Jell-O", look: { colorDark: "#112233" } });
    assert.equal(tweaked.ok, true);
    assert.equal(tweaked.activeStyle, null);
    assert.equal(tweaked.applied.colorDark, "#112233");
  });
});

test("from_default returns the look to the defaults", async () => {
  await withRuntime(async ({ runtime, tools }) => {
    await tools.caret_set_look.execute({ look: { cursorStyle: "Beam", glow: true } });
    const out = await tools.caret_set_look.execute({ from_default: true });
    assert.equal(out.ok, true);
    assert.equal(out.activeStyle, null);
    for (const key of LOOK_KEYS) assert.deepEqual(runtime._settings[key], DEFAULTS[key], key);
  });
});

test("save_as keeps the look under a name and respects replace_saved", async () => {
  await withRuntime(async ({ tools, runtime }) => {
    const out = await tools.caret_set_look.execute({ look: { cursorStyle: "Underline" }, save_as: "Neon" });
    assert.equal(out.ok, true);
    assert.equal(out.saved, "Neon");
    const look = await tools.caret_get_look.execute({});
    assert.ok(look.styles.saved.includes("Neon"));
    assert.equal(look.activeStyle, "Neon");

    const savedBefore = JSON.stringify(runtime._settings.presets.Neon);
    const refused = await tools.caret_set_look.execute({ look: { cursorStyle: "Beam" }, save_as: "Neon" });
    assert.equal(refused.ok, false);
    assert.equal(refused.code, "style-exists");
    assert.equal(runtime._settings.cursorStyle, "Underline");
    assert.equal(JSON.stringify(runtime._settings.presets.Neon), savedBefore);

    const replaced = await tools.caret_set_look.execute({
      look: { cursorStyle: "Beam" },
      save_as: "Neon",
      replace_saved: true,
    });
    assert.equal(replaced.ok, true);
    assert.equal(replaced.saved, "Neon");
    assert.equal(runtime._settings.presets.Neon.cursorStyle, "Beam");

    const alone = await tools.caret_set_look.execute({ replace_saved: true });
    assert.equal(alone.code, "nothing-to-do");
  });
});

test("notes explain effects that cannot show", async () => {
  await withRuntime(async ({ tools }) => {
    const sub = await tools.caret_set_look.execute({ look: { thunderstrike: true } });
    assert.ok(sub.notes.some((n) => n.includes("thunderstrike has no effect until flameTrail is on.")));
    assert.equal(sub.usesCanvas, false);
    assert.deepEqual(sub.canvasBecause, []);
    assert.ok(!sub.notes.some((n) => n.includes("canvas engine")));
    const off = await tools.caret_set_look.execute({ enabled: false });
    assert.ok(off.notes.includes("Roam Caret is off. Pass enabled true to show the caret."));
    assert.equal(off.enabled, false);
    const canvas = await tools.caret_set_look.execute({ enabled: true, look: { flameTrail: true } });
    assert.equal(canvas.usesCanvas, true);
    assert.deepEqual(canvas.canvasBecause, ["flameTrail", "thunderstrike"]);
    assert.ok(canvas.notes.includes("This look uses the canvas engine (effects on)."));
  });
});

test("caret_diagnose reports engine, theme, now, recent, timing samples, chat note, and off/suspended states", async () => {
  await withRuntime(async ({ runtime, tools }) => {
    const initial = await tools.caret_diagnose.execute();
    assert.equal(initial.ok, true);
    assert.equal(initial.version, VERSION);
    assert.equal(initial.enabled, true);
    assert.equal(initial.engine, "lite");
    assert.ok(initial.theme === "dark" || initial.theme === "light");
    assert.equal(initial.cost.msPerUpdate, null);
    assert.deepEqual(initial.cost.canvasBecause, []);
    assert.ok(initial.notes.some((n) => n.includes("recent")));

    // Feed timing samples and verify median/p90/samples.
    for (const ms of [0.4, 0.6, 0.8, 1.0, 2.0]) runtime.recordTiming(ms);
    const withTiming = await tools.caret_diagnose.execute({});
    assert.deepEqual(withTiming.cost.msPerUpdate, { median: 0.8, p90: 2, samples: 5 });

    // Switch to plain Line (browser engine) and focus a chat field.
    await tools.caret_set_look.execute({ look: { cursorStyle: "Line", glow: false } });
    const chatInput = globalThis.document.createElement("textarea");
    chatInput.className = "ai-chat-input";
    chatInput.attributes["aria-label"] = "Ask AI chat";
    chatInput.closest = (sel) => (sel.includes("ai-chat") ? chatInput : null);
    globalThis.document.activeElement = chatInput;
    runtime._native?.refresh();

    const chatDiag = await tools.caret_diagnose.execute(null);
    assert.equal(chatDiag.ok, true);
    assert.equal(chatDiag.engine, "browser");
    assert.equal(chatDiag.now.caret, "browser");
    assert.equal(chatDiag.now.reason, DIAG_REASONS.BROWSER_MODE);
    assert.equal(chatDiag.now.field.label, "Ask AI chat");
    assert.ok(chatDiag.notes.some((n) => n.toLowerCase().includes("chat")));

    // Off state reports OFF reason.
    await tools.caret_set_look.execute({ enabled: false });
    const offDiag = await tools.caret_diagnose.execute({});
    assert.equal(offDiag.enabled, false);
    assert.equal(offDiag.engine, "browser");
    assert.equal(offDiag.now.reason, DIAG_REASONS.OFF);

    // F7 (1): freshly focused caret host before its first rAF measure reports "Not measured yet.".
    await tools.caret_set_look.execute({ enabled: true, look: { cursorStyle: "Box", glow: true } });
    const freshBlock = globalThis.document.createElement("textarea");
    freshBlock.className = "rm-block__input";
    freshBlock.isConnected = true;
    freshBlock.getBoundingClientRect = () => ({ left: 100, top: 100, width: 200, height: 30, right: 300, bottom: 130 });
    globalThis.document.activeElement = freshBlock;
    const beforeMeasure = await tools.caret_diagnose.execute({});
    assert.equal(beforeMeasure.now.caret, "browser");
    assert.equal(beforeMeasure.now.reason, DIAG_REASONS.NOT_MEASURED);

    // F7 (2): after canvas engine fails, diagnose reports what is actually running (browser), not "canvas".
    await tools.caret_set_look.execute({ look: { smoothEnabled: true } });
    await runtime._engineStart;
    runtime.engineFailed(new Error("simulated failure"));
    const afterFail = await tools.caret_diagnose.execute({});
    const lookAfterFail = await tools.caret_get_look.execute({});
    assert.equal(afterFail.engine, "browser", "engine is browser after canvas failure stops engine");
    assert.equal(lookAfterFail.mode, "off", "mode is off after canvas failure");
    assert.equal(afterFail.now.reason, DIAG_REASONS.ENGINE_FAILED);
  });
});

test("caret_delete_style deletes exact or case-insensitive saved style, clears activeStyle, refuses built-ins and unknowns", async () => {
  await withRuntime(async ({ runtime, tools }) => {
    await tools.caret_set_look.execute({ look: { cursorStyle: "Beam", colorDark: "#00ffee" }, save_as: "Mint" });
    await tools.caret_set_look.execute({ look: { cursorStyle: "Underline" }, save_as: "Sky" });
    assert.equal(runtime._settings.activePreset, "Sky");

    // Built-in refused (exact and case-insensitive).
    const builtin = await tools.caret_delete_style.execute({ name: "jell-o" });
    assert.equal(builtin.ok, false);
    assert.equal(builtin.code, "builtin-style");
    assert.ok(builtin.error.length > 0);

    // Unknown refused with styles list.
    const missing = await tools.caret_delete_style.execute({ name: "NoSuchStyle" });
    assert.equal(missing.ok, false);
    assert.equal(missing.code, "unknown-style");
    assert.ok(missing.styles.saved.includes("Mint"));
    assert.ok(missing.error.length > 0);

    // Deleting active style clears activePreset while keeping the current look.
    const delActive = await tools.caret_delete_style.execute({ name: "sky" });
    assert.equal(delActive.ok, true);
    assert.equal(delActive.deleted, "Sky");
    assert.equal(delActive.styles.saved.includes("Sky"), false);
    assert.equal(runtime._settings.activePreset, "");
    assert.equal(runtime._settings.cursorStyle, "Underline");

    // Exact deletion of another saved style.
    const delExact = await tools.caret_delete_style.execute({ name: "Mint" });
    assert.equal(delExact.ok, true);
    assert.equal(delExact.deleted, "Mint");
    assert.deepEqual(delExact.styles.saved, []);

    // Null / empty arg returns invalid-value with error string.
    for (const bad of [null, undefined, {}, { name: "  " }]) {
      const res = await tools.caret_delete_style.execute(bad);
      assert.equal(res.ok, false);
      assert.equal(res.code, "invalid-value");
      assert.ok(res.error.length > 0);
    }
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

test("onload registers the four tools and unload removes them", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  assert.equal(globalThis.window.RoamExtensionTools[EXTENSION_TOOLS_KEY].tools.length, 4);
  assert.ok(EXTENSION_SRC.includes("installCaretExtensionTools("));
  await cleanup();
  await extension.onunload();
  assert.equal(globalThis.window.RoamExtensionTools?.[EXTENSION_TOOLS_KEY], undefined);
});

test("tools report not-running without a runtime", async () => {
  const entry = createCaretExtensionTools({ runtime: null, version: "x" });
  for (const tool of entry.tools) {
    const out = await tool.execute({ look: { glow: true } });
    assert.equal(out.ok, false);
    assert.equal(out.code, "not-running");
    assert.ok(out.error.length > 0);
  }
});

test("D12: save_as refuses prototype keys, is atomic on storage failure, handles concurrent calls, matches case-insensitively, and every execute accepts null/undefined with error strings", async () => {
  await withRuntime(async ({ api, runtime, tools }) => {
    for (const bad of ["__proto__", "constructor", "prototype", "fast", "JELL-O", "custom", "current"]) {
      const res = await tools.caret_set_look.execute({ look: { cursorStyle: "Beam" }, save_as: bad });
      assert.equal(res.ok, false, `refuses ${bad}`);
      assert.equal(res.code, "cannot-save-style", bad);
      assert.equal(typeof res.error, "string", `${bad} has error`);
      assert.ok(res.error.length > 0);
    }

    const beforeSnap = snapshot(runtime);
    const origSet = api.settings.set;
    api.settings.set = async (key, value) => {
      if (key === "cs-style-name" || key === OPTIONS_KEY) throw new Error("disk full");
      return origSet(key, value);
    };
    const failedSave = await tools.caret_set_look.execute({
      look: { cursorStyle: "Beam", colorDark: "#ff00aa" },
      save_as: "AtomicTest",
    });
    assert.equal(failedSave.ok, false);
    assert.equal(typeof failedSave.error, "string");
    assert.equal(snapshot(runtime), beforeSnap, "look is unchanged when storage rejects");
    api.settings.set = origSet;

    const slowSet = api.settings.set;
    api.settings.set = async (key, value) => {
      await new Promise((r) => setTimeout(r, 5));
      return slowSet(key, value);
    };
    const [r1, r2] = await Promise.all([
      tools.caret_set_look.execute({ look: { colorDark: "#ff0000" }, save_as: "Red" }),
      tools.caret_set_look.execute({ look: { colorDark: "#0000ff" }, save_as: "Blue" }),
    ]);
    assert.equal(r1.ok, true);
    assert.equal(r2.ok, true);
    const afterConcurrent = await tools.caret_get_look.execute();
    assert.ok(afterConcurrent.styles.saved.includes("Red"), "Red persisted");
    assert.ok(afterConcurrent.styles.saved.includes("Blue"), "Blue persisted");

    const [d1, d2] = await Promise.all([
      tools.caret_set_look.execute({ look: { colorDark: "#111111" }, save_as: "Twin" }),
      tools.caret_set_look.execute({ look: { colorDark: "#222222" }, save_as: "twin" }),
    ]);
    assert.equal(d1.ok, true);
    assert.equal(d2.ok, false);
    assert.equal(d2.code, "style-exists");
    assert.equal(typeof d2.error, "string");
    api.settings.set = slowSet;

    const savedNeon = await tools.caret_set_look.execute({ look: { cursorStyle: "Underline" }, save_as: "Neon" });
    assert.equal(savedNeon.ok, true);
    const dupCase = await tools.caret_set_look.execute({ look: { cursorStyle: "Beam" }, save_as: "neon" });
    assert.equal(dupCase.ok, false);
    assert.equal(dupCase.code, "style-exists");
    assert.equal(typeof dupCase.error, "string");

    const repCase = await tools.caret_set_look.execute({
      look: { cursorStyle: "Beam" },
      save_as: "neon",
      replace_saved: true,
    });
    assert.equal(repCase.ok, true);
    assert.equal(repCase.saved, "neon");
    const stylesNow = (await tools.caret_get_look.execute(null)).styles.saved;
    assert.equal(stylesNow.includes("Neon"), false, "old spelling removed");
    assert.equal(stylesNow.includes("neon"), true, "new spelling stored");

    // execute(null) and execute() accepted by all 4 tools; every { ok: false } carries error.
    assert.equal((await tools.caret_get_look.execute(null)).ok, true);
    assert.equal((await tools.caret_get_look.execute()).ok, true);
    assert.equal((await tools.caret_diagnose.execute(null)).ok, true);
    assert.equal((await tools.caret_diagnose.execute()).ok, true);
    for (const errRes of [
      await tools.caret_set_look.execute(null),
      await tools.caret_set_look.execute(),
      await tools.caret_set_look.execute({ look: { colorDark: "not-a-hex" } }),
      await tools.caret_set_look.execute({ style: "NoSuchStyle" }),
      await tools.caret_set_look.execute({ save_as: "" }),
      await tools.caret_delete_style.execute(null),
      await tools.caret_delete_style.execute(),
    ]) {
      assert.equal(errRes.ok, false);
      assert.equal(typeof errRes.error, "string");
      assert.ok(errRes.error.length > 0, `code ${errRes.code} has non-empty error`);
    }
  });
});

test("F3: tool write lands immediately, concurrent _set/_setLive survive, failed write rolls back only untouched keys, and unload cancels post-write work", async () => {
  await withRuntime(async ({ api, runtime, tools }) => {
    // 1. Concurrent _set and _setLive during a pending commitLookPatch survive in memory and on disk.
    let releaseWrite = null;
    let blockNextOptions = false;
    const origSet = api.settings.set;
    api.settings.set = async (key, value) => {
      if (blockNextOptions && key === OPTIONS_KEY) {
        blockNextOptions = false;
        await new Promise((res) => { releaseWrite = res; });
      }
      return origSet(key, value);
    };

    blockNextOptions = true;
    const toolPromise = tools.caret_set_look.execute({ look: { glow: false } });
    await Promise.resolve();
    // Change landed in memory immediately before write resolved.
    assert.equal(runtime._settings.glow, false, "tool change lands in memory at once");

    // Concurrent Studio edits while write is in flight.
    runtime._set({ smoothEnabled: true });
    runtime._setLive({ cursorOpacity: 0.4 });

    releaseWrite();
    const res = await toolPromise;
    await Promise.resolve();
    assert.equal(res.ok, true);
    assert.equal(runtime._settings.glow, false, "tool edit kept");
    assert.equal(runtime._settings.smoothEnabled, true, "concurrent _set survives");
    assert.equal(runtime._settings.cursorOpacity, 0.4, "concurrent _setLive survives");
    assert.equal(runtime._liveDirty, true, "liveDirty preserved");
    assert.equal(api.settings.get(OPTIONS_KEY)?.smoothEnabled, true, "concurrent _set survives on disk");

    // 2. Failed write restores ONLY untouched keys from this call, leaves concurrently edited keys alone,
    //    never writes cs-style-name, never advances undo, and never blocks the next call.
    const undoBefore = runtime.getUndoSnapshot();
    let rejectWrite = null;
    api.settings.set = async (key, value) => {
      if (key === OPTIONS_KEY && !rejectWrite) {
        return new Promise((_res, rej) => { rejectWrite = rej; });
      }
      return origSet(key, value);
    };
    const prevWidth = runtime._settings.caretWidthPx;
    const prevStyleName = api.settings.get("cs-style-name");
    const failPromise = tools.caret_set_look.execute({
      look: { cursorStyle: "Underline", caretWidthPx: 6 },
      save_as: "NeverStored",
    });
    await Promise.resolve();
    assert.equal(runtime._settings.cursorStyle, "Underline", "optimistic update applied immediately");
    assert.equal(runtime._settings.caretWidthPx, 6);
    assert.equal(api.settings.get("cs-style-name"), prevStyleName, "_setStyleName not called before persist succeeds");

    // User edits caretWidthPx while write is in flight; cursorStyle is untouched.
    api.settings.set = origSet;
    runtime._set({ caretWidthPx: 9 });

    rejectWrite(new Error("storage failed"));
    const failed = await failPromise;
    assert.equal(failed.ok, false);
    assert.equal(runtime._settings.caretWidthPx, 9, "concurrently edited key is left alone on rollback");
    assert.notEqual(runtime._settings.cursorStyle, "Underline", "untouched key is restored on rollback");
    assert.equal("NeverStored" in runtime._settings.presets, false, "unsaved style rolled back");
    assert.equal(api.settings.get("cs-style-name"), prevStyleName, "_setStyleName left clean on failure");
    assert.deepEqual(runtime.getUndoSnapshot(), undoBefore, "undo snapshot not advanced on failure");
    assert.notEqual(prevWidth, 9);

    // Next serialized call succeeds normally.
    const nextOk = await tools.caret_set_look.execute({ look: { caretWidthPx: 5 } });
    assert.equal(nextOk.ok, true);
    assert.equal(runtime._settings.caretWidthPx, 5);
  });

  // 3. A write resolving after onunload does nothing (no mirrorToDepot, no panel.create).
  let releaseAfterUnload = null;
  let blockUnloadWrite = false;
  let panelCreates = 0;
  let setCallsAfterUnload = 0;
  let unloaded = false;
  const api = fakeExtensionApi();
  const baseSet = api.settings.set;
  api.settings.set = async (key, value) => {
    if (unloaded) setCallsAfterUnload += 1;
    if (blockUnloadWrite && key === OPTIONS_KEY) {
      blockUnloadWrite = false;
      await new Promise((res) => { releaseAfterUnload = res; });
    }
    return baseSet(key, value);
  };
  const basePanelCreate = api.settings.panel.create;
  api.settings.panel.create = async (cfg) => {
    panelCreates += 1;
    return basePanelCreate(cfg);
  };

  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const tools = Object.fromEntries(
    globalThis.window.RoamExtensionTools[EXTENSION_TOOLS_KEY].tools.map((t) => [t.name, t]),
  );
  blockUnloadWrite = true;
  const pending = tools.caret_set_look.execute({ look: { caretWidthPx: 7 }, save_as: "AfterUnload" });
  await Promise.resolve();
  await cleanup();
  await extension.onunload();
  unloaded = true;
  panelCreates = 0;
  setCallsAfterUnload = 0;

  releaseAfterUnload();
  await pending;
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(panelCreates, 0, "no depot panel rebuild after unload");
  assert.equal(setCallsAfterUnload, 0, "no settings mirror or style-name write after unload");
});

test("F10 & F11: ambiguous case-only saved styles return ambiguous-style (exact match still wins); did_you_mean handles colour and __proto__ is unknown-setting", async () => {
  // F11: colour -> colorDark / colorLight
  const colourSug = suggestLookKeys("colour");
  assert.ok(colourSug.includes("colorDark"), `colour suggests colorDark (${colourSug})`);
  assert.ok(colourSug.includes("colorLight"), `colour suggests colorLight (${colourSug})`);
  assert.equal(suggestLookKeys("colour_dark")[0], "colorDark");

  await withRuntime(async ({ runtime, tools }) => {
    // F11: __proto__ inside look or top-level is unknown-setting, not nothing-to-do.
    const protoLook = await tools.caret_set_look.execute(JSON.parse('{"look":{"__proto__":1}}'));
    assert.equal(protoLook.ok, false);
    assert.equal(protoLook.code, "unknown-setting");
    assert.deepEqual(protoLook.unknown, ["__proto__"]);
    assert.ok(Array.isArray(protoLook.did_you_mean["__proto__"]));

    const protoTop = await tools.caret_set_look.execute(JSON.parse('{"__proto__":1}'));
    assert.equal(protoTop.ok, false);
    assert.equal(protoTop.code, "unknown-setting");
    assert.deepEqual(protoTop.unknown, ["__proto__"]);

    // F10: 0.8 storage with two case-variant saved styles ("Neon" and "neon").
    runtime._settings = {
      ...runtime._settings,
      presets: {
        Neon: { ...DEFAULTS, cursorStyle: "Beam" },
        neon: { ...DEFAULTS, cursorStyle: "Underline" },
      },
    };

    // Ambiguous style lookup (no exact match, 2 case-insensitive matches) -> ambiguous-style with matches (R2-F7).
    const ambStyle = await tools.caret_set_look.execute({ style: "NEON" });
    assert.equal(ambStyle.ok, false);
    assert.equal(ambStyle.code, "ambiguous-style");
    assert.deepEqual(ambStyle.matches, ["Neon", "neon"]);
    assert.equal(typeof ambStyle.error, "string");

    // Exact style lookup wins even when case-variants exist.
    const exactStyle = await tools.caret_set_look.execute({ style: "neon" });
    assert.equal(exactStyle.ok, true);
    assert.equal(exactStyle.activeStyle, "neon");
    assert.equal(runtime._settings.cursorStyle, "Underline");

    // Ambiguous replace_saved (no exact match, 2 case-insensitive matches) -> ambiguous-style with matches.
    const ambReplace = await tools.caret_set_look.execute({
      look: { cursorStyle: "Box" },
      save_as: "NEON",
      replace_saved: true,
    });
    assert.equal(ambReplace.ok, false);
    assert.equal(ambReplace.code, "ambiguous-style");
    assert.deepEqual(ambReplace.matches, ["Neon", "neon"]);

    // Ambiguous delete -> ambiguous-style with matches.
    const ambDel = await tools.caret_delete_style.execute({ name: "NEON" });
    assert.equal(ambDel.ok, false);
    assert.equal(ambDel.code, "ambiguous-style");
    assert.deepEqual(ambDel.matches, ["Neon", "neon"]);

    // Exact match on replace_saved replaces only that exact style.
    const exactReplace = await tools.caret_set_look.execute({
      look: { cursorStyle: "Box" },
      save_as: "Neon",
      replace_saved: true,
    });
    assert.equal(exactReplace.ok, true);
    assert.equal(runtime._settings.presets.Neon.cursorStyle, "Box");
    assert.equal(runtime._settings.presets.neon.cursorStyle, "Underline");

    // Exact match on delete deletes only that exact style.
    const exactDel = await tools.caret_delete_style.execute({ name: "Neon" });
    assert.equal(exactDel.ok, true);
    assert.equal(exactDel.deleted, "Neon");
    assert.deepEqual(exactDel.styles.saved, ["neon"]);
  });
});

test("R2-F4: commitLookPatch guards _setStyleName after persist, and failed-write rollback clears stale activePreset and re-mirrors Depot", async () => {
  const origError = console.error;
  const errors = [];
  console.error = (...a) => errors.push(a.join(" "));
  try {
    await withRuntime(async ({ api, runtime, tools }) => {
      // 1. Failed write rollback while user edited Studio from activePreset "Fast":
      //    smoothEnabled survives, cursorStyle rolls back to Box, activePreset stays "" (NOT stale "Fast"),
      //    and Depot mirror cs-shape is restored to "Box".
      runtime._set({ ...BUILTIN_PRESETS.Fast, activePreset: "Fast" });
      assert.equal(runtime._settings.activePreset, "Fast");

      let rejectOptions = null;
      const origSet = api.settings.set;
      api.settings.set = async (key, value) => {
        if (key === OPTIONS_KEY && !rejectOptions) {
          return new Promise((_res, rej) => { rejectOptions = rej; });
        }
        return origSet(key, value);
      };
      const failP = tools.caret_set_look.execute({ look: { cursorStyle: "Underline" } });
      await Promise.resolve();
      api.settings.set = origSet;
      // Studio edit triggers rebuildPanel (mirroring cs-shape = "Underline") and breaks "Fast".
      runtime._set({ smoothEnabled: true });
      await Promise.resolve();
      await Promise.resolve();

      rejectOptions(new Error("disk full"));
      const failRes = await failP;
      await Promise.resolve();
      await Promise.resolve();
      assert.equal(failRes.ok, false);
      assert.equal(runtime._settings.smoothEnabled, true, "Studio edit survives");
      assert.equal(runtime._settings.cursorStyle, "Box", "untouched tool key rolls back");
      assert.equal(runtime._settings.activePreset, "", "stale activePreset is NOT restored onto edited look");
      assert.equal(api.settings.get("cs-shape"), "Box", "Depot mirror reflects rolled-back shape");

      // 2. If _setStyleName rejects AFTER persistOptions succeeded, commitLookPatch still succeeds and logs once.
      errors.length = 0;
      api.settings.set = async (key, value) => {
        if (key === "cs-style-name") throw new Error("style name quota");
        return origSet(key, value);
      };
      const okRes = await tools.caret_set_look.execute({
        look: { caretWidthPx: 11 },
        save_as: "PersistedLook",
      });
      api.settings.set = origSet;
      assert.equal(okRes.ok, true, "_setStyleName rejection after persistOptions does not report failure");
      assert.equal(okRes.saved, "PersistedLook");
      assert.equal(runtime._settings.caretWidthPx, 11);
      assert.ok("PersistedLook" in (api.settings.get(OPTIONS_KEY)?.presets || {}));
      assert.equal(errors.length, 1, "guarded _setStyleName logs once");

      // 3. R3-F7: deleteSavedStyle rollback restores deleted preset and clears stale activePreset
      //    when a concurrent Studio edit broke the preset match while persistOptions was in flight.
      const savedRes = await tools.caret_set_look.execute({
        look: { cursorStyle: "Beam", caretWidthPx: 4 },
        save_as: "DeleteRollback",
      });
      assert.equal(savedRes.ok, true);
      assert.equal(runtime._settings.activePreset, "DeleteRollback");

      let rejectDelete = null;
      api.settings.set = async (key, value) => {
        if (key === OPTIONS_KEY && !rejectDelete) {
          return new Promise((_res, rej) => { rejectDelete = rej; });
        }
        return origSet(key, value);
      };
      const delP = tools.caret_delete_style.execute({ name: "DeleteRollback" });
      await Promise.resolve();
      api.settings.set = origSet;
      // Concurrent Studio edit changes cursorStyle while delete persist is in flight.
      runtime._set({ cursorStyle: "Underline" });
      await Promise.resolve();

      rejectDelete(new Error("storage offline"));
      const delRes = await delP;
      await Promise.resolve();
      await Promise.resolve();
      assert.equal(delRes.ok, false, "failed delete reports failure");
      assert.ok("DeleteRollback" in (runtime._settings.presets || {}), "deleted preset is restored on rollback");
      assert.equal(runtime._settings.cursorStyle, "Underline", "concurrent Studio edit survives delete rollback");
      assert.equal(runtime._settings.activePreset, "", "stale activePreset is NOT restored onto edited look");
    });
  } finally {
    console.error = origError;
  }
});
