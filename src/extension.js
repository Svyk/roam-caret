import { createLifecycle } from "./lifecycle.js";
import { openRoamCaretSettings } from "./open-settings.js";
import {
  MIRROR,
  SAVED_STYLES_ID,
  STYLE_NAME_ID,
  buildDepotPanel,
  loadOptions,
  mirrorToDepot,
  persistOptions,
} from "./settings.js";
import { createCaretMeasurer } from "./caret-measure.js";
import {
  DIAG_REASONS,
  STUDIO_OPEN_CLASS,
  createOutcomeRecorder,
  describeField,
  installCanvasCaret,
  installLiteCaret,
  installNativeCaret,
  isChatField,
  isPlainLine,
} from "./caret-lite.js";
import {
  BODY_ACTIVE_CLASS,
  BODY_HIDE_NATIVE_CLASS,
  BUILTIN_PRESETS,
  DEFAULTS,
  MAX_PRESETS,
  canvasBecause,
  codeToPreset,
  needsCanvas,
  normalizePresetSnapshot,
  normalizeSettings,
  pickLook,
  presetToCode,
  randomizeLook,
} from "./cursor-smith.js";
import { renderStudio, STUDIO_CSS } from "./studio.js";
import { createCaretExtensionTools, installCaretExtensionTools } from "./ai-tools.js";
import { isRoamDark } from "./theme.js";

export const VERSION = "0.9.0";
const CANVAS_Z_INDEX = 40; // PROVISIONAL
const VERSION_FLAG = "__ROAM_CURSOR_SMITH_VERSION";
const DIAG_FLAG = "__ROAM_CARET_DIAG";
const DIAG_RING = 20;
const HEX6 = /^#[0-9a-fA-F]{6}$/;
const MAX_PRESET_NAME = 48;

let activeLifecycle = null;
let runtime = null;
let engineModule = null;
let engineLoadPromise = null;

async function loadCursorEngine() {
  if (engineModule) return engineModule;
  if (!engineLoadPromise) {
    engineLoadPromise = import("./cursor-engine.js")
      .then((mod) => {
        engineModule = mod;
        return mod;
      })
      .catch((err) => {
        console.error("[roam-caret] failed to load canvas engine:", err);
        engineLoadPromise = null;
        return null;
      });
  }
  return engineLoadPromise;
}

function isMobileHost(extensionAPI) {
  try {
    if (globalThis.roamAlphaAPI?.platform?.isMobile) return true;
  } catch {
  }
  try {
    if (extensionAPI?.platform?.isMobile) return true;
  } catch {
  }
  return false;
}

function canStartLite() {
  return typeof document !== "undefined"
    && !!document.body
    && typeof document.createElement === "function";
}

function canStartEngine() {
  return canStartLite()
    && typeof requestAnimationFrame === "function";
}

function lookKey(snap) {
  return JSON.stringify(pickLook(snap));
}

function hasOwn(obj, key) {
  return !!obj && Object.prototype.hasOwnProperty.call(obj, key);
}

const FORBIDDEN_STYLE_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const BUILTIN_LOWER = new Set(Object.keys(BUILTIN_PRESETS).map((name) => name.toLowerCase()));

// "Custom" is the Look menu's own entry, "Current" was the old share name,
// prototype keys cannot be stored safely, and built-in names always load the built-in look.
export function isReservedName(name) {
  if (!name || FORBIDDEN_STYLE_KEYS.has(name)) return true;
  const lower = name.toLowerCase();
  return lower === "custom" || lower === "current" || BUILTIN_LOWER.has(lower);
}

export function findSavedStyleKey(presets, name) {
  if (!presets || !name) return null;
  if (hasOwn(presets, name)) return name;
  const lower = name.toLowerCase();
  for (const key of Object.keys(presets)) {
    if (key.toLowerCase() === lower) return key;
  }
  return null;
}

// A share code keeps its name unless that name already means a different
// look here; then it gets the first free "Name 2", "Name 3", ...
export function uniquePresetName(name, snap, presets = {}) {
  const key = lookKey(snap);
  const free = (candidate) => {
    if (isReservedName(candidate)) return false;
    const existing = findSavedStyleKey(presets, candidate);
    return !existing || lookKey(presets[existing]) === key;
  };
  const base = String(name || "").trim().slice(0, MAX_PRESET_NAME) || "Imported preset";
  if (free(base)) return base;
  for (let i = 2; i < 1000; i += 1) {
    const suffix = ` ${i}`;
    const candidate = `${base.slice(0, MAX_PRESET_NAME - suffix.length).trimEnd()}${suffix}`;
    if (free(candidate)) return candidate;
  }
  return base;
}

