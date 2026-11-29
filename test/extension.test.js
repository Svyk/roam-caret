import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import extension, { getRuntime, uniquePresetName, VERSION } from "../src/extension.js";
import {
  BODY_ACTIVE_CLASS,
  BODY_HIDE_NATIVE_CLASS,
  BUILTIN_PRESETS,
  DEFAULTS,
  codeToPreset,
  LOOK_KEYS,
  pickLook,
  presetToCode,
} from "../src/cursor-smith.js";
import { OPTIONS_KEY, SAVED_STYLES_ID, SAVED_STYLES_PROMPT } from "../src/settings.js";

const COMMANDS = [
  "Roam Caret: Open settings",
  "Roam Caret: Studio",
  "Roam Caret: Toggle on/off",
  "Roam Caret: Random look",
  "Roam Caret: Cycle preset",
  "Roam Caret: Diagnose caret (5s)",
];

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
    addEventListener(type, fn, capture) {
      const cap = typeof capture === "object" ? !!capture?.capture : !!capture;
      const passive = typeof capture === "object" ? !!capture?.passive : false;
      docListeners.push({ type, fn, capture: cap, passive });
    },
    removeEventListener(type, fn, capture) {
      const cap = typeof capture === "object" ? !!capture?.capture : !!capture;
      const idx = docListeners.findIndex(
        (l) => l.type === type && l.fn === fn && l.capture === cap,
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

function studioStyleCount() {
  return document.querySelectorAll('style[data-cursor-smith=studio]').length;
}

function panelCreates(api) {
  return api.calls.filter(([name]) => name === "panel:create");
}

function docInputListenerCount() {
  return document._docListeners.filter((l) => l.type === "input").length;
}

const EXTENSION_SRC = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "../src/extension.js"),
  "utf8",
);

function lastPanelConfig(api) {
  const creates = panelCreates(api);
  return creates.at(-1)?.[1] ?? null;
}

test("extension exports the Roam lifecycle contract and survives repeated unload", async () => {
  installMinimalDom();
  assert.equal(typeof extension.onload, "function");
  assert.equal(typeof extension.onunload, "function");

  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  assert.equal(typeof cleanup, "function");
  assert.equal(globalThis.__ROAM_CURSOR_SMITH_VERSION, VERSION);
  assert.equal(
    api.calls.filter(([name, key]) => name === "setting:set" && key === OPTIONS_KEY).length,
    0,
  );
  assert.ok(
    api.calls.some(([name, key, value]) => name === "setting:set" && key === "cs-enabled" && value === true),
  );
  assert.equal(panelCreates(api).length, 1);
  assert.equal(panelCreates(api)[0][1].tabTitle, "Roam Caret");
  assert.deepEqual(
    api.calls.filter(([name]) => name === "command:add").map(([, label]) => label),
    COMMANDS,
  );

  await cleanup();
  await extension.onunload();
  await extension.onunload();

  assert.equal(globalThis.__ROAM_CURSOR_SMITH_VERSION, undefined);
  assert.equal(document.body.classList.contains(BODY_ACTIVE_CLASS), false);
  assert.equal(document.body.classList.contains(BODY_HIDE_NATIVE_CLASS), false);
  assert.equal(api.calls.filter(([name]) => name === "command:remove").length, COMMANDS.length);
});

test("a second load disposes the previous runtime before registering again", async () => {
  installMinimalDom();
  const firstApi = fakeExtensionApi();
  const secondApi = fakeExtensionApi();

  await extension.onload({ extensionAPI: firstApi, extension: { version: "one" } });
  const cleanup = await extension.onload({ extensionAPI: secondApi, extension: { version: "two" } });

  assert.equal(firstApi.calls.filter(([name]) => name === "command:remove").length, COMMANDS.length);
  assert.equal(secondApi.calls.filter(([name]) => name === "command:add").length, COMMANDS.length);
  await cleanup();
});

test("studio CSS injects only while the settings overlay is open", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();

  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: "0.1.1" } });
  const openStudio = api.commands.get("Roam Caret: Studio");
  assert.equal(studioStyleCount(), 0);

  await openStudio();
  assert.equal(studioStyleCount(), 1);
  assert.equal(
    document._created.filter((el) => el.dataCursorSmith === "studio").length,
    1,
  );

  document.dispatchKeydown({ key: "Escape", stopPropagation() {} });
  assert.equal(studioStyleCount(), 0);

  await openStudio();
  assert.equal(studioStyleCount(), 1);
  await extension.onunload();
  assert.equal(studioStyleCount(), 0);

  await cleanup();
});

test("default settings start lite and smear switches to canvas", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const runtime = getRuntime();
  assert.equal(runtime._mode, "lite");
  assert.ok(runtime._lite);
  assert.equal(runtime._engine, null);
  const liteNodes = document.body.children.filter((el) => el.className === "cs-lite-caret");
  assert.equal(liteNodes.length, 1);

  runtime._set({ smear: true });
  assert.equal(runtime._mode, "canvas");
  await runtime._engineStart;
  assert.equal(runtime._lite, null);
  assert.ok(runtime._engine);

  runtime._set({ smear: false });
  assert.equal(runtime._mode, "lite");
  assert.equal(runtime._engine, null);
  assert.ok(runtime._lite);

  await cleanup();
});

test("canvas follower installs only on canvas and document input listeners stay singular", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const runtime = getRuntime();

  assert.equal(runtime._mode, "lite");
  assert.equal(docInputListenerCount(), 1);
  assert.equal(runtime._canvasFollower, null);

  runtime._set({ smear: true });
  assert.equal(runtime._mode, "canvas");
  await runtime._engineStart;
  assert.equal(docInputListenerCount(), 1);
  assert.ok(runtime._canvasFollower);

  runtime._set({ smear: false });
  assert.equal(runtime._mode, "lite");
  assert.equal(docInputListenerCount(), 1);
  assert.equal(runtime._canvasFollower, null);

  await cleanup();
  assert.equal(docInputListenerCount(), 0);
});

test("diagnoseCaret exists and diagnostic samples omit listviewCarets", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const runtime = getRuntime();

  assert.doesNotMatch(EXTENSION_SRC, /listviewCarets/);
  assert.equal(typeof runtime.diagnoseCaret, "function");

  await cleanup();
});

test("depot panel is created on load and again after cyclePreset", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const runtime = getRuntime();

  assert.equal(panelCreates(api).length, 1);

  runtime._set({
    presets: {
      Alpha: pickLook({ ...DEFAULTS, colorLight: "#111111" }),
      Beta: pickLook({ ...DEFAULTS, colorLight: "#222222" }),
    },
    activePreset: "Alpha",
  });
  await new Promise((resolve) => setImmediate(resolve));
  const beforeCycle = panelCreates(api).length;
  runtime.cyclePreset();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(panelCreates(api).length, beforeCycle + 1);

  await cleanup();
});

test("depot glow switch updates runtime settings and cs-glow mirror", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });

  const config = lastPanelConfig(api);
  const glowRow = config.settings.find((row) => row.id === "cs-glow");
  assert.ok(glowRow);
  glowRow.action.onChange({ target: { checked: false } });
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(getRuntime()._settings.glow, false);
  assert.equal(api.settings.get("cs-glow"), false);

  await cleanup();
});