function copyToClipboard(text) {
  try {
    const clip = globalThis.navigator?.clipboard;
    if (clip && typeof clip.writeText === "function") {
      void clip.writeText(text);
      return;
    }
  } catch {
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.append(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  } catch {
  }
}

class CursorSmithRuntime {
  constructor({ extensionAPI, lifecycle, mobile }) {
    this.extensionAPI = extensionAPI;
    this.lifecycle = lifecycle;
    this.mobile = mobile;
    this._settings = normalizeSettings(loadOptions(extensionAPI) ?? {});
    this._engine = null;
    this._lite = null;
    this._canvasFollower = null;
    this._native = null;
    this._measurer = null;
    this._diag = null;
    this._mode = null;
    this._measureCount = 0;
    this._overlay = null;
    this._panelEl = null;
    this._panelStyle = null;
    this._toastEl = null;
    this._fatalNotice = false;
    this._depotPanelReady = false;
    this._suspended = false;
    this._escapeBound = false;
    this._onEscapeKey = (ev) => this.onEscape(ev);
    this._onStudioFocus = (ev) => this.keepStudioFocus(ev);
    this._studioOpener = null;
    this._liveDirty = false;
    this._writeErrorLogged = false;
    this._stopDiagnose = null;
    this._diagRecorder = createOutcomeRecorder();
    this._lastUndo = null;
    this._committedSettings = null;
    this._persistEpoch = 0;
    this._engineFailed = false;
    this.pendingPresetName = "";
    this.lifecycle.add(() => this.teardown());
  }

  teardown() {
    this._depotPanelReady = false;
    this._stopDiagnose?.();
    this._lastUndo = null;
    this.closeSettings();
    this._unbindStudioKeys();
    this._removePanelStyle();
    this.stopLite();
    this.stopNative();
    this.stopEngine();
    this.stopMeasurer();
    this.clearDiag();
    this.clearBodyClasses();
    try {
      delete globalThis[VERSION_FLAG];
    } catch {
      try {
        globalThis[VERSION_FLAG] = undefined;
      } catch {
      }
    }
  }

  clearBodyClasses() {
    try {
      document.body?.classList?.remove(BODY_ACTIVE_CLASS, BODY_HIDE_NATIVE_CLASS);
    } catch {
    }
  }

  applyBodyClasses() {
    const live = (!!this._engine || !!this._lite || !!this._native)
      && !!this._settings.enabled && !this.mobile;
    try {
      document.body?.classList?.toggle(BODY_ACTIVE_CLASS, live);
      document.body?.classList?.toggle(
        BODY_HIDE_NATIVE_CLASS,
        live && !!this._settings.hideNativeCaret && !this._native,
      );
    } catch {
    }
  }

  ensureDiag() {
    if (this._diag) return this._diag;
    const runtime = this;
    this._diag = {
      measureCount: 0,
      measures: [],
      // Bench kill switch: detaches every listener, observer, frame and the
      // blink, and hides the caret. Nothing is persisted or written.
      suspend: () => runtime.suspend(),
      resume: () => runtime.resume(),
      get suspended() {
        return runtime._suspended;
      },
    };
    try {
      ((typeof document !== "undefined" && document.defaultView) || globalThis)[DIAG_FLAG] = this._diag;
    } catch {
    }
    return this._diag;
  }

  // Milliseconds for one whole caret update: measure plus every style write.
  recordTiming(ms) {
    const diag = this.ensureDiag();
    diag.measures.push(ms);
    if (diag.measures.length > DIAG_RING) diag.measures.shift();
  }

  clearDiag() {
    this._diag = null;
    try {
      const win = (typeof document !== "undefined" && document.defaultView) || globalThis;
      delete win[DIAG_FLAG];
    } catch {
    }
  }

  ensureMeasurer() {
    if (this._measurer || typeof document === "undefined") return;
    try {
      this._measurer = createCaretMeasurer({
        doc: document,
        win: document.defaultView || globalThis,
        lifecycle: this.lifecycle,
      });
      const inner = this._measurer.measure.bind(this._measurer);
      const diag = this.ensureDiag();
      this._measurer.measure = (el, opts) => {
        this._measureCount += 1;
        diag.measureCount += 1;
        return inner(el, opts);
      };
    } catch (err) {
      console.error("[roam-caret] measurer failed to start:", err);
      this._measurer = null;
    }
  }

  stopMeasurer() {
    try {
      this._measurer?.dispose();
    } catch {
    }
    this._measurer = null;
  }

  startCanvasFollower() {
    if (
      this.lifecycle.disposed || this._suspended || this.mobile
      || !this._settings.enabled || this._canvasFollower || !canStartLite()
    ) return;
    this.ensureMeasurer();
    if (!this._measurer) return;
    try {
      this._canvasFollower = installCanvasCaret({
        doc: document,
        win: document.defaultView || globalThis,
        measurer: this._measurer,
        getSettings: () => this._settings,
        recordTiming: (ms) => this.recordTiming(ms),
        getEngine: () => this._engine,
        recorder: this._diagRecorder,
      });
      this._canvasFollower.refresh();
    } catch (err) {
      console.error("[roam-caret] canvas follower failed to start:", err);
      this.stopCanvasFollower();
    }
  }

  stopCanvasFollower() {
    if (!this._canvasFollower) return;
    try {
      this._canvasFollower.dispose();
    } catch {
    }
    this._canvasFollower = null;
  }

  startLite() {
    if (this.lifecycle.disposed || this._suspended || this.mobile || !this._settings.enabled || this._lite || !canStartLite()) return;
    this.ensureMeasurer();
    if (!this._measurer) return;
    try {
      this._lite = installLiteCaret({
        doc: document,
        win: document.defaultView || globalThis,
        measurer: this._measurer,
        lifecycle: this.lifecycle,
        getSettings: () => this._settings,
        recordTiming: (ms) => this.recordTiming(ms),
        recorder: this._diagRecorder,
      });
      this._lite.refresh();
      this.applyBodyClasses();
    } catch (err) {
      console.error("[roam-caret] lite caret failed to start:", err);
      this.stopLite();
    }
  }

  stopLite() {
    if (!this._lite) {
      this.applyBodyClasses();
      return;
    }
    try {
      this._lite.dispose();
    } catch {
    }
    this._lite = null;
    this.applyBodyClasses();
  }

  startNative() {
    if (this.lifecycle.disposed || this._suspended || this.mobile || !this._settings.enabled || this._native || !canStartLite()) return;
    try {
      this._native = installNativeCaret({
        doc: document,
        win: document.defaultView || globalThis,
        getSettings: () => this._settings,
        recorder: this._diagRecorder,
      });
    } catch (err) {
      console.error("[roam-caret] native caret failed to start:", err);
      this._native = null;
    }
    this.applyBodyClasses();
  }

  stopNative() {
    if (this._native) {
      try {
        this._native.dispose();
      } catch {
      }
      this._native = null;
    }
    this.applyBodyClasses();
  }

  async startEngine() {
    if (
      this.lifecycle.disposed || this._suspended || this.mobile
      || !this._settings.enabled || this._engine || !canStartEngine()
    ) return !!this._engine;
    if (!needsCanvas(this._settings)) return false;
    const ticket = (this._engineTicket = (this._engineTicket || 0) + 1);
    this.ensureMeasurer();
    this.startCanvasFollower();
    try {
      const mod = await loadCursorEngine();
      if (ticket !== this._engineTicket) return false;
      if (
        this.lifecycle.disposed || this._suspended
        || !needsCanvas(this._settings) || this._engine
      ) {
        if (!this._engine) this.stopCanvasFollower();
        return false;
      }
      if (!mod?.CursorEngine) {
        this.stopCanvasFollower();
        return false;
      }
      this._engine = new mod.CursorEngine({
        settings: this._settings,
        doc: document,
        zIndex: CANVAS_Z_INDEX,
        measurer: this._measurer,
        onFatal: (err) => this.engineFailed(err),
      });
      this._engine.start();
      if (!this._canvasFollower) this.startCanvasFollower();
      else this._canvasFollower.refresh();
      this.applyBodyClasses();
      return true;
    } catch (err) {
      if (ticket !== this._engineTicket) return false;
      console.error("[roam-caret] engine failed to start:", err);
      this.stopEngine();
      return false;
    }
  }

  stopEngine() {
    this._engineTicket = (this._engineTicket || 0) + 1;
    this.stopCanvasFollower();
    if (this._engine) {
      try {
        this._engine.stop();
      } catch {
      }
      this._engine = null;
    }
    this.applyBodyClasses();
  }

  engineFailed(err) {
    console.error("[roam-caret] engine stopped after repeated frame errors:", err);
    this.stopEngine();
    this.stopMeasurer();
    this._mode = "off";
    this._engineFailed = true;
    this.clearBodyClasses();
    if (this._fatalNotice) return;
    this._fatalNotice = true;
    const palette = this.extensionAPI?.ui?.commandPalette;
    if (palette) {
      void this.lifecycle.command(palette, {
        label: "Roam Caret: engine stopped (see console)",
        callback: () => this.openSettings(),
      }).catch((error) => console.error(error));
    }
  }

  suspend() {
    if (this._suspended) return false;
    this._suspended = true;
    this.stopLite();
    this.stopNative();
    this.stopEngine();
    this.stopMeasurer();
    this._unbindStudioKeys();
    this.applyBodyClasses();
    return true;
  }

  resume() {
    if (!this._suspended) return false;
    this._suspended = false;
    if (this._overlay?.isConnected) this._bindStudioKeys();
    this.applySettings();
    return true;
  }

  applySettings() {
    if (this._suspended) return;
    this._engineFailed = false;
    if (this.mobile || !this._settings.enabled) {
      this.stopLite();
      this.stopNative();
      this.stopEngine();
      this.stopMeasurer();
      this._mode = "off";
      return;
    }
    let nextMode = "lite";
    if (needsCanvas(this._settings)) nextMode = "canvas";
    else if (isPlainLine(this._settings)) nextMode = "native";
    const wasCanvas = this._mode === "canvas";
    if (this._mode && this._mode !== "off" && wasCanvas !== (nextMode === "canvas")) {
      this.toast(nextMode === "canvas" ? "Canvas mode: effects on" : "Lite mode");
    }
    this._mode = nextMode;
    if (nextMode === "canvas") {
      this.stopLite();
      this.stopNative();
      if (!this._engine) {
        const start = this.startEngine();
        const ticket = this._engineTicket;
        this._engineStart = start.then((ok) => {
          if (this.lifecycle.disposed) return ok;
          if (
            !ok && needsCanvas(this._settings) && !this._engine
            && ticket === this._engineTicket && !this._suspended
          ) {
            this._mode = "lite";
            this.startLite();
          }
          this.applyBodyClasses();
          return ok;
        });
      } else {
        this._engine.setSettings(this._settings);
        this._canvasFollower?.refresh();
      }
    } else if (nextMode === "native") {
      this.stopEngine();
      this.stopLite();
      this.stopMeasurer();
      if (!this._native) this.startNative();
      else this._native.refresh();
    } else {
      this.stopEngine();
      this.stopNative();
      if (!this._lite) this.startLite();
      else this._lite.refresh();
    }
    this.applyBodyClasses();
  }

  _depotIdsForPatch(patch) {
    const ids = [];
    for (const [depotId, blobKey] of Object.entries(MIRROR)) {
      if (Object.prototype.hasOwnProperty.call(patch, blobKey)) ids.push(depotId);
    }
    return ids;
  }

  depotPanelConfig() {
    return buildDepotPanel({
      settings: this._settings,
      builtinNames: Object.keys(BUILTIN_PRESETS),
      userNames: Object.keys(this._settings.presets || {}),
      styleName: this.styleName(),
      React: globalThis.window?.React || globalThis.React,
      handlers: {
        onChange: (id, raw) => this.setFromDepot(id, raw),
        // Roam's button passes its click event; the Save row passes the name.
        onSaveStyle: (name) => this.saveStyle(typeof name === "string" ? name : undefined),
        onCopyCode: () => this.copyShareCode(),
        onImport: () => this.importShareCode(),
        onStudio: () => this.openSettings(),
      },
    });
  }

  async rebuildPanel() {
    if (this.lifecycle.disposed || !this._depotPanelReady) return;
    await mirrorToDepot(this.extensionAPI, this._settings, undefined, () => this.lifecycle.disposed);
    if (this.lifecycle.disposed || !this._depotPanelReady) return;
    await this.lifecycle.settingsPanel(this.extensionAPI, this.depotPanelConfig());
  }

  async setFromDepot(id, raw) {
    if (this.lifecycle.disposed) return;
    if (id === "cs-import-code") {
      await this.extensionAPI.settings.set("cs-import-code", raw);
      return;
    }
    // Typing a name stores it and nothing else: a rebuild would drop focus.
    if (id === STYLE_NAME_ID) {
      await this.extensionAPI.settings.set(STYLE_NAME_ID, String(raw ?? ""));
      return;
    }
    // Picking a style loads it; the menu then shows it. The prompt changes
    // nothing, and the menu goes back to the current style.
    if (id === SAVED_STYLES_ID) {
      const name = String(raw ?? "");
      const snap = hasOwn(this._settings.presets, name) ? this._settings.presets[name] : null;
      if (snap) this._set({ ...pickLook(snap), activePreset: name });
      else await mirrorToDepot(this.extensionAPI, this._settings, [SAVED_STYLES_ID], () => this.lifecycle.disposed);
      return;
    }
    if (!(id in MIRROR)) return;

    const blobKey = MIRROR[id];

    if (id === "cs-preset") {
      if (raw === "Custom") {
        this._set({ activePreset: "" });
      } else {
        const snap = BUILTIN_PRESETS[raw] ?? this._settings.presets?.[raw];
        if (snap) this._set({ ...pickLook(snap), activePreset: raw });
      }
      return;
    }

    if (id === "cs-color-light" || id === "cs-color-dark") {
      raw = String(raw ?? "").trim();
      if (!HEX6.test(raw)) return;
    }

    const patch = id === "cs-width" ? { [blobKey]: Number(raw) } : { [blobKey]: raw };
    this._set(patch);
    await mirrorToDepot(this.extensionAPI, this._settings, [id], () => this.lifecycle.disposed);
  }

  styleName() {
    return String(this.extensionAPI.settings.get(STYLE_NAME_ID) ?? "").trim().slice(0, MAX_PRESET_NAME);
  }

  _setStyleName(name) {
    if (this.extensionAPI.settings.get(STYLE_NAME_ID) === name) return null;
    return this.extensionAPI.settings.set(STYLE_NAME_ID, name);
  }

  // A named look shares its name; a Custom look shares Style name, else its shape.
  shareName() {
    if (this._settings.activePreset) return this._settings.activePreset;
    const typed = this.styleName();
    if (typed && typed !== "Custom" && typed !== "Current") return typed;
    return this._settings.cursorStyle || "Box";
  }

  theme() {
    return isRoamDark(typeof document !== "undefined" ? document : null) ? "dark" : "light";
  }

  lookState() {
    return {
      settings: this._settings,
      mode: this._mode,
      mobile: this.mobile,
      theme: this.theme(),
      suspended: this._suspended,
    };
  }

  getUndoSnapshot() {
    return this._lastUndo;
  }

  setUndoSnapshot(snapshot) {
    this._lastUndo = snapshot || null;
  }

  async deleteSavedStyle(name) {
    const prevSettings = this._settings;
    const prevPresets = prevSettings.presets || {};
    const hadPrev = hasOwn(prevPresets, name);
    const prevSnap = hadPrev ? prevPresets[name] : undefined;
    const nextPresets = { ...prevPresets };
    delete nextPresets[name];
    const nextPatch = { presets: nextPresets };
    const wasActive = prevSettings.activePreset === name;
    const prevActive = prevSettings.activePreset;
    if (wasActive) nextPatch.activePreset = "";
    const nextSettings = this._buildNextSettings(nextPatch);

    this._settings = nextSettings;
    this._committedSettings = nextSettings;
    this._liveDirty = false;
    const epoch = (this._persistEpoch = (this._persistEpoch || 0) + 1);
    this.renderPanel();

    try {
      await persistOptions(this.extensionAPI, nextSettings);
    } catch (err) {
      if (!this.lifecycle.disposed) {
        const rollback = (base) => {
          const restored = { ...base };
          const curPresets = { ...(base.presets || {}) };
          if (hadPrev && !hasOwn(curPresets, name)) curPresets[name] = prevSnap;
          restored.presets = curPresets;
          if (wasActive && base.activePreset === "") restored.activePreset = prevActive;
          const normalized = normalizeSettings(restored);
          if (normalized.activePreset && !this._matchesActivePreset(normalized)) {
            normalized.activePreset = "";
          }
          return normalized;
        };
        this._settings = rollback(this._settings);
        if (this._committedSettings) this._committedSettings = rollback(this._committedSettings);
        if (this._persistEpoch !== epoch && this._committedSettings) {
          this._guardWrite(persistOptions(this.extensionAPI, this._committedSettings));
        }
        const rollbackDepotIds = wasActive ? ["cs-preset", SAVED_STYLES_ID] : [SAVED_STYLES_ID];
        this._guardWrite(mirrorToDepot(this.extensionAPI, this._settings, rollbackDepotIds, () => this.lifecycle.disposed));
        this.renderPanel();
      }
      throw err;
    }

    if (this.lifecycle.disposed) return name;
    if (this._persistEpoch !== epoch && this._committedSettings) {
      this._guardWrite(persistOptions(this.extensionAPI, this._committedSettings));
    }
    const depotIds = wasActive ? ["cs-preset", SAVED_STYLES_ID] : [SAVED_STYLES_ID];
    this._guardWrite(mirrorToDepot(this.extensionAPI, this._settings, depotIds, () => this.lifecycle.disposed));
    if (this._depotPanelReady) this._guardWrite(this.rebuildPanel());
    return name;
  }

  diagnoseState() {
    const doc = typeof document !== "undefined" ? document : null;
    const activeEl = doc?.activeElement || null;
    const enabled = this._settings.enabled !== false;
    const engine = this._engine
      ? "canvas"
      : this._lite
        ? "lite"
        : this._native
          ? "browser"
          : (this._canvasFollower && this._mode === "canvas" ? "canvas" : "browser");

    const ctrl = this._canvasFollower || this._lite || this._native;
    const snap = ctrl?.diagnose?.() || this._diagRecorder.snapshot(activeEl, doc);

    let now = snap.now;
    let nowInChat = !!snap.nowInChat;
    if (this._suspended || this.mobile || !enabled || this._engineFailed) {
      const field = describeField(activeEl, doc);
      const reason = this._suspended
        ? DIAG_REASONS.SUSPENDED
        : this.mobile
          ? DIAG_REASONS.MOBILE
          : !enabled
            ? DIAG_REASONS.OFF
            : DIAG_REASONS.ENGINE_FAILED;
      now = { field, caret: field ? "browser" : "none", reason };
      nowInChat = field ? isChatField(activeEl) : false;
    }

    const rawMeasures = Array.isArray(this._diag?.measures)
      ? this._diag.measures.filter((v) => typeof v === "number" && Number.isFinite(v))
      : [];
    let msPerUpdate = null;
    if (rawMeasures.length > 0) {
      const sorted = [...rawMeasures].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      const medianVal = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
      const p90Val = sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.9) - 1)];
      msPerUpdate = {
        median: Number(medianVal.toFixed(2)),
        p90: Number(p90Val.toFixed(2)),
        samples: sorted.length,
      };
    }

    return {
      version: VERSION,
      enabled,
      mobile: this.mobile,
      suspended: this._suspended,
      engine,
      theme: this.theme(),
      now,
      nowInChat,
      recent: snap.recent,
      cost: {
        canvasBecause: canvasBecause(this._settings),
        msPerUpdate,
      },
    };
  }

  applyLookPatch(patch) {
    this._set(patch);
    this.renderPanel();
  }

  // Why a style cannot be saved under this name, or null when it can.
  styleSaveProblem(name) {
    if (FORBIDDEN_STYLE_KEYS.has(name)) {
      return `"${name}" cannot be used as a style name. Pick another style name.`;
    }
    if (isReservedName(name)) return `"${name}" is already a Roam Caret look. Pick another style name.`;
    const presets = this._settings.presets || {};
    if (!findSavedStyleKey(presets, name) && Object.keys(presets).length >= MAX_PRESETS) {
      return `Roam Caret keeps ${MAX_PRESETS} saved styles. Save over an existing name.`;
    }
    return null;
  }

  runToolSerialized(fn) {
    const prev = this._toolQueue || Promise.resolve();
    const next = prev.then(fn, fn);
    this._toolQueue = next.catch(() => {});
    return next;
  }

  _buildNextSettings(patch) {
    const next = normalizeSettings({ ...this._settings, ...patch });
    if (
      next.activePreset
      && !hasOwn(patch, "activePreset")
      && !this._matchesActivePreset(next)
    ) {
      next.activePreset = "";
    }
    return next;
  }

  // Lands look change + optional saved style immediately in one state update,
  // then persists. Concurrent edits survive; on write failure only untouched
  // keys from this call are restored; after unload nothing runs.
  async commitLookPatch(patch, { saveAs = null } = {}) {
    const prevSettings = this._settings;
    const prevPresets = prevSettings.presets || {};
    const nextPatch = { ...patch };
    let presetChange = null;
    if (saveAs !== null) {
      const candidate = this._buildNextSettings(nextPatch);
      const nextPresets = { ...prevPresets };
      const removed = [];
      const existing = findSavedStyleKey(prevPresets, saveAs);
      if (existing && existing !== saveAs) {
        removed.push({ name: existing, prev: prevPresets[existing] });
        delete nextPresets[existing];
      }
      const snap = pickLook(candidate);
      nextPresets[saveAs] = snap;
      nextPatch.presets = nextPresets;
      nextPatch.activePreset = saveAs;
      presetChange = {
        savedName: saveAs,
        hadPrev: hasOwn(prevPresets, saveAs),
        prevSnap: prevPresets[saveAs],
        nextSnap: snap,
        removed,
      };
    }
    const nextSettings = this._buildNextSettings(nextPatch);
    const depotIds = this._depotIdsForPatch(nextPatch);
    if (prevSettings.activePreset && !nextSettings.activePreset) {
      for (const id of ["cs-preset", SAVED_STYLES_ID]) if (!depotIds.includes(id)) depotIds.push(id);
    }

    const changedScalars = [];
    for (const key of Object.keys(nextSettings)) {
      if (key === "presets") continue;
      if (prevSettings[key] !== nextSettings[key]) {
        changedScalars.push({ key, prev: prevSettings[key], next: nextSettings[key] });
      }
    }
    if (presetChange) presetChange.nextSnap = nextSettings.presets?.[saveAs];

    this._settings = nextSettings;
    this._committedSettings = nextSettings;
    this._liveDirty = false;
    const epoch = (this._persistEpoch = (this._persistEpoch || 0) + 1);
    this.applySettings();
    this.renderPanel();

    try {
      await persistOptions(this.extensionAPI, nextSettings);
    } catch (err) {
      if (!this.lifecycle.disposed) {
        const rollback = (base) => {
          const restored = { ...base };
          for (const { key, prev, next } of changedScalars) {
            if (base[key] === next) restored[key] = prev;
          }
          if (presetChange) {
            const curPresets = { ...(base.presets || {}) };
            const { savedName, hadPrev, prevSnap, nextSnap, removed } = presetChange;
            if (hasOwn(curPresets, savedName) && nextSnap && lookKey(curPresets[savedName]) === lookKey(nextSnap)) {
              if (hadPrev) curPresets[savedName] = prevSnap;
              else delete curPresets[savedName];
            }
            for (const { name, prev: oldSnap } of removed) {
              if (!hasOwn(curPresets, name)) curPresets[name] = oldSnap;
            }
            restored.presets = curPresets;
          }
          const normalized = normalizeSettings(restored);
          if (normalized.activePreset && !this._matchesActivePreset(normalized)) {
            normalized.activePreset = "";
          }
          return normalized;
        };
        this._settings = rollback(this._settings);
        if (this._committedSettings) this._committedSettings = rollback(this._committedSettings);
        if (this._persistEpoch !== epoch && this._committedSettings) {
          this._guardWrite(persistOptions(this.extensionAPI, this._committedSettings));
        }
        if (depotIds.length) {
          this._guardWrite(mirrorToDepot(this.extensionAPI, this._settings, depotIds, () => this.lifecycle.disposed));
        }
        this.applySettings();
        this.renderPanel();
      }
      throw err;
    }

    if (this.lifecycle.disposed) return saveAs;
    if (this._persistEpoch !== epoch && this._committedSettings) {
      this._guardWrite(persistOptions(this.extensionAPI, this._committedSettings));
    }
    if (
      nextSettings.activePreset
      && this._settings.activePreset === nextSettings.activePreset
      && (hasOwn(nextPatch, "activePreset") || saveAs !== null)
    ) {
      await this._guardWrite(this._setStyleName(nextSettings.activePreset));
      if (this.lifecycle.disposed) return saveAs;
    }
    if (depotIds.length) {
      this._guardWrite(mirrorToDepot(this.extensionAPI, this._settings, depotIds, () => this.lifecycle.disposed));
    }
    if (this._depotPanelReady) this._guardWrite(this.rebuildPanel());
    if (saveAs !== null) this.toast(`Saved "${saveAs}".`);
    return saveAs;
  }

  // Saves the current look under the typed name (empty: the shape). An
  // existing saved style of that name is overwritten; built-in names are
  // refused. The Save row passes the name it shows; the button reads Style name.
  async saveStyle(typedName) {
    if (this.lifecycle.disposed) return null;
    const typed = typedName == null
      ? this.styleName()
      : String(typedName).trim().slice(0, MAX_PRESET_NAME);
    const name = typed || this._settings.cursorStyle || "Box";
    const problem = this.styleSaveProblem(name);
    if (problem) {
      this.toast(problem);
      return null;
    }
    await this._setStyleName(name);
    if (this.lifecycle.disposed) return null;
    const current = this._settings.presets || {};
    const existing = findSavedStyleKey(current, name);
    const nextPresets = { ...current };
    if (existing && existing !== name) delete nextPresets[existing];
    nextPresets[name] = pickLook(this._settings);
    this._set({ activePreset: name, presets: nextPresets });
    this.toast(`Saved "${name}".`);
    return name;
  }

  copyShareCode() {
    const code = presetToCode(this.shareName(), pickLook(this._settings));
    copyToClipboard(code);
    this.toast("Share code copied.");
    return code;
  }

  async importShareCode() {
    if (this.lifecycle.disposed) return;
    const code = this.extensionAPI.settings.get("cs-import-code");
    const decoded = codeToPreset(code);
    if (!decoded) {
      this.toast("Could not import that code");
      return;
    }
    const { snap } = decoded;
    const builtin = BUILTIN_PRESETS[decoded.name];
    if (builtin && lookKey(builtin) === lookKey(snap)) {
      await this._setStyleName(decoded.name);
      if (this.lifecycle.disposed) return;
      this._set({ ...snap, activePreset: decoded.name });
    } else {
      const currentPresets = this._settings.presets || {};
      const name = uniquePresetName(decoded.name, snap, currentPresets);
      const problem = this.styleSaveProblem(name);
      if (problem) {
        this.toast(problem);
        return;
      }
      const existing = findSavedStyleKey(currentPresets, name);
      const presets = { ...currentPresets };
      if (existing && existing !== name) delete presets[existing];
      presets[name] = snap;
      await this._setStyleName(name);
      if (this.lifecycle.disposed) return;
      this._set({ ...snap, activePreset: name, presets });
    }
    if (this.lifecycle.disposed) return;
    await this.extensionAPI.settings.set("cs-import-code", "");
    if (this.lifecycle.disposed) return;
    this.toast(`Imported "${this._settings.activePreset}".`);
  }

  _matchesActivePreset(settings) {
    const name = settings.activePreset;
    const snap = BUILTIN_PRESETS[name] ?? settings.presets?.[name];
    return !!snap && lookKey(snap) === lookKey(settings);
  }

  _guardWrite(promise) {
    if (!promise || typeof promise.catch !== "function") return null;
    return promise.catch((err) => {
      if (this._writeErrorLogged) return;
      this._writeErrorLogged = true;
      console.error("[roam-caret] failed to save settings:", err);
    });
  }

  _set(patch) {
    if (this.lifecycle.disposed) return;
    this._liveDirty = false;
    this._settings = normalizeSettings({ ...this._settings, ...patch });
    const depotIds = this._depotIdsForPatch(patch);
    // Editing the look by hand turns a named preset into Custom.
    if (
      this._settings.activePreset
      && !hasOwn(patch, "activePreset")
      && !this._matchesActivePreset(this._settings)
    ) {
      this._settings.activePreset = "";
      for (const id of ["cs-preset", SAVED_STYLES_ID]) if (!depotIds.includes(id)) depotIds.push(id);
    }
    this._committedSettings = this._settings;
    this._persistEpoch = (this._persistEpoch || 0) + 1;
    // Picking a named look puts its name in Style name, so Save updates it.
    if (hasOwn(patch, "activePreset") && this._settings.activePreset) {
      this._guardWrite(this._setStyleName(this._settings.activePreset));
    }
    this._guardWrite(persistOptions(this.extensionAPI, this._settings));
    this.applySettings();
    if (depotIds.length) {
      this._guardWrite(mirrorToDepot(this.extensionAPI, this._settings, depotIds, () => this.lifecycle.disposed));
    }
    if (this._depotPanelReady) this._guardWrite(this.rebuildPanel());
  }

  _setLive(patch) {
    this._settings = this._buildNextSettings(patch);
    this._liveDirty = true;
    this.applySettings();
  }

  toast(message) {
    console.info("[roam-caret]", message);
    if (this._toastEl) this._toastEl.textContent = message;
  }

  _injectPanelStyle() {
    if (this._panelStyle?.isConnected) return;
    if (typeof document === "undefined" || !document.createElement) return;
    if (!this._panelStyle) {
      const style = document.createElement("style");
      style.setAttribute("data-cursor-smith", "studio");
      style.textContent = STUDIO_CSS;
      this._panelStyle = style;
    }
    try {
      (document.head || document.body).append(this._panelStyle);
    } catch {
    }
  }

  _removePanelStyle() {
    try {
      if (this._panelStyle?.isConnected) this._panelStyle.remove();
    } catch {
    }
    this._panelStyle = null;
  }

  openSettings() {
    if (this._overlay?.isConnected) return;
    if (typeof document === "undefined" || !document.body || !document.createElement) return;
    this._injectPanelStyle();
    const overlay = document.createElement("div");
    overlay.className = "cs-studio-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-label", "Roam Caret studio");
    overlay.addEventListener("click", (ev) => {
      if (ev.target === overlay) this.closeSettings();
    });
    const panelRoot = document.createElement("div");
    panelRoot.className = "cs-studio";
    const toastEl = document.createElement("div");
    toastEl.className = "cs-toast";
    overlay.append(panelRoot, toastEl);
    this._studioOpener = document.activeElement;
    document.body.append(overlay);
    document.body.classList.add(STUDIO_OPEN_CLASS);
    this._overlay = overlay;
    this._panelEl = panelRoot;
    this._toastEl = toastEl;
    if (!this._suspended) this._bindStudioKeys();
    this.renderPanel();
    // A block still focused under the Studio stops drawing now.
    this._lite?.refresh();
    this._canvasFollower?.refresh();
  }

  // Escape and the focus guard are bound only while the Studio is open: no
  // keydown listener on the typing path.
  _bindStudioKeys() {
    if (this._escapeBound || typeof document === "undefined") return;
    document.addEventListener("keydown", this._onEscapeKey, true);
    (document.defaultView || globalThis).addEventListener?.("focus", this._onStudioFocus, true);
    this._escapeBound = true;
  }

  _unbindStudioKeys() {
    if (!this._escapeBound) return;
    this._escapeBound = false;
    try {
      document.removeEventListener("keydown", this._onEscapeKey, true);
      (document.defaultView || globalThis).removeEventListener?.("focus", this._onStudioFocus, true);
    } catch {
    }
  }

  // Roam's Settings dialog is a Blueprint overlay with enforceFocus. Its
  // document-capture focus listener pulls focus back into the dialog one
  // frame after anything outside it is focused, so the Studio opened from
  // Roam Depot could never keep focus and took no typing. Window capture runs
  // first: a focus event inside the Studio stops there.
  keepStudioFocus(ev) {
    const target = ev?.target;
    if (target?.nodeType === 1 && this._overlay?.contains?.(target)) ev.stopPropagation();
  }

  closeSettings() {
    const wasOpen = !!this._overlay;
    if (this._liveDirty) {
      this._liveDirty = false;
      this._set(this._settings);
    }
    const opener = this._studioOpener;
    this._studioOpener = null;
    try { document.body?.classList?.remove(STUDIO_OPEN_CLASS); } catch { /* already gone */ }
    this._unbindStudioKeys();
    try {
      this._overlay?.remove();
    } catch {
    }
    this._overlay = null;
    this._panelEl = null;
    this._toastEl = null;
    this._removePanelStyle();
    if (!wasOpen) return;
    // Focus goes back to what opened the Studio (Roam Depot's Open button),
    // so the Settings dialog keeps focus and Escape.
    try {
      if (opener?.isConnected && opener !== document.body) opener.focus?.({ preventScroll: true });
    } catch {
    }
    this._lite?.refresh();
    this._canvasFollower?.refresh();
  }

  onEscape(ev) {
    if (ev.key === "Escape" && !ev.isComposing && ev.keyCode !== 229 && this._overlay?.isConnected) {
      ev.stopPropagation();
      this.closeSettings();
    }
  }

  renderPanel() {
    if (!this._panelEl) return;
    const plugin = this;
    try {
      renderStudio(this._panelEl, {
        version: VERSION,
        conf: {
          repository: "https://github.com/Svyk/roam-caret",
        },
        settings: this._settings,
        disabled: !this._settings.enabled,
        set: (patch) => this._set(patch),
        setLive: (patch) => this._setLive(patch),
        rerender: () => this.renderPanel(),
        randomize: () => this.randomize(),
        resetLook: () => this.resetLook(),
        toggleDisabled: (nextOn) => {
          this._set({ enabled: !!nextOn });
          this.renderPanel();
        },
        toast: (msg) => this.toast(msg),
        copyToClipboard,
        get pendingPresetName() {
          return plugin.pendingPresetName;
        },
        set pendingPresetName(v) {
          plugin.pendingPresetName = v;
        },
      });
    } catch (err) {
      console.error("[roam-caret] settings panel failed:", err);
    }
  }

  randomize() {
    this._set({ ...randomizeLook(), activePreset: "" });
    this.renderPanel();
    this.toast("Rolled a new look.");
  }

  resetLook() {
    this._set({ ...normalizePresetSnapshot(DEFAULTS), activePreset: "" });
    this.renderPanel();
    this.toast("Reset to defaults.");
  }

  toggleEnabled() {
    const next = !this._settings.enabled;
    this._set({ enabled: next });
    this.renderPanel();
    this.toast(next ? "Roam Caret on." : "Roam Caret off.");
  }

  cyclePreset() {
    const presets = this._settings.presets || {};
    const names = Object.keys(presets);
    if (!names.length) {
      this.toast("No presets saved yet.");
      return;
    }
    const idx = names.indexOf(this._settings.activePreset);
    const next = names[(idx + 1) % names.length];
    this._set({ ...pickLook(presets[next]), activePreset: next });
    this.renderPanel();
    this.toast(`Preset: ${next}`);
  }

  diagnoseCaret(ms = 5000) {
    this._stopDiagnose?.();
    this._measureCount = 0;
    const describe = (el2) => {
      if (!el2 || typeof el2.getBoundingClientRect !== "function") return null;
      const r = el2.getBoundingClientRect();
      let cs = {};
      try {
        cs = getComputedStyle(el2);
      } catch {
      }
      return {
        tag: el2.tagName,
        cls: el2.className,
        id: el2.id,
        rect: {
          x: Math.round(r.left),
          y: Math.round(r.top),
          w: Math.round(r.width),
          h: Math.round(r.height),
        },
        css: {
          display: cs.display,
          visibility: cs.visibility,
          opacity: cs.opacity,
        },
      };
    };
    const log = [];
    const sample = (reason) => {
      const active = document.activeElement;
      const textarea = active && (active.tagName === "TEXTAREA" || active.tagName === "INPUT")
        ? active
        : null;
      log.push({
        reason,
        t: Math.round(performance.now()),
        measureCount: this._measureCount,
        active: active ? describe(active) : null,
        textarea: textarea ? {
          id: textarea.id,
          cls: textarea.className,
          selectionStart: textarea.selectionStart,
          selectionEnd: textarea.selectionEnd,
        } : null,
        mode: this._mode,
        parked: this._engine ? !!this._engine._parked : null,
        latest: this._measurer?.latest?.() || null,
        engine: this._engine ? {
          gear: this._engine._canvasGear,
          source: this._engine._caretSource,
          hasCaret: !!this._engine.lastActive,
        } : null,
      });
    };
    sample("start");
    const mo = typeof MutationObserver === "function"
      ? new MutationObserver(() => {
        if (log.length < 60) sample("mutation");
      })
      : null;
    try {
      mo?.observe(document.body, {
        subtree: true,
        attributes: true,
        attributeFilter: ["class", "style"],
        childList: true,
      });
    } catch {
    }
    const onKey = () => {
      if (log.length < 60) sample("keydown");
    };
    window.addEventListener("keydown", onKey, true);
    let stopped = false;
    let timerId = 0;
    const stopDiag = () => {
      if (stopped) return;
      stopped = true;
      if (this._stopDiagnose === stopDiag) this._stopDiagnose = null;
      if (timerId) {
        try {
          globalThis.clearTimeout(timerId);
        } catch {
        }
        timerId = 0;
      }
      try {
        mo?.disconnect();
      } catch {
      }
      try {
        window.removeEventListener("keydown", onKey, true);
      } catch {
      }
    };
    this._stopDiagnose = stopDiag;
    this.toast(`Diagnosing for ${ms / 1000}s — click into a block and type.`);
    timerId = this.lifecycle.timeout(() => {
      timerId = 0;
      stopDiag();
      if (this.lifecycle.disposed) return;
      sample("end");
      const text = JSON.stringify(log, null, 2);
      console.log("[roam-caret] caret diagnostic\n" + text);
      copyToClipboard(text);
      this.toast(`Caret diagnostic: ${log.length} samples, copied to clipboard.`);
    }, ms);
  }
}