test("depot import merges preset and clears cs-import-code", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });

  const code = presetToCode("X", pickLook({ ...DEFAULTS, colorDark: "#112233" }));
  await api.settings.set("cs-import-code", code);

  const config = lastPanelConfig(api);
  const importRow = config.settings.find((row) => row.id === "cs-import");
  await getRuntime().importShareCode();

  assert.ok(getRuntime()._settings.presets.X);
  assert.equal(getRuntime()._settings.activePreset, "X");
  assert.equal(api.settings.get("cs-import-code"), "");

  await cleanup();
});


function settle() {
  return new Promise((resolve) => setImmediate(resolve));
}

function depotRow(api, id) {
  return lastPanelConfig(api).settings.find((row) => row.id === id);
}

function styledBlock() {
  const props = new Map();
  return {
    tagName: "TEXTAREA",
    id: "block-input-native",
    className: "rm-block-input",
    value: "",
    selectionStart: 0,
    selectionEnd: 0,
    closest: () => null,
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 400, bottom: 40, width: 400, height: 40 }),
    style: {
      setProperty(name, value, priority) { props.set(name, { value, priority }); },
      removeProperty(name) { props.delete(name); },
      getPropertyValue(name) { return props.get(name)?.value ?? ""; },
    },
  };
}

test("plain Line runs native: no overlay, no measurer, a keystroke never measures", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const runtime = getRuntime();
  const block = styledBlock();
  document.activeElement = block;
  try {
    runtime._set({ cursorStyle: "Line", glow: false, showChar: false });
    assert.equal(runtime._mode, "native");
    assert.equal(runtime._lite, null);
    assert.equal(runtime._measurer, null);
    assert.equal(
      document.body.children.filter((el) => el.className === "cs-lite-caret").length,
      0,
    );
    assert.equal(block.style.getPropertyValue("caret-color"), DEFAULTS.colorLight);
    assert.equal(document.body.classList.contains(BODY_ACTIVE_CLASS), true);
    assert.equal(document.body.classList.contains(BODY_HIDE_NATIVE_CLASS), false);

    const before = runtime._measureCount;
    for (const { type, fn } of [...document._docListeners]) {
      if (type === "input" || type === "keyup" || type === "selectionchange") fn({ target: block, type });
    }
    assert.equal(runtime._measureCount, before, "one keystroke must not call measure");

    runtime._set({ glow: true });
    assert.equal(runtime._mode, "lite");
    assert.ok(runtime._lite);
    assert.equal(
      block.style.getPropertyValue("caret-color"),
      "transparent",
      "the Line colour gives way to a hidden browser caret under the overlay",
    );
  } finally {
    document.activeElement = document.body;
    await cleanup();
  }
  assert.equal(block.style.getPropertyValue("caret-color"), "", "unload restores the host caret");
});

test("native caret-color is removed on unload", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const block = styledBlock();
  document.activeElement = block;
  try {
    getRuntime()._set({ cursorStyle: "Line", glow: false, showChar: false });
    assert.notEqual(block.style.getPropertyValue("caret-color"), "");
  } finally {
    await cleanup();
    document.activeElement = document.body;
  }
  assert.equal(block.style.getPropertyValue("caret-color"), "");
});

test("__ROAM_CARET_DIAG exists on the lite path and is removed on unload", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const diag = globalThis.window.__ROAM_CARET_DIAG;
  assert.ok(diag);
  assert.deepEqual(diag.measures, []);
  await cleanup();
  assert.equal(globalThis.window.__ROAM_CARET_DIAG, undefined);
});

test("Depot Look menu keeps a built-in preset after rebuildPanel", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const runtime = getRuntime();
  try {
    for (const name of ["Fast", "mr.Blue"]) {
      const creates = panelCreates(api).length;
      await depotRow(api, "cs-preset").action.onChange({ target: { value: name } });
      await settle();
      await settle();
      assert.equal(runtime._settings.activePreset, name);
      assert.equal(api.settings.get("cs-preset"), name, `${name} must not snap back to Custom`);
      assert.ok(panelCreates(api).length > creates, "panel was rebuilt");
      assert.ok(depotRow(api, "cs-preset").action.items.includes(name));
    }
  } finally {
    await cleanup();
  }
});

test("Depot Look menu keeps an imported preset after rebuildPanel", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const runtime = getRuntime();
  try {
    await api.settings.set("cs-import-code", presetToCode("Teal", pickLook({ ...DEFAULTS, colorLight: "#00695e" })));
    await runtime.importShareCode();
    await settle();
    await depotRow(api, "cs-preset").action.onChange({ target: { value: "Custom" } });
    await settle();
    assert.equal(api.settings.get("cs-preset"), "Custom");

    await depotRow(api, "cs-preset").action.onChange({ target: { value: "Teal" } });
    await settle();
    await settle();
    assert.equal(runtime._settings.activePreset, "Teal");
    assert.equal(api.settings.get("cs-preset"), "Teal");
    assert.ok(depotRow(api, "cs-preset").action.items.includes("Teal"));
  } finally {
    await cleanup();
  }
});

test("editing the look after picking a preset turns the menu to Custom", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const runtime = getRuntime();
  try {
    await depotRow(api, "cs-preset").action.onChange({ target: { value: "Fast" } });
    await settle();
    await depotRow(api, "cs-shape").action.onChange({ target: { value: "Beam" } });
    await settle();
    await settle();
    assert.equal(runtime._settings.activePreset, "");
    assert.equal(api.settings.get("cs-preset"), "Custom");

    runtime._set({ enabled: true });
    await depotRow(api, "cs-preset").action.onChange({ target: { value: "Fast" } });
    await settle();
    runtime._set({ enabled: true });
    assert.equal(runtime._settings.activePreset, "Fast", "structural changes keep the preset");
  } finally {
    await cleanup();
  }
});

test("share code names: the active preset, else the shape", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const runtime = getRuntime();
  try {
    runtime._set({ cursorStyle: "Beam" });
    assert.equal(codeToPreset(runtime.copyShareCode()).name, "Beam");
    runtime._set({ cursorStyle: "Underline" });
    assert.equal(codeToPreset(runtime.copyShareCode()).name, "Underline");

    await depotRow(api, "cs-preset").action.onChange({ target: { value: "Fast" } });
    await settle();
    const decoded = codeToPreset(runtime.copyShareCode());
    assert.equal(decoded.name, "Fast");
    assert.notEqual(decoded.name, "Current");
  } finally {
    await cleanup();
  }
});

test("importing two different custom looks keeps both", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const runtime = getRuntime();
  const lookA = pickLook({ ...DEFAULTS, cursorStyle: "Box", colorDark: "#112233" });
  const lookB = pickLook({ ...DEFAULTS, cursorStyle: "Box", colorDark: "#445566" });
  try {
    await api.settings.set("cs-import-code", presetToCode("Box", lookA));
    await runtime.importShareCode();
    await api.settings.set("cs-import-code", presetToCode("Box", lookB));
    await runtime.importShareCode();
    const presets = runtime._settings.presets;
    assert.equal(presets.Box.colorDark, "#112233");
    assert.equal(presets["Box 2"].colorDark, "#445566");
    assert.equal(runtime._settings.activePreset, "Box 2");

    await api.settings.set("cs-import-code", presetToCode("Box", lookA));
    await runtime.importShareCode();
    assert.equal(runtime._settings.activePreset, "Box", "same look reuses its name");
    assert.equal(Object.keys(runtime._settings.presets).length, 2);

    await api.settings.set("cs-import-code", presetToCode("Fast", pickLook(BUILTIN_PRESETS.Fast)));
    await runtime.importShareCode();
    assert.equal(runtime._settings.activePreset, "Fast");
    assert.equal(Object.prototype.hasOwnProperty.call(runtime._settings.presets, "Fast"), false);

    await api.settings.set("cs-import-code", presetToCode("Fast", lookB));
    await runtime.importShareCode();
    assert.equal(runtime._settings.activePreset, "Fast 2", "a built-in name never gets shadowed");
  } finally {
    await cleanup();
  }
});

test("uniquePresetName never collides with Custom or a built-in", () => {
  const look = pickLook({ ...DEFAULTS, colorDark: "#010203" });
  assert.equal(uniquePresetName("Custom", look, {}), "Custom 2");
  assert.equal(uniquePresetName("Jell-O", look, {}), "Jell-O 2");
  assert.equal(uniquePresetName("x".repeat(60), look, { ["x".repeat(48)]: pickLook(DEFAULTS) }).length, 48);
});

test("Depot colour field ignores a partial hex", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const runtime = getRuntime();
  try {
    const row = depotRow(api, "cs-color-dark");
    await row.action.onChange({ target: { value: "#123456" } });
    assert.equal(runtime._settings.colorDark, "#123456");
    for (const partial of ["#", "#3", "#3a", "#3a3", "#3a3b3"]) {
      await row.action.onChange({ target: { value: partial } });
      assert.equal(runtime._settings.colorDark, "#123456", `${partial} must not be written`);
    }
    await row.action.onChange({ target: { value: "#3a3b3c" } });
    assert.equal(runtime._settings.colorDark, "#3a3b3c");
  } finally {
    await cleanup();
  }
});

async function typeStyleName(api, name) {
  await depotRow(api, "cs-style-name").action.onChange({ target: { value: name } });
}

async function clickSave(api) {
  await depotRow(api, "cs-save-style").action.onClick();
  await settle();
  await settle();
}

test("Save style stores the look under Style name and Look lists it", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const runtime = getRuntime();
  try {
    runtime._set({ cursorStyle: "Beam", colorLight: "#00695e", colorDark: "#5eead4" });
    await settle();
    const creates = panelCreates(api).length;
    await typeStyleName(api, "  Teal  ");
    assert.equal(panelCreates(api).length, creates, "typing a name does not rebuild the panel");

    await clickSave(api);
    assert.equal(runtime._settings.activePreset, "Teal");
    assert.equal(runtime._settings.presets.Teal.colorDark, "#5eead4");
    assert.equal(runtime._settings.presets.Teal.cursorStyle, "Beam");
    assert.equal(api.settings.get("cs-preset"), "Teal");
    assert.equal(api.settings.get("cs-style-name"), "Teal");
    assert.ok(depotRow(api, "cs-preset").action.items.includes("Teal"));
    assert.deepEqual(depotRow(api, SAVED_STYLES_ID).action.items, [SAVED_STYLES_PROMPT, "Teal"]);
    assert.equal(api.settings.get(SAVED_STYLES_ID), "Teal", "Styles shows the saved name");
  } finally {
    await cleanup();
  }
});

test("an empty Style name saves under the shape; Custom and built-in names are refused", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const runtime = getRuntime();
  try {
    runtime._set({ cursorStyle: "Underline" });
    await typeStyleName(api, "");
    await clickSave(api);
    assert.equal(runtime._settings.activePreset, "Underline");
    assert.ok(runtime._settings.presets.Underline);

    for (const name of ["Custom", "Current", "Fast"]) {
      runtime._set({ colorDark: "#010203" });
      const before = JSON.stringify(runtime._settings.presets);
      await typeStyleName(api, name);
      assert.equal(await runtime.saveStyle(), null, name);
      assert.equal(JSON.stringify(runtime._settings.presets), before, `${name} is never saved`);
      assert.equal(runtime._settings.activePreset, "");
    }
  } finally {
    await cleanup();
  }
});

test("two style names do not collide, and saving the same name again updates that one style", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const runtime = getRuntime();
  try {
    runtime._set({ colorDark: "#111111" });
    await typeStyleName(api, "Alpha");
    await clickSave(api);
    runtime._set({ colorDark: "#222222" });
    assert.equal(runtime._settings.activePreset, "", "editing turns Look to Custom");
    await typeStyleName(api, "Beta");
    await clickSave(api);
    assert.equal(runtime._settings.presets.Alpha.colorDark, "#111111");
    assert.equal(runtime._settings.presets.Beta.colorDark, "#222222");

    runtime._set({ colorDark: "#333333" });
    await typeStyleName(api, "Alpha");
    await clickSave(api);
    assert.equal(runtime._settings.presets.Alpha.colorDark, "#333333", "overwrites Alpha");
    assert.equal(runtime._settings.presets.Beta.colorDark, "#222222", "Beta untouched");
    assert.equal(Object.keys(runtime._settings.presets).length, 2);
  } finally {
    await cleanup();
  }
});

test("Styles stays listed whatever Look is; picking a style loads it and the menu shows it", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const runtime = getRuntime();
  try {
    runtime._set({ cursorStyle: "Box", colorDark: "#445566" });
    await typeStyleName(api, "Slate");
    await clickSave(api);
    await depotRow(api, "cs-preset").action.onChange({ target: { value: "Fast" } });
    await settle();
    await settle();
    const styles = depotRow(api, SAVED_STYLES_ID);
    assert.ok(styles, "a built-in Look keeps Styles listed");
    assert.deepEqual(styles.action.items, [SAVED_STYLES_PROMPT, "Slate"]);
    assert.equal(api.settings.get(SAVED_STYLES_ID), SAVED_STYLES_PROMPT, "Fast is not a saved style");

    await styles.action.onChange({ target: { value: "Slate" } });
    await settle();
    await settle();
    assert.equal(runtime._settings.activePreset, "Slate");
    assert.equal(runtime._settings.colorDark, "#445566");
    assert.equal(api.settings.get("cs-preset"), "Slate");
    assert.equal(api.settings.get("cs-style-name"), "Slate");
    assert.equal(api.settings.get(SAVED_STYLES_ID), "Slate", "the menu shows the style it loaded");

    await api.settings.set(SAVED_STYLES_ID, SAVED_STYLES_PROMPT);
    await depotRow(api, SAVED_STYLES_ID).action.onChange({ target: { value: SAVED_STYLES_PROMPT } });
    await settle();
    assert.equal(runtime._settings.activePreset, "Slate", "the prompt changes nothing");
    assert.equal(api.settings.get(SAVED_STYLES_ID), "Slate", "and the menu goes back to the style");

    runtime._set({ colorDark: "#000001" });
    await settle();
    assert.equal(runtime._settings.activePreset, "");
    assert.equal(api.settings.get(SAVED_STYLES_ID), SAVED_STYLES_PROMPT, "an edited look is no saved style");
  } finally {
    await cleanup();
  }
});