export async function onload({ extensionAPI, extension }) {
  if (!extensionAPI) throw new TypeError("Roam did not provide extensionAPI");
  if (activeLifecycle) await activeLifecycle.dispose();

  const lifecycle = createLifecycle();
  activeLifecycle = lifecycle;
  const mobile = isMobileHost(extensionAPI);
  try {
    globalThis[VERSION_FLAG] = VERSION;
    runtime = new CursorSmithRuntime({ extensionAPI, lifecycle, mobile });
    runtime.ensureDiag();
    await mirrorToDepot(extensionAPI, runtime._settings, undefined, () => lifecycle.disposed);
    if (lifecycle.disposed) return async () => {};
    await lifecycle.settingsPanel(extensionAPI, runtime.depotPanelConfig());
    runtime._depotPanelReady = true;

    const rt = runtime;
    const palette = extensionAPI.ui.commandPalette;
    await lifecycle.command(palette, {
      label: "Roam Caret: Open settings",
      callback: async () => {
        const ok = await openRoamCaretSettings();
        if (!ok && !lifecycle.disposed) {
          rt.toast("Open Roam Depot, then choose Roam Caret under Extension Settings.");
        }
      },
    });
    await lifecycle.command(palette, {
      label: "Roam Caret: Studio",
      callback: () => runtime.openSettings(),
    });
    await lifecycle.command(palette, {
      label: "Roam Caret: Toggle on/off",
      callback: () => runtime.toggleEnabled(),
    });
    await lifecycle.command(palette, {
      label: "Roam Caret: Random look",
      callback: () => runtime.randomize(),
    });
    await lifecycle.command(palette, {
      label: "Roam Caret: Cycle preset",
      callback: () => runtime.cyclePreset(),
    });
    await lifecycle.command(palette, {
      label: "Roam Caret: Diagnose caret (5s)",
      callback: () => runtime.diagnoseCaret(),
    });
    if (!mobile) runtime.applySettings();
    lifecycle.add(installCaretExtensionTools(
      typeof window !== "undefined" ? window : null,
      createCaretExtensionTools({ runtime, version: VERSION }),
    ));
    console.info(`[roam-caret] Loaded v${extension?.version || VERSION}`);
  } catch (error) {
    if (activeLifecycle === lifecycle) activeLifecycle = null;
    runtime = null;
    await lifecycle.dispose().catch((cleanupError) => console.error(cleanupError));
    throw error;
  }

  return async () => {
    if (activeLifecycle === lifecycle) activeLifecycle = null;
    runtime = null;
    await lifecycle.dispose();
  };
}

export async function onunload() {
  const lifecycle = activeLifecycle;
  activeLifecycle = null;
  runtime = null;
  if (lifecycle) await lifecycle.dispose();
  try {
    delete globalThis[VERSION_FLAG];
  } catch {
  }
  try {
    document.body?.classList?.remove(BODY_ACTIVE_CLASS, BODY_HIDE_NATIVE_CLASS);
  } catch {
  }
  console.info("[roam-caret] Unloaded");
}

export function getRuntime() {
  return runtime;
}

export default { onload, onunload, getRuntime };