// The React tree Roam would render for a reactComponent row.
const treeReact = { createElement: (tag, props, ...children) => ({ tag, props: props || {}, children }) };

function decodeCode(code) {
  return JSON.parse(Buffer.from(code, "base64url").toString("utf8"));
}

test("Save as: type a name, press Save; Styles shows it, it is the look, and Copy shares it", async () => {
  installMinimalDom();
  const prevReact = globalThis.window.React;
  globalThis.window.React = treeReact;
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const runtime = getRuntime();
  try {
    runtime._set({ cursorStyle: "Beam", colorDark: "#5eead4" });
    await settle();
    const row = depotRow(api, "cs-save-style");
    assert.equal(row.action.type, "reactComponent");
    const [input, button] = row.action.component().children;
    input.props.onChange({ target: { value: "Ocean" } });
    await settle();
    input.props.ref({ value: "Ocean" });
    await button.props.onClick();
    await settle();
    await settle();

    assert.equal(runtime._settings.activePreset, "Ocean");
    assert.equal(runtime._settings.presets.Ocean.colorDark, "#5eead4");
    assert.equal(api.settings.get(SAVED_STYLES_ID), "Ocean");
    assert.deepEqual(depotRow(api, SAVED_STYLES_ID).action.items, [SAVED_STYLES_PROMPT, "Ocean"]);
    const [nextInput] = depotRow(api, "cs-save-style").action.component().children;
    assert.equal(nextInput.props.defaultValue, "Ocean", "the name field shows the saved name");

    const payload = decodeCode(runtime.copyShareCode());
    assert.equal(payload.__name, "Ocean");
    assert.deepEqual(Object.keys(payload).sort(), ["__name", ...LOOK_KEYS].sort(), "__name and look keys only");

    const [empty, save] = depotRow(api, "cs-save-style").action.component().children;
    runtime._set({ cursorStyle: "Underline" });
    empty.props.ref({ value: "  " });
    await save.props.onClick();
    await settle();
    assert.equal(runtime._settings.activePreset, "Underline", "an empty name saves under the shape");
    for (const name of ["Custom", "Current", "Fast"]) {
      runtime._set({ colorDark: "#010203" });
      const [field, btn] = depotRow(api, "cs-save-style").action.component().children;
      field.props.ref({ value: name });
      assert.equal(await btn.props.onClick(), null, `${name} is refused`);
    }
  } finally {
    globalThis.window.React = prevReact;
    await cleanup();
  }
});

test("Import adds the code's name to Styles and selects it", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const runtime = getRuntime();
  try {
    const code = presetToCode("Harbor", { ...pickLook(DEFAULTS), cursorStyle: "Beam", colorDark: "#123456" });
    await api.settings.set("cs-import-code", code);
    await runtime.importShareCode();
    await settle();
    await settle();
    assert.equal(runtime._settings.activePreset, "Harbor");
    assert.deepEqual(depotRow(api, SAVED_STYLES_ID).action.items, [SAVED_STYLES_PROMPT, "Harbor"]);
    assert.equal(api.settings.get(SAVED_STYLES_ID), "Harbor");
  } finally {
    await cleanup();
  }
});

test("a copied code carries the style name and imports back under it", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  let cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  let runtime = getRuntime();
  let code;
  try {
    runtime._set({ cursorStyle: "Beam", colorDark: "#5eead4", glow: true });
    await typeStyleName(api, "Harbor");
    assert.equal(codeToPreset(runtime.copyShareCode()).name, "Harbor", "Custom look: Style name");
    await clickSave(api);
    code = runtime.copyShareCode();
    assert.equal(codeToPreset(code).name, "Harbor", "named look: the Look name");
    assert.doesNotMatch(code, /\s/, "one line");
  } finally {
    await cleanup();
  }

  const other = fakeExtensionApi();
  cleanup = await extension.onload({ extensionAPI: other, extension: { version: VERSION } });
  runtime = getRuntime();
  try {
    await other.settings.set("cs-import-code", code);
    await runtime.importShareCode();
    await settle();
    assert.equal(runtime._settings.activePreset, "Harbor");
    assert.equal(runtime._settings.colorDark, "#5eead4");
    assert.equal(other.settings.get("cs-preset"), "Harbor");
    assert.equal(other.settings.get("cs-style-name"), "Harbor");
    assert.ok(depotRow(other, "cs-preset").action.items.includes("Harbor"));
  } finally {
    await cleanup();
  }
});

test("importing the README example shows Teal in Look and Style name", async () => {
  installMinimalDom();
  const readme = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../README.md"), "utf8");
  const fence = readme.indexOf("```", readme.indexOf("## Example share code"));
  const code = readme.slice(readme.indexOf("\n", fence) + 1, readme.indexOf("```", fence + 3)).trim();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const runtime = getRuntime();
  try {
    await api.settings.set("cs-import-code", code);
    await runtime.importShareCode();
    await settle();
    assert.equal(api.settings.get("cs-preset"), "Teal");
    assert.equal(api.settings.get("cs-style-name"), "Teal");
    assert.equal(runtime._mode, "lite");
  } finally {
    await cleanup();
  }
});

test("a code that nests presets is rejected on import", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const runtime = getRuntime();
  try {
    const payload = { __name: "Sneaky", ...pickLook(DEFAULTS), presets: { Other: pickLook(DEFAULTS) } };
    const nested = Buffer.from(JSON.stringify(payload)).toString("base64url");
    await api.settings.set("cs-import-code", nested);
    await runtime.importShareCode();
    assert.equal(Object.keys(runtime._settings.presets).length, 0);
    assert.equal(runtime._settings.activePreset, "");
  } finally {
    await cleanup();
  }
});

test("diag suspend detaches every listener and resume reinstalls and remeasures, writing nothing", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const runtime = getRuntime();
  const diag = globalThis.window.__ROAM_CARET_DIAG;
  const block = styledBlock();
  const cancelled = [];
  const origCancel = globalThis.cancelAnimationFrame;
  globalThis.cancelAnimationFrame = (id) => cancelled.push(id);
  try {
    assert.equal(typeof diag.suspend, "function");
    assert.equal(runtime._mode, "lite");
    document.activeElement = block;
    for (const { type, fn } of [...document._docListeners]) {
      if (type === "input") fn({ target: block, type });
    }
    const listenersBefore = document._docListeners.length;
    assert.ok(listenersBefore > 0);
    const settingWrites = () => api.calls.filter(([name]) => name === "setting:set").length;
    let writes = settingWrites();

    assert.equal(diag.suspend(), true);
    assert.equal(settingWrites(), writes, "suspend persists nothing");
    assert.equal(diag.suspended, true);
    assert.equal(document._docListeners.length, 0, "no document listener left");
    assert.equal(document.body.children.filter((el) => el.className === "cs-lite-caret").length, 0);
    assert.equal(runtime._lite, null);
    assert.equal(runtime._measurer, null);
    assert.ok(cancelled.length >= 1, "the pending frame is cancelled");
    assert.equal(document.body.classList.contains(BODY_ACTIVE_CLASS), false);

    runtime._set({ glow: false });
    assert.equal(runtime._lite, null, "settings changes wait for resume");
    assert.equal(document._docListeners.length, 0);
    await settle();

    writes = settingWrites();
    const measured = runtime._measureCount;
    assert.equal(diag.resume(), true);
    await settle();
    assert.equal(settingWrites(), writes, "resume persists nothing");
    assert.equal(diag.suspended, false);
    assert.ok(runtime._lite);
    assert.equal(document._docListeners.length, listenersBefore);
    assert.equal(runtime._measureCount, measured + 1, "the focused block is measured again");
    assert.equal(block.style.getPropertyValue("caret-color"), "transparent");
  } finally {
    globalThis.cancelAnimationFrame = origCancel;
    document.activeElement = document.body;
    await cleanup();
  }
});

test("Escape is heard only while the Studio is open", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const runtime = getRuntime();
  const nonPassiveKeydowns = () => document._docListeners.filter((l) => l.type === "keydown" && !l.passive).length;
  const passiveKeydowns = () => document._docListeners.filter((l) => l.type === "keydown" && l.passive && l.capture).length;
  try {
    assert.equal(passiveKeydowns(), 1, "follower installs one passive capture keydown listener");
    assert.equal(nonPassiveKeydowns(), 0, "no non-passive keydown listener while Studio is closed");
    runtime.openSettings();
    assert.equal(nonPassiveKeydowns(), 1, "Studio adds Escape keydown listener while open");
    document.dispatchKeydown({ key: "Escape", stopPropagation() {} });
    assert.equal(nonPassiveKeydowns(), 0, "Studio removes Escape keydown listener on Escape");
  } finally {
    await cleanup();
  }
  assert.equal(document._docListeners.filter((l) => l.type === "keydown").length, 0, "unload removes all keydown listeners");
});

test("the Studio does not install a window key shield", async () => {
  installMinimalDom();
  const win = globalThis.window;
  const origAdd = win.addEventListener;
  const shields = [];
  win.addEventListener = (type, fn, capture) => {
    if (type === "keydown" && capture === true) shields.push(fn);
    origAdd?.(type, fn, capture);
  };
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const runtime = getRuntime();
  try {
    runtime.openSettings();
    assert.equal(shields.length, 0, "a window capture shield would swallow the key");
    document.dispatchKeydown({ key: "Escape", stopPropagation() {} });
  } finally {
    await cleanup();
    win.addEventListener = origAdd;
  }
});

// Window capture, then document capture, as the browser runs a focus event.
function dispatchFocus(winListeners, target) {
  let stopped = false;
  let immediate = false;
  const ev = {
    type: "focus",
    target,
    defaultPrevented: false,
    stopPropagation() { stopped = true; },
    stopImmediatePropagation() { stopped = true; immediate = true; },
    preventDefault() { this.defaultPrevented = true; },
  };
  for (const l of [...winListeners]) if (l.type === "focus" && l.capture && !immediate) l.fn(ev);
  if (stopped) return ev;
  for (const l of [...document._docListeners]) if (l.type === "focus" && l.capture && !immediate) l.fn(ev);
  return ev;
}

test("the Studio keeps focus when opened from Roam's Settings dialog", async () => {
  installMinimalDom();
  const win = globalThis.window;
  const origAdd = win.addEventListener;
  const origRemove = win.removeEventListener;
  const winListeners = [];
  const isCapture = (opts) => (typeof opts === "object" ? !!opts?.capture : !!opts);
  win.addEventListener = (type, fn, opts) => winListeners.push({ type, fn, capture: isCapture(opts) });
  win.removeEventListener = (type, fn, opts) => {
    const idx = winListeners.findIndex((l) => l.type === type && l.fn === fn && l.capture === isCapture(opts));
    if (idx >= 0) winListeners.splice(idx, 1);
  };
  const focusCaptures = () => winListeners.filter((l) => l.type === "focus" && l.capture).length;
  // Blueprint's enforceFocus on the Settings dialog: document capture, and it
  // pulls focus back to the dialog when anything outside it is focused.
  const dialog = document.createElement("div");
  const pulledBack = [];
  const enforceFocus = (ev) => {
    if (!dialog.contains(ev.target)) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      pulledBack.push(ev.target);
    }
  };
  document.addEventListener("focus", enforceFocus, true);
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const runtime = getRuntime();
  try {
    const openButton = document.createElement("button");
    dialog.append(openButton);
    let refocused = 0;
    openButton.focus = () => { refocused += 1; };
    document.activeElement = openButton;

    assert.equal(focusCaptures(), 0);
    runtime.openSettings();
    assert.equal(focusCaptures(), 1, "one window-capture focus guard while the Studio is open");
    const preview = runtime._panelEl.children[0];
    assert.ok(runtime._overlay.contains(preview));
    const ev = dispatchFocus(winListeners, preview);
    assert.deepEqual(pulledBack, [], "focus inside the Studio never reaches the dialog's trap");
    assert.equal(ev.defaultPrevented, false);

    const outside = document.createElement("textarea");
    dispatchFocus(winListeners, outside);
    assert.deepEqual(pulledBack, [outside], "the trap still guards everything else");

    runtime.closeSettings();
    assert.equal(focusCaptures(), 0, "the guard leaves with the Studio");
    assert.equal(refocused, 1, "focus goes back to Roam Depot's Open button");
  } finally {
    document.removeEventListener("focus", enforceFocus, true);
    document.activeElement = document.body;
    win.addEventListener = origAdd;
    win.removeEventListener = origRemove;
    await cleanup();
  }
});

test("canvas follower: no caret field, or a block under the Studio, clears the last caret; Settings text fields draw", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const runtime = getRuntime();
  const block = styledBlock();
  try {
    runtime._set({ smear: true });
    await runtime._engineStart;
    assert.ok(runtime._canvasFollower);

    document.activeElement = block;
    runtime._canvasFollower.refresh();
    assert.ok(runtime._measurer.latest(), "a focused block is measured");

    document.activeElement = document.body;
    runtime._canvasFollower.refresh();
    assert.equal(runtime._measurer.latest(), null, "focus left: nothing to draw");

    document.activeElement = block;
    runtime._canvasFollower.refresh();
    assert.ok(runtime._measurer.latest());
    runtime.openSettings();
    assert.equal(runtime._measurer.latest(), null, "the Studio covers the block");
    runtime.closeSettings();
    assert.ok(runtime._measurer.latest(), "closing the Studio draws the block again");

    const depotField = { ...styledBlock(), tagName: "INPUT", type: "text", getAttribute: () => "text", closest: (sel) => (sel.includes(".rm-settings") ? {} : null) };
    document.activeElement = depotField;
    runtime._canvasFollower.refresh();
    assert.ok(runtime._measurer.latest(), "a Settings text field now draws the custom caret");

    const passwordField = { ...styledBlock(), tagName: "INPUT", type: "password", getAttribute: () => "password", closest: () => null };
    document.activeElement = passwordField;
    runtime._canvasFollower.refresh();
    assert.equal(runtime._measurer.latest(), null, "a password field keeps the browser caret");
  } finally {
    document.activeElement = document.body;
    await cleanup();
  }
});

test("unload while the engine import is pending starts no lite caret and leaves no body classes", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const runtime = getRuntime();
  runtime._set({ smear: true });
  const pending = runtime._engineStart;
  // Unload cancels the pending start synchronously (ticket bump) before the async dispose finishes.
  runtime.stopEngine();
  await extension.onunload();
  const ok = await pending;
  assert.equal(ok, false);
  assert.equal(runtime._lite, null);
  assert.equal(runtime._native, null);
  assert.equal(runtime._engine, null);
  assert.equal(document._docListeners.length, 0);
  assert.equal(document.body.classList.contains(BODY_ACTIVE_CLASS), false);
  assert.equal(document.body.classList.contains(BODY_HIDE_NATIVE_CLASS), false);
  runtime.startLite();
  runtime.startNative();
  assert.equal(runtime._lite, null, "startLite is a no-op after dispose");
  assert.equal(runtime._native, null);
});

test("startLite and startNative do nothing while suspended", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const runtime = getRuntime();
  runtime.suspend();
  runtime.startLite();
  runtime.startNative();
  assert.equal(runtime._lite, null);
  assert.equal(runtime._native, null);
  assert.equal(document.body.classList.contains(BODY_ACTIVE_CLASS), false);
  await cleanup();
});

test("bug hunt: startEngine does nothing while suspended or disposed", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const runtime = getRuntime();
  runtime._settings = { ...runtime._settings, smear: true };
  runtime.suspend();
  assert.equal(await runtime.startEngine(), false);
  assert.equal(runtime._engine, null);
  assert.equal(runtime._canvasFollower, null);
  assert.equal(document._docListeners.length, 0);

  await cleanup();
  runtime._suspended = false;
  assert.equal(await runtime.startEngine(), false);
  assert.equal(runtime._engine, null);
  assert.equal(runtime._canvasFollower, null);
  assert.equal(document._docListeners.length, 0);
});

test("canvas follower coalesces input, selectionchange and keyup into one frame", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const runtime = getRuntime();
  const savedRaf = globalThis.requestAnimationFrame;
  const frames = [];
  globalThis.requestAnimationFrame = (fn) => frames.push(fn);
  const block = styledBlock();
  try {
    runtime._set({ smear: true });
    await runtime._engineStart;
    frames.length = 0;
    document.activeElement = block;
    const before = runtime._measureCount;
    const fire = (type) => {
      for (const l of [...document._docListeners]) if (l.type === type) l.fn({ type, target: block });
    };
    for (const type of ["input", "selectionchange", "keyup"]) fire(type);
    assert.equal(runtime._measureCount, before, "no measure during dispatch");
    assert.equal(frames.length, 1, "one frame for the burst");
    frames.shift()();
    assert.equal(runtime._measureCount, before + 1, "one measure after the frame");
    fire("input");
    assert.equal(frames.length, 1, "a later burst schedules a new frame");
  } finally {
    globalThis.requestAnimationFrame = savedRaf;
    document.activeElement = document.body;
    await cleanup();
  }
});

test("R2 startEngine race: smear on->off->on and start + suspend/resume in one tick keep _canvasFollower alive", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const runtime = getRuntime();
  try {
    // Sequence 1: smear on -> off -> on before loadCursorEngine settles.
    runtime._set({ smear: true });
    const p1 = runtime._engineStart;
    runtime._set({ smear: false });
    runtime._set({ smear: true });
    const p2 = runtime._engineStart;
    await Promise.all([p1, p2]);
    assert.equal(runtime._mode, "canvas");
    assert.ok(runtime._engine, "engine started after smear on->off->on");
    assert.ok(runtime._canvasFollower, "stale startEngine must not dispose the newer canvas follower");

    // Sequence 2: startEngine -> suspend -> resume in one turn (even when engineModule is cached).
    runtime.stopEngine();
    runtime._mode = "lite";
    runtime._set({ smear: true });
    const pA = runtime._engineStart;
    runtime.suspend();
    runtime.resume();
    const pB = runtime._engineStart;
    await Promise.all([pA, pB]);
    assert.equal(runtime._mode, "canvas");
    assert.ok(runtime._engine, "engine started after suspend/resume");
    assert.ok(runtime._canvasFollower, "canvas follower survives suspend/resume race");

    // Sequence 3: two consecutive canvas _set calls while startEngine is in flight.
    runtime.stopEngine();
    runtime._mode = "lite";
    runtime._set({ smear: true });
    const pX = runtime._engineStart;
    runtime._set({ ghostEnabled: true });
    const pY = runtime._engineStart;
    await Promise.all([pX, pY]);
    assert.ok(runtime._engine, "engine started after back-to-back canvas _set");
    assert.ok(runtime._canvasFollower, "canvas follower stays alive after back-to-back _set");
  } finally {
    await cleanup();
  }
});

test("VERSION matches package.json, so the runtime flag names the running release", async () => {
  const packageMetadata = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(VERSION, packageMetadata.version);
});

test("D13: Escape during IME composition keeps Studio open, and closing with a live number normalises and persists", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api });
  try {
    const runtime = getRuntime();
    runtime.openSettings();
    assert.ok(runtime._overlay?.isConnected, "Studio is open");

    // Escape while composing does not close Studio.
    document.dispatchKeydown({ key: "Escape", isComposing: true, stopPropagation() {} });
    assert.ok(runtime._overlay?.isConnected, "Studio stays open on Escape with isComposing");
    document.dispatchKeydown({ key: "Escape", keyCode: 229, stopPropagation() {} });
    assert.ok(runtime._overlay?.isConnected, "Studio stays open on Escape with keyCode 229");

    // Half-typed out-of-range number via _setLive, then close via Escape.
    runtime._setLive({ caretWidthPx: 999 });
    assert.equal(runtime._settings.caretWidthPx, 12, "in-memory value is clamped immediately");
    document.dispatchKeydown({ key: "Escape", isComposing: false, stopPropagation() {} });
    assert.equal(runtime._overlay, null, "non-composing Escape closes Studio");
    assert.equal(runtime._settings.caretWidthPx, 12, "in-memory value stays clamped");
    assert.equal(api.settings.get(OPTIONS_KEY).caretWidthPx, 12, "stored value matches normalized in-memory value");
  } finally {
    await cleanup();
  }
});

test("D14: importShareCode at 60-style limit refuses without modifying styles, and uniquePresetName avoids Current and prototype keys", async () => {
  const snap = { ...DEFAULTS, cursorStyle: "Beam", colorDark: "#123456" };
  for (const reserved of ["Current", "current", "__proto__", "constructor", "prototype"]) {
    const out = uniquePresetName(reserved, snap, {});
    assert.notEqual(out.toLowerCase(), reserved.toLowerCase(), `uniquePresetName avoids ${reserved}`);
    assert.equal(out, `${reserved} 2`);
  }

  installMinimalDom();
  const presets = {};
  for (let i = 1; i <= 60; i += 1) {
    const id = `M${String(i).padStart(2, "0")}`;
    presets[id] = { ...DEFAULTS, colorDark: `#${String(i).padStart(6, "0")}` };
  }
  const api = fakeExtensionApi();
  await api.settings.set(OPTIONS_KEY, { ...DEFAULTS, presets });
  const cleanup = await extension.onload({ extensionAPI: api });
  try {
    const runtime = getRuntime();
    const toasts = [];
    const origToast = runtime.toast.bind(runtime);
    runtime.toast = (msg) => { toasts.push(msg); origToast(msg); };
    const before = JSON.stringify(runtime._settings);

    for (const incomingName of ["Zebra", "A00"]) {
      const code = presetToCode(incomingName, { ...DEFAULTS, colorDark: "#abcdef" });
      await api.settings.set("cs-import-code", code);
      toasts.length = 0;
      await runtime.importShareCode();
      assert.equal(toasts[0], runtime.styleSaveProblem(incomingName), `${incomingName}: toasts styleSaveProblem`);
      assert.equal(JSON.stringify(runtime._settings), before, `${incomingName}: changes nothing at 60-style limit`);
      assert.equal(Object.keys(runtime._settings.presets).length, 60);
      assert.ok("M60" in runtime._settings.presets, "M60 was not evicted");
    }
  } finally {
    await cleanup();
  }
});

test("D15: diagnoseCaret cleans up observer and keydown on teardown and re-run; Open settings skips toast after unload; _set catches write errors and logs once", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const origMO = globalThis.MutationObserver;
  const origAdd = window.addEventListener;
  const origRemove = window.removeEventListener;
  const origError = console.error;
  const observers = [];
  const winAdded = [];
  const winRemoved = [];
  const errors = [];

  globalThis.MutationObserver = class {
    constructor(cb) {
      this.cb = cb;
      this.disconnected = false;
      observers.push(this);
    }
    observe() {}
    disconnect() { this.disconnected = true; }
  };
  window.addEventListener = (type, fn, cap) => {
    winAdded.push({ type, fn, cap });
    return origAdd?.(type, fn, cap);
  };
  window.removeEventListener = (type, fn, cap) => {
    winRemoved.push({ type, fn, cap });
    return origRemove?.(type, fn, cap);
  };
  console.error = (...args) => errors.push(args);

  try {
    const cleanup = await extension.onload({ extensionAPI: api });
    const runtime = getRuntime();
    const baseObs = observers.length;

    // 1. diagnoseCaret re-run cleans up the first observer and listener.
    runtime.diagnoseCaret(5000);
    assert.equal(observers.length, baseObs + 1);
    const firstKey = winAdded.find((e) => e.type === "keydown");
    assert.ok(firstKey);

    runtime.diagnoseCaret(5000);
    assert.equal(observers[baseObs].disconnected, true, "re-run disconnects prior MutationObserver");
    assert.ok(winRemoved.some((e) => e.fn === firstKey.fn), "re-run removes prior keydown listener");

    // 2. Unloading within 5s disconnects the active observer and removes its keydown listener.
    const secondKey = winAdded.filter((e) => e.type === "keydown")[1];
    await cleanup();
    assert.equal(observers[baseObs + 1].disconnected, true, "teardown disconnects active diagnose MutationObserver");
    assert.ok(winRemoved.some((e) => e.fn === secondKey.fn), "teardown removes active diagnose keydown listener");

    // 3. Open settings command: if unloaded before wait finishes, does not throw or toast.
    const api2 = fakeExtensionApi();
    const cleanup2 = await extension.onload({ extensionAPI: api2 });
    const runtime2 = getRuntime();
    let toasted = false;
    runtime2.toast = () => { toasted = true; };
    const openCmd = api2.commands.get("Roam Caret: Open settings");
    assert.equal(typeof openCmd, "function");
    const openPromise = openCmd();
    await cleanup2();
    await openPromise;
    assert.equal(toasted, false, "Open settings does not toast on an unloaded runtime");

    // 4. _set fire-and-forget settings writes catch rejections and log once.
    const api3 = fakeExtensionApi();
    const cleanup3 = await extension.onload({ extensionAPI: api3 });
    const runtime3 = getRuntime();
    errors.length = 0;
    api3.settings.set = async () => { throw new Error("storage offline"); };
    runtime3._set({ glow: false });
    runtime3._set({ glow: true });
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(errors.length, 1, "_set catches rejected writes and logs once");
    await cleanup3();
  } finally {
    globalThis.MutationObserver = origMO;
    window.addEventListener = origAdd;
    window.removeEventListener = origRemove;
    console.error = origError;
  }
});

test("F6 & F9: live Studio edit + Escape clears activePreset, and enabled=false stops measurer and themeObserver", async () => {
  const api = fakeExtensionApi();
  const origMO = globalThis.MutationObserver;
  const observers = [];
  globalThis.MutationObserver = class {
    constructor(cb) {
      this.cb = cb;
      this.disconnected = false;
      observers.push(this);
    }
    observe() {}
    disconnect() { this.disconnected = true; }
  };
  try {
    const cleanup = await extension.onload({ extensionAPI: api });
    const runtime = getRuntime();

    // F6: select a built-in look, apply a live slider/input edit, then close Studio (Escape).
    runtime._set({ ...BUILTIN_PRESETS.Fast, activePreset: "Fast" });
    assert.equal(runtime._settings.activePreset, "Fast");
    runtime.openSettings();
    runtime._setLive({ caretWidthPx: 9 });
    assert.equal(runtime._settings.activePreset, "", "live edit immediately clears activePreset");
    runtime.closeSettings();
    assert.equal(runtime._settings.activePreset, "", "Escape/close keeps activePreset cleared in memory");
    assert.equal(api.settings.get(OPTIONS_KEY)?.activePreset, "", "Escape/close persists cleared activePreset");

    // F9: enabled=false disposes measurer, removes mirror, and disconnects its themeObserver.
    assert.ok(runtime._measurer, "measurer running while enabled in lite mode");
    const liveWhileOn = observers.filter((o) => !o.disconnected).length;
    assert.ok(liveWhileOn > 0);
    runtime._set({ enabled: false });
    assert.equal(runtime._measurer, null, "enabled=false disposes measurer");
    const liveWhileOff = observers.filter((o) => !o.disconnected).length;
    assert.equal(liveWhileOff, 0, "enabled=false disconnects all observers including themeObserver");
    const mirrorsWhileOff = document.body.children.filter((n) => n.attributes?.["aria-hidden"] === "true");
    assert.equal(mirrorsWhileOff.length, 0, "enabled=false removes mirror from body");

    // Turning enabled back on restores measurer and mirror.
    runtime._set({ enabled: true });
    assert.ok(runtime._measurer, "enabled=true restores measurer");
    const mirrorsRestored = document.body.children.filter((n) => n.attributes?.["aria-hidden"] === "true");
    assert.equal(mirrorsRestored.length, 1, "enabled=true remounts mirror");

    await cleanup();
  } finally {
    globalThis.MutationObserver = origMO;
  }
});

test("R2-F3: runtime ensureMeasurer forwards measure options ({ verified: true }) so production typing avoids duplicate host checks", async () => {
  installMinimalDom();
  const origRaf = globalThis.window.requestAnimationFrame;
  const origCaf = globalThis.window.cancelAnimationFrame;
  const origGcs = globalThis.window.getComputedStyle;
  const origEfp = globalThis.document.elementFromPoint;
  const origActive = globalThis.document.activeElement;
  const rafs = [];
  globalThis.window.requestAnimationFrame = (fn) => { rafs.push(fn); return rafs.length; };
  globalThis.window.cancelAnimationFrame = () => {};
  globalThis.window.getComputedStyle = () => ({
    boxSizing: "border-box",
    width: "300px",
    paddingTop: "4px",
    paddingRight: "6px",
    paddingBottom: "4px",
    paddingLeft: "6px",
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
    position: "static",
    zIndex: "auto",
    overflowX: "visible",
    overflowY: "visible",
    display: "block",
    color: "rgb(225, 232, 237)",
  });
  const flushRaf = () => {
    const batch = rafs.splice(0);
    for (const fn of batch) fn();
  };
  const fireDoc = (type, ev) => {
    for (const l of [...globalThis.document._docListeners]) {
      if (l.type === type) l.fn({ type, ...ev });
    }
  };
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const runtime = getRuntime();
  try {
    let closestCalls = 0;
    const block = globalThis.document.createElement("textarea");
    block.className = "rm-block__input";
    block.value = "hello";
    block.selectionStart = 5;
    block.selectionEnd = 5;
    block.offsetWidth = 300;
    block.offsetHeight = 30;
    block.clientWidth = 300;
    block.scrollLeft = 0;
    block.scrollTop = 0;
    block.getBoundingClientRect = () => ({ left: 100, top: 100, right: 400, bottom: 130, width: 300, height: 30 });
    block.getRootNode = () => globalThis.document;
    block.closest = () => { closestCalls += 1; return null; };
    globalThis.document.body.append(block);
    globalThis.document.activeElement = block;
    globalThis.document.elementFromPoint = () => block;

    // Focus and settle.
    fireDoc("focusin", { target: block });
    for (let i = 0; i < 6; i += 1) flushRaf();

    // Steady-state keystroke through the live CursorSmithRuntime:
    // isCaretHost runs closest(".rg-root") once; measurer.measure must receive { verified: true }
    // and NOT run closest(".rg-root") a second time.
    closestCalls = 0;
    block.value = "helloa";
    block.selectionStart = 6;
    block.selectionEnd = 6;
    fireDoc("input", { target: block, isTrusted: true });
    fireDoc("selectionchange", {});
    flushRaf();
    fireDoc("keyup", { key: "a", target: block, isTrusted: true });

    assert.equal(closestCalls, 1, "verified option reaches measurer through ensureMeasurer (1 closest per key, not 2)");
    assert.ok(runtime._measureCount > 0);
  } finally {
    await cleanup();
    globalThis.window.requestAnimationFrame = origRaf;
    globalThis.window.cancelAnimationFrame = origCaf;
    globalThis.window.getComputedStyle = origGcs;
    globalThis.document.elementFromPoint = origEfp;
    globalThis.document.activeElement = origActive;
  }
});

test("R2-F4: saveStyle, importShareCode, and mirrorToDepot stop after unload and never overwrite a reloaded runtime", async () => {
  installMinimalDom();
  const api = fakeExtensionApi();
  const baseSet = api.settings.set;

  // 1. saveStyle awaiting _setStyleName across unload + reload must not overwrite rt2's options.
  let releaseSaveName = null;
  api.settings.set = async (k, v) => {
    if (k === "cs-style-name" && v === "StaleSave") {
      await new Promise((res) => { releaseSaveName = res; });
    }
    return baseSet(k, v);
  };
  const cleanup1 = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const rt1 = getRuntime();
  const staleSave = rt1.saveStyle("StaleSave");
  await Promise.resolve();
  await cleanup1();
  await extension.onunload();

  api.settings.set = baseSet;
  const cleanup2 = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const rt2 = getRuntime();
  rt2._set({ caretWidthPx: 10, colorDark: "#123456" });
  assert.equal(api.settings.get(OPTIONS_KEY)?.caretWidthPx, 10);

  releaseSaveName();
  const saveRes = await staleSave;
  await Promise.resolve();
  assert.equal(saveRes, null, "disposed saveStyle aborts cleanly");
  assert.equal(api.settings.get(OPTIONS_KEY)?.caretWidthPx, 10, "reloaded runtime options untouched by dead saveStyle");
  assert.equal("StaleSave" in (api.settings.get(OPTIONS_KEY)?.presets || {}), false, "dead saveStyle did not write preset");

  // 2. importShareCode awaiting _setStyleName across unload + reload must not overwrite rt3.
  let releaseImportName = null;
  const code = presetToCode("StaleImport", { ...pickLook(DEFAULTS), cursorStyle: "Beam", colorDark: "#abcdef" });
  await baseSet("cs-import-code", code);
  api.settings.set = async (k, v) => {
    if (k === "cs-style-name" && v === "StaleImport") {
      await new Promise((res) => { releaseImportName = res; });
    }
    return baseSet(k, v);
  };
  const staleImport = rt2.importShareCode();
  await Promise.resolve();
  await cleanup2();
  await extension.onunload();

  api.settings.set = baseSet;
  await baseSet("cs-import-code", "keep-me");
  const cleanup3 = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const rt3 = getRuntime();
  rt3._set({ caretWidthPx: 12 });

  releaseImportName();
  await staleImport;
  await Promise.resolve();
  assert.equal(api.settings.get(OPTIONS_KEY)?.caretWidthPx, 12, "reloaded runtime options untouched by dead importShareCode");
  assert.equal(api.settings.get("cs-import-code"), "keep-me", "dead importShareCode did not clear cs-import-code");

  // 3. mirrorToDepot paused mid-loop across unload + reload must not write subsequent cs-* keys.
  let releaseMirror = null;
  let pausedOnce = false;
  api.settings.set = async (k, v) => {
    if (!pausedOnce && k === "cs-shape" && v === "Underline") {
      pausedOnce = true;
      await new Promise((res) => { releaseMirror = res; });
    }
    return baseSet(k, v);
  };
  rt3._set({ cursorStyle: "Underline", colorDark: "#aaaaaa" });
  await Promise.resolve();
  await cleanup3();
  await extension.onunload();

  api.settings.set = baseSet;
  const cleanup4 = await extension.onload({ extensionAPI: api, extension: { version: VERSION } });
  const rt4 = getRuntime();
  rt4._set({ cursorStyle: "Box", colorDark: "#ffffff" });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(api.settings.get("cs-color-dark"), "#ffffff");

  releaseMirror();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(api.settings.get("cs-color-dark"), "#ffffff", "dead mirrorToDepot did not clobber subsequent Depot keys");

  await cleanup4();
  await extension.onunload();
});
