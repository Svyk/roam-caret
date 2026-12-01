/* Roam Caret v0.9.1 | MIT | generated; edit src/ */
var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// src/cursor-smith.js
function mirrorShadeIdx(idx) {
  const n = TW_SHADES.length;
  const i = Math.max(0, Math.min(n - 1, Number(idx) || 0));
  return n - 1 - i;
}
function isHex(s) {
  return typeof s === "string" && /^#[0-9a-f]{6}$/i.test(s);
}
function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16 & 255, n >> 8 & 255, n & 255];
}
function exactTailwind(hex) {
  if (!isHex(hex)) return null;
  const needle = hex.toLowerCase();
  for (const family of TW_FAMILIES) {
    const i = TAILWIND[family].indexOf(needle);
    if (i >= 0) return { family, shadeIdx: i };
  }
  return null;
}
function nearestTailwind(hex) {
  if (!isHex(hex)) return null;
  const [r, g, b] = hexToRgb(hex);
  let best = null;
  let bestD = Infinity;
  for (const family of TW_FAMILIES) {
    const shades = TAILWIND[family];
    for (let i = 0; i < shades.length; i += 1) {
      const [cr, cg, cb] = hexToRgb(shades[i]);
      const d = (r - cr) ** 2 + (g - cg) ** 2 + (b - cb) ** 2;
      if (d < bestD) {
        bestD = d;
        best = { family, shadeIdx: i, hex: shades[i] };
      }
    }
  }
  return best;
}
function canvasBecause(settings) {
  if (!settings) return [];
  const reasons = [];
  for (const key of CANVAS_EFFECT_KEYS) {
    if (settings[key] !== true) continue;
    if (key === "smear" && settings.cursorStyle === "Beam") continue;
    if (key === "lineSerifs" && settings.cursorStyle !== "Line") continue;
    if (key === "blinkBreathing" && settings.blinkingEnabled === false) continue;
    if ((key === "thunderstrike" || key === "backspaceDisintegrate") && settings.flameTrail !== true) continue;
    reasons.push(key);
  }
  if (settings.moveDelayMs > 0) reasons.push("moveDelayMs");
  return reasons;
}
function needsCanvas(settings) {
  return canvasBecause(settings).length > 0;
}
function migrateLegacyKeys(src) {
  if (!src || typeof src !== "object" || Array.isArray(src)) return {};
  const o = (
    /** @type {Record<string, any>} */
    Object.assign({}, src)
  );
  for (let i = 1; i <= 4; i++) {
    const oldKey = "gradientColor" + i;
    const newKey = "gradientDark" + i;
    if (oldKey in o) {
      if (o[newKey] === void 0) o[newKey] = o[oldKey];
      delete o[oldKey];
    }
  }
  if ("idleStardust" in o) {
    if (o.stardustEnabled === void 0) o.stardustEnabled = o.idleStardust;
    delete o.idleStardust;
  }
  return o;
}
function normalizeHex(v, fallback) {
  if (typeof v !== "string") return fallback;
  let h2 = v.trim().toLowerCase();
  if (h2[0] !== "#") h2 = "#" + h2;
  if (/^#[0-9a-f]{3}$/.test(h2)) {
    return "#" + h2[1] + h2[1] + h2[2] + h2[2] + h2[3] + h2[3];
  }
  return /^#[0-9a-f]{6}$/.test(h2) ? h2 : fallback;
}
function coerce(key, v) {
  const def = (
    /** @type {any} */
    DEFAULTS[key]
  );
  if (typeof def === "boolean") return v === void 0 ? def : v === true;
  if (typeof def === "number") {
    const n = typeof v === "number" ? v : Number.parseFloat(v);
    if (!Number.isFinite(n)) return def;
    const spec = NUM_SPECS[key];
    if (!spec) return Number(n.toFixed(4));
    const stepped = Math.round(n / spec.step) * spec.step;
    return Number(Math.min(spec.max, Math.max(spec.min, stepped)).toFixed(4));
  }
  if (typeof def === "string") {
    if (ENUMS[key]) return ENUMS[key].includes(v) ? v : def;
    if (HEX_KEYS.has(key)) return normalizeHex(v, def);
    return typeof v === "string" ? v.trim().slice(0, MAX_NAME) : def;
  }
  return def;
}
function normalizePresetSnapshot(raw) {
  const s = migrateLegacyKeys(raw);
  const out = {};
  for (const k of LOOK_KEYS) out[k] = coerce(k, s[k]);
  return out;
}
function normalizePresets(raw) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const byClean = /* @__PURE__ */ new Map();
  for (const k of Object.keys(raw)) {
    if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
    const name = String(k).trim().slice(0, MAX_NAME);
    if (!name) continue;
    if (!byClean.has(name)) byClean.set(name, raw[k]);
  }
  const names = Array.from(byClean.keys()).sort().slice(0, MAX_PRESETS);
  for (const name of names) out[name] = normalizePresetSnapshot(byClean.get(name));
  return out;
}
function normalizeSettings(raw) {
  const s = migrateLegacyKeys(raw);
  const migrating = !Object.prototype.hasOwnProperty.call(s, "schemaVersion");
  const out = {};
  for (const k of Object.keys(DEFAULTS)) out[k] = coerce(k, s[k]);
  out.presets = normalizePresets(s.presets);
  if (migrating) {
    out.smear = false;
    out.popLetters = false;
    out.flameTrail = false;
    const named = BUILTIN_PRESETS[out.activePreset];
    if (named && needsCanvas({ ...DEFAULTS, ...named })) out.activePreset = "";
    out.schemaVersion = SCHEMA_VERSION;
  }
  const known = Object.prototype.hasOwnProperty.call(out.presets, out.activePreset) || Object.prototype.hasOwnProperty.call(BUILTIN_PRESETS, out.activePreset);
  if (!known) out.activePreset = "";
  return out;
}
function presetToCode(name, snap) {
  const payload = { __name: name };
  for (const k of LOOK_KEYS) {
    if (snap && Object.prototype.hasOwnProperty.call(snap, k)) payload[k] = snap[k];
  }
  return btoa(unescape(encodeURIComponent(JSON.stringify(payload)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function codeToPreset(code) {
  try {
    if (typeof code !== "string") return null;
    const trimmed = code.trim();
    if (!trimmed || trimmed.length > MAX_CODE) return null;
    const b64 = trimmed.replace(/-/g, "+").replace(/_/g, "/");
    const obj = JSON.parse(decodeURIComponent(escape(atob(b64))));
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
    if (Object.prototype.hasOwnProperty.call(obj, "presets")) return null;
    const name = String(obj.__name || "Imported preset").trim().slice(0, MAX_NAME) || "Imported preset";
    return { name, snap: normalizePresetSnapshot(obj) };
  } catch {
    return null;
  }
}
function pickLook(settings) {
  return normalizePresetSnapshot(settings);
}
function randomizeLook(rand = Math.random) {
  const chance = /* @__PURE__ */ __name((key, bias = 0.3) => rand() < bias, "chance");
  const num = /* @__PURE__ */ __name((key) => {
    const spec = NUM_SPECS[key];
    const def = (
      /** @type {any} */
      DEFAULTS[key]
    );
    if (!spec) return def;
    const steps = Math.floor((spec.max - spec.min) / spec.step);
    return coerce(key, spec.min + Math.floor(rand() * (steps + 1)) * spec.step);
  }, "num");
  const pick = /* @__PURE__ */ __name((list) => list[Math.floor(rand() * list.length)], "pick");
  const hex = /* @__PURE__ */ __name(() => {
    const fam = TW_FAMILY_POOL[Math.floor(rand() * TW_FAMILY_POOL.length)];
    return fam[Math.floor(rand() * fam.length)];
  }, "hex");
  const out = {
    cursorStyle: pick(ENUMS.cursorStyle),
    colorDark: hex(),
    colorLight: hex(),
    caretWidthPx: num("caretWidthPx"),
    cursorOpacity: rand() < 0.7 ? 1 : num("cursorOpacity"),
    glow: chance("glow", 0.6),
    showChar: chance("showChar", 0.5),
    blinkingEnabled: chance("blinkingEnabled", 0.6),
    blinkSpeed: num("blinkSpeed"),
    blinkOnOffBalance: num("blinkOnOffBalance"),
    blinkBreathing: chance("blinkBreathing", 0.25),
    smoothEnabled: chance("smoothEnabled", 0.6),
    smoothness: num("smoothness"),
    catchUpSpeed: num("catchUpSpeed"),
    smear: chance("smear", 0.5),
    smearTaper: chance("smearTaper", 0.3),
    // The loud ones, kept rare so a roll is usually wearable.
    popLetters: chance("popLetters", 0.3),
    popRainbow: chance("popRainbow", 0.15),
    flameTrail: chance("flameTrail", 0.3),
    thunderstrike: chance("thunderstrike", 0.1),
    stardustEnabled: chance("stardustEnabled", 0.2),
    stardustOrbit: chance("stardustOrbit", 0.1),
    speedDemon: chance("speedDemon", 0.2),
    energyEffect: chance("energyEffect", 0.2),
    crtEffect: chance("crtEffect", 0.25),
    torchEffect: chance("torchEffect", 0.08),
    ghostEnabled: chance("ghostEnabled", 0.15),
    comboEnabled: chance("comboEnabled", 0.15),
    shakeEnabled: chance("shakeEnabled", 0.12),
    idleFadeEnabled: chance("idleFadeEnabled", 0.2),
    selectionColorEnabled: chance("selectionColorEnabled", 0.15),
    // Never rolled on: it makes noise, and a surprise is not consent.
    soundEnabled: false
  };
  out.gradientEnabled = chance("gradientEnabled", 0.35);
  if (out.gradientEnabled) {
    out.gradientCount = 2 + Math.floor(rand() * 3);
    const fam = TW_FAMILY_POOL[Math.floor(rand() * TW_FAMILY_POOL.length)];
    for (let i = 1; i <= 4; i++) {
      out["gradientDark" + i] = fam[Math.min(fam.length - 1, 3 + i)];
      out["gradientLight" + i] = fam[Math.min(fam.length - 1, 5 + i)];
    }
  }
  return normalizePresetSnapshot(out);
}
function buildFamilyPool() {
  const pool = [];
  for (const family of Object.keys(TAILWIND)) {
    const ramp = TAILWIND[family];
    if (Array.isArray(ramp) && ramp.length) pool.push(ramp);
  }
  return pool.length ? pool : [["#39ff14", "#00d4ff", "#b14aff", "#ff2e88"]];
}
var __defProp2, __name, TW_SHADES, TAILWIND, TW_FAMILIES, DEFAULTS, SCHEMA_VERSION, CANVAS_EFFECT_KEYS, STRUCTURAL, LOOK_KEYS, NUM_SPECS, ENUMS, HEX_KEYS, MAX_PRESETS, MAX_NAME, MAX_CODE, BUILTIN_PRESETS, TW_FAMILY_POOL, ROOT_CLASS, BODY_ACTIVE_CLASS, BODY_HIDE_NATIVE_CLASS, DEMO_Z_INDEX, WRAP_CLASS, CANVAS_CLASS, TORCH_CLASS, STATIC_CSS;
var init_cursor_smith = __esm({
  "src/cursor-smith.js"() {
    __defProp2 = Object.defineProperty;
    __name = (target, value) => __defProp2(target, "name", { value, configurable: true });
    TW_SHADES = Object.freeze([50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]);
    __name(mirrorShadeIdx, "mirrorShadeIdx");
    TAILWIND = Object.freeze({
      slate: ["#f8fafc", "#f1f5f9", "#e2e8f0", "#cbd5e1", "#94a3b8", "#64748b", "#475569", "#334155", "#1e293b", "#0f172a", "#020617"],
      gray: ["#f9fafb", "#f3f4f6", "#e5e7eb", "#d1d5db", "#9ca3af", "#6b7280", "#4b5563", "#374151", "#1f2937", "#111827", "#030712"],
      zinc: ["#fafafa", "#f4f4f5", "#e4e4e7", "#d4d4d8", "#a1a1aa", "#71717a", "#52525b", "#3f3f46", "#27272a", "#18181b", "#09090b"],
      neutral: ["#fafafa", "#f5f5f5", "#e5e5e5", "#d4d4d4", "#a3a3a3", "#737373", "#525252", "#404040", "#262626", "#171717", "#0a0a0a"],
      stone: ["#fafaf9", "#f5f5f4", "#e7e5e4", "#d6d3d1", "#a8a29e", "#78716c", "#57534e", "#44403c", "#292524", "#1c1917", "#0c0a09"],
      red: ["#fef2f2", "#fee2e2", "#fecaca", "#fca5a5", "#f87171", "#ef4444", "#dc2626", "#b91c1c", "#991b1b", "#7f1d1d", "#450a0a"],
      orange: ["#fff7ed", "#ffedd5", "#fed7aa", "#fdba74", "#fb923c", "#f97316", "#ea580c", "#c2410c", "#9a3412", "#7c2d12", "#431407"],
      amber: ["#fffbeb", "#fef3c7", "#fde68a", "#fcd34d", "#fbbf24", "#f59e0b", "#d97706", "#b45309", "#92400e", "#78350f", "#451a03"],
      yellow: ["#fefce8", "#fef9c3", "#fef08a", "#fde047", "#facc15", "#eab308", "#ca8a04", "#a16207", "#854d0e", "#713f12", "#422006"],
      lime: ["#f7fee7", "#ecfccb", "#d9f99d", "#bef264", "#a3e635", "#84cc16", "#65a30d", "#4d7c0f", "#3f6212", "#365314", "#1a2e05"],
      green: ["#f0fdf4", "#dcfce7", "#bbf7d0", "#86efac", "#4ade80", "#22c55e", "#16a34a", "#15803d", "#166534", "#14532d", "#052e16"],
      emerald: ["#ecfdf5", "#d1fae5", "#a7f3d0", "#6ee7b7", "#34d399", "#10b981", "#059669", "#047857", "#065f46", "#064e3b", "#022c22"],
      teal: ["#f0fdfa", "#ccfbf1", "#99f6e4", "#5eead4", "#2dd4bf", "#14b8a6", "#0d9488", "#0f766e", "#115e59", "#134e4a", "#042f2e"],
      cyan: ["#ecfeff", "#cffafe", "#a5f3fc", "#67e8f9", "#22d3ee", "#06b6d4", "#0891b2", "#0e7490", "#155e75", "#164e63", "#083344"],
      sky: ["#f0f9ff", "#e0f2fe", "#bae6fd", "#7dd3fc", "#38bdf8", "#0ea5e9", "#0284c7", "#0369a1", "#075985", "#0c4a6e", "#082f49"],
      blue: ["#eff6ff", "#dbeafe", "#bfdbfe", "#93c5fd", "#60a5fa", "#3b82f6", "#2563eb", "#1d4ed8", "#1e40af", "#1e3a8a", "#172554"],
      indigo: ["#eef2ff", "#e0e7ff", "#c7d2fe", "#a5b4fc", "#818cf8", "#6366f1", "#4f46e5", "#4338ca", "#3730a3", "#312e81", "#1e1b4b"],
      violet: ["#f5f3ff", "#ede9fe", "#ddd6fe", "#c4b5fd", "#a78bfa", "#8b5cf6", "#7c3aed", "#6d28d9", "#5b21b6", "#4c1d95", "#2e1065"],
      purple: ["#faf5ff", "#f3e8ff", "#e9d5ff", "#d8b4fe", "#c084fc", "#a855f7", "#9333ea", "#7e22ce", "#6b21a8", "#581c87", "#3b0764"],
      fuchsia: ["#fdf4ff", "#fae8ff", "#f5d0fe", "#f0abfc", "#e879f9", "#d946ef", "#c026d3", "#a21caf", "#86198f", "#701a75", "#4a044e"],
      pink: ["#fdf2f8", "#fce7f3", "#fbcfe8", "#f9a8d4", "#f472b6", "#ec4899", "#db2777", "#be185d", "#9d174d", "#831843", "#500724"],
      rose: ["#fff1f2", "#ffe4e6", "#fecdd3", "#fda4af", "#fb7185", "#f43f5e", "#e11d48", "#be123c", "#9f1239", "#881337", "#4c0519"]
    });
    TW_FAMILIES = Object.freeze(Object.keys(TAILWIND));
    __name(isHex, "isHex");
    __name(hexToRgb, "hexToRgb");
    __name(exactTailwind, "exactTailwind");
    __name(nearestTailwind, "nearestTailwind");
    DEFAULTS = Object.freeze({
      // --- structural -------------------------------------------------------
      enabled: true,
      cursorStyle: "Box",
      // Line | Box | Underline
      // --- flat color, one per appearance ------------------------------------
      colorDark: "#39ff14",
      colorLight: "#333333",
      // --- gradient ramp (2-4 stops), one ramp per appearance -----------------
      gradientEnabled: false,
      gradientCount: 2,
      gradientDark1: "#39ff14",
      gradientDark2: "#00d4ff",
      gradientDark3: "#b14aff",
      gradientDark4: "#ff2e88",
      gradientLight1: "#1f8a3b",
      gradientLight2: "#0077b6",
      gradientLight3: "#7028c8",
      gradientLight4: "#c2185b",
      // --- appearance --------------------------------------------------------
      caretWidthPx: 2,
      cursorOpacity: 1,
      glow: true,
      showChar: true,
      lineSerifs: false,
      underlineWidthPx: 0,
      // 0 = auto (scale with line height)
      boxHollow: false,
      boxHollowWidth: 2,
      // --- blinking ----------------------------------------------------------
      blinkingEnabled: true,
      blinkSpeed: 1.2,
      blinkOnOffBalance: 0.5,
      blinkDelayMs: 0,
      blinkBreathing: false,
      blinkBreathDepth: 0.2,
      hideNativeCaret: true,
      hideOnWindowBlur: true,
      // --- smooth movement ---------------------------------------------------
      smoothEnabled: false,
      smoothStopBlinking: true,
      smoothness: 0.15,
      catchUpSpeed: 0.55,
      maxCatchUpSpeed: 0.85,
      smoothAdaptive: true,
      snapOnNewline: true,
      moveDelayMs: 0,
      // --- motion smear ------------------------------------------------------
      smear: false,
      smearStiffness: 0.6,
      smearTrailingStiffness: 0.4,
      smearDamping: 0.8,
      smearTaper: false,
      smearTaperAmount: 0.7,
      // --- after effects -----------------------------------------------------
      popLetters: false,
      popRainbow: false,
      flameTrail: false,
      backspaceDisintegrate: false,
      thunderstrike: false,
      thunderstrikeSize: 2,
      thunderstrikeStrength: 0.5,
      stardustEnabled: false,
      stardustAlwaysOn: false,
      stardustDelayMs: 2e3,
      stardustRate: 1,
      stardustOrbit: false,
      stardustOrbitRadius: 22,
      speedDemon: false,
      speedDemonSparks: true,
      speedDemonSensitivity: 1,
      speedDemonSparkQuantity: 1,
      speedDemonSparkTrail: 0,
      energyEffect: false,
      energySpeed: 1,
      energyAurora: false,
      crtEffect: false,
      trailLength: 10,
      trailFadeMs: 450,
      // --- torch spotlight ---------------------------------------------------
      torchEffect: false,
      overlayFollowMode: "caret",
      // caret | mouse | auto
      overlayRadius: 250,
      overlayDarkness: 0.7,
      overlayIntensity: 0.1,
      overlayColor: "#ff963c",
      overlayFlicker: false,
      overlayBlinkSync: false,
      overlayBlinkDepth: 0.25,
      overlaySpeed: 0.22,
      // --- idle behaviour ----------------------------------------------------
      idleFadeEnabled: false,
      idleFadeDelayMs: 4e3,
      idleFadeTo: 0.25,
      idleDrift: false,
      // --- context-aware colour ----------------------------------------------
      selectionColorEnabled: false,
      selectionColorDark: "#ffd166",
      selectionColorLight: "#b06f00",
      rowTypeTint: false,
      rowTypeTintAmount: 45,
      // --- ghost cursor ------------------------------------------------------
      ghostEnabled: false,
      ghostOpacity: 0.3,
      ghostLag: 0.08,
      // --- combo -------------------------------------------------------------
      comboEnabled: false,
      comboThreshold: 25,
      comboGlow: true,
      comboShower: true,
      // --- shake on delete ---------------------------------------------------
      shakeEnabled: false,
      shakeStrength: 3,
      shakeDurationMs: 180,
      // --- typewriter sound --------------------------------------------------
      soundEnabled: false,
      soundVolume: 0.15,
      soundPitch: 1,
      soundVariation: 0.25,
      // --- preset bookkeeping ------------------------------------------------
      activePreset: "",
      schemaVersion: 2
    });
    SCHEMA_VERSION = 2;
    CANVAS_EFFECT_KEYS = Object.freeze([
      "smear",
      "popLetters",
      "flameTrail",
      "stardustEnabled",
      "energyEffect",
      "torchEffect",
      "smoothEnabled",
      "crtEffect",
      "ghostEnabled",
      "shakeEnabled",
      "speedDemon",
      "comboEnabled",
      "backspaceDisintegrate",
      "thunderstrike",
      "gradientEnabled",
      "lineSerifs",
      "blinkBreathing",
      "idleFadeEnabled",
      "soundEnabled"
    ]);
    __name(canvasBecause, "canvasBecause");
    __name(needsCanvas, "needsCanvas");
    STRUCTURAL = /* @__PURE__ */ new Set(["enabled", "activePreset", "hideNativeCaret", "hideOnWindowBlur", "schemaVersion"]);
    LOOK_KEYS = Object.freeze(Object.keys(DEFAULTS).filter((k) => !STRUCTURAL.has(k)));
    NUM_SPECS = {
      gradientCount: { min: 2, max: 4, step: 1 },
      caretWidthPx: { min: 1, max: 12, step: 0.5 },
      cursorOpacity: { min: 0.1, max: 1, step: 0.01 },
      underlineWidthPx: { min: 0, max: 12, step: 0.5 },
      boxHollowWidth: { min: 1, max: 8, step: 0.5 },
      blinkSpeed: { min: 0.1, max: 5, step: 0.1 },
      blinkOnOffBalance: { min: 0.1, max: 0.9, step: 0.01 },
      blinkDelayMs: { min: 0, max: 5e3, step: 50 },
      blinkBreathDepth: { min: 0.05, max: 0.5, step: 0.01 },
      smoothness: { min: 0.05, max: 0.3, step: 0.01 },
      catchUpSpeed: { min: 0.3, max: 0.8, step: 0.01 },
      maxCatchUpSpeed: { min: 0.5, max: 1, step: 0.01 },
      moveDelayMs: { min: 0, max: 400, step: 10 },
      smearStiffness: { min: 0.05, max: 1, step: 0.01 },
      smearTrailingStiffness: { min: 0.05, max: 1, step: 0.01 },
      smearDamping: { min: 0.1, max: 1, step: 0.01 },
      smearTaperAmount: { min: 0, max: 1, step: 0.01 },
      thunderstrikeSize: { min: 1, max: 8, step: 1 },
      thunderstrikeStrength: { min: 0.1, max: 1, step: 0.01 },
      stardustDelayMs: { min: 0, max: 1e4, step: 100 },
      stardustRate: { min: 0.2, max: 3, step: 0.1 },
      stardustOrbitRadius: { min: 6, max: 80, step: 1 },
      speedDemonSensitivity: { min: 0.5, max: 2, step: 0.1 },
      speedDemonSparkQuantity: { min: 0, max: 3, step: 0.1 },
      speedDemonSparkTrail: { min: 0, max: 30, step: 1 },
      energySpeed: { min: 0.2, max: 3, step: 0.1 },
      trailLength: { min: 1, max: 40, step: 1 },
      trailFadeMs: { min: 80, max: 2e3, step: 10 },
      overlayRadius: { min: 60, max: 900, step: 10 },
      overlayDarkness: { min: 0, max: 1, step: 0.01 },
      overlayIntensity: { min: 0, max: 1, step: 0.01 },
      overlayBlinkDepth: { min: 0.05, max: 0.6, step: 0.01 },
      overlaySpeed: { min: 0.02, max: 1, step: 0.01 },
      idleFadeDelayMs: { min: 500, max: 3e4, step: 250 },
      idleFadeTo: { min: 0, max: 0.9, step: 0.01 },
      rowTypeTintAmount: { min: 0, max: 180, step: 5 },
      ghostOpacity: { min: 0.05, max: 0.8, step: 0.01 },
      ghostLag: { min: 0.01, max: 0.3, step: 0.01 },
      comboThreshold: { min: 5, max: 100, step: 1 },
      shakeStrength: { min: 0.5, max: 12, step: 0.5 },
      shakeDurationMs: { min: 60, max: 600, step: 10 },
      soundVolume: { min: 0.01, max: 1, step: 0.01 },
      soundPitch: { min: 0.4, max: 2.5, step: 0.05 },
      soundVariation: { min: 0, max: 1, step: 0.01 }
    };
    ENUMS = {
      cursorStyle: ["Line", "Box", "Underline", "Beam"],
      overlayFollowMode: ["caret", "mouse", "auto"]
    };
    HEX_KEYS = /* @__PURE__ */ new Set([
      "colorDark",
      "colorLight",
      "overlayColor",
      "selectionColorDark",
      "selectionColorLight",
      "gradientDark1",
      "gradientDark2",
      "gradientDark3",
      "gradientDark4",
      "gradientLight1",
      "gradientLight2",
      "gradientLight3",
      "gradientLight4"
    ]);
    MAX_PRESETS = 60;
    MAX_NAME = 48;
    MAX_CODE = 2e4;
    __name(migrateLegacyKeys, "migrateLegacyKeys");
    __name(normalizeHex, "normalizeHex");
    __name(coerce, "coerce");
    __name(normalizePresetSnapshot, "normalizePresetSnapshot");
    __name(normalizePresets, "normalizePresets");
    __name(normalizeSettings, "normalizeSettings");
    __name(presetToCode, "presetToCode");
    __name(codeToPreset, "codeToPreset");
    BUILTIN_PRESETS = Object.freeze({
      Fast: normalizePresetSnapshot(DEFAULTS),
      "Jell-O": {
        cursorStyle: "Box",
        colorDark: "#31edae",
        colorLight: "#147133",
        glow: true,
        caretWidthPx: 3,
        popLetters: false,
        flameTrail: false,
        backspaceDisintegrate: true,
        blinkingEnabled: false,
        blinkDelayMs: 1200,
        smear: true,
        smearStiffness: 0.65,
        smearTrailingStiffness: 0.15,
        smearDamping: 0.4,
        smoothEnabled: true,
        smoothness: 0.15,
        catchUpSpeed: 0.6,
        maxCatchUpSpeed: 0.9
      },
      "Torch-Crt": {
        cursorStyle: "Line",
        colorDark: "#f3c258",
        colorLight: "#147133",
        crtEffect: true,
        glow: true,
        torchEffect: true,
        caretWidthPx: 3,
        popLetters: false,
        flameTrail: false,
        backspaceDisintegrate: true,
        blinkingEnabled: false,
        blinkDelayMs: 1200,
        smear: false,
        smoothEnabled: true,
        smoothness: 0.15,
        catchUpSpeed: 0.6,
        maxCatchUpSpeed: 0.9
      },
      "mr.Blue": {
        cursorStyle: "Line",
        colorDark: "#3182ed",
        colorLight: "#0077aa",
        glow: true,
        caretWidthPx: 3,
        popLetters: false,
        flameTrail: false,
        backspaceDisintegrate: true,
        blinkingEnabled: true,
        blinkSpeed: 1,
        blinkDelayMs: 1200,
        smear: false,
        smoothEnabled: true,
        smoothness: 0.15,
        catchUpSpeed: 0.6,
        maxCatchUpSpeed: 0.9
      },
      FairyDust: {
        cursorStyle: "Underline",
        colorDark: "#fff6bd",
        colorLight: "#e9cb35",
        glow: true,
        caretWidthPx: 3,
        popLetters: false,
        flameTrail: true,
        backspaceDisintegrate: true,
        energyEffect: true,
        energySpeed: 1.4,
        stardustEnabled: true,
        blinkingEnabled: false,
        blinkDelayMs: 1200,
        smear: true,
        smoothEnabled: true,
        smoothness: 0.15,
        catchUpSpeed: 0.6,
        maxCatchUpSpeed: 0.9
      },
      DarkMatter: {
        cursorStyle: "Box",
        colorDark: "#3ba2e3",
        colorLight: "#e15ff2",
        crtEffect: true,
        glow: true,
        caretWidthPx: 3,
        popLetters: false,
        flameTrail: true,
        backspaceDisintegrate: true,
        speedDemon: true,
        speedDemonSensitivity: 0.5,
        energyEffect: true,
        energySpeed: 1.4,
        trailLength: 3,
        blinkingEnabled: false,
        blinkDelayMs: 1200,
        smear: false,
        smoothEnabled: true,
        smoothness: 0.15,
        catchUpSpeed: 0.6,
        maxCatchUpSpeed: 0.9
      },
      old_Joe: {
        cursorStyle: "Box",
        colorDark: "#c2c2c2",
        colorLight: "#454545",
        glow: true,
        caretWidthPx: 3,
        popLetters: false,
        flameTrail: false,
        backspaceDisintegrate: true,
        blinkingEnabled: false,
        blinkSpeed: 1.5,
        blinkDelayMs: 1200,
        smear: false,
        smearStiffness: 0.65,
        smearTrailingStiffness: 0.15,
        smearDamping: 0.4,
        smoothEnabled: false
      }
    });
    __name(pickLook, "pickLook");
    __name(randomizeLook, "randomizeLook");
    TW_FAMILY_POOL = buildFamilyPool();
    __name(buildFamilyPool, "buildFamilyPool");
    ROOT_CLASS = "plg-cursor-smith";
    BODY_ACTIVE_CLASS = "cs-active";
    BODY_HIDE_NATIVE_CLASS = "cs-hide-native";
    DEMO_Z_INDEX = 10003;
    WRAP_CLASS = "cs-cursor-wrap";
    CANVAS_CLASS = "cs-cursor-canvas";
    TORCH_CLASS = "cs-torch-overlay";
    STATIC_CSS = `
/* ---- our own layers -------------------------------------------------------
 NO app-region declaration on either of these, ever. Electron composes drag
 regions by unioning elements that declare drag, then SUBTRACTING elements
 that declare no-drag. An element declaring nothing is neutral and ignored
 for hit-testing; declaring none punches a hole in the title bar's drag rect
 and kills window dragging outright. Thymer is frameless, so this matters.
 Clicks pass through via pointer-events, and the wrapper rect is kept off the
 drag surface by the chrome insets in host.js. */
.${WRAP_CLASS} {
	position: fixed;
	overflow: hidden;
	pointer-events: none;
	top: 0; left: 0; width: 0; height: 0;
	z-index: 40; /* PROVISIONAL */
}
.${CANVAS_CLASS} {
	position: absolute;
	top: 0; left: 0;
	pointer-events: none;
}

/* Native hide lives in src/extension.css, scoped to Roam block textareas. */

/* ---- settings preview ------------------------------------------------------
 The demo textarea is a real form control, so the OS I-beam paints regardless
 of the hide-native toggle and the panel showed two carets. The preview exists
 to show Smith, so its native caret goes whenever the engine is live. The
 engine also sets caret-color inline on whatever generic text host it is
 drawing over (see syncHostCaret) — this rule is the zero-JS fallback for the
 one host we own. Deliberately not extended to command-palette / dialog input. */
body.${BODY_ACTIVE_CLASS} .${ROOT_CLASS}-panel .cs-demo {
	caret-color: transparent;
}

/* ---- torch spotlight ------------------------------------------------------
 Sized inline by the torch tick every frame; the values here only cover the
 gap between insertion and the first frame, collapsed so it can never sit
 over the drag surface in that window.

 There is deliberately NO animation property. A CSS animation runs on the
 compositor, outside the rAF frame governor, so it would hold the display at
 full refresh rate the whole time the torch is on regardless of which gear
 the render loop picked — and because this element carries mix-blend-mode,
 every such frame forces a re-composite of the blended layer against its
 backdrop rather than a cheap opacity change. If flicker is wanted, drive
 --torch-intensity from the torch tick so it stays under the governor. */
.${TORCH_CLASS} {
	position: fixed;
	pointer-events: none;
	top: 0; left: 0; width: 0; height: 0;
	z-index: 39; /* PROVISIONAL */
	background: radial-gradient(
		circle var(--torch-radius, 250px) at var(--torch-x, 50%) var(--torch-y, 50%),
		rgba(var(--torch-warm, 255, 150, 60), var(--torch-intensity, 0.1)) 0%,
		rgba(0, 0, 0, var(--torch-darkness, 0.7)) 100%
	);
	mix-blend-mode: multiply;
	opacity: 1;
	transition: opacity 0.2s ease;
}
.${TORCH_CLASS}.cs-torch-hidden {
	opacity: 0 !important;
	display: none !important;
}
`;
  }
});

// src/studio.js
function editForKey(ev) {
  if (ev.metaKey || ev.ctrlKey && !ev.altKey) return null;
  const key = ev.key;
  if (key === "Enter") return { text: "\n", inputType: "insertLineBreak" };
  if (key === "Backspace") return { dir: -1, inputType: "deleteContentBackward" };
  if (key === "Delete") return { dir: 1, inputType: "deleteContentForward" };
  if (typeof key === "string" && [...key].length === 1) return { text: key, inputType: "insertText" };
  return null;
}
function editForInput(ev) {
  const type = ev.inputType;
  if (type === "insertText" && ev.data) return { text: ev.data, inputType: type };
  if (type === "insertLineBreak" || type === "insertParagraph") return { text: "\n", inputType: type };
  if (type === "deleteContentBackward") return { dir: -1, inputType: type };
  if (type === "deleteContentForward") return { dir: 1, inputType: type };
  return null;
}
function charSize(value, index, dir) {
  const code = value.charCodeAt(dir < 0 ? index - 1 : index);
  const paired = dir < 0 ? code >= 56320 && code <= 57343 : code >= 55296 && code <= 56319;
  return paired ? 2 : 1;
}
function applyEdit(field, edit) {
  const value = String(field.value ?? "");
  let start = Math.min(field.selectionStart ?? value.length, value.length);
  let end = Math.min(field.selectionEnd ?? start, value.length);
  if (start > end) [start, end] = [end, start];
  const text = edit.text || "";
  if (!text && start === end) {
    if (edit.dir < 0) start = Math.max(0, start - charSize(value, start, -1));
    else end = Math.min(value.length, end + charSize(value, end, 1));
  }
  field.value = value.slice(0, start) + text + value.slice(end);
  const caret = start + text.length;
  field.setSelectionRange?.(caret, caret);
  const win = field.ownerDocument?.defaultView || globalThis;
  const Ctor = win.InputEvent || win.Event;
  if (typeof Ctor !== "function" || typeof field.dispatchEvent !== "function") return;
  try {
    field.dispatchEvent(new Ctor("input", { bubbles: true, inputType: edit.inputType, data: text || null }));
  } catch {
  }
}
function onPreviewEvent(ev) {
  if (ev.key === "Escape") return;
  ev.stopPropagation();
  if (!ev.defaultPrevented || ev.isComposing) return;
  const edit = ev.type === "keydown" ? editForKey(ev) : ev.type === "beforeinput" ? editForInput(ev) : null;
  if (edit) applyEdit(ev.currentTarget || ev.target, edit);
}
function shieldPreviewField(el) {
  if (!el?.addEventListener) return () => {
  };
  for (const type of SHIELDED_EVENTS) el.addEventListener(type, onPreviewEvent);
  return () => {
    for (const type of SHIELDED_EVENTS) el.removeEventListener(type, onPreviewEvent);
  };
}
function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "class") el.className = v;
      else if (k === "style") el.style.cssText = v;
      else if (k === "onClick" || k === "onChange" || k === "onInput") el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (PROP_ATTRS.has(k)) el[k] = v;
      else if (typeof v === "boolean") {
        if (v) el.setAttribute(k, "");
      } else if (v != null) el.setAttribute(k, String(v));
    }
  }
  for (const child of children.flat().filter((c) => c != null)) {
    if (typeof child === "string" || typeof child === "number") el.appendChild(document.createTextNode(String(child)));
    else el.appendChild(child);
  }
  return el;
}
function sub(children) {
  return h("div", { class: "cs-studio-sub", style: "margin-left:18px;margin-top:2px" }, children);
}
function note(text) {
  return h("p", null, text);
}
function row(...kids) {
  return h("div", { class: "cs-studio-row" }, kids);
}
function pct(v) {
  return Math.round(v * 100) + "%";
}
function fmtMul(v) {
  return v.toFixed(1) + "×";
}
function gradientColors(s, hexFn) {
  const n = Math.max(2, Math.min(4, Math.round(s.gradientCount || 2)));
  const out = [];
  for (let i = 1; i <= n; i++) out.push(hexFn("gradientDark" + i, `Dark ${i}`));
  for (let i = 1; i <= n; i++) out.push(hexFn("gradientLight" + i, `Light ${i}`));
  return out;
}
function renderStudio(root, ctl) {
  const s = ctl.settings;
  const check = (key, label, desc) => {
    const input = h("input", {
      type: "checkbox",
      class: "bp3-control-input",
      checked: !!s[key],
      onChange: (e) => {
        ctl.set({ [key]: e.target.checked });
        if (RERENDER_KEYS.has(key)) ctl.rerender();
      }
    });
    const labelEl = h("label", { class: "bp3-control bp3-switch" }, input, h("span", { class: "bp3-control-indicator" }), label);
    if (desc) return row(labelEl, note(desc));
    return row(labelEl);
  };
  const num = (key, label, { min, max, step, unit }) => {
    const input = h("input", {
      type: "number",
      class: "bp3-input",
      value: Number(s[key]),
      min,
      max,
      step,
      onInput: (e) => {
        const raw = String(e.target.value ?? "").trim();
        if (!raw) return;
        const v = Number(raw);
        if (!Number.isFinite(v)) return;
        if (RERENDER_KEYS.has(key)) {
          ctl.set({ [key]: v });
          ctl.rerender();
        } else {
          ctl.setLive({ [key]: v });
        }
      },
      onChange: (e) => {
        ctl.set({ [key]: Number(e.target.value) });
        if (RERENDER_KEYS.has(key)) ctl.rerender();
      }
    });
    const bits = [label, input];
    if (unit) bits.push(" " + unit);
    return row(...bits);
  };
  const range = (key, label, { min, max, step, format }) => {
    const fmt = (v) => format ? format(v) : String(v);
    const valEl = h("span", { class: "cs-studio-val" }, fmt(Number(s[key])));
    const input = h("input", {
      type: "range",
      class: "bp3-input",
      value: Number(s[key]),
      min,
      max,
      step,
      onInput: (e) => {
        const v = Number(e.target.value);
        if (!Number.isFinite(v)) return;
        valEl.textContent = fmt(v);
        ctl.setLive({ [key]: v });
      },
      onChange: (e) => {
        const v = Number(e.target.value);
        if (!Number.isFinite(v)) return;
        valEl.textContent = fmt(v);
        ctl.set({ [key]: v });
      }
    });
    return row(label, " ", valEl, input);
  };
  const hex = (key, label) => {
    let picker;
    const text = h("input", {
      type: "text",
      class: "bp3-input",
      value: s[key] || "",
      onInput: (e) => {
        const value = String(e.target.value || "").trim();
        if (HEX6.test(value)) {
          const normalized = value.toLowerCase();
          picker.value = normalized;
          ctl.setLive({ [key]: normalized });
        }
      },
      onChange: (e) => {
        const value = String(e.target.value || "").trim();
        if (HEX6.test(value)) {
          const normalized = value.toLowerCase();
          picker.value = normalized;
          ctl.set({ [key]: normalized });
        }
      }
    });
    picker = h("input", {
      type: "color",
      value: s[key] || "#000000",
      onChange: (e) => {
        text.value = e.target.value;
        ctl.set({ [key]: e.target.value });
      }
    });
    return row(label, picker, text);
  };
  const select = (key, items) => {
    const sel = h("select", {
      onChange: (e) => {
        ctl.set({ [key]: e.target.value });
        if (RERENDER_KEYS.has(key)) ctl.rerender();
      }
    }, items.map((item) => h("option", { value: item.value, selected: s[key] === item.value }, item.label)));
    return row(h("div", { class: "bp3-html-select" }, sel));
  };
  const group = (title, children) => h("div", { class: "bp3-card cs-studio-group" }, h("h4", { class: "bp3-heading" }, title), ...children.filter(Boolean));
  const button = (label, onClick) => h("button", { type: "button", class: "bp3-button bp3-minimal bp3-small", onClick }, label);
  const prev = root.querySelector(".cs-demo");
  const prevValue = prev ? prev.value : "";
  const prevFocused = !!prev && root.ownerDocument.activeElement === prev;
  const prevStart = prev ? prev.selectionStart : 0;
  const prevEnd = prev ? prev.selectionEnd : 0;
  const demo = h("textarea", {
    class: "cs-demo",
    rows: "3",
    spellcheck: "false",
    "aria-label": "Cursor preview",
    placeholder: "Type here to see your cursor…\nPress Enter for Thunderstrike."
  });
  if (prevValue) demo.value = prevValue;
  shieldPreviewField(demo);
  const shapeItems = (ENUMS.cursorStyle.includes("Beam") ? ["Beam", "Line", "Box", "Underline"] : ["Line", "Box", "Underline"]).map((v) => ({ value: v, label: v }));
  const caretBody = [
    select("cursorStyle", shapeItems),
    num("caretWidthPx", "Thickness", { min: 1, max: 12, step: 0.5, unit: "px" }),
    range("cursorOpacity", "Opacity", { min: 0.1, max: 1, step: 0.01, format: (v) => pct(v) }),
    check("glow", "Glow", "Soft halo around the caret."),
    s.cursorStyle === "Box" ? check("boxHollow", "Hollow", "Outline only, no fill.") : null,
    s.cursorStyle === "Box" && s.boxHollow ? sub([num("boxHollowWidth", "Outline width", { min: 1, max: 8, step: 0.5, unit: "px" })]) : null,
    s.cursorStyle === "Box" && !s.boxHollow ? check("showChar", "Show the letter inside", "Draws the character under the cursor in inverted colour.") : null,
    s.cursorStyle === "Line" ? check("lineSerifs", "Serifs", "Caps on the stem — the classic I-beam.") : null,
    s.cursorStyle === "Underline" ? num("underlineWidthPx", "Bar thickness", { min: 0, max: 12, step: 0.5, unit: "px" }) : null,
    s.cursorStyle === "Underline" ? note("0 scales the bar with the line height.") : null
  ];
  const colorBody = [
    check("gradientEnabled", "Gradient", "Paint the cursor with a colour ramp instead of one flat colour."),
    ...s.gradientEnabled ? [
      num("gradientCount", "Number of stops", { min: 2, max: 4, step: 1 }),
      note("Set gradient stops by hand below."),
      ...gradientColors(s, hex)
    ] : [
      hex("colorDark", "Dark theme"),
      hex("colorLight", "Light theme")
    ]
  ];
  const blinkBody = [
    check("blinkingEnabled", "Blinking"),
    ...s.blinkingEnabled ? [sub([
      range("blinkSpeed", "Speed", { min: 0.1, max: 5, step: 0.1, format: fmtMul }),
      range("blinkOnOffBalance", "Balance", { min: 0.1, max: 0.9, step: 0.01, format: (v) => pct(v) + " lit" }),
      num("blinkDelayMs", "Delay after typing", { min: 0, max: 5e3, step: 50, unit: "ms" }),
      note("How long the cursor stays fully lit after any move or keystroke before blinking resumes."),
      check("blinkBreathing", "Breathing", "Shrink and swell instead of fading out, so the cursor never disappears."),
      s.blinkBreathing ? sub([range("blinkBreathDepth", "Breath depth", { min: 0.05, max: 0.5, step: 0.01, format: pct })]) : null
    ])] : [],
    check("hideNativeCaret", "Hide Roam's native caret", "Turn this off to see both at once — useful when diagnosing alignment."),
    check("hideOnWindowBlur", "Hide when the window loses focus", "What every other writing app does.")
  ];
  const smoothBody = [
    check("smoothEnabled", "Smooth movement", "The cursor glides between positions instead of jumping."),
    ...s.smoothEnabled ? [sub([
      range("smoothness", "Glide", { min: 0.05, max: 0.3, step: 0.01, format: pct }),
      range("catchUpSpeed", "Catch-up speed", { min: 0.3, max: 0.8, step: 0.01, format: pct }),
      check("smoothAdaptive", "Speed up when typing fast"),
      s.smoothAdaptive ? sub([range("maxCatchUpSpeed", "Max catch-up", { min: 0.5, max: 1, step: 0.01, format: pct })]) : null,
      check("smoothStopBlinking", "Don't blink while typing")
    ])] : [],
    check("snapOnNewline", "Snap across line breaks", "Jump to the new line instead of sweeping diagonally through the text between."),
    num("moveDelayMs", "Movement delay", { min: 0, max: 400, step: 10, unit: "ms" })
  ];
  const smearBody = [
    check("smear", "Motion smear", "The cursor stretches along its line of travel."),
    ...s.smear ? [sub([
      range("smearStiffness", "Stiffness", { min: 0.05, max: 1, step: 0.01, format: pct }),
      range("smearTrailingStiffness", "Trailing stiffness", { min: 0.05, max: 1, step: 0.01, format: pct }),
      range("smearDamping", "Damping", { min: 0.1, max: 1, step: 0.01, format: pct }),
      check("smearTaper", "Tapered trail", "Narrow the trailing end to a point, like a comet tail."),
      s.smearTaper ? sub([range("smearTaperAmount", "Taper amount", { min: 0, max: 1, step: 0.01, format: pct })]) : null
    ])] : []
  ];
  const effectsBody = [
    check("popLetters", "Popping letters", "Typed characters fly off the cursor."),
    s.popLetters ? sub([check("popRainbow", "Rainbow", "Step each letter through the colour wheel.")]) : null,
    check("flameTrail", "Pixel trail", "A burst of fading pixels every time the cursor moves."),
    ...s.flameTrail ? [sub([
      check("backspaceDisintegrate", "Backspace disintegration", "Deleting throws the pixels outward in inverted colours."),
      check("thunderstrike", "Thunderstrike", "Enter calls down a bolt of pixelated lightning onto the new line."),
      ...s.thunderstrike ? [sub([
        num("thunderstrikeSize", "Bolt size", { min: 1, max: 8, step: 1, unit: "px" }),
        range("thunderstrikeStrength", "Strength", { min: 0.1, max: 1, step: 0.01, format: pct })
      ])] : []
    ])] : [],
    check("stardustEnabled", "Stardust", "A slow stream of drifting, fading motes."),
    ...s.stardustEnabled ? [sub([
      check("stardustAlwaysOn", "Always on", "Stream continuously instead of only while idle."),
      s.stardustAlwaysOn ? null : num("stardustDelayMs", "Idle delay", { min: 0, max: 1e4, step: 100, unit: "ms" }),
      range("stardustRate", "Density", { min: 0.2, max: 3, step: 0.1, format: fmtMul }),
      check("stardustOrbit", "Orbit", "Motes circle the cursor like fireflies instead of drifting up."),
      s.stardustOrbit ? sub([num("stardustOrbitRadius", "Orbit radius", { min: 6, max: 80, step: 1, unit: "px" })]) : null
    ])] : [],
    check("speedDemon", "Speed demon", "The cursor heats toward white-hot as you type faster."),
    ...s.speedDemon ? [sub([
      range("speedDemonSensitivity", "Sensitivity", { min: 0.5, max: 2, step: 0.1, format: fmtMul }),
      check("speedDemonSparks", "Fire sparks", "Throw embers off the cursor at high heat."),
      ...s.speedDemonSparks ? [sub([
        range("speedDemonSparkQuantity", "Spark quantity", { min: 0, max: 3, step: 0.1, format: fmtMul }),
        num("speedDemonSparkTrail", "Spark trail", { min: 0, max: 30, step: 1, unit: "px" })
      ])] : []
    ])] : [],
    check("energyEffect", "Energy beam", "A brightness wave travelling along the cursor."),
    ...s.energyEffect ? [sub([
      range("energySpeed", "Beam speed", { min: 0.2, max: 3, step: 0.1, format: fmtMul }),
      s.gradientEnabled ? check("energyAurora", "Aurora", "Warp and cross-mix the gradient instead of scrolling it rigidly.") : note("Turn Gradient on for the Aurora variant.")
    ])] : [],
    check("crtEffect", "CRT effect", "A phosphor trail behind the cursor, and the glow halo."),
    ...s.crtEffect ? [sub([
      num("trailLength", "Trail length", { min: 1, max: 40, step: 1 }),
      num("trailFadeMs", "Trail fade", { min: 80, max: 2e3, step: 10, unit: "ms" })
    ])] : []
  ];
  const contextBody = [
    check("selectionColorEnabled", "Selection colour", "Selected text takes this colour instead of the caret colour."),
    ...s.selectionColorEnabled ? [sub([
      hex("selectionColorDark", "Dark theme"),
      hex("selectionColorLight", "Light theme")
    ])] : []
  ];
  const idleBody = [
    check("idleFadeEnabled", "Fade when idle", "Dim the cursor after you stop typing."),
    ...s.idleFadeEnabled ? [sub([
      num("idleFadeDelayMs", "After", { min: 500, max: 3e4, step: 250, unit: "ms" }),
      range("idleFadeTo", "Fade to", { min: 0, max: 0.9, step: 0.01, format: pct })
    ])] : [],
    check("ghostEnabled", "Ghost cursor", "A second, fainter cursor trailing behind the real one."),
    ...s.ghostEnabled ? [sub([
      range("ghostOpacity", "Ghost opacity", { min: 0.05, max: 0.8, step: 0.01, format: pct }),
      range("ghostLag", "Catch-up", { min: 0.01, max: 0.3, step: 0.01, format: pct })
    ])] : []
  ];
  const feedbackBody = [
    check("comboEnabled", "Combo", "Sustained typing streaks escalate the cursor."),
    ...s.comboEnabled ? [sub([
      num("comboThreshold", "Full combo at", { min: 5, max: 100, step: 1, unit: " keys" }),
      check("comboGlow", "Glow with the streak"),
      check("comboShower", "Throw sparks at high streak"),
      note("A streak resets after about a second without typing.")
    ])] : [],
    check("shakeEnabled", "Shake on delete", "A short kick when you press Backspace or Delete."),
    ...s.shakeEnabled ? [sub([
      range("shakeStrength", "Strength", { min: 0.5, max: 12, step: 0.5, format: (v) => v + "px" }),
      num("shakeDurationMs", "Duration", { min: 60, max: 600, step: 10, unit: "ms" })
    ])] : [],
    check("soundEnabled", "Typewriter sound", "A synthesised click on every keystroke."),
    ...s.soundEnabled ? [sub([
      range("soundVolume", "Volume", { min: 0.01, max: 1, step: 0.01, format: pct }),
      range("soundPitch", "Pitch", { min: 0.4, max: 2.5, step: 0.05, format: (v) => v.toFixed(2) + "×" }),
      range("soundVariation", "Variation", { min: 0, max: 1, step: 0.01, format: pct }),
      note("Never included when you roll a random look — a surprise noise is not consent.")
    ])] : []
  ];
  const torchBody = [
    check("torchEffect", "Torch spotlight", "Darken the panel except for a pool of light around the cursor."),
    ...s.torchEffect ? [sub([
      select("overlayFollowMode", [
        { value: "caret", label: "Follow cursor" },
        { value: "mouse", label: "Follow pointer" },
        { value: "auto", label: "Auto" }
      ]),
      num("overlayRadius", "Light size", { min: 60, max: 900, step: 10, unit: "px" }),
      range("overlayDarkness", "Darkness", { min: 0, max: 1, step: 0.01, format: pct }),
      range("overlayIntensity", "Warmth", { min: 0, max: 1, step: 0.01, format: pct }),
      hex("overlayColor", "Light colour"),
      range("overlaySpeed", "Follow speed", { min: 0.02, max: 1, step: 0.01, format: pct }),
      check("overlayBlinkSync", "Blink sync", "The light breathes with the cursor's blink."),
      s.overlayBlinkSync ? sub([range("overlayBlinkDepth", "Blink depth", { min: 0.05, max: 0.6, step: 0.01, format: pct })]) : null
    ])] : []
  ];
  const resetBody = [
    row(button("Random look", () => ctl.randomize()), button("Reset to defaults", () => ctl.resetLook()))
  ];
  const built = [
    h("div", { class: "cs-studio-group cs-studio-preview" }, h("h4", { class: "bp3-heading" }, "Preview"), demo, note("Nothing typed here is saved.")),
    group("Caret", caretBody),
    group("Colour", colorBody),
    group("Blinking", blinkBody),
    group("Smooth movement", smoothBody),
    group("Motion smear", smearBody),
    group("After effects", effectsBody),
    group("Context", contextBody),
    group("Idle & ghost", idleBody),
    group("Feedback", feedbackBody),
    group("Torch", torchBody),
    group("Reset", resetBody)
  ];
  if (typeof root.replaceChildren === "function") root.replaceChildren(...built);
  else {
    while (root.firstChild) root.removeChild(root.firstChild);
    for (const child of built) root.appendChild(child);
  }
  if (prevFocused) {
    try {
      demo.focus({ preventScroll: true });
      demo.setSelectionRange(prevStart, prevEnd);
    } catch {
    }
  }
}
var STUDIO_CSS, RERENDER_KEYS, PROP_ATTRS, HEX6, SHIELDED_EVENTS;
var init_studio = __esm({
  "src/studio.js"() {
    init_cursor_smith();
    STUDIO_CSS = `.cs-studio-overlay{position:fixed;inset:0;z-index:10000;display:flex;align-items:flex-start;justify-content:center;padding:24px 16px;overflow:auto;background:rgba(16,22,26,.55);color-scheme:light}
.bp3-dark .cs-studio-overlay,.rm-dark-theme .cs-studio-overlay,.bt-theme-dark .cs-studio-overlay,.roam-body.dark .cs-studio-overlay{color-scheme:dark}
.cs-studio{position:relative;z-index:10001;width:min(560px,100%);max-height:calc(100vh - 48px);overflow:auto;box-sizing:border-box;padding:0 14px 20px;border:1px solid rgba(127,127,127,.22);border-radius:8px;background:Canvas;color:CanvasText;box-shadow:0 12px 40px rgba(0,0,0,.18)}
.cs-demo{display:block;width:100%;box-sizing:border-box;resize:vertical;min-height:68px;max-height:33vh;padding:8px 10px;border-radius:6px;border:1px solid rgba(127,127,127,.12);background:rgba(127,127,127,.06);color:inherit;font:inherit;line-height:1.5}
.cs-toast{font-size:12px;color:rgba(127,127,127,.8)}
.cs-studio-overlay>.cs-toast{position:fixed;bottom:16px;left:50%;transform:translateX(-50%);z-index:10002;padding:6px 10px;border-radius:6px;background:Canvas;border:1px solid rgba(127,127,127,.22)}
.cs-studio-row{margin:6px 0}
.cs-studio-group{margin:10px 0;padding:10px 12px}
.cs-studio-group h4{margin:0 0 8px;font-size:13px}
.cs-studio-preview{position:sticky;top:0;z-index:2;margin:0 -14px 10px;padding:12px 26px 10px;border-bottom:1px solid rgba(127,127,127,.22);background:Canvas}
@media(max-height:559px){.cs-studio-preview{position:static}}
.cs-studio-row p,.cs-studio-preview p{margin:4px 0;font-size:11px;opacity:.65}`;
    RERENDER_KEYS = /* @__PURE__ */ new Set([
      "cursorStyle",
      "gradientEnabled",
      "gradientCount",
      "blinkingEnabled",
      "blinkBreathing",
      "smoothEnabled",
      "smoothAdaptive",
      "smear",
      "smearTaper",
      "popLetters",
      "flameTrail",
      "thunderstrike",
      "stardustEnabled",
      "stardustAlwaysOn",
      "stardustOrbit",
      "speedDemon",
      "speedDemonSparks",
      "energyEffect",
      "crtEffect",
      "selectionColorEnabled",
      "idleFadeEnabled",
      "ghostEnabled",
      "comboEnabled",
      "shakeEnabled",
      "soundEnabled",
      "torchEffect",
      "overlayBlinkSync",
      "boxHollow"
    ]);
    PROP_ATTRS = /* @__PURE__ */ new Set(["value", "checked", "selected"]);
    HEX6 = /^#[0-9a-fA-F]{6}$/;
    SHIELDED_EVENTS = ["keydown", "keypress", "keyup", "beforeinput", "input"];
  }
});

// src/settings.js
function hexToRgba(hex, alpha) {
  let h2 = (hex || "#39ff14").replace("#", "");
  if (h2.length === 3) h2 = h2.split("").map((c) => c + c).join("");
  const int = Number.parseInt(h2, 16) || 0;
  return `rgba(${int >> 16 & 255}, ${int >> 8 & 255}, ${int & 255}, ${alpha})`;
}
function loadOptions(extensionAPI) {
  const raw = extensionAPI.settings.get(OPTIONS_KEY);
  return raw == null ? null : raw;
}
async function persistOptions(extensionAPI, value) {
  await extensionAPI.settings.set(OPTIONS_KEY, value);
}
function projectToDepot(settings) {
  const out = {};
  for (const [depotId, blobKey] of Object.entries(MIRROR)) {
    const value = settings[blobKey];
    if (depotId === "cs-preset") {
      out[depotId] = settings.activePreset || "Custom";
    } else if (depotId === SAVED_STYLES_ID) {
      const name = settings.activePreset;
      const saved = !!name && !!settings.presets && Object.prototype.hasOwnProperty.call(settings.presets, name);
      out[depotId] = saved ? name : SAVED_STYLES_PROMPT;
    } else if (depotId === "cs-width") {
      out[depotId] = String(value);
    } else if (depotId === "cs-color-light" || depotId === "cs-color-dark") {
      out[depotId] = value;
    } else {
      out[depotId] = value;
    }
  }
  return out;
}
async function mirrorToDepot(extensionAPI, settings, keys, isDisposed) {
  if (isDisposed?.()) return 0;
  const projected = projectToDepot(settings);
  const ids = keys ?? Object.keys(MIRROR);
  let writes = 0;
  for (const id of ids) {
    if (isDisposed?.()) return writes;
    if (!(id in MIRROR)) continue;
    const value = projected[id];
    if (extensionAPI.settings.get(id) !== value) {
      await extensionAPI.settings.set(id, value);
      writes += 1;
      if (isDisposed?.()) return writes;
    }
  }
  return writes;
}
function createPreviewComponent(React = globalThis.window?.React) {
  if (typeof React?.createElement !== "function") return null;
  const h2 = React.createElement;
  return function RoamCaretPreview() {
    let unshield = null;
    const ref = (el) => {
      unshield?.();
      unshield = el ? shieldPreviewField(el) : null;
    };
    return h2(
      "div",
      { className: "cs-demo-wrap" },
      h2("textarea", {
        ref,
        className: "cs-demo",
        rows: 4,
        spellCheck: false,
        autoCorrect: "off",
        autoCapitalize: "off",
        placeholder: "Type here"
      })
    );
  };
}
function createSaveStyleComponent(React = globalThis.window?.React, { name = "", placeholder = "", onName, onSave } = {}) {
  if (typeof React?.createElement !== "function") return null;
  const h2 = React.createElement;
  return function RoamCaretSaveStyle() {
    let field = null;
    return h2(
      "div",
      { className: "cs-save-style" },
      h2("input", {
        ref: (el) => {
          field = el;
        },
        className: "bp3-input cs-save-name",
        type: "text",
        defaultValue: name,
        placeholder,
        spellCheck: false,
        "aria-label": "Style name",
        onChange: (event) => onName?.(event.target?.value ?? "")
      }),
      h2("button", {
        type: "button",
        className: "bp3-button",
        onClick: () => onSave?.(field ? field.value : name)
      }, "Save")
    );
  };
}
function buildDepotPanel({
  settings = {},
  builtinNames,
  userNames,
  styleName = "",
  handlers = {},
  React = globalThis.window?.React
} = {}) {
  const savedNames = userNames || Object.keys(settings.presets || {});
  const presetItems = [
    "Custom",
    ...builtinNames || Object.keys(BUILTIN_PRESETS),
    ...savedNames
  ];
  const onChange = handlers.onChange ?? (() => {
  });
  const shape = settings.cursorStyle || "Box";
  const saveStyle = createSaveStyleComponent(React, {
    name: styleName,
    placeholder: shape,
    onName: (value) => onChange(STYLE_NAME_ID, value),
    onSave: (name) => handlers.onSaveStyle?.(name)
  });
  const saveRows = saveStyle ? [{
    id: "cs-save-style",
    name: "Save as",
    description: "Type a name and press Save. It joins Styles and becomes the look. Empty uses the shape.",
    action: {
      type: "reactComponent",
      component: saveStyle
    }
  }] : [
    {
      id: STYLE_NAME_ID,
      name: "Style name",
      description: "Type a name, then press Save. Empty uses the shape.",
      action: {
        type: "input",
        placeholder: shape,
        onChange: (event) => onChange(STYLE_NAME_ID, event.target?.value ?? event)
      }
    },
    {
      id: "cs-save-style",
      name: "Save style",
      description: "Adds the look to Styles under that name and makes it the look.",
      action: {
        type: "button",
        content: "Save",
        onClick: handlers.onSaveStyle
      }
    }
  ];
  const rows = [
    {
      id: "cs-enabled",
      name: "Enabled",
      action: {
        type: "switch",
        onChange: (event) => onChange("cs-enabled", event.target.checked)
      }
    },
    {
      id: "cs-preset",
      name: "Look",
      action: {
        type: "select",
        items: presetItems,
        onChange: (event) => onChange("cs-preset", event.target?.value ?? event)
      }
    },
    {
      id: SAVED_STYLES_ID,
      name: "Styles",
      description: savedNames.length ? "Your saved and imported styles. Pick one to use it." : "Save or import a style to list it here.",
      action: {
        type: "select",
        items: [SAVED_STYLES_PROMPT, ...savedNames],
        onChange: (event) => onChange(SAVED_STYLES_ID, event.target?.value ?? event)
      }
    },
    ...saveRows,
    {
      id: "cs-shape",
      name: "Shape",
      action: {
        type: "select",
        items: ["Beam", "Line", "Box", "Underline"],
        onChange: (event) => onChange("cs-shape", event.target?.value ?? event)
      }
    },
    {
      id: "cs-color-light",
      name: "Color (light)",
      action: {
        type: "input",
        placeholder: "#00695e",
        onChange: (event) => onChange("cs-color-light", event.target?.value ?? event)
      }
    },
    {
      id: "cs-color-dark",
      name: "Color (dark)",
      action: {
        type: "input",
        placeholder: "#48d0c0",
        onChange: (event) => onChange("cs-color-dark", event.target?.value ?? event)
      }
    },
    {
      id: "cs-width",
      name: "Width (px)",
      description: "Line and Beam. A Line with Glow off and no effects uses the browser's own 1px caret.",
      action: {
        type: "input",
        placeholder: "3",
        onChange: (event) => onChange("cs-width", event.target?.value ?? event)
      }
    },
    {
      id: "cs-glow",
      name: "Glow",
      description: "Soft halo around the caret.",
      action: {
        type: "switch",
        onChange: (event) => onChange("cs-glow", event.target.checked)
      }
    },
    {
      id: "cs-blink",
      name: "Blink",
      action: {
        type: "switch",
        onChange: (event) => onChange("cs-blink", event.target.checked)
      }
    },
    {
      id: "cs-show-char",
      name: "Show letter in Box",
      action: {
        type: "switch",
        onChange: (event) => onChange("cs-show-char", event.target.checked)
      }
    },
    {
      id: "cs-hide-native",
      name: "Hide Roam's caret",
      action: {
        type: "switch",
        onChange: (event) => onChange("cs-hide-native", event.target.checked)
      }
    },
    {
      id: "cs-hide-blur",
      name: "Hide when window unfocused",
      action: {
        type: "switch",
        onChange: (event) => onChange("cs-hide-blur", event.target.checked)
      }
    },
    {
      id: "cs-copy-code",
      name: "Copy share code",
      action: {
        type: "button",
        content: "Copy",
        onClick: handlers.onCopyCode
      }
    },
    {
      id: "cs-import-code",
      name: "Share code to import",
      action: {
        type: "input",
        onChange: (event) => onChange("cs-import-code", event.target?.value ?? event)
      }
    },
    {
      id: "cs-import",
      name: "Import share code",
      action: {
        type: "button",
        content: "Import",
        onClick: handlers.onImport
      }
    },
    {
      id: "cs-studio",
      name: "Open Studio",
      description: "Every effect, live preview.",
      action: {
        type: "button",
        content: "Open",
        onClick: handlers.onStudio
      }
    }
  ];
  const preview = createPreviewComponent(React);
  if (preview) {
    rows.push({
      id: "cs-preview",
      name: "Preview",
      action: {
        type: "reactComponent",
        component: preview
      }
    });
  }
  return { tabTitle: "Roam Caret", settings: rows };
}
var OPTIONS_KEY, STYLE_NAME_ID, SAVED_STYLES_ID, SAVED_STYLES_PROMPT, MIRROR;
var init_settings = __esm({
  "src/settings.js"() {
    init_cursor_smith();
    init_studio();
    OPTIONS_KEY = "options";
    STYLE_NAME_ID = "cs-style-name";
    SAVED_STYLES_ID = "cs-saved-styles";
    SAVED_STYLES_PROMPT = "Pick a style";
    MIRROR = Object.freeze({
      "cs-enabled": "enabled",
      "cs-preset": "activePreset",
      [SAVED_STYLES_ID]: "activePreset",
      "cs-shape": "cursorStyle",
      "cs-color-light": "colorLight",
      "cs-color-dark": "colorDark",
      "cs-width": "caretWidthPx",
      "cs-glow": "glow",
      "cs-blink": "blinkingEnabled",
      "cs-show-char": "showChar",
      "cs-hide-native": "hideNativeCaret",
      "cs-hide-blur": "hideOnWindowBlur"
    });
  }
});

// src/caret-measure.js
function isBreakingSpace(code) {
  return code === 32 || code === 9 || code === 10 || code === 13 || code === 12 || code === 11;
}
function deviceMinPx(devicePixelRatio) {
  const dpr = Number(devicePixelRatio);
  return 1 / (dpr > 0 ? dpr : 1);
}
function scaledCaretWidth(cssPx, scale, devicePixelRatio) {
  const base = Number(cssPx);
  const factor = Number(scale);
  const width = (Number.isFinite(base) ? base : 0) * (Number.isFinite(factor) && factor > 0 ? factor : 1);
  return Math.max(deviceMinPx(devicePixelRatio), width);
}
function renderedScale(boxSize, offsetSize) {
  const box = Number(boxSize);
  const offset = Number(offsetSize);
  if (!(box > 0) || !(offset > 0) || !Number.isFinite(box) || !Number.isFinite(offset)) return 1;
  return box / offset;
}
function caretScale(boxSize, offsetSize, ancestorScale = 1, ancestorKnown = false) {
  const ratio = renderedScale(boxSize, offsetSize);
  if (!ancestorKnown) return ratio;
  const ancestor = Number(ancestorScale);
  const anc = Number.isFinite(ancestor) && ancestor > 0 ? ancestor : 1;
  if (Math.abs(anc - 1) <= 0.02) return 1;
  return anc;
}
function parseTransformScale(transform) {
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
      const sx2 = Math.hypot(a, b);
      const sy2 = Math.hypot(c, d);
      if (sx2 > 0 && sy2 > 0) return { sx: sx2, sy: sy2 };
    }
  }
  let sx = 1;
  let sy = 1;
  let saw = false;
  const re = /scale\(\s*([eE0-9.+-]+)(?:[,\s]+([eE0-9.+-]+))?\s*\)/g;
  let match;
  while (match = re.exec(text)) {
    const x = Number(match[1]);
    const y = match[2] == null ? x : Number(match[2]);
    if (!(x > 0) || !(y > 0)) continue;
    sx *= x;
    sy *= y;
    saw = true;
  }
  return saw ? { sx, sy } : null;
}
function createGraphemeSegmenter(win) {
  const Seg = win && "Intl" in win ? win.Intl?.Segmenter : globalThis.Intl?.Segmenter;
  if (typeof Seg !== "function") return null;
  try {
    return new Seg(void 0, { granularity: "grapheme" });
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
      defaultSegmenter = new Seg(void 0, { granularity: "grapheme" });
    } catch {
      defaultSegmenter = null;
    }
  }
  return defaultSegmenter;
}
function nextCaretGlyph(value, index, segmenter) {
  const text = value == null ? "" : String(value);
  const at = Number(index);
  const i = Number.isFinite(at) ? Math.max(0, Math.min(at, text.length)) : text.length;
  if (i >= text.length) return { glyph: "", hasGlyph: false, atEndOfLine: true };
  const ch = text[i];
  if (ch === "\n" || ch === "\r") return { glyph: "", hasGlyph: false, atEndOfLine: true };
  const seg = segmenter === void 0 ? getDefaultSegmenter() : segmenter;
  const span = charSpanAt(text, i, seg);
  return { glyph: text.slice(span.start, span.end), hasGlyph: true, atEndOfLine: false };
}
function endOfLineMarker({
  markerLeft,
  markerTop,
  lineHeight,
  padLeft,
  padTop,
  contentRight,
  atEndOfLine,
  hasLineText,
  textAlign = "",
  direction = "ltr"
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
  } else if (align === "right" && !rtl || align === "end" && !rtl || align === "left" && rtl || align === "start" && rtl) {
    atWrappedOrigin = Number.isFinite(right) && Math.abs(left - right) <= 0.5;
  } else {
    atWrappedOrigin = left <= start + 0.5;
  }
  if (atEndOfLine && hasLineText && line > 0 && atWrappedOrigin && top >= top0 + line * 0.5) {
    return {
      left: Number.isFinite(right) ? right : left,
      top: Math.max(top0, top - line)
    };
  }
  return { left, top };
}
function isTextTarget(element) {
  if (!element || !element.tagName) return false;
  if (element.readOnly === true || element.disabled === true) return false;
  if (element.tagName === "TEXTAREA") return true;
  if (element.tagName !== "INPUT") return false;
  const raw = element.type || element.getAttribute?.("type") || "text";
  const type = String(raw).toLowerCase();
  return type === "text" || type === "search" || type === "url" || type === "tel";
}
function isSkippedHost(el) {
  return !!el?.closest?.(SKIP_HOST_SELECTOR);
}
function px(value, fallback = 0) {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}
function projectCaretRect({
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
  ancestorKnown = false
}) {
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
    bottom: boxBottom - (borderBottom + padBottom) * scaleY
  };
  const visible = x + width >= content.left - 0.5 && x <= content.right + 0.5 && y + height > content.top && y < content.bottom;
  return {
    x,
    y,
    width,
    height,
    glyph: hasGlyph ? glyph : "",
    visible,
    scaleX,
    scaleY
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
    needsSuffix: needsLineSuffix(computed)
  };
}
function caretLine(metrics, offsetH) {
  const lineHeightPx = metrics.lineHeightPx;
  if (!metrics.singleLine) return { top: 0, height: lineHeightPx, css: metrics.lineHeight };
  const contentH = offsetH - metrics.borderTop - metrics.borderBottom - metrics.padTop - metrics.padBottom;
  if (offsetH && Math.abs(lineHeightPx - contentH) <= 1) {
    const height2 = Math.min(lineHeightPx, metrics.fontSizePx * INPUT_TEXT_EM);
    return { top: (lineHeightPx - height2) / 2, height: height2, css: `${height2}px` };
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
  if (c >= 55296 && c <= 56319 && i + 1 < text.length) {
    const lo = text.charCodeAt(i + 1);
    if (lo >= 56320 && lo <= 57343) return i + 2;
  }
  return i + 1;
}
function cpStartBefore(text, i) {
  if (i >= 2) {
    const lo = text.charCodeAt(i - 1);
    if (lo >= 56320 && lo <= 57343) {
      const hi = text.charCodeAt(i - 2);
      if (hi >= 55296 && hi <= 56319) return i - 2;
    }
  }
  return i - 1;
}
function isRegionalIndicator(cp) {
  return cp >= 127462 && cp <= 127487;
}
function isClusterExtend(cp) {
  return cp >= 768 && cp <= 879 || cp >= 1155 && cp <= 1161 || cp >= 1425 && cp <= 1469 || cp === 1471 || cp === 1473 || cp === 1474 || cp === 1476 || cp === 1477 || cp === 1479 || cp >= 1552 && cp <= 1562 || cp >= 1611 && cp <= 1631 || cp === 1648 || cp >= 6832 && cp <= 6911 || cp >= 7616 && cp <= 7679 || cp >= 8400 && cp <= 8447 || cp >= 65024 && cp <= 65039 || cp >= 65056 && cp <= 65071 || cp >= 127995 && cp <= 127999 || cp >= 917536 && cp <= 917631 || cp >= 917760 && cp <= 917999;
}
function scanCharSpanAt(text, index) {
  const len = text.length;
  if (index >= len) return { start: index, end: index };
  const c0 = text.charCodeAt(index);
  if (c0 < 55296 && (index + 1 >= len || text.charCodeAt(index + 1) < 768)) {
    return { start: index, end: index + 1 };
  }
  let end = cpEnd(text, index);
  const firstCp = text.codePointAt(index);
  if (isRegionalIndicator(firstCp) && end < len && isRegionalIndicator(text.codePointAt(end))) {
    end = cpEnd(text, end);
  }
  while (end < len) {
    const nextCode = text.charCodeAt(end);
    if (nextCode < 768) break;
    if (nextCode === 8205) {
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
  if (c < 768) return { start: index - 1, end: index };
  let start = cpStartBefore(text, index);
  let cp = text.codePointAt(start);
  while (start > 0 && isClusterExtend(cp)) {
    start = cpStartBefore(text, start);
    cp = text.codePointAt(start);
  }
  while (start > 0 && text.charCodeAt(start - 1) === 8205) {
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
function charSpanAt(text, index, segmenter) {
  const len = text.length;
  if (index >= len) return { start: index, end: index };
  const c0 = text.charCodeAt(index);
  if (c0 < 128 && (index + 1 >= len || text.charCodeAt(index + 1) < 128)) {
    return { start: index, end: index + 1 };
  }
  if (segmenter) {
    let sliceEnd = Math.min(len, index + CLUSTER_SLICE);
    if (sliceEnd < len) {
      const last = text.charCodeAt(sliceEnd - 1);
      if (last >= 55296 && last <= 56319) sliceEnd += 1;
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
  if (c < 128) return { start: index - 1, end: index };
  if (segmenter) {
    let sliceStart = Math.max(0, index - CLUSTER_SLICE);
    if (sliceStart > 0) {
      const first = text.charCodeAt(sliceStart);
      if (first >= 56320 && first <= 57343) sliceStart -= 1;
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
function isCharRtlFromRange(range, textNode, text, start, end, rect, lineHeightPx, fallbackRtl, knownPrev, knownNext, segmenter) {
  const len = text.length;
  const tol = (lineHeightPx || 19) * 0.5;
  const rectMid = (rect.left + rect.right) * 0.5;
  let nextSame = null;
  let nextSaysRtl = null;
  if (end < len) {
    let rNext = knownNext;
    if (rNext === void 0) {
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
    if (rPrev === void 0) {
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
      const nextRtl = hasRtl ? isCharRtlFromRange(
        range,
        textNode,
        text,
        nextSpan.start,
        nextSpan.end,
        rNext,
        lineHeightPx,
        isRtl,
        checkUpstream ? rPrev : void 0,
        void 0,
        segmenter
      ) : false;
      const downstream = {
        left: nextRtl ? rNext.right : rNext.left,
        top: rNext.top,
        height: rNext.height
      };
      if (rPrev && rNext.top - rPrev.top > tol) {
        const prevRtl = hasRtl ? isCharRtlFromRange(
          range,
          textNode,
          text,
          prevSpan.start,
          prevSpan.end,
          rPrev,
          lineHeightPx,
          isRtl,
          void 0,
          rNext,
          segmenter
        ) : false;
        return {
          downstream,
          upstream: {
            left: prevRtl ? rPrev.left : rPrev.right,
            top: rPrev.top,
            height: rPrev.height
          },
          twoPlace: true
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
      const prevRtl = hasRtl ? isCharRtlFromRange(
        range,
        textNode,
        text,
        prevSpan.start,
        prevSpan.end,
        rPrev,
        lineHeightPx,
        isRtl,
        void 0,
        void 0,
        segmenter
      ) : false;
      return {
        downstream: {
          left: prevRtl ? rPrev.left : rPrev.right,
          top: rPrev.top,
          height: rPrev.height
        },
        upstream: null,
        twoPlace: false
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
  ancestor
}) {
  if (!affinity || !affinity.mode || affinity.mode === "downstream") return false;
  if (affinity.mode === "upstream") {
    return Number.isFinite(affinity.matchTop) ? Math.abs(upTop - affinity.matchTop) <= lineHeightPx * 0.5 : true;
  }
  if (affinity.mode === "pointer" && Number.isFinite(affinity.clientY)) {
    const boxBottom = geom.box.bottom ?? geom.box.top + geom.box.height;
    const lo = geom.box.top + 1;
    const hi = boxBottom - 1;
    const clampedY = lo > hi ? (geom.box.top + boxBottom) / 2 : Math.min(hi, Math.max(lo, affinity.clientY));
    const scaleY = caretScale(geom.box.height, geom.offsetH, ancestor.sy, ancestor.known);
    const halfH = line.height * scaleY / 2;
    const upCenterY = geom.box.top + (metrics.borderTop + upTop + line.top - geom.scrollTop) * scaleY + halfH;
    const downCenterY = geom.box.top + (metrics.borderTop + downTop + line.top - geom.scrollTop) * scaleY + halfH;
    return Math.abs(clampedY - upCenterY) < Math.abs(clampedY - downCenterY);
  }
  if ((affinity.mode === "up" || affinity.mode === "down") && Number.isFinite(affinity.goalX) && Number.isFinite(upLeft) && Number.isFinite(downLeft)) {
    return Math.abs(affinity.goalX - upLeft) < Math.abs(affinity.goalX - downLeft);
  }
  return false;
}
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
function createCaretMeasurer({ doc, win, lifecycle } = {}) {
  const documentRef = doc || globalThis.document;
  const windowRef = win || documentRef?.defaultView || globalThis;
  const subscribers = /* @__PURE__ */ new Set();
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
  const beforeBlock = documentRef.createElement("div");
  const lineBlock = documentRef.createElement("div");
  const prefixNode = documentRef.createElement("span");
  const marker = documentRef.createElement("span");
  const suffixNode = documentRef.createElement("span");
  marker.style.display = "inline";
  marker.style.padding = "0";
  marker.style.border = "0";
  marker.style.margin = "0";
  beforeBlock.style.font = "inherit";
  lineBlock.style.font = "inherit";
  const glyphEl = documentRef.createElement("span");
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
  const readHostStyle = (el, clientW) => {
    const computedStyle = windowRef.getComputedStyle(el);
    const copied = MIRROR_PROPERTIES.map((name) => computedStyle[name]);
    const nextMetrics = readMetrics(computedStyle);
    const rawWidth = px(computedStyle.width);
    const isBorderBox = computedStyle.boxSizing === "border-box";
    const computedContentW = isBorderBox ? rawWidth - nextMetrics.borderLeft - nextMetrics.borderRight - nextMetrics.padLeft - nextMetrics.padRight : rawWidth;
    const clientContentW = clientW > 0 ? Math.max(0, clientW - nextMetrics.padLeft - nextMetrics.padRight) : 0;
    const gutter = clientW > 0 && rawWidth > 0 && computedContentW > clientContentW + 1.5 ? computedContentW - clientContentW : 0;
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
      editor: el?.closest?.(".pxd-item__editor") || null
    };
  };
  const writeHostStyle = (patch) => {
    MIRROR_PROPERTIES.forEach((name, index) => {
      style[name] = patch.copied[index];
    });
    style.borderStyle = "solid";
    style.borderColor = "transparent";
    if (patch.gutter > 0 && patch.rawWidth > patch.gutter) {
      style.width = `${patch.rawWidth - patch.gutter}px`;
    }
    if (patch.overflowWrap) style.overflowWrap = patch.overflowWrap;
    if (patch.wordBreak) style.wordBreak = patch.wordBreak;
    style.whiteSpace = patch.singleLine ? "pre" : "pre-wrap";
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
    const needStyle = el !== cachedEl || fontSizeInline !== cachedFontSize || lineHeightInline !== cachedLineHeight || cachedOffsetW >= 0 && (nextOffsetW !== cachedOffsetW || nextClientW !== cachedClientW);
    let stylePatch = null;
    if (needStyle) {
      stylePatch = readHostStyle(el, clientW);
      metrics = stylePatch.metrics;
      cachedWorld = stylePatch.world;
      cachedEditor = stylePatch.editor;
      cachedEl = el;
      cachedFontSize = fontSizeInline;
      cachedLineHeight = lineHeightInline;
    } else if (cachedWorld && cachedWorld.isConnected === false || cachedEditor && cachedEditor.isConnected === false) {
      cachedWorld = el?.closest?.(".pxd-world") || null;
      cachedEditor = el?.closest?.(".pxd-item__editor") || null;
    }
    const ancestor = plexusScaleFrom(cachedWorld, cachedEditor);
    const devicePixelRatio = windowRef.devicePixelRatio;
    cachedOffsetW = nextOffsetW;
    cachedClientW = nextClientW;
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
      setBefore(before === "" || before.endsWith("\n") ? before + MARKER_CHAR : before);
    }
    let linePrefix = "";
    let lineText = "";
    let useRange = false;
    let useInlineMarker = false;
    let hasRtl = false;
    if (metrics.needsSuffix) {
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
      linePrefix = value.slice(lineStart, start);
      const markerChar = glyphInfo.hasGlyph ? glyphInfo.glyph : (() => {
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
      linePrefix = value.slice(lineStart, start);
      setLine(linePrefix);
      setMarker(MARKER_CHAR);
      setSuffix("");
      setMarkerMode("inline");
    }
    const indent = split < 0 ? "" : "0px";
    if (indent !== lineIndent) {
      lineIndent = indent;
      lineBlock.style.textIndent = indent;
    }
    if (!useInlineMarker) {
      setGlyph(glyphInfo.hasGlyph ? glyphInfo.glyph : "0");
    }
    const affinity = opts?.affinity || null;
    const checkUpstream = !metrics.singleLine && !!affinity && !!affinity.mode && affinity.mode !== "downstream";
    const readRangeGeom = () => {
      if (!caretRange) caretRange = documentRef.createRange();
      const mirrorRect = mirror.getBoundingClientRect?.();
      const pos = measureRangePos(
        caretRange,
        setLine.node,
        lineText,
        localPos,
        metrics.isRtl,
        metrics.lineHeightPx,
        checkUpstream,
        hasRtl,
        graphemeSegmenter
      );
      if (!mirrorRect || !pos) return null;
      const toLocal = (p) => ({
        rawLeft: p.left - (mirrorRect.left + metrics.borderLeft),
        rawTop: p.top - (mirrorRect.top + metrics.borderTop) + (p.height - metrics.lineHeightPx) / 2
      });
      return {
        downstream: toLocal(pos.downstream),
        upstream: pos.upstream ? toLocal(pos.upstream) : null,
        twoPlace: !!pos.twoPlace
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
      glyphWidth = useInlineMarker ? marker.offsetWidth || metrics.fontSizePx * 0.6 || 8 : glyphEl.offsetWidth || metrics.fontSizePx * 0.6 || 8;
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
      lineTop: Number.isFinite(lineTopRaw) ? lineTopRaw : metrics.padTop
    };
    const line = caretLine(metrics, geom.offsetH);
    const contentRight = geom.lineClient > 0 ? geom.lineOrigin + geom.lineClient : geom.offsetW - metrics.borderLeft - metrics.borderRight - metrics.padRight - (metrics.gutter || 0);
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
          ancestor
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
      const isTwoPlace = localPos > 0 && geom.rawLeft <= metrics.padLeft + 0.5 && downTop >= geom.lineTop + metrics.lineHeightPx * 0.5;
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
                ancestor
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
            ancestor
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
        direction: metrics.direction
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
        ancestorKnown: ancestor.known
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
      wrapAffinity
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
    }
  };
}
var MARKER_CHAR, INPUT_LINE_EM, INPUT_TEXT_EM, SKIP_HOST_SELECTOR, HAS_RTL_RE, CLUSTER_SLICE, defaultSegmenter, defaultSegmenterCtor, MIRROR_PROPERTIES, NO_ANCESTOR_SCALE;
var init_caret_measure = __esm({
  "src/caret-measure.js"() {
    MARKER_CHAR = "​";
    INPUT_LINE_EM = 1.5;
    INPUT_TEXT_EM = 1.2;
    SKIP_HOST_SELECTOR = ".rg-root";
    HAS_RTL_RE = /[\u0590-\u08ff\u200f\ufb1d-\ufdff\ufe70-\ufeff]/;
    CLUSTER_SLICE = 64;
    defaultSegmenter = null;
    defaultSegmenterCtor = null;
    MIRROR_PROPERTIES = Object.freeze([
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
      "direction"
    ]);
    NO_ANCESTOR_SCALE = Object.freeze({ sx: 1, sy: 1, known: false });
  }
});

// src/theme.js
function isRoamDark(doc) {
  if (doc?.documentElement?.classList?.contains("bp3-dark")) return true;
  const body = doc?.body?.classList;
  if (!body) return false;
  return body.contains("rm-dark-theme") || body.contains("bt-theme-dark") || body.contains("roam-body") && body.contains("dark");
}
var init_theme = __esm({
  "src/theme.js"() {
  }
});

// src/caret-lite.js
function isPasswordField(el) {
  if (!el || String(el.tagName || "").toUpperCase() !== "INPUT") return false;
  const type = String(el.type || el.getAttribute?.("type") || "").toLowerCase();
  return type === "password";
}
function isReadOnlyOrDisabledField(el) {
  return !!el && (el.readOnly === true || el.disabled === true);
}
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
function isChatField(el) {
  if (!el || el.nodeType !== 1) return false;
  try {
    if (el.closest?.(CHAT_CONTAINER_SELECTOR)) return true;
  } catch {
  }
  const label = String(el.getAttribute?.("aria-label") || el.getAttribute?.("placeholder") || el.placeholder || "");
  return /\b(chat|ask|message)\b/i.test(label);
}
function describeField(el, doc) {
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
function classifyNonHost(el, doc) {
  const field = describeField(el, doc);
  if (!field) return { field: null, caret: "none", reason: DIAG_REASONS.NO_FIELD };
  if (isPasswordField(el)) return { field, caret: "browser", reason: DIAG_REASONS.PASSWORD };
  if (isReadOnlyOrDisabledField(el)) return { field, caret: "none", reason: DIAG_REASONS.READONLY };
  if (isSkippedHost(el)) return { field, caret: "browser", reason: DIAG_REASONS.ROAM_GRID };
  return { field, caret: "browser", reason: DIAG_REASONS.UNMEASURABLE };
}
function createOutcomeRecorder() {
  const elIds = /* @__PURE__ */ new WeakMap();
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
      if (id === lastElId && lastCaret === "browser" && (lastReason === DIAG_REASONS.ROAM_GRID || lastReason === DIAG_REASONS.UNMEASURABLE)) {
        return;
      }
      caret = "browser";
      reason = (isInput || isTextarea) && isSkippedHost(el) ? DIAG_REASONS.ROAM_GRID : DIAG_REASONS.UNMEASURABLE;
    }
    record(el, caret, reason, doc);
  };
  const snapshot = (activeEl, doc) => {
    const nowMs = Date.now();
    let nowOut = current ? { field: current.field, caret: current.caret, reason: current.reason } : null;
    let nowInChat = !!current?.inChat;
    if (activeEl !== void 0) {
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
        secondsAgo: Math.max(0, Math.round((nowMs - at) / 1e3))
      }))
    };
  };
  return { record, recordNonHost, snapshot };
}
function isDemo(el) {
  return !!el?.classList?.contains?.("cs-demo") || String(el?.className || "").split(/\s+/).includes("cs-demo");
}
function matchesSafe(node, selector) {
  if (typeof node?.matches !== "function") return false;
  try {
    return !!node.matches(selector);
  } catch {
    return false;
  }
}
function topLayerAncestor(el) {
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
function isCaretHost(el) {
  return isTextTarget(el) && !isSkippedHost(el);
}
function hasStylesheetHiddenCaret(el) {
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
function coveredByPanel(el, doc, topLayerNode) {
  const classes = doc?.body?.classList;
  if (!classes) return false;
  const studioOpen = classes.contains(STUDIO_OPEN_CLASS);
  const modalOpen = classes.contains(MODAL_OPEN_CLASS);
  if (!studioOpen && !modalOpen) return false;
  const top = topLayerNode !== void 0 ? topLayerNode : topLayerAncestor(el);
  if (isInnerTopLayer(top, doc)) return false;
  if (studioOpen) return !el.closest?.(STUDIO_SELECTOR);
  return !el.closest?.(IN_MODAL_SELECTOR);
}
function stackingZIndex(el, doc, win) {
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
function resolveHostLayer(el, doc, win, cachedTopLayer) {
  const demo = isDemo(el);
  const top = cachedTopLayer !== void 0 ? cachedTopLayer : topLayerAncestor(el);
  const topLayer = isInnerTopLayer(top, doc) ? top : null;
  const topZ = stackingZIndex(el, doc, win);
  let zIndex = topZ >= BASE_Z_INDEX ? topZ + 1 : BASE_Z_INDEX;
  if (demo) zIndex = Math.max(zIndex, DEMO_Z_INDEX);
  return { zIndex, demo, topLayer };
}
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
    const needsPromotion = !!topLayerNode && topLayerNode !== el.ownerDocument?.documentElement && topLayerNode !== el.ownerDocument?.body && !topLayerNode.contains?.(el);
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
    }
  };
}
function isPlainLine(settings) {
  return !!settings && settings.cursorStyle === "Line" && !settings.glow && !settings.gradientEnabled && !needsCanvas(settings);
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
  const hex = settings?.selectionColorEnabled ? dark ? settings?.selectionColorDark || caretHex : settings?.selectionColorLight || caretHex : caretHex;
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
function containsPalette(node) {
  if (!node || node.nodeType !== 1) return false;
  return hasCommandPaletteElement(node) || !!node.classList?.contains(PALETTE_PORTAL_CLASS);
}
function caretOutsideTextarea(rect, strict) {
  const box = rect.box;
  if (!box) return false;
  const right = box.right ?? box.left + box.width;
  const bottom = box.bottom ?? box.top + box.height;
  const margin = strict ? 0 : CARET_BOX_MARGIN_PX;
  const low = strict ? rect.y + (rect.height || 0) : rect.y;
  return rect.x < box.left - margin || rect.x > right + margin || rect.y < box.top - margin || low > bottom + margin;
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
    Number.isFinite(alpha) ? Math.min(1, Math.max(0, alpha)) : 1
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
function glyphColorOn(boxColor, textColor, dark) {
  const rawBox = parseRgba(boxColor);
  const text = parseRgb(textColor);
  if (!rawBox) return textColor || "";
  const surface = typeof dark === "boolean" ? dark ? DARK_SURFACE_RGB : LIGHT_SURFACE_RGB : text && luminance(text) > 0.35 ? DARK_SURFACE_RGB : LIGHT_SURFACE_RGB;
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
    }
  };
}
function installNativeCaret({ doc, win, getSettings, recorder } = {}) {
  const documentRef = doc || globalThis.document;
  const windowRef = win || documentRef?.defaultView || globalThis;
  const painted = /* @__PURE__ */ new Set();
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
  const paint = (el) => {
    const settings = typeof getSettings === "function" && getSettings() || {};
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
function scaleCssLength(value, scale) {
  const text = value == null ? "" : String(value);
  if (!(scale > 0) || scale === 1 || !text.endsWith("px")) return text;
  const n = Number.parseFloat(text);
  return Number.isFinite(n) ? `${n * scale}px` : text;
}
function createLitePainter({ doc, win, lifecycle, reducedMotion: initialReducedMotion = false } = {}) {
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
    zIndex: String(BASE_Z_INDEX)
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
    lineHeight: ""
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
            { opacity: 0 }
          ],
          { duration, delay, iterations: Infinity }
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
  const pulseCard = (el) => {
    if (reducedMotion || !canAnimate || !el?.closest?.(".pxd-root")) return;
    try {
      overlay.animate(
        [{ filter: "brightness(1.8)" }, { filter: "brightness(1)" }],
        { duration: 420, easing: "ease-out" }
      );
    } catch {
    }
  };
  const paintGlyph = (rect, cursorStyle, color, height, settings) => {
    const show2 = cursorStyle === "Box" && !settings.boxHollow && !!settings.showChar && !!rect.glyph;
    if (!show2) {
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
      rect.lineHeight && rect.lineHeight !== "normal" ? scaleCssLength(rect.lineHeight, axisScale(rect.scaleY)) : `${height}px`
    );
  };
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
    }
  };
}
function rectOutsideClipRect(rect, clip) {
  if (!clip) return false;
  return clip.width <= 0 || clip.height <= 0 || rect.x < clip.left - 1 || rect.x > clip.right + 1 || rect.y < clip.top - 1 || rect.y + rect.height > clip.bottom + 1;
}
function createCanvasPainter({ measurer, getEngine } = {}) {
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
    if (!engine || typeof engine.getClipRect !== "function") return void 0;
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
      engine._frameClip = void 0;
      engine._frameClipFor = null;
    }
    engine.markActivity?.();
  };
  const hide = ({ keepClip = false } = {}) => {
    const engine = typeof getEngine === "function" ? getEngine() : null;
    if (!keepClip && engine && "_frameClip" in engine) {
      engine._frameClip = void 0;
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
    const clip = opts.clip !== void 0 ? opts.clip : typeof engine.getClipRect === "function" ? engine.getClipRect(el) : null;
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
      engine._frameClip = void 0;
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
    dispose
  };
}
function canBeTwoPlace(el) {
  if (!el || el.tagName === "INPUT") return false;
  const val = el.value;
  if (!val) return false;
  const pos = el.selectionStart;
  if (typeof pos !== "number" || pos <= 0 || pos >= val.length) return false;
  return val.charCodeAt(pos - 1) !== 10 && val.charCodeAt(pos) !== 10;
}
function installCaretFollower({ doc, win, measurer, getSettings, recordTiming, painter, recorder } = {}) {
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
  const goalColumn = { el: null, len: -1, x: NaN };
  const lastDrawn = { el: null, len: -1, pos: -1, x: NaN };
  const pointerHint = { active: false, el: null, clientY: 0, pressed: false };
  const savedUpstream = { el: null, pos: -1, len: -1 };
  const affinitySpec = { mode: "", clientY: NaN, goalX: NaN };
  const affinityMeasureOpts = { verified: true, affinity: null };
  let lastKeyKind = "";
  let selectionChangedSinceMeasure = false;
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
  const showOpts = { ping: false, focusPulse: false, clip: void 0 };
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
    if (disposed || !el || lastKeyKind !== keyProbe.kind) return;
    if (blockedTarget === el) {
      clearLastKeyKind();
      return;
    }
    if (selectionChangedSinceMeasure || lastDrawn.el !== el) return;
    if (documentRef.activeElement === el && el.selectionStart === keyProbe.start && el.selectionEnd === keyProbe.end && (el.value?.length ?? -1) === keyProbe.len) {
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
    keyProbeTimer = typeof windowRef.setTimeout === "function" ? windowRef.setTimeout(runKeyProbe, 0) : globalThis.setTimeout(runKeyProbe, 0);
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
  const isSavedUpstreamFor = (el, pos, len) => savedUpstream.el === el && savedUpstream.len === len && savedUpstream.pos === pos;
  const perf = windowRef?.performance || globalThis.performance;
  const now = typeof perf?.now === "function" ? () => perf.now() : null;
  const motionQuery = windowRef?.matchMedia?.("(prefers-reduced-motion: reduce)");
  const rememberTarget = (el) => {
    lastEl = el;
    lastLen = el?.value?.length ?? -1;
    lastStart = el?.selectionStart ?? -1;
    lastEnd = el?.selectionEnd ?? -1;
  };
  const sameTargetSig = (el) => (el?.value?.length ?? -1) === lastLen && (el?.selectionStart ?? -1) === lastStart && (el?.selectionEnd ?? -1) === lastEnd;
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
  const shouldShowFallbackCaret = (el) => hasStylesheetHiddenCaret(el) && settings.hideNativeCaret !== false && !(windowBlurred && settings.hideOnWindowBlur !== false) && !painter.isWindowUnfocused?.();
  const selection = createSelectionPainter();
  const hide = ({ keepFallbackFor = null, keepClip = false } = {}) => {
    painter.hide(keepClip ? { keepClip: true } : void 0);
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
  const rectOutsideLiteClip = (rect, bounds) => !!bounds?.active && (rect.x < bounds.left - 1 || rect.x > bounds.right + 1 || rect.y < bounds.top - 1 || rect.y + rect.height > bounds.bottom + 1);
  let composing = false;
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
  let followed = null;
  let followedBox = null;
  let followedFlow = null;
  const followedClips = /* @__PURE__ */ new Set();
  const followedObserved = /* @__PURE__ */ new Set();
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
    const nextObserved = /* @__PURE__ */ new Set();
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
  const measureAndApply = (el, ping) => {
    if (disposed) return;
    const t0 = recordTiming && now ? now() : null;
    readSettings();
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
      const textColor = (last?.el === target ? last.color || "" : "") || (measuredColorEl === target ? measuredColor : "");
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
    const changed = lastDrawn.el !== target || curLen !== lastDrawn.len || curPos !== lastDrawn.pos || selectionChangedSinceMeasure;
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
    const clipRect = painter.readClip?.(target, layerTop);
    const liteClip = clipRect === void 0 ? readLiteClip(target) : null;
    const rect = measurer.measure(target, measureOpts);
    if (rect) {
      const placedPos = rect.pos ?? curPos;
      const placedX = Number.isFinite(rect.markerLeft) ? rect.markerLeft : NaN;
      if (changed) {
        if (!isVerticalKey) clearGoalColumn();
      } else if (hasPointer && Number.isFinite(prevDrawnX) && Number.isFinite(placedX) && Math.abs(placedX - prevDrawnX) > 0.5) {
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
    let hidden = !rect || !rect.visible || box && !(box.width > 0 && box.height > 0) || caretOutsideTextarea(rect, isDemo(target));
    if (!hidden) {
      hidden = clipRect !== void 0 ? rectOutsideClipRect(rect, clipRect) : rectOutsideLiteClip(rect, liteClip);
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
  const reapplyClip = (target) => {
    if (disposed || composing || !target || target !== followed || target.isConnected === false) return;
    if (blockedTarget || hasRangeSelection(target)) return;
    if (windowBlurred && settings.hideOnWindowBlur !== false) return;
    const rect = lastMeasuredRect;
    if (!rect || rect.el !== target) return;
    const curLen = target.value?.length ?? -1;
    const curPos = target.selectionStart ?? -1;
    const curEnd = target.selectionEnd ?? -1;
    if (lastDrawn.el !== target || curLen !== lastDrawn.len || curPos !== lastDrawn.pos || curPos !== (rect.pos ?? -1) || curEnd !== curPos || selectionChangedSinceMeasure) {
      painter.invalidateClip?.();
      invalidateHitTest();
      measureAndApply(target, false);
      return;
    }
    readSettings();
    painter.invalidateClip?.();
    const clipRect = painter.readClip?.(target, layerTop);
    const liteClip = clipRect === void 0 ? readLiteClip(target) : null;
    const box = rect.box;
    const hidden = !rect.visible || box && !(box.width > 0 && box.height > 0) || caretOutsideTextarea(rect, isDemo(target)) || (clipRect !== void 0 ? rectOutsideClipRect(rect, clipRect) : rectOutsideLiteClip(rect, liteClip)) || occluded;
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
      if (clipRect !== void 0 && measurer.latest?.() !== rect) {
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
    const next = event?.relatedTarget ?? (documentRef.activeElement !== target ? documentRef.activeElement : null);
    if (target && target === selection.host && next !== target) selection.clear();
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
    if (!widthSame) measurer.invalidate?.();
    if (clipResized) painter.invalidateClip?.();
    if (documentRef.activeElement !== followed) return;
    invalidateHitTest();
    measureAndApply(followed, false);
  };
  const clock = () => typeof perf?.now === "function" ? perf.now() : Date.now();
  let settleUntil = 0;
  let settleStable = 0;
  let clipUpdatedInSettle = false;
  const sameBox = (a, b) => !!(a && b) && a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;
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
    if (!followed && !blockedTarget || settleStable >= SETTLE_STABLE_FRAMES || clock() > settleUntil) {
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
  const noteUserInput = (event) => {
    if (windowBlurred && event?.isTrusted === true) windowBlurred = false;
  };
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
    } else if (isMac && (meta && !ctrl && !alt && key === "ArrowRight" || ctrl && !meta && !alt && !shift && (key === "e" || key === "E"))) {
      nextKind = "line-end";
    } else if (isMac && (meta && !ctrl && !alt && key === "ArrowLeft" || ctrl && !meta && !alt && !shift && (key === "a" || key === "A"))) {
      nextKind = "line-start";
    } else if ((key === "ArrowUp" || key === "PageUp") && !meta && !ctrl && !alt) {
      nextKind = "up";
    } else if ((key === "ArrowDown" || key === "PageDown") && !meta && !ctrl && !alt) {
      nextKind = "down";
    } else {
      nextKind = "other";
    }
    const pendingKind = lastKeyKind;
    if (nextKind !== "other" || pendingKind !== "" && pendingKind !== "other" || goalColumn.el !== null || savedUpstream.el !== null) {
      const target = documentRef.activeElement;
      if (target && target === lastDrawn.el && ((target.selectionStart ?? -1) !== lastDrawn.pos || (target.value?.length ?? -1) !== lastDrawn.len)) {
        selectionChangedSinceMeasure = true;
      }
      if (selectionChangedSinceMeasure && pendingKind !== nextKind) {
        const wasVertical = pendingKind === "up" || pendingKind === "down";
        const isVertical = nextKind === "up" || nextKind === "down";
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
    if (composing) return;
    clearWrapAffinity();
    schedule(true);
  };
  const onCompositionStart = (event) => {
    clearWrapAffinity();
    const target = event?.target || documentRef.activeElement;
    if (!target || !isCaretHost(target) && target !== active) return;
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
        const posChanged = !target || lastDrawn.el !== target || (target.selectionStart ?? -1) !== lastDrawn.pos || (target.value?.length ?? -1) !== lastDrawn.len;
        if (posChanged && target && lastDrawn.el === target) {
          selectionChangedSinceMeasure = true;
        }
        if (savedUpstream.el !== null && (!target || target !== savedUpstream.el || (target.selectionStart ?? -1) !== savedUpstream.pos || (target.value?.length ?? -1) !== savedUpstream.len)) {
          clearSavedUpstream();
        }
      }
    } else if (type === "keyup") {
      clearPointerHint();
      if (target && lastDrawn.el === target && ((target.selectionStart ?? -1) !== lastDrawn.pos || (target.value?.length ?? -1) !== lastDrawn.len)) {
        selectionChangedSinceMeasure = true;
      }
    } else if (type === "mouseup") {
      const pressedEl = pointerHint.el;
      if (pressedEl && pressedEl === target && (pointerHint.pressed || pointerHint.active) && typeof event.clientY === "number" && target && target.isConnected !== false && target !== skippedNonHost && isTextTarget(target)) {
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
    if (!forceRemeasure && !selectionChangedSinceMeasure && target === lastEl && isTextTarget(target) && sameTargetSig(target) && !blockedTarget) {
      if (type === "keyup" || type === "mouseup" && pointerHint.el === target && !pointerHint.pressed) {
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
    const source = event?.target;
    if (source && typeof source === "object" && typeof source.nodeType === "number" && source !== documentRef) {
      const contains = typeof source.contains === "function" ? source.contains(target) : source === target;
      if (!contains) return;
    }
    if (!(frame && dirty)) clearPointerHint();
    invalidateHitTest();
    schedule(false);
  };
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
    if (target && target.isConnected !== false && target !== skippedNonHost && isTextTarget(target) && (!src || src === target || target.contains?.(src))) {
      hit = target;
    } else if (src && src.isConnected !== false && src !== skippedNonHost && isCaretHost(src)) {
      hit = src;
    }
    if (hit && typeof event?.clientY === "number") {
      pointerHint.active = true;
      pointerHint.el = hit;
      pointerHint.clientY = event.clientY;
      pointerHint.pressed = true;
      if (hit === target && !(frame && dirty) && target === lastEl && sameTargetSig(target) && !blockedTarget && canBeTwoPlace(target)) {
        schedule(true);
      }
    } else {
      clearPointerHint();
    }
  };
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
      if (pressedEl === target && target.isConnected !== false && target !== skippedNonHost && isTextTarget(target) && !(frame && dirty) && target === lastEl && sameTargetSig(target) && !blockedTarget && canBeTwoPlace(target)) {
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
  const refresh = () => {
    if (disposed) return;
    painter.bindBeforeFrame?.(flushPending);
    cancelFrame();
    resetHostCaches();
    if (composing) {
      readSettings();
      const target = documentRef.activeElement;
      if (!target || target.isConnected === false || !isCaretHost(target) || active && target !== active) {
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
  let portalObserver = null;
  let observedModalPortal = null;
  const MO = observerClass(windowRef);
  if (MO && documentRef.body) {
    const findModalPortal = () => documentRef.getElementById?.(MODAL_PORTAL_ID) || documentRef.querySelector?.(`#${MODAL_PORTAL_ID}`) || null;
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
      attributeFilter: ["class"]
    });
    if (documentRef.documentElement && documentRef.documentElement !== documentRef.body) {
      try {
        portalObserver.observe(documentRef.documentElement, {
          attributes: true,
          attributeFilter: ["class"]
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
    ["toggle", onTopLayerEvent, true]
  ];
  for (const [type, fn, capture] of docListeners) {
    documentRef.addEventListener(type, fn, capture);
  }
  const onCamera = () => {
    if (disposed) return;
    const target = documentRef.activeElement || active;
    if (!target || !isCaretHost(target) || !target.closest?.(".pxd-root")) return;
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
    }
  };
}
function installLiteCaret({ doc, win, measurer, lifecycle, getSettings, recordTiming, recorder } = {}) {
  const documentRef = doc || globalThis.document;
  const windowRef = win || documentRef?.defaultView || globalThis;
  const motionQuery = windowRef?.matchMedia?.("(prefers-reduced-motion: reduce)");
  const painter = createLitePainter({
    doc: documentRef,
    win: windowRef,
    lifecycle,
    reducedMotion: !!motionQuery?.matches
  });
  const follower = installCaretFollower({
    doc: documentRef,
    win: windowRef,
    measurer,
    getSettings,
    recordTiming,
    painter,
    recorder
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
    }
  };
}
function installCanvasCaret({ doc, win, measurer, getSettings, recordTiming, getEngine, recorder } = {}) {
  const painter = createCanvasPainter({ measurer, getEngine });
  return installCaretFollower({
    doc,
    win,
    measurer,
    getSettings,
    recordTiming,
    painter,
    recorder
  });
}
var DIAG_REASONS, RECENT_OUTCOMES_MAX, MAX_FIELD_LABEL, CHAT_CONTAINER_SELECTOR, COMMAND_PALETTE_CLASS, COMMAND_PALETTE_SELECTOR, PALETTE_PORTAL_CLASS, MODAL_PORTAL_ID, IN_PALETTE_SELECTOR, CARET_BOX_MARGIN_PX, SETTLE_STABLE_FRAMES, SETTLE_MAX_MS, MOVING_KEYS, BASE_Z_INDEX, TOP_LAYER_SELECTORS, CAMERA_EVENT, DEMO_CLASS, SELECTION_CLASS, SELECTION_BG, SELECTION_TEXT, STUDIO_SELECTOR, STUDIO_OPEN_CLASS, MODAL_OPEN_CLASS, IN_MODAL_SELECTOR, FLEX_OR_GRID_DISPLAY, DARK_SURFACE_RGB, LIGHT_SURFACE_RGB, VERIFIED_MEASURE_OPTS, UPSTREAM_AFFINITY;
var init_caret_lite = __esm({
  "src/caret-lite.js"() {
    init_caret_measure();
    init_cursor_smith();
    init_settings();
    init_theme();
    DIAG_REASONS = Object.freeze({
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
      SUSPENDED: "Roam Caret is suspended."
    });
    RECENT_OUTCOMES_MAX = 8;
    MAX_FIELD_LABEL = 40;
    CHAT_CONTAINER_SELECTOR = ".rm-ai-chat, .roam-ai-chat, [class*='ai-chat'], [class*='chat-panel'], [data-testid*='chat']";
    COMMAND_PALETTE_CLASS = "rm-command-palette";
    COMMAND_PALETTE_SELECTOR = `.${COMMAND_PALETTE_CLASS}`;
    PALETTE_PORTAL_CLASS = "rm-modal-portal--command-palette";
    MODAL_PORTAL_ID = "rm-modal-portal";
    IN_PALETTE_SELECTOR = `${COMMAND_PALETTE_SELECTOR}, .${PALETTE_PORTAL_CLASS}`;
    CARET_BOX_MARGIN_PX = 8;
    SETTLE_STABLE_FRAMES = 4;
    SETTLE_MAX_MS = 1e3;
    MOVING_KEYS = /* @__PURE__ */ new Set(["Alt", "Control", "Meta", "Enter", "Escape"]);
    BASE_Z_INDEX = 40;
    TOP_LAYER_SELECTORS = ["dialog:modal", ":popover-open", ":fullscreen"];
    CAMERA_EVENT = "plexus-diagram:camera";
    DEMO_CLASS = "cs-lite-demo";
    SELECTION_CLASS = "cs-sel";
    SELECTION_BG = "--cs-selection";
    SELECTION_TEXT = "--cs-selection-text";
    STUDIO_SELECTOR = ".cs-studio";
    STUDIO_OPEN_CLASS = "cs-studio-open";
    MODAL_OPEN_CLASS = "bp3-overlay-open";
    IN_MODAL_SELECTOR = `.bp3-overlay-content, .bp3-dialog, ${IN_PALETTE_SELECTOR}`;
    FLEX_OR_GRID_DISPLAY = /* @__PURE__ */ new Set(["flex", "inline-flex", "grid", "inline-grid"]);
    DARK_SURFACE_RGB = [24, 32, 38];
    LIGHT_SURFACE_RGB = [255, 255, 255];
    VERIFIED_MEASURE_OPTS = Object.freeze({ verified: true });
    UPSTREAM_AFFINITY = Object.freeze({ mode: "upstream" });
  }
});

// src/cursor-engine.js
var cursor_engine_exports = {};
__export(cursor_engine_exports, {
  CursorEngine: () => CursorEngine,
  blinkWakeMs: () => blinkWakeMs,
  caretCoords: () => caretCoords,
  draw: () => draw,
  drawBeamCaret: () => drawBeamCaret,
  getCaretClipRect: () => getCaretClipRect,
  hexToRgba: () => hexToRgba2,
  isTextCaretHost: () => isTextTarget,
  nextSchedule: () => nextSchedule
});
function isDemoElement(el2) {
  return !!el2?.classList?.contains?.("cs-demo") || String(el2?.className || "").split(/\s+/).includes("cs-demo");
}
function isDesktopAppDoc(doc) {
  try {
    if (doc.body && doc.body.classList.contains("is-desktop-app")) return true;
    const win = doc.defaultView || window;
    return /electron/i.test(String(win.navigator && win.navigator.userAgent || ""));
  } catch {
    return false;
  }
}
function caretCoords(e) {
  if (!e.measurer?.latest) return null;
  const rect = e.measurer.latest();
  if (!rect || rect.el?.isConnected === false) return null;
  const h2 = rect.height;
  const charWidth = rect.width;
  const scaleX = Number(rect.scaleX);
  const scaleY = Number(rect.scaleY);
  const sx = Number.isFinite(scaleX) && scaleX > 0 ? scaleX : 1;
  const sy = Number.isFinite(scaleY) && scaleY > 0 ? scaleY : 1;
  return {
    x: rect.x,
    top: rect.y,
    bottom: rect.y + h2,
    h: h2,
    w: (() => {
      const style = e.styleFor("cursorStyle");
      return style === "Line" || style === "Beam" ? scaledCaretWidth(e.styleFor("caretWidthPx"), sx, rect.devicePixelRatio) : charWidth;
    })(),
    actualCharWidth: charWidth,
    char: rect.glyph || "",
    pos: rect.pos ?? null,
    el: rect.el || null,
    textColor: rect.color || "#ffffff",
    fontSize: (parseFloat(rect.fontSize) || 14) * sy,
    fontFamily: rect.fontFamily || "inherit",
    focused: true
  };
}
function hexToRgba2(hex, alpha) {
  let h2 = (hex || "#39ff14").replace("#", "");
  if (h2.length === 3) h2 = h2.split("").map((c) => c + c).join("");
  const int = parseInt(h2, 16) || 0;
  return `rgba(${int >> 16 & 255}, ${int >> 8 & 255}, ${int & 255}, ${alpha})`;
}
function hexToRgb2(hex) {
  let h2 = (hex || "#ff963c").replace("#", "");
  if (h2.length === 3) h2 = h2.split("").map((c) => c + c).join("");
  const n = parseInt(h2, 16) || 0;
  return `${n >> 16 & 255}, ${n >> 8 & 255}, ${n & 255}`;
}
function hexToRgbTuple(hex) {
  let h2 = (hex || "#ffffff").replace("#", "");
  if (h2.length === 3) h2 = h2.split("").map((c) => c + c).join("");
  const int = parseInt(h2, 16) || 0;
  return [int >> 16 & 255, int >> 8 & 255, int & 255];
}
function lighten(c, f) {
  return Math.round(c + (255 - c) * f);
}
function hslToRgbString(h2, s, l) {
  const hue = (h2 % 360 + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(hue / 60 % 2 - 1));
  const m = l - c / 2;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hue < 60) {
    r1 = c;
    g1 = x;
    b1 = 0;
  } else if (hue < 120) {
    r1 = x;
    g1 = c;
    b1 = 0;
  } else if (hue < 180) {
    r1 = 0;
    g1 = c;
    b1 = x;
  } else if (hue < 240) {
    r1 = 0;
    g1 = x;
    b1 = c;
  } else if (hue < 300) {
    r1 = x;
    g1 = 0;
    b1 = c;
  } else {
    r1 = c;
    g1 = 0;
    b1 = x;
  }
  return `rgb(${Math.round((r1 + m) * 255)}, ${Math.round((g1 + m) * 255)}, ${Math.round((b1 + m) * 255)})`;
}
function invertColor(colorStr) {
  const nums = (colorStr || "").match(/[\d.]+/g);
  if (!nums || nums.length < 3) return "#000000";
  const [r, g, b] = nums.map(Number);
  return `rgb(${255 - r}, ${255 - g}, ${255 - b})`;
}
function shiftHue(hex, degrees) {
  if (!degrees) return hex;
  const [r, g, b] = hexToRgbTuple(hex).map((c) => c / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return hex;
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h2;
  if (max === r) h2 = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h2 = ((b - r) / d + 2) / 6;
  else h2 = ((r - g) / d + 4) / 6;
  return hslToHex((h2 * 360 + degrees) % 360, s, l);
}
function hslToHex(h2, s, l) {
  const str = hslToRgbString(h2, s, l);
  const [r, g, b] = (str.match(/\d+/g) || ["0", "0", "0"]).map(Number);
  return `#${(1 << 24 | r << 16 | g << 8 | b).toString(16).slice(1)}`;
}
function easeInOutSine(x) {
  return -(Math.cos(Math.PI * x) - 1) / 2;
}
function blinkAlphaAt(nowMs, speed, onOffBalance = 0.5) {
  if (speed <= 0) return 1;
  const period = 2500 / speed;
  const phase = nowMs % period / period;
  const fade = 0.15;
  const balance = Math.max(0.1, Math.min(0.9, onOffBalance));
  const hold = 1 - fade * 2;
  const p1 = hold * balance;
  const p2 = p1 + fade;
  const p3 = p2 + hold * (1 - balance);
  if (phase < p1) return 1;
  if (phase < p2) return 1 - easeInOutSine((phase - p1) / fade);
  if (phase < p3) return 0;
  return easeInOutSine((phase - p3) / fade);
}
function blinkWakeMs(nowMs, speed, onOffBalance = 0.5) {
  if (speed <= 0) return 0;
  const period = 2500 / speed;
  const phase = nowMs % period / period;
  const fade = 0.15;
  const balance = Math.max(0.1, Math.min(0.9, onOffBalance));
  const hold = 1 - fade * 2;
  const p1 = hold * balance;
  const p3 = p1 + fade + hold * (1 - balance);
  const next = phase < p1 ? p1 : phase < p3 ? p3 : 1;
  return Math.max(16, Math.ceil((next - phase) * period) + 4);
}
function heatColor(heat, baseHex) {
  const h2 = Math.max(0, Math.min(1, heat));
  const [br, bg, bb] = hexToRgbTuple(baseHex);
  const luma = 0.299 * br + 0.587 * bg + 0.114 * bb;
  const desatMix = 0.7;
  const dim = 0.55;
  const coldR = ((1 - desatMix) * br + desatMix * luma) * dim;
  const coldG = ((1 - desatMix) * bg + desatMix * luma) * dim;
  const coldB = ((1 - desatMix) * bb + desatMix * luma) * dim;
  const warm = [255, 140, 40];
  const hot = [255, 70, 30];
  const white = [255, 240, 200];
  let r;
  let g;
  let b;
  if (h2 < 0.5) {
    const t = h2 / 0.5;
    const e = easeInOutSine(t);
    r = coldR + (warm[0] - coldR) * e;
    g = coldG + (warm[1] - coldG) * e;
    b = coldB + (warm[2] - coldB) * e;
    const nudge = 1 - Math.abs(t - 0.5) * 2;
    r = r * (1 - 0.25 * nudge) + br * 0.25 * nudge;
    g = g * (1 - 0.25 * nudge) + bg * 0.25 * nudge;
    b = b * (1 - 0.25 * nudge) + bb * 0.25 * nudge;
  } else if (h2 < 0.85) {
    const t = (h2 - 0.5) / 0.35;
    r = warm[0] + (hot[0] - warm[0]) * t;
    g = warm[1] + (hot[1] - warm[1]) * t;
    b = warm[2] + (hot[2] - warm[2]) * t;
  } else {
    const t = (h2 - 0.85) / 0.15;
    r = hot[0] + (white[0] - hot[0]) * t;
    g = hot[1] + (white[1] - hot[1]) * t;
    b = hot[2] + (white[2] - hot[2]) * t;
  }
  return `#${(1 << 24 | Math.round(r) << 16 | Math.round(g) << 8 | Math.round(b)).toString(16).slice(1)}`;
}
function thunderRamp() {
  const pool = THUNDER_PALETTE.slice();
  const n = 2 + (Math.random() < 0.55 ? 1 : 0);
  const stops = [];
  for (let i = 0; i < n; i++) stops.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  return stops;
}
function thunderColorAt(stops, t) {
  if (stops.length === 1) return stops[0];
  const p = Math.max(0, Math.min(1, t)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(p));
  const f = p - i;
  const a = stops[i];
  const b = stops[i + 1];
  return [
    Math.round(a[0] + (b[0] - a[0]) * f),
    Math.round(a[1] + (b[1] - a[1]) * f),
    Math.round(a[2] + (b[2] - a[2]) * f)
  ];
}
function spawnLetterParticle(e, char, anchor) {
  if (!char || !char.trim() || !anchor) return;
  let color = e.getActiveColor() || anchor.textColor;
  if (e.styleFor("popRainbow")) {
    color = hslToRgbString(e._popRainbowHue || 0, 0.85, 0.6);
    e._popRainbowHue = ((e._popRainbowHue || 0) + 33) % 360;
  }
  e.particles.push({
    char,
    x: anchor.x + (anchor.w || anchor.actualCharWidth) / 2,
    y: anchor.top,
    vx: (Math.random() - 0.5) * 120,
    vy: -150 - Math.random() * 130,
    rotation: (Math.random() - 0.5) * 4,
    alpha: 1,
    fontSize: anchor.fontSize,
    fontFamily: anchor.fontFamily,
    color,
    start: performance.now()
  });
}
function spawnFlamePixels(e, anchor, disintegrate = false) {
  if (!e.settings.flameTrail || !anchor) return;
  const count = disintegrate ? Math.floor(10 + Math.random() * 8) : Math.floor(6 + Math.random() * 6);
  let [r, g, b] = hexToRgbTuple(e.getActiveColor() || "#39ff14");
  if (disintegrate) {
    r = 255 - r;
    g = 255 - g;
    b = 255 - b;
  }
  const anchorW = anchor.w || anchor.actualCharWidth || 8;
  const cx = anchor.x + anchorW / 2;
  const cy = anchor.top + anchor.h / 2;
  const now = performance.now();
  for (let i = 0; i < count; i++) {
    const pX = anchor.x + Math.random() * anchorW;
    const pY = anchor.top + Math.random() * anchor.h;
    const varR = Math.max(0, Math.min(255, r + Math.floor((Math.random() - 0.5) * 70)));
    const varG = Math.max(0, Math.min(255, g + Math.floor((Math.random() - 0.5) * 70)));
    const varB = Math.max(0, Math.min(255, b + Math.floor((Math.random() - 0.5) * 70)));
    let vx;
    let vy;
    if (disintegrate) {
      const dx = pX - cx;
      const dy = pY - cy;
      const len = Math.hypot(dx, dy) || 1;
      const speed = 30 + Math.random() * 25;
      vx = dx / len * speed;
      vy = dy / len * speed - 10;
    } else {
      vx = (Math.random() - 0.5) * 20;
      vy = 0;
    }
    e.flamePixels.push({
      x: pX,
      y: pY,
      vx,
      vy,
      size: 2.5 + Math.random() * 3,
      color: `rgb(${varR}, ${varG}, ${varB})`,
      r: varR,
      g: varG,
      b: varB,
      alpha: 1,
      start: now
    });
  }
}
function maybeSpawnSpeedDemonSparks(e) {
  if (e.heat < 0.4) return;
  if (e.flamePixels.length > 120) return;
  const now = performance.now();
  const gap = 70 - 55 * e.heat;
  if (now - (e._lastSparkT || 0) < gap) return;
  e._lastSparkT = now;
  const active = e.animActive;
  if (!active) return;
  const anchorW = active.w || active.actualCharWidth || 8;
  const baseCount = 1 + Math.floor(e.heat * 3);
  const qty = Math.max(0, e.styleFor("speedDemonSparkQuantity") ?? 1);
  const count = Math.round(baseCount * qty);
  const [hr, hg, hb] = hexToRgbTuple(heatColor(Math.min(1, e.heat + 0.1), e.getBaseColor()));
  for (let i = 0; i < count; i++) {
    const pX = active.x + Math.random() * anchorW;
    const pY = active.top + Math.random() * (active.h * 0.4);
    const varR = Math.max(0, Math.min(255, hr + Math.floor((Math.random() - 0.5) * 40)));
    const varG = Math.max(0, Math.min(255, hg + Math.floor((Math.random() - 0.5) * 30)));
    const varB = Math.max(0, Math.min(255, hb + Math.floor((Math.random() - 0.5) * 20)));
    e.flamePixels.push({
      x: pX,
      y: pY,
      vx: (Math.random() - 0.5) * 12,
      vy: -20 - Math.random() * 30 - e.heat * 20,
      size: 1.5 + Math.random() * 2,
      color: `rgb(${varR}, ${varG}, ${varB})`,
      // Cached channels: the comet tail needs r/g/b at custom alphas every
      // frame, and re-parsing the formatted string per spark per frame is
      // needless when we have the numbers right here.
      r: varR,
      g: varG,
      b: varB,
      alpha: 1,
      start: now,
      // Marks this as a Speed Demon spark rather than a pixel-trail
      // particle sharing the same pool, so only these grow a tail.
      spark: true
    });
  }
}
function maybeSpawnComboShower(e) {
  const s = e.settings;
  if (!s.comboEnabled || !s.comboShower) return;
  if (!e.animActive) return;
  if ((e.comboLevel || 0) < 0.5) return;
  if (e.flamePixels.length > 140) return;
  const now = performance.now();
  const gap = 120 - 70 * e.comboLevel;
  if (now - (e._lastComboSparkT || 0) < gap) return;
  e._lastComboSparkT = now;
  const active = e.animActive;
  const w = active.w || active.actualCharWidth || 8;
  const [sr, sg, sb] = e.sampleRamp(Math.random());
  const count = 1 + Math.floor(e.comboLevel * 3);
  for (let i = 0; i < count; i++) {
    const dir = Math.random() * Math.PI * 2;
    const speed = 25 + Math.random() * 55 * e.comboLevel;
    e.flamePixels.push({
      x: active.x + Math.random() * w,
      y: active.top + Math.random() * active.h,
      vx: Math.cos(dir) * speed,
      vy: Math.sin(dir) * speed - 15,
      size: 1.5 + Math.random() * 2.5,
      color: `rgb(${Math.round(sr)}, ${Math.round(sg)}, ${Math.round(sb)})`,
      r: Math.round(sr),
      g: Math.round(sg),
      b: Math.round(sb),
      alpha: 1,
      start: now
    });
  }
}
function stardustArmed(e) {
  const s = e.settings;
  if (!s.stardustEnabled) return false;
  if (!e.animActive) return false;
  if (s.stardustAlwaysOn) return true;
  const idleFor = performance.now() - (e._lastActivityT || 0);
  return idleFor >= Math.max(0, s.stardustDelayMs ?? 2e3);
}
function maybeSpawnStardust(e) {
  if (!stardustArmed(e)) return;
  if (e.stardust.length >= 60) return;
  const now = performance.now();
  const rate = Math.max(0.1, e.settings.stardustRate ?? 1);
  if (now - (e._lastStardustT || 0) < 320 / rate) return;
  e._lastStardustT = now;
  const active = e.animActive;
  const anchorW = active.w || active.actualCharWidth || 8;
  const [sr, sg, sb] = e.sampleRamp(Math.random());
  const vary = /* @__PURE__ */ __name2((c) => Math.max(0, Math.min(255, Math.round(c + (Math.random() - 0.5) * 50))), "vary");
  const orbit = !!e.settings.stardustOrbit;
  const meanRadius = Math.max(6, e.settings.stardustOrbitRadius ?? 22);
  e.stardust.push({
    // Across the caret's width, biased to its upper half, so motes read as
    // coming off the cursor rather than out of the line below it.
    x: active.x + Math.random() * anchorW,
    y: active.top + Math.random() * active.h * 0.6,
    vy: -8 - Math.random() * 14,
    sway: 2 + Math.random() * 5,
    swaySpeed: 0.6 + Math.random() * 0.9,
    phase: Math.random() * Math.PI * 2,
    twinkleSpeed: 2 + Math.random() * 3,
    size: 1 + Math.random() * 1.5,
    life: 2.2 + Math.random() * 2.2,
    color: `rgb(${vary(sr)}, ${vary(sg)}, ${vary(sb)})`,
    start: now,
    orbit,
    // Anchor refreshed from the live caret each frame so the swarm follows.
    // Seeded here so a mote outliving its caret keeps circling the last
    // known spot instead of jumping to the origin.
    ax: active.x + anchorW / 2,
    ay: active.top + active.h / 2,
    radius: meanRadius * (0.55 + Math.random() * 0.75),
    // Slower the wider the orbit, so the swarm isn't a rigid disc rotating
    // as one piece. Unhurried on purpose — fast reads as agitated.
    angSpeed: (Math.random() < 0.5 ? -1 : 1) * (0.32 + Math.random() * 0.55) * (22 / meanRadius),
    wobbleSpeed: 0.5 + Math.random() * 1.2,
    // Flattened orbits read as perspective rather than flat rings.
    squash: 0.45 + Math.random() * 0.4
  });
}
function boltPath(x0, y0, x1, y1, jitter) {
  let pts = [{ x: x0, y: y0 }, { x: x1, y: y1 }];
  let amp = jitter;
  for (let pass = 0; pass < THUNDER_PASSES; pass++) {
    const next = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const off = (Math.random() - 0.5) * 2 * amp;
      next.push({ x: (a.x + b.x) / 2 + -dy / len * off, y: (a.y + b.y) / 2 + dx / len * off });
      next.push(b);
    }
    pts = next;
    amp *= 0.55;
  }
  return pts;
}
function pixelateBolt(pts, cell, seen, t0, t1) {
  const out = [];
  const segs = pts.length - 1;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.max(1, Math.ceil(dist / (cell * 0.7)));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const gx = Math.round((a.x + (b.x - a.x) * t) / cell) * cell;
      const gy = Math.round((a.y + (b.y - a.y) * t) / cell) * cell;
      const key = gx + "," + gy;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ x: gx, y: gy, t: t0 + (i - 1 + t) / segs * (t1 - t0) });
    }
  }
  return out;
}
function spawnThunderbolt(e, target) {
  if (!e.settings.flameTrail || !e.settings.thunderstrike) return;
  if (!target) return;
  while (e.thunderbolts.length >= THUNDER_MAX_LIVE) e.thunderbolts.shift();
  const w = target.w || target.actualCharWidth || 8;
  const tx = target.x + w / 2;
  const ty = target.top;
  const angle = (Math.random() - 0.5) * 2 * THUNDER_MAX_ANGLE;
  const clipTop = e._clipTop ?? 0;
  const rise = Math.max(THUNDER_MIN_REACH, ty - clipTop + 80);
  const reach = rise / Math.max(0.35, Math.cos(angle));
  const ox = tx + Math.sin(angle) * reach;
  const oy = ty - Math.cos(angle) * reach;
  const cell = Math.max(1, Math.round(e.settings.thunderstrikeSize ?? 2));
  const jitter = reach * 0.09;
  const seen = /* @__PURE__ */ new Set();
  const main = boltPath(ox, oy, tx, ty, jitter);
  let cells = pixelateBolt(main, cell, seen, 0, 1);
  const forks = (Math.random() < 0.75 ? 1 : 0) + (Math.random() < 0.2 ? 1 : 0);
  for (let f = 0; f < forks; f++) {
    const ft = 0.15 + Math.random() * 0.4;
    const at = main[Math.floor(main.length * ft)];
    if (!at) continue;
    const side = Math.random() < 0.5 ? -1 : 1;
    const spread = Math.max(-1.1, Math.min(1.1, angle + side * (0.45 + Math.random() * 0.55)));
    const len = reach * (0.15 + Math.random() * 0.18);
    cells = cells.concat(pixelateBolt(
      boltPath(at.x, at.y, at.x + Math.sin(spread) * len, at.y + Math.cos(spread) * len, len * 0.16),
      cell,
      seen,
      ft,
      Math.min(1, ft + 0.3)
    ));
  }
  cells = cells.filter((c) => c.y >= clipTop - cell);
  if (!cells.length) return;
  const ramp = thunderRamp();
  const bands = [];
  for (let i = 0; i < THUNDER_BANDS; i++) {
    const [br, bg, bb] = thunderColorAt(ramp, i / (THUNDER_BANDS - 1));
    bands.push({
      r: br,
      g: bg,
      b: bb,
      cr: lighten(br, 0.45),
      cg: lighten(bg, 0.45),
      cb: lighten(bb, 0.45),
      /** @type {any[]} */
      cells: []
    });
  }
  for (const c of cells) {
    const i = Math.max(0, Math.min(THUNDER_BANDS - 1, Math.round(c.t * (THUNDER_BANDS - 1))));
    bands[i].cells.push(c);
  }
  const usedBands = bands.filter((x) => x.cells.length > 0);
  const [er, eg, eb] = thunderColorAt(ramp, 1);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const c of cells) {
    if (c.x < minX) minX = c.x;
    if (c.y < minY) minY = c.y;
    if (c.x > maxX) maxX = c.x;
    if (c.y > maxY) maxY = c.y;
  }
  const now = performance.now();
  e.thunderbolts.push({
    bands: usedBands,
    cell,
    tx,
    ty,
    minX,
    minY,
    maxX,
    maxY,
    // Sized off the caret, not the block size: at the finest setting a flash
    // a few blocks wide would be invisible, and the strike has to be seen
    // to land.
    flash: Math.max(cell * 2, (target.h || 16) * 0.4),
    er,
    eg,
    eb,
    // Real lightning is several discharges down one channel, so the bolt
    // steps between discrete brightness levels instead of fading smoothly.
    // Rolled at spawn — a per-frame random would beat against the frame rate
    // and turn a strobe into mush. Step 0 is forced full (the strike is the
    // brightest moment) and the floor is high, so it reads as a shimmer down
    // the channel rather than the bolt switching on and off.
    flicker: Array.from({ length: 8 }, (_, i) => i === 0 ? 1 : 0.6 + Math.random() * 0.4),
    start: now
  });
  const sparks = 3 + Math.floor(Math.random() * 3);
  const sparkColor = `rgb(${lighten(er, 0.45)}, ${lighten(eg, 0.45)}, ${lighten(eb, 0.45)})`;
  for (let i = 0; i < sparks; i++) {
    const dir = (Math.random() - 0.5) * Math.PI;
    const speed = 30 + Math.random() * 45;
    e.flamePixels.push({
      x: tx + (Math.random() - 0.5) * w,
      y: ty + Math.random() * (target.h || 16) * 0.4,
      vx: Math.sin(dir) * speed,
      vy: -Math.abs(Math.cos(dir)) * speed * 0.8,
      size: Math.max(1, cell * (0.5 + Math.random() * 0.5)),
      color: sparkColor,
      r: lighten(er, 0.45),
      g: lighten(eg, 0.45),
      b: lighten(eb, 0.45),
      alpha: 1,
      start: now
    });
  }
}
function drawThunderbolts(e) {
  if (!e.thunderbolts.length) return;
  const ctx = e.ctx;
  const now = performance.now();
  const opacity = Math.max(0, Math.min(1, e.settings.cursorOpacity ?? 1));
  const strength = Math.max(0.1, Math.min(1, e.settings.thunderstrikeStrength ?? 0.5));
  const halo = !!e.settings.glow;
  e.thunderbolts = e.thunderbolts.filter((b) => {
    const t = (now - b.start) / THUNDER_LIFE_MS;
    if (t >= 1) return false;
    const fade = t < 0.12 ? 1 : 1 - (t - 0.12) / 0.88;
    const step = Math.min(b.flicker.length - 1, Math.floor(t * b.flicker.length));
    const alpha = Math.max(0, fade * b.flicker[step] * opacity * strength);
    if (alpha <= 0.02) return true;
    const cell = b.cell;
    ctx.save();
    if (halo) {
      const pad2 = Math.max(1, cell * 0.75);
      for (const band of b.bands) {
        ctx.fillStyle = `rgba(${band.r}, ${band.g}, ${band.b}, ${alpha * 0.16})`;
        for (const c of band.cells) ctx.fillRect(c.x - pad2, c.y - pad2, cell + pad2 * 2, cell + pad2 * 2);
      }
    }
    for (const band of b.bands) {
      ctx.fillStyle = `rgba(${band.cr}, ${band.cg}, ${band.cb}, ${alpha})`;
      for (const c of band.cells) ctx.fillRect(c.x, c.y, cell, cell);
    }
    const flash = 1 - Math.min(1, t / 0.4);
    if (flash > 0) {
      const size = b.flash * (0.5 + flash);
      ctx.fillStyle = `rgba(${lighten(b.er, 0.45)}, ${lighten(b.eg, 0.45)}, ${lighten(b.eb, 0.45)}, ${alpha * flash * 0.4})`;
      ctx.fillRect(b.tx - size / 2, b.ty - size / 2, size, size);
    }
    ctx.restore();
    const pad = Math.max(8, cell * 3) + b.flash;
    e.markDirty(b.minX - pad, b.minY - pad, b.maxX - b.minX + cell + pad * 2, b.maxY - b.minY + cell + pad * 2);
    return true;
  });
}
function drawLetterParticles(e) {
  const ctx = e.ctx;
  const now = performance.now();
  e.particles = e.particles.filter((p) => {
    const elapsed = (now - p.start) / 1e3;
    if (elapsed > 0.45) return false;
    p.alpha = 1 - elapsed / 0.45;
    const curX = p.x + p.vx * elapsed;
    const curY = p.y + p.vy * elapsed + 0.5 * 320 * elapsed * elapsed;
    const curRot = p.rotation * elapsed * 5;
    const ext = (p.fontSize || 16) * 1.4;
    e.markDirty(curX - ext, curY - ext, ext * 2, ext * 2);
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.alpha);
    ctx.fillStyle = p.color;
    ctx.font = `bold ${p.fontSize * 0.9}px ${p.fontFamily}`;
    ctx.translate(curX, curY);
    ctx.rotate(curRot);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(p.char, 0, 0);
    ctx.restore();
    return true;
  });
}
function drawFlamePixels(e) {
  const ctx = e.ctx;
  const now = performance.now();
  const trailAmt = Math.max(0, e.styleFor("speedDemonSparkTrail") || 0);
  e.flamePixels = e.flamePixels.filter((p) => {
    const elapsed = (now - p.start) / 1e3;
    if (elapsed > 0.4) return false;
    p.alpha = 1 - Math.pow(elapsed / 0.4, 2);
    const curX = p.x + p.vx * elapsed;
    const curY = p.y + p.vy * elapsed;
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.alpha);
    if (p.spark && trailAmt > 0) {
      const speed = Math.hypot(p.vx, p.vy) || 1;
      const tailLen = trailAmt * (0.5 + Math.min(1, speed / 45) * 0.5);
      const tailX = curX - p.vx / speed * tailLen;
      const tailY = curY - p.vy / speed * tailLen;
      const lw = Math.max(1, p.size * 0.85);
      e.markDirty(
        Math.min(curX, tailX) - lw,
        Math.min(curY, tailY) - lw,
        Math.abs(tailX - curX) + lw * 2,
        Math.abs(tailY - curY) + lw * 2
      );
      const grad = ctx.createLinearGradient(curX, curY, tailX, tailY);
      grad.addColorStop(0, `rgba(${p.r}, ${p.g}, ${p.b}, 0.9)`);
      grad.addColorStop(1, `rgba(${p.r}, ${p.g}, ${p.b}, 0)`);
      ctx.strokeStyle = grad;
      ctx.lineWidth = lw;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(curX, curY);
      ctx.lineTo(tailX, tailY);
      ctx.stroke();
    }
    ctx.fillStyle = p.color;
    ctx.fillRect(curX, curY, p.size, p.size);
    e.markDirty(curX - 1, curY - 1, (p.size || 1) + 2, (p.size || 1) + 2);
    ctx.restore();
    return true;
  });
}
function paintMote(e, p, x, y, alpha) {
  const ctx = e.ctx;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = p.color;
  ctx.fillRect(x, y, p.size, p.size);
  ctx.restore();
  e.markDirty(x - 1, y - 1, p.size + 2, p.size + 2);
  return true;
}
function drawStardust(e) {
  if (!e.stardust.length) return;
  const now = performance.now();
  const opacity = Math.max(0, Math.min(1, e.settings.cursorOpacity ?? 1));
  e.stardust = e.stardust.filter((p) => {
    const elapsed = (now - p.start) / 1e3;
    if (elapsed > p.life) return false;
    const t = elapsed / p.life;
    const envelope = t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8;
    const twinkle = 0.72 + 0.28 * Math.sin(elapsed * p.twinkleSpeed + p.phase);
    const alpha = Math.max(0, envelope * twinkle * opacity);
    if (alpha <= 0.01) return true;
    if (p.orbit) {
      const anchor = e.animActive;
      if (anchor) {
        p.ax = anchor.x + (anchor.w || anchor.actualCharWidth || 8) / 2;
        p.ay = anchor.top + anchor.h / 2;
      }
      const ang = p.phase + elapsed * p.angSpeed;
      const r = p.radius * (1 + Math.sin(elapsed * p.wobbleSpeed + p.phase) * 0.15);
      return paintMote(e, p, p.ax + Math.cos(ang) * r, p.ay + Math.sin(ang) * r * p.squash, alpha);
    }
    return paintMote(
      e,
      p,
      p.x + Math.sin(elapsed * p.swaySpeed + p.phase) * p.sway,
      p.y + p.vy * elapsed,
      alpha
    );
  });
}
function gradientStops(e) {
  const s = e.settings;
  const n = Math.max(2, Math.min(4, Math.round(s.gradientCount || 2)));
  const prefix = e.isDarkTheme() ? "gradientDark" : "gradientLight";
  const out = [];
  for (let i = 1; i <= n; i++) {
    let hex = s[prefix + i];
    if (s.speedDemon && e.heat > 0) hex = e.heatColorFor(e.heat, hex);
    out.push(hex);
  }
  return out;
}
function sampleRamp(e, pos, cyclic = false) {
  if (!e.settings.gradientEnabled) return hexToRgbTuple(e.getActiveColor() || "#39ff14");
  const stops = gradientStops(e);
  const lerp = /* @__PURE__ */ __name2((a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f], "lerp");
  if (cyclic) {
    const wrapped = (pos % 1 + 1) % 1;
    const p2 = wrapped * stops.length;
    const i2 = Math.floor(p2) % stops.length;
    const j = (i2 + 1) % stops.length;
    return lerp(hexToRgbTuple(stops[i2]), hexToRgbTuple(stops[j]), p2 - Math.floor(p2));
  }
  const p = Math.max(0, Math.min(1, pos)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(p));
  return lerp(hexToRgbTuple(stops[i]), hexToRgbTuple(stops[i + 1]), p - i);
}
function createCursorGradient(e, x, y, w, h2, alpha) {
  const ctx = e.ctx;
  const stops = gradientStops(e);
  const horizontal = w > h2;
  const span = horizontal ? w : h2;
  if (!(span > 0)) return hexToRgba2(stops[0], alpha);
  const grad = horizontal ? ctx.createLinearGradient(x, y, x + w, y) : ctx.createLinearGradient(x, y, x, y + h2);
  for (let i = 0; i < stops.length; i++) {
    const [r, g, b] = hexToRgbTuple(stops[i]);
    grad.addColorStop(i / (stops.length - 1), `rgba(${r}, ${g}, ${b}, ${alpha})`);
  }
  return grad;
}
function cursorPaint(e, x, y, w, h2, color, alpha) {
  if (!e.settings.gradientEnabled) return hexToRgba2(color, alpha);
  return createCursorGradient(e, x, y, w, h2, alpha);
}
function createEnergyGradient(e, x, y, w, h2, baseColor, alpha) {
  const ctx = e.ctx;
  const speed = e.settings.energySpeed ?? 1;
  const t = performance.now() / 1e3 * speed;
  const base = hexToRgbTuple(baseColor);
  const rampOn = !!e.settings.gradientEnabled;
  const aurora = rampOn && !!e.settings.energyAurora;
  const grad = ctx.createLinearGradient(x + w / 2, y + h2, x + w / 2, y);
  const stops = aurora ? 20 : rampOn ? 12 : 6;
  for (let i = 0; i <= stops; i++) {
    const pos = i / stops;
    const pulse = 0.5 + 0.5 * Math.sin((pos - t * 0.6) * Math.PI * 2);
    let bs;
    if (aurora) {
      const warp = Math.sin(pos * 3.1 + t * 0.85) * 0.26 + Math.sin(pos * 5.7 - t * 0.55) * 0.14 + Math.sin(pos * 1.3 + t * 1.25) * 0.2;
      const near = sampleRamp(e, pos - t * 0.3 + warp, true);
      const far = sampleRamp(e, pos * 0.45 + t * 0.17 + 0.37, true);
      const mix = (0.5 + 0.5 * Math.sin(pos * 2.3 + t * 0.7)) * 0.6;
      bs = [
        near[0] + (far[0] - near[0]) * mix,
        near[1] + (far[1] - near[1]) * mix,
        near[2] + (far[2] - near[2]) * mix
      ];
    } else {
      bs = rampOn ? sampleRamp(e, pos - t * 0.35, true) : base;
    }
    let r = bs[0];
    let g = bs[1];
    let b = bs[2];
    const punch = aurora ? 0.45 : 1;
    if (pulse > 0.5) {
      const k = (pulse - 0.5) * 2 * punch;
      r += (255 - r) * k * 0.55;
      g += (255 - g) * k * 0.55;
      b += (255 - b) * k * 0.55;
    } else {
      const k = (0.5 - pulse) * 2 * punch;
      r -= r * k * 0.45;
      g -= g * k * 0.45;
      b -= b * k * 0.45;
    }
    if (!rampOn) {
      const shift = 14;
      r += Math.sin(t * 0.7 + pos * 6) * shift;
      g += Math.sin(t * 0.7 + pos * 6 + 2.1) * shift;
      b += Math.sin(t * 0.7 + pos * 6 + 4.2) * shift;
    }
    r = Math.max(0, Math.min(255, Math.round(r)));
    g = Math.max(0, Math.min(255, Math.round(g)));
    b = Math.max(0, Math.min(255, Math.round(b)));
    grad.addColorStop(pos, `rgba(${r}, ${g}, ${b}, ${alpha})`);
  }
  return grad;
}
function blinkPhase(e, now) {
  if (!e.settings.blinkingEnabled) return 1;
  let holdMs = 0;
  if (e.settings.smoothEnabled && e.settings.smoothStopBlinking) holdMs = 450;
  const delayMs = Math.max(0, e.settings.blinkDelayMs ?? 0);
  if (delayMs > holdMs) holdMs = delayMs;
  if (holdMs > 0 && now - e.lastMoveTime < holdMs) return 1;
  return blinkAlphaAt(now, Math.max(0, e.settings.blinkSpeed), e.settings.blinkOnOffBalance ?? 0.5);
}
function blinkAlpha(e, now) {
  if (e.settings.blinkBreathing) return 1;
  return blinkPhase(e, now);
}
function breathScale(e, now) {
  if (!e.settings.blinkingEnabled || !e.settings.blinkBreathing) return 1;
  const depth = Math.max(0, Math.min(0.9, e.settings.blinkBreathDepth ?? 0.2));
  return 1 - depth * (1 - blinkPhase(e, now));
}
function underlineThickness(e, lineHeight) {
  const h2 = Math.max(1, Math.round(lineHeight || 0));
  const px2 = e.settings.underlineWidthPx || 0;
  if (px2 > 0) return Math.max(1, Math.min(Math.round(px2), h2));
  return Math.max(2, Math.round(h2 * 0.15));
}
function forEachTrailPoint(e, cb) {
  if (!e.settings.crtEffect) return;
  const now = performance.now();
  const fade = Math.max(50, e.settings.trailFadeMs);
  for (const p of e.trail) {
    const age = (now - p.t) / fade;
    const alpha = Math.max(0, 1 - age) * 0.55;
    if (alpha > 0.02) {
      e.markDirty(p.x - 14, p.y - 14, p.w + 28, p.h + 28);
      cb(p, alpha);
    }
  }
}
function fillCursorShape(e, ctx, rx, ry, rw, rh) {
  const corners = e.smearCorners() || {
    tl: { x: rx, y: ry },
    tr: { x: rx + rw, y: ry },
    br: { x: rx + rw, y: ry + rh },
    bl: { x: rx, y: ry + rh }
  };
  ctx.beginPath();
  ctx.moveTo(corners.tl.x, corners.tl.y);
  ctx.lineTo(corners.tr.x, corners.tr.y);
  ctx.lineTo(corners.br.x, corners.br.y);
  ctx.lineTo(corners.bl.x, corners.bl.y);
  ctx.closePath();
  ctx.fill();
}
function applyCaretGlow(e, ctx, color, alpha, opacity) {
  if (!e.settings.glow) return;
  const boost = comboGlow(e);
  const glowAlpha = Math.min(1, (0.3 + boost * 0.7) * alpha * opacity);
  ctx.shadowColor = typeof color === "string" && color.startsWith("#") ? hexToRgba2(color, glowAlpha) : color;
  ctx.shadowBlur = (8 + boost * 14) * alpha;
}
function drawLineCaret(e, isUnderline) {
  const ctx = e.ctx;
  const settings = e.settings;
  const active = e.animActive;
  const now = performance.now();
  const trailColor = e.getActiveColor();
  const opacity = Math.max(0, Math.min(1, settings.cursorOpacity ?? 1)) * e.idleAlpha();
  forEachTrailPoint(e, (p, alpha2) => {
    if (isUnderline) {
      const uThickness = underlineThickness(e, p.h);
      const ty = p.y + p.h - uThickness;
      ctx.fillStyle = cursorPaint(e, p.x, ty, p.w, uThickness, trailColor, alpha2 * opacity);
      ctx.fillRect(p.x, ty, p.w, uThickness);
    } else {
      ctx.fillStyle = cursorPaint(e, p.x, p.y, p.w, p.h, trailColor, alpha2 * opacity);
      ctx.fillRect(p.x, p.y, p.w, p.h);
    }
  });
  if (!active) return;
  const alpha = blinkAlpha(e, now);
  const color = e.getActiveColor() || active.textColor || "#ffffff";
  ctx.save();
  applyCaretGlow(e, ctx, color, alpha, opacity);
  let rx;
  let ry;
  let rw;
  let rh;
  if (isUnderline) {
    const uThickness = underlineThickness(e, active.h);
    rx = active.x;
    ry = active.top + active.h - uThickness;
    rw = active.actualCharWidth;
    rh = uThickness;
  } else {
    rx = active.x;
    ry = active.top;
    rw = active.w;
    rh = active.h;
  }
  ctx.fillStyle = settings.energyEffect ? createEnergyGradient(e, rx, ry, rw, rh, color, 0.9 * alpha * opacity) : cursorPaint(e, rx, ry, rw, rh, color, 0.9 * alpha * opacity);
  fillCursorShape(e, ctx, rx, ry, rw, rh);
  if (!isUnderline && settings.lineSerifs) {
    const stem = rw;
    const serifThickness = Math.max(1, Math.round(stem * 0.9));
    const charW = active.actualCharWidth;
    const rawSpan = charW && charW > 0 ? charW : stem * 7;
    const serifSpan = Math.max(stem * 3, Math.min(rawSpan, stem * 10));
    const serifX = active.x + stem / 2 - serifSpan / 2;
    ctx.fillRect(serifX, active.top, serifSpan, serifThickness);
    ctx.fillRect(serifX, active.top + active.h - serifThickness, serifSpan, serifThickness);
  }
  ctx.restore();
}
function beamRect(x, top, lineH, caretW) {
  const rw = caretW ?? 3;
  const rh = Math.max(2, lineH * 0.82);
  return {
    rx: x - rw / 2,
    ry: top + (lineH - rh) / 2,
    rw,
    rh
  };
}
function fillBeamShape(ctx, rx, ry, rw, rh) {
  const r = BEAM_RADIUS;
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(rx, ry, rw, rh, r);
  } else {
    const rad = Math.min(r, rw / 2, rh / 2);
    ctx.beginPath();
    ctx.moveTo(rx + rad, ry);
    ctx.lineTo(rx + rw - rad, ry);
    ctx.quadraticCurveTo(rx + rw, ry, rx + rw, ry + rad);
    ctx.lineTo(rx + rw, ry + rh - rad);
    ctx.quadraticCurveTo(rx + rw, ry + rh, rx + rw - rad, ry + rh);
    ctx.lineTo(rx + rad, ry + rh);
    ctx.quadraticCurveTo(rx, ry + rh, rx, ry + rh - rad);
    ctx.lineTo(rx, ry + rad);
    ctx.quadraticCurveTo(rx, ry, rx + rad, ry);
    ctx.closePath();
  }
  ctx.fill();
}
function drawBeamCaret(e) {
  const ctx = e.ctx;
  const settings = e.settings;
  const active = e.animActive;
  const now = performance.now();
  const trailColor = e.getActiveColor();
  const opacity = Math.max(0, Math.min(1, settings.cursorOpacity ?? 1)) * e.idleAlpha();
  const caretW = e.styleFor("caretWidthPx") ?? 3;
  forEachTrailPoint(e, (p, alpha2) => {
    const { rx: rx2, ry: ry2, rw: rw2, rh: rh2 } = beamRect(p.x, p.y, p.h, p.w || caretW);
    ctx.fillStyle = cursorPaint(e, rx2, ry2, rw2, rh2, trailColor, alpha2 * opacity);
    fillBeamShape(ctx, rx2, ry2, rw2, rh2);
  });
  if (!active) return;
  const alpha = blinkAlpha(e, now);
  const color = e.getActiveColor() || active.textColor || "#ffffff";
  ctx.save();
  applyCaretGlow(e, ctx, color, alpha, opacity);
  const { rx, ry, rw, rh } = beamRect(active.x, active.top, active.h, caretW);
  ctx.fillStyle = settings.energyEffect ? createEnergyGradient(e, rx, ry, rw, rh, color, 0.9 * alpha * opacity) : cursorPaint(e, rx, ry, rw, rh, color, 0.9 * alpha * opacity);
  fillBeamShape(ctx, rx, ry, rw, rh);
  ctx.restore();
}
function drawBoxCaret(e) {
  const ctx = e.ctx;
  const settings = e.settings;
  const now = performance.now();
  const color = e.getActiveColor();
  const opacity = Math.max(0, Math.min(1, settings.cursorOpacity ?? 1)) * e.idleAlpha();
  const hollow = e.styleFor("boxHollow");
  const strokeW = hollow ? Math.max(1, Math.min(8, settings.boxHollowWidth || 2)) : 0;
  forEachTrailPoint(e, (p, alpha2) => {
    if (hollow) {
      ctx.strokeStyle = cursorPaint(e, p.x, p.y, p.w, p.h, color, alpha2 * opacity);
      ctx.lineWidth = strokeW;
      const inset = strokeW / 2;
      ctx.strokeRect(p.x + inset, p.y + inset, Math.max(0, p.w - strokeW), Math.max(0, p.h - strokeW));
    } else {
      ctx.fillStyle = cursorPaint(e, p.x, p.y, p.w, p.h, color, alpha2 * opacity);
      ctx.fillRect(p.x, p.y, p.w, p.h);
    }
  });
  const active = e.animActive;
  if (!active || !(active.w > 0) || !(active.h > 0)) return;
  const showGlyph = active.w >= 3 || active.h >= 8;
  const alpha = blinkAlpha(e, now);
  const renderW = active.w;
  ctx.save();
  applyCaretGlow(e, ctx, color, alpha, opacity);
  const paintStyle = settings.energyEffect ? createEnergyGradient(e, active.x, active.top, renderW, active.h, color, 0.9 * alpha * opacity) : cursorPaint(e, active.x, active.top, renderW, active.h, color, 0.9 * alpha * opacity);
  if (hollow) {
    const corners = e.smearCorners() || {
      tl: { x: active.x, y: active.top },
      tr: { x: active.x + renderW, y: active.top },
      br: { x: active.x + renderW, y: active.top + active.h },
      bl: { x: active.x, y: active.top + active.h }
    };
    ctx.strokeStyle = paintStyle;
    ctx.lineWidth = strokeW;
    ctx.lineJoin = "miter";
    ctx.beginPath();
    ctx.moveTo(corners.tl.x, corners.tl.y);
    ctx.lineTo(corners.tr.x, corners.tr.y);
    ctx.lineTo(corners.br.x, corners.br.y);
    ctx.lineTo(corners.bl.x, corners.bl.y);
    ctx.closePath();
    ctx.stroke();
  } else {
    ctx.fillStyle = paintStyle;
    fillCursorShape(e, ctx, active.x, active.top, renderW, active.h);
  }
  ctx.restore();
  const displayChar = e.pending ? e.pending.holdChar : active.holdChar || active.char;
  if (showGlyph && !hollow && settings.showChar && displayChar) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, 0.3 + alpha * 0.7);
    ctx.fillStyle = invertColor(active.textColor);
    ctx.font = `${active.fontSize}px ${active.fontFamily}`;
    const metrics = ctx.measureText(displayChar);
    const ascent = metrics.fontBoundingBoxAscent ?? metrics.actualBoundingBoxAscent ?? active.fontSize * 0.8;
    const descent = metrics.fontBoundingBoxDescent ?? metrics.actualBoundingBoxDescent ?? active.fontSize * 0.2;
    const leading = active.h - (ascent + descent);
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(displayChar, active.x + renderW / 2, active.top + ascent + leading / 2);
    ctx.restore();
  }
}
function comboGlow(e) {
  if (!e.settings.comboEnabled || !e.settings.comboGlow) return 0;
  return e.comboLevel || 0;
}
function drawGhost(e) {
  const g = e._ghost;
  if (!e.settings.ghostEnabled || !g) return;
  if (Math.abs(g.x - e.animActive.x) < 0.5 && Math.abs(g.top - e.animActive.top) < 0.5) return;
  const ctx = e.ctx;
  const alpha = Math.max(0, Math.min(1, e.settings.ghostOpacity ?? 0.3)) * e.idleAlpha();
  if (alpha <= 0.01) return;
  const isUnderline = e.styleFor("cursorStyle") === "Underline";
  const h2 = isUnderline ? underlineThickness(e, g.h) : g.h;
  const y = isUnderline ? g.top + g.h - h2 : g.top;
  const w = isUnderline ? e.animActive.actualCharWidth || g.w : g.w;
  ctx.save();
  ctx.fillStyle = hexToRgba2(e.getActiveColor() || "#39ff14", alpha);
  ctx.fillRect(g.x, y, w, h2);
  ctx.restore();
  e.markDirty(g.x - 4, y - 4, w + 8, h2 + 8);
}
function draw(e) {
  const ctx = e.ctx;
  if (!ctx || !e.canvas) return;
  const win = e.canvas.ownerDocument.defaultView || window;
  const vw = win.innerWidth;
  const vh = win.innerHeight;
  if (!DIRTY_RECT_CLEAR || e._dirtyFull) {
    ctx.clearRect(0, 0, vw, vh);
    e._dirtyFull = false;
  } else if (e._dirtyPrev) {
    const p = e._dirtyPrev;
    ctx.clearRect(p.x, p.y, p.w, p.h);
  }
  e._dirty = null;
  const shake = e.shakeOffset();
  if (shake) {
    ctx.save();
    ctx.translate(shake.x, shake.y);
    e._dirtyFull = true;
  }
  drawGhost(e);
  drawLetterParticles(e);
  drawStardust(e);
  drawFlamePixels(e);
  drawThunderbolts(e);
  const a = e.animActive;
  if (a) {
    let x0 = a.x;
    let y0 = a.top;
    let x1 = a.x + Math.max(a.w || 0, a.actualCharWidth || 0);
    let y1 = a.top + (a.h || 0);
    const q = e.smearQuad;
    if (q) {
      for (const k in q) {
        if (q[k].x < x0) x0 = q[k].x;
        if (q[k].y < y0) y0 = q[k].y;
        if (q[k].x > x1) x1 = q[k].x;
        if (q[k].y > y1) y1 = q[k].y;
      }
    }
    const pad = 24 + Math.max(0, e.settings.caretWidthPx || 0);
    e.markDirty(x0 - pad, y0 - pad, x1 - x0 + pad * 2, y1 - y0 + pad * 2);
  }
  const breath = a ? breathScale(e, performance.now()) : 1;
  const breathing = breath < 0.999;
  if (breathing) {
    const cx = a.x + Math.max(a.w || 0, a.actualCharWidth || 0) / 2;
    const cy = a.top + (a.h || 0) / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(breath, breath);
    ctx.translate(-cx, -cy);
  }
  switch (e.styleFor("cursorStyle")) {
    case "Line":
      drawLineCaret(e, false);
      break;
    case "Underline":
      drawLineCaret(e, true);
      break;
    case "Beam":
      drawBeamCaret(e);
      break;
    default:
      drawBoxCaret(e);
      break;
  }
  if (breathing) ctx.restore();
  if (shake) ctx.restore();
  const d = e._dirty;
  if (!d) {
    e._dirtyPrev = null;
    return;
  }
  const cx0 = Math.max(0, Math.floor(d.x0) - 2);
  const cy0 = Math.max(0, Math.floor(d.y0) - 2);
  const cx1 = Math.min(vw, Math.ceil(d.x1) + 2);
  const cy1 = Math.min(vh, Math.ceil(d.y1) + 2);
  e._dirtyPrev = cx1 > cx0 && cy1 > cy0 ? { x: cx0, y: cy0, w: cx1 - cx0, h: cy1 - cy0 } : null;
}
function ensureCanvas(e) {
  const doc = e._doc || document;
  if (e.canvasWrapper && e.canvasWrapper.isConnected) return;
  const wrap = doc.createElement("div");
  wrap.className = WRAP_CLASS;
  wrap.style.zIndex = String(e.zIndex || 40);
  e._demoLayer = false;
  const host = doc.body;
  host.appendChild(wrap);
  const canvas = doc.createElement("canvas");
  canvas.className = CANVAS_CLASS;
  wrap.appendChild(canvas);
  e.canvasWrapper = wrap;
  e.canvas = canvas;
  e.ctx = canvas.getContext("2d");
  e._lastWrapperRect = "";
  resizeCanvas(e);
}
function destroyCanvas(e) {
  try {
    e.canvasWrapper?.remove();
  } catch {
  }
  e.canvasWrapper = null;
  e.canvas = null;
  e.ctx = null;
  e._lastWrapperRect = "";
}
function resizeCanvas(e) {
  if (!e.canvas || !e.ctx) return;
  const win = e.canvas.ownerDocument.defaultView || window;
  const dpr = win.devicePixelRatio || 1;
  const w = win.innerWidth;
  const h2 = win.innerHeight;
  e.canvas.style.width = w + "px";
  e.canvas.style.height = h2 + "px";
  e.canvas.width = Math.max(1, Math.round(w * dpr));
  e.canvas.height = Math.max(1, Math.round(h2 * dpr));
  e.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  e._dirty = null;
  e._dirtyPrev = null;
  e._dirtyFull = false;
}
function applyClipRect(e, r) {
  const wrap = e.canvasWrapper;
  if (!wrap || !r) return;
  const sig = `${Math.round(r.top)}|${Math.round(r.left)}|${Math.round(r.width)}|${Math.round(r.height)}`;
  if (sig === e._lastWrapperRect) return;
  e._lastWrapperRect = sig;
  wrap.style.top = r.top + "px";
  wrap.style.left = r.left + "px";
  wrap.style.width = Math.max(0, r.width) + "px";
  wrap.style.height = Math.max(0, r.height) + "px";
  if (e.canvas) {
    e.canvas.style.left = -r.left + "px";
    e.canvas.style.top = -r.top + "px";
  }
}
function isVisiblyRendered(el2) {
  if (!el2) return false;
  const win = el2.ownerDocument.defaultView || window;
  const cs = win.getComputedStyle(el2);
  if (cs.display === "none" || cs.visibility === "hidden") return false;
  if (parseFloat(cs.opacity) <= 0.01) return false;
  return true;
}
function chromeInsets(e, doc) {
  const c = e._chromeCache;
  if (c && c.doc === doc && (!c.tb || c.tb.isConnected !== false)) return c;
  const win = doc.defaultView || window;
  let top = 0;
  let topbarZ = 0;
  const vh = Number(win?.innerHeight);
  const bottom = Number.isFinite(vh) && vh > 0 ? vh : 0;
  const tb = doc.querySelector?.(".rm-topbar") || null;
  if (tb) {
    const b = tb.getBoundingClientRect();
    if (b.height > 0 && b.top <= b.height) top = Math.max(top, b.bottom);
    try {
      const st = win?.getComputedStyle?.(tb);
      if (st?.position && st.position !== "static") {
        const z = Number.parseInt(st.zIndex, 10);
        if (z > 0) topbarZ = z;
      }
    } catch {
    }
  }
  e._chromeCache = { doc, tb, top, bottom, topbarZ };
  return e._chromeCache;
}
function getFullViewportRect(e, doc) {
  const win = doc.defaultView || window;
  const vw = Number(win?.innerWidth);
  const { top, bottom } = chromeInsets(e, doc);
  if (!(vw > 0) || !(bottom > 0)) return null;
  if (bottom <= top) return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 };
  return { top, bottom, left: 0, right: vw, width: vw, height: bottom - top };
}
function shouldIgnoreTopbar(active, doc, topbarZ) {
  if (!active) return false;
  if (active.closest?.(".rm-topbar")) return true;
  const top = topLayerAncestor(active);
  if (top && top !== doc?.documentElement && top !== doc?.body) return true;
  if (isDemoElement(active)) return true;
  if (active.closest?.(ABOVE_TOPBAR_SELECTOR)) return true;
  const win = doc?.defaultView || globalThis;
  if (stackingZIndex(active, doc, win) > (topbarZ || 0)) return true;
  return false;
}
function resolveClipChain2(el2, fallbackDoc) {
  const chain = [];
  try {
    const doc = el2.ownerDocument || fallbackDoc;
    const win = doc.defaultView || window;
    let curPos = win.getComputedStyle(el2).position;
    if (curPos === "fixed") return chain;
    let node = el2.parentElement;
    let guard = 0;
    while (node && node !== doc.body && node !== doc.documentElement && guard++ < 24) {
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
function getCaretClipRect(e, doc, targetEl) {
  const active = targetEl || doc && doc.activeElement;
  if (!active || active === doc?.body || !targetEl && (active === e._keyNonHost || active.tagName && !isTextTarget(active))) return null;
  const win = doc.defaultView || window;
  const vw = Number(win?.innerWidth);
  const { top: chromeTop, bottom: chromeBottom, topbarZ } = chromeInsets(e, doc);
  if (!(vw > 0) || !(chromeBottom > 0)) return null;
  if (e._clipChainFor !== active) {
    e._clipChainFor = active;
    e._clipChain = resolveClipChain2(active, doc);
    e._clipIgnoreTopbar = shouldIgnoreTopbar(active, doc, topbarZ);
  }
  const chain = e._clipChain;
  const ignoreTopbar = !!e._clipIgnoreTopbar;
  const demo = isDemoElement(active);
  if (!demo && !ignoreTopbar && (!chain || !chain.length)) return null;
  let top = ignoreTopbar ? 0 : chromeTop;
  let left = 0;
  let bottom = chromeBottom;
  let right = vw;
  for (const el2 of demo ? [...chain || [], active] : chain || []) {
    if (el2.isConnected === false) {
      e._clipChainFor = null;
      return null;
    }
    const b = el2.getBoundingClientRect();
    if (b.top > top) top = b.top;
    if (b.left > left) left = b.left;
    if (b.bottom < bottom) bottom = b.bottom;
    if (b.right < right) right = b.right;
  }
  if (bottom <= top || right <= left) return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 };
  return { top, bottom, left, right, width: right - left, height: bottom - top };
}
function currentClipRect(e, targetEl) {
  const doc = e._doc || document;
  return getCaretClipRect(e, doc, targetEl) || getFullViewportRect(e, doc);
}
function installWakeListeners(e) {
  const doc = e._doc || document;
  const win = doc.defaultView || window;
  const onActivity = /* @__PURE__ */ __name2(() => e.markActivity(), "onActivity");
  const onCaretKeyOrSel = /* @__PURE__ */ __name2(() => {
    if (e.lastActive || e.measurer?.latest?.()) {
      e.markActivity();
    } else if (e.torchEngineActive) {
      e.wakeTorch();
    }
  }, "onCaretKeyOrSel");
  const onCaretActivity = /* @__PURE__ */ __name2(() => {
    e._frameClip = void 0;
    e._frameClipFor = null;
    if (e.lastActive || e.measurer?.latest?.()) {
      e.markActivity();
    } else if (e.torchEngineActive) {
      e.wakeTorch();
    }
  }, "onCaretActivity");
  const onMouseMove = /* @__PURE__ */ __name2((ev) => {
    e.mouseX = ev.clientX;
    e.mouseY = ev.clientY;
    e.lastMouseMove = Date.now();
    e.wakeTorch();
  }, "onMouseMove");
  const onFocusChange = /* @__PURE__ */ __name2(() => {
    e._keyHost = null;
    e._keyNonHost = null;
    e._frameClip = void 0;
    e._frameClipFor = null;
    e._lastPrintableKey = "";
    e._lastPrintableKeyT = 0;
    e._lastPrintableKeyEl = null;
    e._deletePending = 0;
    e._enterPending = 0;
    e.markActivity();
  }, "onFocusChange");
  const onKeyDown = /* @__PURE__ */ __name2((ev) => {
    const host = doc.activeElement;
    let inHost;
    if (host && host === e._keyHost) {
      inHost = isTextTarget(host);
    } else if (host && host === e._keyNonHost) {
      inHost = false;
    } else if (isCaretHost(host)) {
      e._keyHost = host;
      e._keyNonHost = null;
      inHost = true;
    } else {
      e._keyHost = null;
      e._keyNonHost = host && isTextTarget(host) ? host : null;
      inHost = false;
    }
    if (inHost || e.lastActive) e.markActivity();
    else if (e.torchEngineActive) e.wakeTorch();
    if (!inHost) return;
    if (ev.isComposing || ev.keyCode === 229) return;
    if (ev.metaKey || ev.ctrlKey) return;
    const k = ev.key;
    if (k === "Backspace" || k === "Delete") {
      e._deletePending = performance.now();
      e.kickShake();
    }
    if (k === "Enter") e._enterPending = performance.now();
    if (typeof k === "string" && k.length === 1) {
      e._lastPrintableKey = k;
      e._lastPrintableKeyT = performance.now();
      e._lastPrintableKeyEl = host;
    }
    const isTyping = !ev.repeat && (typeof k === "string" && k.length === 1 || k === "Backspace" || k === "Delete" || k === "Enter" || k === " " || k === "Spacebar" || k === "Tab");
    if (isTyping) {
      if (e.settings.speedDemon) {
        e.heat = Math.min(1, e.heat + 0.09 * (e.settings.speedDemonSensitivity ?? 1));
      }
      e.bumpCombo();
      playKeyClick(e);
    }
  }, "onKeyDown");
  const onResize = /* @__PURE__ */ __name2(() => {
    e._chromeCache = null;
    e._frameClip = void 0;
    e._frameClipFor = null;
    e._lastWrapperRect = "";
    e._lastOverlayRect = "";
    resizeCanvas(e);
    e.markActivity();
  }, "onResize");
  const onViewportResize = /* @__PURE__ */ __name2(() => {
    e._frameClip = void 0;
    e._frameClipFor = null;
    e.markActivity();
  }, "onViewportResize");
  const bound = [];
  const on = /* @__PURE__ */ __name2((target, type, fn, opts) => {
    if (!target) return;
    target.addEventListener(type, fn, opts);
    bound.push([target, type, fn, opts]);
  }, "on");
  const cap = { capture: true };
  const capPassive = { capture: true, passive: true };
  on(win, "keydown", onKeyDown, cap);
  on(win, "keyup", onCaretKeyOrSel, capPassive);
  on(win, "pointerdown", onCaretActivity, capPassive);
  on(win, "pointerup", onCaretActivity, capPassive);
  on(win, "mouseup", onCaretActivity, capPassive);
  on(win, "focusin", onFocusChange, capPassive);
  on(win, "focusout", onFocusChange, capPassive);
  on(win, "wheel", onCaretActivity, capPassive);
  on(win, "scroll", onCaretActivity, capPassive);
  on(win, "mousemove", onMouseMove, capPassive);
  on(win, "resize", onResize);
  on(win, "focus", onActivity);
  on(win, "blur", onActivity);
  on(doc, "selectionchange", onCaretKeyOrSel);
  on(win.visualViewport, "resize", onViewportResize, { passive: true });
  on(win.visualViewport, "scroll", onCaretActivity, { passive: true });
  return () => {
    for (const [target, type, fn, opts] of bound) {
      try {
        target.removeEventListener(type, fn, opts);
      } catch {
      }
    }
  };
}
function playKeyClick(e) {
  const s = e.settings;
  if (!s.soundEnabled) return;
  try {
    if (!e._audio) {
      const Ctor = (
        /** @type {any} */
        window.AudioContext || /** @type {any} */
        window.webkitAudioContext
      );
      if (!Ctor) return;
      e._audio = new Ctor();
    }
    const ctx = e._audio;
    if (ctx.state === "suspended") void ctx.resume();
    const now = ctx.currentTime;
    const vol = Math.max(0, Math.min(1, s.soundVolume ?? 0.15));
    const vary = 1 + (Math.random() - 0.5) * 2 * Math.max(0, Math.min(1, s.soundVariation ?? 0.25));
    const pitch = Math.max(0.2, (s.soundPitch ?? 1) * vary);
    const len = Math.floor(ctx.sampleRate * 0.02);
    if (!e._noiseBuf || e._noiseBuf.length !== len) {
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      e._noiseBuf = buf;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = e._noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 2200 * pitch;
    bp.Q.value = 0.8;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(vol * 0.8, now);
    ng.gain.exponentialRampToValueAtTime(1e-4, now + 0.03);
    noise.connect(bp).connect(ng).connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.04);
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(180 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(90 * pitch, now + 0.03);
    const og = ctx.createGain();
    og.gain.setValueAtTime(vol * 0.35, now);
    og.gain.exponentialRampToValueAtTime(1e-4, now + 0.05);
    osc.connect(og).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  } catch {
  }
}
function closeAudio(e) {
  try {
    void e._audio?.close();
  } catch {
  }
  e._audio = null;
  e._noiseBuf = null;
}
function ensureTorchOverlay(e) {
  const doc = e._doc || document;
  if (e.overlay && e.overlay.isConnected) return e.overlay;
  const el2 = doc.createElement("div");
  el2.className = TORCH_CLASS;
  el2.style.zIndex = String((e.zIndex || 40) - 1);
  const host = doc.body;
  host.appendChild(el2);
  e.overlay = el2;
  e._lastOverlayRect = "";
  return el2;
}
function destroyTorchOverlay(e) {
  try {
    e.overlay?.remove();
  } catch {
  }
  e.overlay = null;
  e._lastOverlayRect = "";
}
function applyOverlayStyle(e) {
  if (!e.overlay) return;
  const s = e.settings;
  e.overlay.style.setProperty("--torch-darkness", String(s.overlayDarkness));
  e.overlay.style.setProperty("--torch-intensity", String(s.overlayIntensity));
  e.overlay.style.setProperty("--torch-warm", hexToRgb2(s.overlayColor));
}
function updateOverlayTarget(e) {
  const mode = e.settings.overlayFollowMode;
  const caret = caretCoords(e);
  if (caret) {
    if (!e.lastCaret || caret.x !== e.lastCaret.x || caret.top !== e.lastCaret.top) {
      e.lastCaretMove = Date.now();
    }
    e.lastCaret = caret;
  }
  const useMouse = mode === "mouse" || mode === "auto" && (Date.now() - e.lastMouseMove < 800 || !e.lastCaret);
  e._torchAutoReturnMs = 0;
  if (useMouse) {
    e.tx = e.mouseX;
    e.ty = e.mouseY;
    if (mode === "auto" && e.lastCaret) {
      const rem = 800 - (Date.now() - e.lastMouseMove);
      if (rem > 0) e._torchAutoReturnMs = Math.max(16, Math.ceil(rem) + 4);
    }
  } else if (e.lastCaret) {
    e.tx = e.lastCaret.x;
    e.ty = (e.lastCaret.top + e.lastCaret.bottom) / 2;
  }
}
function startTorch(e) {
  if (e.torchEngineActive) return;
  e.torchEngineActive = true;
  e._torchParked = false;
  e._torchAutoReturnMs = 0;
  const win = (e._doc || document).defaultView || window;
  e.x = e.tx = win.innerWidth / 2;
  e.y = e.ty = win.innerHeight / 2;
  const schedule = /* @__PURE__ */ __name2(() => {
    if (!e.torchEngineActive) return;
    if (e._torchGear === "hot") {
      e._torchParked = false;
      e.torchRaf = requestAnimationFrame(tick);
      return;
    }
    if (e._torchGear === "pulse") {
      e._torchParked = false;
      e._torchIdleT = win.setTimeout(() => {
        e._torchIdleT = 0;
        if (e.torchEngineActive) e.torchRaf = requestAnimationFrame(tick);
      }, TORCH_PULSE_FRAME_MS);
      return;
    }
    if (e._torchAutoReturnMs > 0) {
      const delay = e._torchAutoReturnMs;
      e._torchAutoReturnMs = 0;
      e._torchParked = false;
      e._torchIdleT = win.setTimeout(() => {
        e._torchIdleT = 0;
        if (e.torchEngineActive) e.torchRaf = requestAnimationFrame(tick);
      }, delay);
      return;
    }
    e._torchParked = true;
  }, "schedule");
  const tick = /* @__PURE__ */ __name2(() => {
    e.torchRaf = 0;
    if (!e.torchEngineActive) return;
    e._torchGear = "idle";
    e._torchAutoReturnMs = 0;
    try {
      if (!e.settings.torchEffect || !e.windowFocused()) {
        if (e.overlay) e.overlay.classList.add("cs-torch-hidden");
      } else {
        const overlay = ensureTorchOverlay(e);
        if (overlay) {
          const sig = [
            e.settings.overlayDarkness,
            e.settings.overlayIntensity,
            e.settings.overlayColor
          ].join("|");
          if (sig !== e._overlaySig) {
            e._overlaySig = sig;
            applyOverlayStyle(e);
          }
          updateOverlayTarget(e);
          const lerp = e.settings.overlaySpeed;
          e.x += (e.tx - e.x) * lerp;
          e.y += (e.ty - e.y) * lerp;
          const settled = Math.abs(e.tx - e.x) < 0.25 && Math.abs(e.ty - e.y) < 0.25;
          if (!settled) e._torchGear = "hot";
          else {
            e.x = e.tx;
            e.y = e.ty;
          }
          const doc = e._doc || document;
          const rect = getCaretClipRect(e, doc) || getFullViewportRect(e, doc);
          if (rect) {
            const top = Math.round(rect.top);
            const left = Math.round(rect.left);
            const key = `${top},${left},${Math.round(rect.width)},${Math.round(rect.height)}`;
            if (key !== e._lastOverlayRect) {
              e._lastOverlayRect = key;
              overlay.style.top = top + "px";
              overlay.style.left = left + "px";
              overlay.style.width = Math.round(rect.width) + "px";
              overlay.style.height = Math.round(rect.height) + "px";
            }
            const hideForModal = false;
            const pulse = !hideForModal && !!e.settings.overlayBlinkSync && !!e.settings.blinkingEnabled;
            let radius = e.settings.overlayRadius;
            if (pulse) {
              const depth = Math.max(0, Math.min(1, e.settings.overlayBlinkDepth ?? 0.25));
              radius *= 1 - depth * (1 - blinkPhase(e, performance.now()));
              if (e._torchGear === "idle") e._torchGear = "pulse";
            }
            const rKey = Math.max(1, Math.round(radius));
            if (rKey !== e._lastTorchRadius) {
              e._lastTorchRadius = rKey;
              overlay.style.setProperty("--torch-radius", rKey + "px");
            }
            const posKey = (e.x - left).toFixed(1) + "," + (e.y - top).toFixed(1);
            if (posKey !== e._lastTorchPos) {
              e._lastTorchPos = posKey;
              overlay.style.setProperty("--torch-x", (e.x - left).toFixed(1) + "px");
              overlay.style.setProperty("--torch-y", (e.y - top).toFixed(1) + "px");
            }
            overlay.classList.toggle("cs-torch-hidden", hideForModal);
          }
        }
      }
    } catch (err) {
      if (!e._torchErrorLogged) {
        e._torchErrorLogged = true;
        console.error("[cursor-smith] torch tick error (loop kept alive):", err);
      }
    }
    schedule();
  }, "tick");
  e._torchTick = tick;
  e._torchGear = "hot";
  e.torchRaf = requestAnimationFrame(tick);
}
function stopTorch(e) {
  e.torchEngineActive = false;
  e._torchParked = false;
  e._torchAutoReturnMs = 0;
  if (e.torchRaf) {
    cancelAnimationFrame(e.torchRaf);
    e.torchRaf = 0;
  }
  if (e._torchIdleT) {
    clearTimeout(e._torchIdleT);
    e._torchIdleT = 0;
  }
  e._torchTick = null;
  e._overlaySig = null;
  e._lastTorchRadius = null;
  e._lastTorchPos = null;
  destroyTorchOverlay(e);
}
function nextSchedule(gear = "hot") {
  switch (gear) {
    case "warm":
      return { type: "timeout", ms: 33 };
    case "energy":
      return { type: "timeout", ms: ENERGY_FRAME_MS };
    case "idle":
      return { type: "park" };
    case "hot":
    default:
      return { type: "raf" };
  }
}
var __defProp3, __name2, ABOVE_TOPBAR_SELECTOR, THUNDER_LIFE_MS, THUNDER_MAX_ANGLE, THUNDER_MIN_REACH, THUNDER_PASSES, THUNDER_MAX_LIVE, THUNDER_PALETTE, THUNDER_BANDS, DIRTY_RECT_CLEAR, BEAM_RADIUS, TORCH_PULSE_FRAME_MS, SMEAR_LEAD_BOOST_CAP, TAPER_FULL_LAG, ENERGY_FRAME_MS, COMBO_IDLE_MS, _a, CursorEngine;
var init_cursor_engine = __esm({
  "src/cursor-engine.js"() {
    init_cursor_smith();
    init_caret_measure();
    init_caret_lite();
    init_theme();
    __defProp3 = Object.defineProperty;
    __name2 = (target, value) => __defProp3(target, "name", { value, configurable: true });
    ABOVE_TOPBAR_SELECTOR = ".cs-studio, .bp3-dialog, .bp3-overlay-content, .rm-command-palette, .rm-modal-portal--command-palette";
    __name2(isDemoElement, "isDemoElement");
    __name2(isDesktopAppDoc, "isDesktopAppDoc");
    __name2(caretCoords, "caretCoords");
    __name2(hexToRgba2, "hexToRgba");
    __name2(hexToRgb2, "hexToRgb");
    __name2(hexToRgbTuple, "hexToRgbTuple");
    __name2(lighten, "lighten");
    __name2(hslToRgbString, "hslToRgbString");
    __name2(invertColor, "invertColor");
    __name2(shiftHue, "shiftHue");
    __name2(hslToHex, "hslToHex");
    __name2(easeInOutSine, "easeInOutSine");
    __name2(blinkAlphaAt, "blinkAlphaAt");
    __name2(blinkWakeMs, "blinkWakeMs");
    __name2(heatColor, "heatColor");
    THUNDER_LIFE_MS = 280;
    THUNDER_MAX_ANGLE = 0.95;
    THUNDER_MIN_REACH = 150;
    THUNDER_PASSES = 5;
    THUNDER_MAX_LIVE = 3;
    THUNDER_PALETTE = [
      [110, 165, 255],
      // blue
      [175, 120, 255],
      // purple
      [255, 95, 115],
      // red
      [255, 216, 120],
      // yellow
      [255, 255, 255]
      // white
    ];
    THUNDER_BANDS = 14;
    __name2(thunderRamp, "thunderRamp");
    __name2(thunderColorAt, "thunderColorAt");
    __name2(spawnLetterParticle, "spawnLetterParticle");
    __name2(spawnFlamePixels, "spawnFlamePixels");
    __name2(maybeSpawnSpeedDemonSparks, "maybeSpawnSpeedDemonSparks");
    __name2(maybeSpawnComboShower, "maybeSpawnComboShower");
    __name2(stardustArmed, "stardustArmed");
    __name2(maybeSpawnStardust, "maybeSpawnStardust");
    __name2(boltPath, "boltPath");
    __name2(pixelateBolt, "pixelateBolt");
    __name2(spawnThunderbolt, "spawnThunderbolt");
    __name2(drawThunderbolts, "drawThunderbolts");
    __name2(drawLetterParticles, "drawLetterParticles");
    __name2(drawFlamePixels, "drawFlamePixels");
    __name2(paintMote, "paintMote");
    __name2(drawStardust, "drawStardust");
    DIRTY_RECT_CLEAR = true;
    __name2(gradientStops, "gradientStops");
    __name2(sampleRamp, "sampleRamp");
    __name2(createCursorGradient, "createCursorGradient");
    __name2(cursorPaint, "cursorPaint");
    __name2(createEnergyGradient, "createEnergyGradient");
    __name2(blinkPhase, "blinkPhase");
    __name2(blinkAlpha, "blinkAlpha");
    __name2(breathScale, "breathScale");
    __name2(underlineThickness, "underlineThickness");
    __name2(forEachTrailPoint, "forEachTrailPoint");
    __name2(fillCursorShape, "fillCursorShape");
    __name2(applyCaretGlow, "applyCaretGlow");
    __name2(drawLineCaret, "drawLineCaret");
    BEAM_RADIUS = 3;
    __name2(beamRect, "beamRect");
    __name2(fillBeamShape, "fillBeamShape");
    __name2(drawBeamCaret, "drawBeamCaret");
    __name2(drawBoxCaret, "drawBoxCaret");
    __name2(comboGlow, "comboGlow");
    __name2(drawGhost, "drawGhost");
    __name2(draw, "draw");
    __name2(ensureCanvas, "ensureCanvas");
    __name2(destroyCanvas, "destroyCanvas");
    __name2(resizeCanvas, "resizeCanvas");
    __name2(applyClipRect, "applyClipRect");
    __name2(isVisiblyRendered, "isVisiblyRendered");
    __name2(chromeInsets, "chromeInsets");
    __name2(getFullViewportRect, "getFullViewportRect");
    __name2(shouldIgnoreTopbar, "shouldIgnoreTopbar");
    __name2(resolveClipChain2, "resolveClipChain");
    __name2(getCaretClipRect, "getCaretClipRect");
    __name2(currentClipRect, "currentClipRect");
    __name2(installWakeListeners, "installWakeListeners");
    __name2(playKeyClick, "playKeyClick");
    __name2(closeAudio, "closeAudio");
    __name2(ensureTorchOverlay, "ensureTorchOverlay");
    __name2(destroyTorchOverlay, "destroyTorchOverlay");
    TORCH_PULSE_FRAME_MS = 33;
    __name2(applyOverlayStyle, "applyOverlayStyle");
    __name2(updateOverlayTarget, "updateOverlayTarget");
    __name2(startTorch, "startTorch");
    __name2(stopTorch, "stopTorch");
    SMEAR_LEAD_BOOST_CAP = 6;
    TAPER_FULL_LAG = 14;
    ENERGY_FRAME_MS = 33;
    __name2(nextSchedule, "nextSchedule");
    COMBO_IDLE_MS = 1200;
    CursorEngine = (_a = class {
      /**
       * @param {{settings: Record<string, any>, doc?: Document, zIndex?: number,
       *          measurer?: { latest: () => any, subscribe?: (fn: Function) => Function },
       *          onFatal?: (err: any) => void}} opts
       */
      constructor(opts) {
        this.settings = opts.settings;
        this._doc = opts.doc || document;
        this.zIndex = opts.zIndex ?? 40;
        this.measurer = opts.measurer || null;
        this._onFatal = opts.onFatal || null;
        this.canvasWrapper = null;
        this.canvas = null;
        this.ctx = null;
        this.overlay = null;
        this.active = false;
        this.torchEngineActive = false;
        this.trail = [];
        this.particles = [];
        this.flamePixels = [];
        this.thunderbolts = [];
        this.stardust = [];
        this.lastActive = null;
        this.animActive = null;
        this.pending = null;
        this.smearQuad = null;
        this.smearShape = null;
        this.smearCenterPrev = null;
        this._smearDir = null;
        this._taperBuf = null;
        this.heat = 0;
        this.mouseX = 0;
        this.mouseY = 0;
        this.lastMouseMove = 0;
        this.lastMoveTime = 0;
        this.lastCaret = null;
        this.lastCaretMove = 0;
        this.typingSpeedMod = 1;
        this.x = 0;
        this.y = 0;
        this.tx = 0;
        this.ty = 0;
        this._drawSig = null;
        this._dirty = null;
        this._dirtyPrev = null;
        this._dirtyFull = true;
        this._canvasGear = "hot";
        this._torchGear = "idle";
        this._canvasTick = null;
        this._torchTick = null;
        this.canvasRaf = 0;
        this.torchRaf = 0;
        this._canvasIdleT = 0;
        this._torchIdleT = 0;
        this._lastWrapperRect = "";
        this._lastOverlayRect = "";
        this._overlaySig = null;
        this._lastTorchRadius = null;
        this._lastTorchPos = null;
        this._clipTop = 0;
        this._parked = false;
        this._torchParked = false;
        this._torchAutoReturnMs = 0;
        this._clipChainFor = null;
        this._clipChain = [];
        this._chromeCache = null;
        this._modalOpen = false;
        this._ghost = null;
        this.combo = 0;
        this._comboLastT = 0;
        this.comboLevel = 0;
        this._shakeUntil = 0;
        this._ghostMoving = false;
        this._lastComboSparkT = 0;
        this._audio = null;
        this._noiseBuf = null;
        this._popRainbowHue = 0;
        this._tickErrors = 0;
        this._lastPrintableKey = "";
        this._lastPrintableKeyT = 0;
        this._lastPrintableKeyEl = null;
        this._deletePending = 0;
        this._enterPending = 0;
        this._lastActivityT = 0;
        this._lastHotFrameT = 0;
        this._lastSparkT = 0;
        this._lastStardustT = 0;
        this._smearDtT = 0;
        this._smoothLastT = 0;
        this._catchUpBoost = 1;
        this._smoothMoving = false;
        this._smearMoving = false;
        this.smearQuadLastMoveT = 0;
        this._suspendCleared = false;
        this._tickErrorLogged = false;
        this._torchErrorLogged = false;
        this._beforeFrame = null;
        this._inFrame = false;
        this._frameClip = void 0;
        this._frameClipFor = null;
        this._frameClipAt = 0;
        this._keyHost = null;
        this._keyNonHost = null;
        this._detach = [];
      }
      /** Optional pre-frame hook (canvas follower flushes pending measure before draw). */
      setBeforeFrame(fn) {
        this._beforeFrame = typeof fn === "function" ? fn : null;
      }
      /* ---- settings access ------------------------------------------------ */
      /** @param {string} key @returns {any} */
      styleFor(key) {
        return this.settings[key];
      }
      /** @param {Record<string, any>} settings */
      setSettings(settings) {
        this.settings = settings;
        this._drawSig = null;
        this.markActivity();
        this.syncTorch();
      }
      isDarkTheme() {
        return isRoamDark(this.canvas ? this.canvas.ownerDocument : this._doc || document);
      }
      /** @param {number} heat @param {string} baseHex */
      heatColorFor(heat, baseHex) {
        return heatColor(heat, baseHex);
      }
      /**
       * The flat colour every effect that isn't the cursor body falls back to:
       * the CRT halo, pixel-trail particles, popping letters. With Gradient on
       * that is the ramp's first stop, so those effects stay in the same family
       * as the cursor instead of painting in a colour it no longer uses.
       */
      getBaseColor() {
        const dark = this.isDarkTheme();
        return this.settings.gradientEnabled ? gradientStops(this)[0] : dark ? this.settings.colorDark : this.settings.colorLight;
      }
      getActiveColor() {
        const base = this.getBaseColor();
        if (!this.settings.speedDemon) return base;
        return heatColor(this.heat, base);
      }
      /** @param {number} pos @param {boolean} [cyclic] */
      sampleRamp(pos, cyclic = false) {
        return sampleRamp(this, pos, cyclic);
      }
      /* ---- damage tracking ------------------------------------------------ */
      /** @param {number} x @param {number} y @param {number} w @param {number} h */
      markDirty(x, y, w, h2) {
        const d = this._dirty;
        if (!d) {
          this._dirty = { x0: x, y0: y, x1: x + w, y1: y + h2 };
          return;
        }
        if (x < d.x0) d.x0 = x;
        if (y < d.y0) d.y0 = y;
        if (x + w > d.x1) d.x1 = x + w;
        if (y + h2 > d.y1) d.y1 = y + h2;
      }
      /* ---- wake ------------------------------------------------------------ */
      markActivity() {
        this._lastActivityT = performance.now();
        if (this._canvasIdleT) {
          clearTimeout(this._canvasIdleT);
          this._canvasIdleT = 0;
          if (this.active && this._canvasTick && !this.canvasRaf) this.canvasRaf = requestAnimationFrame(this._canvasTick);
        }
        if (this._parked) {
          this._parked = false;
          if (this.active && this._canvasTick && !this.canvasRaf) this.canvasRaf = requestAnimationFrame(this._canvasTick);
        }
        this.wakeTorch();
      }
      /** Torch-only wake: pointer movement retargets the spotlight but must not
       *  spin the cursor canvas up to full rate. */
      wakeTorch() {
        if (!this.torchEngineActive || !this._torchTick) return;
        if (this._torchIdleT) {
          clearTimeout(this._torchIdleT);
          this._torchIdleT = 0;
          this._torchParked = false;
          if (!this.torchRaf) this.torchRaf = requestAnimationFrame(this._torchTick);
          return;
        }
        if (this._torchParked) {
          this._torchParked = false;
          if (!this.torchRaf) this.torchRaf = requestAnimationFrame(this._torchTick);
        }
      }
      /**
       * True when the OS-level window owning our canvas is the focused one.
       *
       * Probed per frame rather than cached from a blur listener: hasFocus() reads
       * a flag and forces no layout, so it costs nothing, and it cannot get stuck
       * out of sync if a focus event is ever missed. The focus/blur listeners only
       * wake the loop so the change is picked up on the next frame rather than
       * staying parked until the next activity.
       */
      windowFocused() {
        if (!this.settings.hideOnWindowBlur) return true;
        try {
          const doc = this.canvas && this.canvas.ownerDocument || this._doc;
          if (doc.hidden || doc.visibilityState === "hidden") return false;
          if (isDesktopAppDoc(doc)) return true;
          return doc.hasFocus();
        } catch {
          return true;
        }
      }
      /* ---- caret tracking -------------------------------------------------- */
      updateActivePoint() {
        const caret = caretCoords(this);
        if (!caret || !caret.focused) {
          this.lastActive = null;
          this.pending = null;
          return;
        }
        if (!this.lastActive) {
          this.lastActive = caret;
          this.pending = null;
          return;
        }
        const moved = Math.abs(this.lastActive.x - caret.x) > 0.5 || Math.abs(this.lastActive.top - caret.top) > 0.5;
        if (!moved) {
          if (!this.pending) this.lastActive = caret;
          return;
        }
        if (caret.pos !== null && caret.pos === this.lastActive.pos && caret.el === this.lastActive.el) {
          const dx = caret.x - this.lastActive.x;
          const dy = caret.top - this.lastActive.top;
          this.lastActive = caret;
          if (this.animActive && (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01)) {
            this.animActive.x += dx;
            this.animActive.top += dy;
            this.animActive.w = caret.w;
            this.animActive.h = caret.h;
            if (this._ghost) {
              this._ghost.x += dx;
              this._ghost.top += dy;
              this._ghost.w = caret.w;
              this._ghost.h = caret.h;
            }
            if (this.smearQuad) {
              for (const key in this.smearQuad) {
                this.smearQuad[key].x += dx;
                this.smearQuad[key].y += dy;
              }
              if (this.smearShape && this.smearShape !== this.smearQuad) {
                for (const key in this.smearShape) {
                  this.smearShape[key].x += dx;
                  this.smearShape[key].y += dy;
                }
              }
              if (this.smearCenterPrev) {
                this.smearCenterPrev.x += dx;
                this.smearCenterPrev.y += dy;
              }
            }
            for (const p of this.trail) {
              p.x += dx;
              p.y += dy;
            }
          }
          return;
        }
        const delay = Math.max(0, Math.round(this.settings.moveDelayMs));
        if (delay <= 0) {
          const holdChar = this.resolveHoldChar();
          this.commitMove(caret);
          if (holdChar && this.lastActive) this.lastActive.holdChar = holdChar;
          return;
        }
        const targetChanged = !this.pending || this.pending.caret.x !== caret.x || this.pending.caret.top !== caret.top;
        if (targetChanged) {
          this.pending = { caret, since: performance.now(), holdChar: this.resolveHoldChar() };
        } else if (performance.now() - this.pending.since >= delay) {
          this.commitMove(this.pending.caret);
        }
      }
      /**
       * The character just typed, which the box keeps showing while the caret
       * moves past it — and which spawns the popping letter.
       *
       * Upstream read this from its editor's document model. Thymer exposes no
       * document model to a plugin, so the keydown handler stashes the last
       * printable key instead and this consumes it.
       */
      resolveHoldChar() {
        const key = this._lastPrintableKey;
        const t = this._lastPrintableKeyT || 0;
        const el = this._lastPrintableKeyEl;
        this._lastPrintableKey = "";
        this._lastPrintableKeyT = 0;
        this._lastPrintableKeyEl = null;
        if (key && key !== "\n" && key.trim() && (!t || performance.now() - t < 250) && (!el || !this.lastActive?.el || el === this.lastActive.el)) {
          if (this.settings.popLetters && this.lastActive) {
            spawnLetterParticle(this, key, this.lastActive);
          }
          return key;
        }
        return this.lastActive ? this.lastActive.char : "";
      }
      /**
       * Did this move cross to a different visual line?
       *
       * Threshold is a fraction of the line height rather than a fixed pixel count,
       * so it holds for headings and code rows as well as body text — and it is
       * below a full line so a soft-wrap, which lands on the next row exactly like
       * a pressed Enter, is caught too.
       * @param {any} from @param {any} to @returns {boolean}
       */
      isLineChange(from, to) {
        if (!from || !to) return false;
        const lh = Math.max(8, to.h || from.h || 16);
        return Math.abs(to.top - from.top) > lh * 0.6;
      }
      /**
       * Collapse every position-interpolating effect onto a new location.
       *
       * Motion effects all assume the caret travels along a line. A line break
       * breaks that assumption badly: the smear quad stretches from the end of one
       * row to the start of the next, painting a diagonal band straight through
       * the text between them, and the ghost drags the same path a beat later. It
       * reads as a glitch rather than as motion.
       *
       * So on a line change they are snapped rather than interpolated. Particles
       * are deliberately NOT touched — a burst left behind at the old position is
       * exactly right; it marks where you were.
       * @param {any} caret
       */
      snapMotionTo(caret) {
        if (!caret) return;
        if (this.animActive) {
          this.animActive.x = caret.x;
          this.animActive.top = caret.top;
          this.animActive.w = caret.w;
          this.animActive.h = caret.h;
        }
        this.smearQuad = null;
        this.smearShape = null;
        this.smearCenterPrev = null;
        this._smearDir = null;
        this._smearMoving = false;
        if (this._ghost) {
          this._ghost.x = caret.x;
          this._ghost.top = caret.top;
        }
        this._ghostMoving = false;
      }
      /** @param {any} caret */
      commitMove(caret) {
        this.pushTrail(this.lastActive);
        if (this.lastActive) {
          const now = performance.now();
          const disintegrate = this.settings.backspaceDisintegrate && this._deletePending && now - this._deletePending < 250;
          spawnFlamePixels(this, this.lastActive, !!disintegrate);
          this._deletePending = 0;
          if (this._enterPending && now - this._enterPending < 250) spawnThunderbolt(this, caret);
        }
        this._enterPending = 0;
        const crossedLine = this.settings.snapOnNewline && this.isLineChange(this.lastActive, caret);
        this.lastActive = caret;
        this.pending = null;
        this.lastMoveTime = performance.now();
        if (crossedLine) this.snapMotionTo(caret);
      }
      /** @param {any} point */
      pushTrail(point) {
        if (!point) return;
        this.trail.push({ x: point.x, y: point.top, w: point.w, h: point.h, t: performance.now() });
        const max = Math.max(0, Math.round(this.settings.trailLength));
        while (this.trail.length > max) this.trail.shift();
      }
      /**
       * Age out expired trail points.
       *
       * Deliberately in the update phase and deliberately NOT gated on crtEffect.
       * pushTrail runs on every caret move regardless of that setting, so with the
       * trail effect off — the default — the array would fill to trailLength and
       * never be pruned by age, only evicted by newer entries. `trail.length > 0`
       * then held `animating` true permanently, latching the hot gear on a
       * completely idle editor.
       */
      pruneTrail() {
        if (!this.trail.length) return;
        const now = performance.now();
        const fade = Math.max(50, this.settings.trailFadeMs);
        this.trail = this.trail.filter((p) => now - p.t < fade);
      }
      /* ---- smooth movement ------------------------------------------------- */
      updateSmoothCursor() {
        if (!this.lastActive) {
          this.animActive = null;
          this._smoothMoving = false;
          this._smoothLastT = 0;
          this._catchUpBoost = 1;
          return;
        }
        if (!this.settings.smoothEnabled) {
          this.animActive = { ...this.lastActive };
          this._smoothMoving = false;
          this._catchUpBoost = 1;
          return;
        }
        if (!this.animActive) {
          this.animActive = { ...this.lastActive };
          this._smoothMoving = false;
        }
        const now = performance.now();
        let dt = (now - (this._smoothLastT || now)) / 1e3;
        this._smoothLastT = now;
        dt = Math.max(1e-3, Math.min(dt, 0.05));
        let targetSpeed = this.settings.catchUpSpeed;
        let typingBoost = 1;
        if (this.settings.smoothAdaptive) {
          const timeSinceMove = now - this.lastMoveTime;
          const maxMod = this.settings.maxCatchUpSpeed / Math.max(0.01, this.settings.catchUpSpeed);
          if (timeSinceMove < 150) {
            this.typingSpeedMod = Math.min(this.typingSpeedMod + (maxMod - 1) * 8 * dt, maxMod);
          } else {
            this.typingSpeedMod = Math.max(this.typingSpeedMod - (maxMod - 1) * 2 * dt, 1);
          }
          targetSpeed = Math.min(this.settings.maxCatchUpSpeed, targetSpeed * this.typingSpeedMod);
          if (timeSinceMove < 150) {
            const cw = Math.max(4, this.lastActive.actualCharWidth || 8);
            const dist = Math.hypot(
              this.lastActive.x - this.animActive.x,
              this.lastActive.top - this.animActive.top
            );
            typingBoost = 1 + Math.min(3, Math.max(0, dist / cw - 1));
          }
        }
        const RATE_SCALE = 40;
        const rate = Math.max(0.5, targetSpeed * (1 - this.settings.smoothness) * RATE_SCALE * typingBoost);
        this._catchUpBoost = targetSpeed / Math.max(0.01, this.settings.catchUpSpeed) * typingBoost;
        const lerpFactor = 1 - Math.exp(-rate * dt);
        this.animActive.x += (this.lastActive.x - this.animActive.x) * lerpFactor;
        this.animActive.top += (this.lastActive.top - this.animActive.top) * lerpFactor;
        this.animActive.w += (this.lastActive.w - this.animActive.w) * lerpFactor;
        this.animActive.h += (this.lastActive.h - this.animActive.h) * lerpFactor;
        const arrived = Math.abs(this.lastActive.x - this.animActive.x) < 0.25 && Math.abs(this.lastActive.top - this.animActive.top) < 0.25;
        if (arrived) {
          this.animActive.x = this.lastActive.x;
          this.animActive.top = this.lastActive.top;
          this.animActive.w = this.lastActive.w;
          this.animActive.h = this.lastActive.h;
        }
        this._smoothMoving = !arrived;
        this.animActive.textColor = this.lastActive.textColor;
        this.animActive.char = this.lastActive.char;
        this.animActive.holdChar = this.lastActive.holdChar;
        this.animActive.actualCharWidth = this.lastActive.actualCharWidth;
        this.animActive.fontFamily = this.lastActive.fontFamily;
        this.animActive.fontSize = this.lastActive.fontSize;
      }
      /* ---- motion smear ---------------------------------------------------- */
      getActiveRect() {
        const active = this.animActive;
        if (!active) return null;
        if (this.styleFor("cursorStyle") === "Underline") {
          const uThickness = underlineThickness(this, active.h);
          return {
            x: active.x,
            y: active.top + active.h - uThickness,
            w: active.actualCharWidth,
            h: uThickness
          };
        }
        return { x: active.x, y: active.top, w: active.w, h: active.h };
      }
      updateSmearQuad() {
        const now = performance.now();
        if (!this._smearDtT) this._smearDtT = now;
        let dt = (now - this._smearDtT) / 1e3;
        this._smearDtT = now;
        dt = Math.min(dt, 0.05);
        const settings = this.settings;
        const rect = settings.smear && this.styleFor("cursorStyle") !== "Beam" ? this.getActiveRect() : null;
        if (!rect) {
          this.smearQuad = null;
          this.smearShape = null;
          this.smearCenterPrev = null;
          this._smearMoving = false;
          return;
        }
        const targets = {
          tl: { x: rect.x, y: rect.y },
          tr: { x: rect.x + rect.w, y: rect.y },
          br: { x: rect.x + rect.w, y: rect.y + rect.h },
          bl: { x: rect.x, y: rect.y + rect.h }
        };
        if (!this.smearQuad) {
          this.smearQuad = {};
          for (const key in targets) {
            this.smearQuad[key] = { x: targets[key].x, y: targets[key].y, vx: 0, vy: 0 };
          }
          this.smearCenterPrev = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
          this.smearShape = this.smearQuad;
          this._smearMoving = false;
          return;
        }
        const center = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
        let dirX = 0;
        let dirY = 0;
        if (this.smearCenterPrev) {
          dirX = center.x - this.smearCenterPrev.x;
          dirY = center.y - this.smearCenterPrev.y;
        }
        const dirLen = Math.hypot(dirX, dirY);
        if (dirLen > 0.01) {
          dirX /= dirLen;
          dirY /= dirLen;
          this._smearDir = { x: dirX, y: dirY };
        }
        this.smearCenterPrev = center;
        const leadBoost = settings.smoothEnabled ? Math.max(1, Math.min(SMEAR_LEAD_BOOST_CAP, this._catchUpBoost || 1)) : 1;
        const freqLead = (2 + Math.max(0, Math.min(1, settings.smearStiffness)) * 38) * leadBoost;
        const freqTrail = 2 + Math.max(0, Math.min(1, settings.smearTrailingStiffness)) * 38;
        const dampingRatio = 0.15 + Math.max(0, Math.min(1, settings.smearDamping)) * 1.15;
        const MAX_STEP = 1 / 240;
        const steps = Math.max(1, Math.min(16, Math.ceil(dt / MAX_STEP)));
        const h2 = dt / steps;
        let moving = false;
        for (const key in targets) {
          const c = this.smearQuad[key];
          const t = targets[key];
          const offX = t.x - center.x;
          const offY = t.y - center.y;
          const offLen = Math.hypot(offX, offY) || 1;
          const align = dirLen > 0.01 ? offX / offLen * dirX + offY / offLen * dirY : 0;
          const freq = align >= 0 ? freqLead : freqTrail;
          const k = freq * freq;
          const damp = 2 * dampingRatio * freq;
          for (let s = 0; s < steps; s++) {
            const ax = k * (t.x - c.x) - damp * c.vx;
            const ay = k * (t.y - c.y) - damp * c.vy;
            c.vx += ax * h2;
            c.vy += ay * h2;
            c.x += c.vx * h2;
            c.y += c.vy * h2;
          }
          if (!isFinite(c.x) || !isFinite(c.y) || !isFinite(c.vx) || !isFinite(c.vy)) {
            c.x = t.x;
            c.y = t.y;
            c.vx = 0;
            c.vy = 0;
          }
          if (Math.abs(c.x - t.x) > 0.5 || Math.abs(c.y - t.y) > 0.5 || Math.abs(c.vx) > 0.1 || Math.abs(c.vy) > 0.1) moving = true;
        }
        this._smearMoving = moving;
        this.applySmearTaper(targets, center);
        if (moving) {
          this.smearQuadLastMoveT = now;
        } else {
          for (const key in targets) {
            const c = this.smearQuad[key];
            c.x = targets[key].x;
            c.y = targets[key].y;
            c.vx = 0;
            c.vy = 0;
          }
        }
      }
      /**
       * Derive the corners to PAINT from the corners the spring is holding.
       *
       * The result is deliberately NOT written back into smearQuad. That object is
       * the spring's state, integrated forward from its own previous position: a
       * tapered corner stored there would become the position the next frame
       * springs from, so the corners would chase the narrowed shape and the taper
       * would eat the very lag it is drawn from.
       * @param {CornerTargets} targets @param {{x:number,y:number}} center
       */
      applySmearTaper(targets, center) {
        const q = this.smearQuad;
        const amount = Math.max(0, Math.min(1, this.settings.smearTaperAmount ?? 0.7));
        const dir = this._smearDir;
        if (!q || !this.settings.smearTaper || amount <= 0 || !dir) {
          this.smearShape = q;
          return;
        }
        let maxLag = 0;
        const lag = {};
        for (const k in targets) {
          const l = Math.hypot(q[k].x - targets[k].x, q[k].y - targets[k].y);
          lag[k] = l;
          if (l > maxLag) maxLag = l;
        }
        const reach = Math.min(1, maxLag / TAPER_FULL_LAG);
        if (reach <= 1e-3) {
          this.smearShape = q;
          return;
        }
        if (!this._taperBuf) {
          this._taperBuf = { tl: { x: 0, y: 0 }, tr: { x: 0, y: 0 }, br: { x: 0, y: 0 }, bl: { x: 0, y: 0 } };
        }
        const out = this._taperBuf;
        for (const k in targets) {
          const c = q[k];
          const ox = c.x - center.x;
          const oy = c.y - center.y;
          const along = ox * dir.x + oy * dir.y;
          const w = lag[k] / maxLag * reach * amount;
          out[k].x = c.x - (ox - along * dir.x) * w;
          out[k].y = c.y - (oy - along * dir.y) * w;
        }
        this.smearShape = out;
      }
      /**
       * The ghost: a second cursor lagging behind the real one.
       *
       * Its own lerp rather than a reuse of the smooth-movement one, because it
       * must lag even when Smooth Movement is OFF — that is the entire effect. It
       * deliberately does not feed the smear spring or the trail; it is decoration
       * that follows, not a second caret.
       */
      updateGhost() {
        if (!this.settings.ghostEnabled || !this.animActive) {
          this._ghost = null;
          this._ghostMoving = false;
          return;
        }
        const target = this.animActive;
        if (!this._ghost) {
          this._ghost = { x: target.x, top: target.top, w: target.w, h: target.h };
          this._ghostMoving = false;
          return;
        }
        const k = Math.max(0.01, Math.min(0.9, this.settings.ghostLag || 0.08));
        const g = this._ghost;
        g.x += (target.x - g.x) * k;
        g.top += (target.top - g.top) * k;
        g.w = target.w;
        g.h = target.h;
        const arrived = Math.abs(target.x - g.x) < 0.25 && Math.abs(target.top - g.top) < 0.25;
        if (arrived) {
          g.x = target.x;
          g.top = target.top;
        }
        this._ghostMoving = !arrived;
      }
      /**
       * True only while the idle fade is mid-transition.
       *
       * Deliberately not "is idle" — that would be true forever once you stopped
       * typing, pinning the loop off its idle gear for as long as the window sat
       * untouched, which is the exact opposite of what an idle effect should cost.
       * @returns {boolean}
       */
      _idleRamping() {
        if (!this.settings.idleFadeEnabled || !this.lastActive) return false;
        const delay = Math.max(0, this.settings.idleFadeDelayMs ?? 4e3);
        const idleFor = performance.now() - (this._lastActivityT || 0);
        return idleFor > delay - 120 && idleFor < delay + 1200;
      }
      /**
       * Typing streak. Distinct from Speed Demon's heat: heat measures how FAST
       * you are going and cools continuously, whereas a combo counts how MANY
       * keystrokes you have chained and resets hard the moment you pause.
       */
      updateCombo() {
        if (!this.settings.comboEnabled) {
          this.combo = 0;
          this.comboLevel = 0;
          return;
        }
        if (this.combo && performance.now() - this._comboLastT > COMBO_IDLE_MS) this.combo = 0;
        const threshold = Math.max(1, this.settings.comboThreshold || 25);
        this.comboLevel = Math.max(0, Math.min(1, this.combo / threshold));
      }
      /** Called from the keydown handler for every character that counts as typing. */
      bumpCombo() {
        if (!this.settings.comboEnabled) return;
        this.combo += 1;
        this._comboLastT = performance.now();
      }
      /** Kick off a screen shake. Called on Backspace/Delete. */
      kickShake() {
        if (!this.settings.shakeEnabled) return;
        this._shakeUntil = performance.now() + Math.max(60, this.settings.shakeDurationMs || 180);
      }
      /**
       * Current shake offset, decaying to nothing over the configured duration.
       * @returns {{x: number, y: number} | null}
       */
      shakeOffset() {
        if (!this.settings.shakeEnabled) return null;
        const now = performance.now();
        if (now >= this._shakeUntil) return null;
        const dur = Math.max(60, this.settings.shakeDurationMs || 180);
        const remaining = (this._shakeUntil - now) / dur;
        const amp = (this.settings.shakeStrength || 3) * remaining;
        return { x: (Math.random() - 0.5) * 2 * amp, y: (Math.random() - 0.5) * 2 * amp };
      }
      /**
       * Extra opacity multiplier once the caret has sat untouched.
       *
       * Eased rather than switched so the cursor settles instead of blinking out,
       * and floored at the user's value rather than 0 — a caret that vanishes
       * completely is indistinguishable from a broken plugin.
       * @returns {number}
       */
      idleAlpha() {
        if (!this.settings.idleFadeEnabled) return 1;
        const delay = Math.max(0, this.settings.idleFadeDelayMs ?? 4e3);
        const idleFor = performance.now() - (this._lastActivityT || 0);
        if (idleFor <= delay) return 1;
        const to = Math.max(0, Math.min(0.9, this.settings.idleFadeTo ?? 0.25));
        const t = Math.min(1, (idleFor - delay) / 1e3);
        return 1 - (1 - to) * t;
      }
      /** Corners to paint through, or null when Motion Smear is off. */
      smearCorners() {
        if (!this.settings.smear) return null;
        return this.smearShape || this.smearQuad;
      }
      nextIdleWakeMs(now = performance.now()) {
        if (!this.lastActive || this._suspendCleared) return 0;
        const s = this.settings;
        let earliest = 0;
        const consider = (ms) => {
          if (ms > 0 && (!earliest || ms < earliest)) earliest = ms;
        };
        if (s.blinkingEnabled) {
          consider(blinkWakeMs(now, Math.max(0, s.blinkSpeed), s.blinkOnOffBalance ?? 0.5));
        }
        const idleFor = now - (this._lastActivityT || 0);
        if (s.stardustEnabled && !s.stardustAlwaysOn) {
          const delay = Math.max(0, s.stardustDelayMs ?? 2e3);
          if (idleFor < delay) consider(Math.max(16, Math.ceil(delay - idleFor) + 4));
        }
        if (s.idleFadeEnabled) {
          const delay = Math.max(0, s.idleFadeDelayMs ?? 4e3);
          const startAt = Math.max(0, delay - 120);
          if (idleFor <= startAt) consider(Math.max(16, Math.ceil(startAt - idleFor) + 4));
        }
        return earliest;
      }
      /* ---- lifecycle ------------------------------------------------------- */
      start() {
        if (this.active) return;
        this.active = true;
        this.trail = [];
        this.particles = [];
        this.flamePixels = [];
        this.thunderbolts = [];
        this.stardust = [];
        this.lastActive = null;
        this.animActive = null;
        this.pending = null;
        this.smearQuad = null;
        this.smearShape = null;
        this.smearCenterPrev = null;
        this._smearDir = null;
        this._smearMoving = false;
        this._smearDtT = 0;
        this._smoothMoving = false;
        this._catchUpBoost = 1;
        this.typingSpeedMod = 1;
        this.heat = 0;
        this._suspendCleared = false;
        this._drawSig = null;
        this._dirty = null;
        this._dirtyPrev = null;
        this._dirtyFull = true;
        this._tickErrors = 0;
        this._parked = false;
        ensureCanvas(this);
        this._detach.push(installWakeListeners(this));
        if (this.measurer?.subscribe) this._detach.push(this.measurer.subscribe(() => this.markActivity()));
        const schedule = /* @__PURE__ */ __name2(() => {
          if (!this.active) return;
          const plan = nextSchedule(this._canvasGear || "hot");
          if (plan.type === "park") {
            if (this._canvasIdleT) {
              clearTimeout(this._canvasIdleT);
              this._canvasIdleT = 0;
            }
            const ms = this.nextIdleWakeMs(performance.now());
            if (ms > 0) {
              this._parked = false;
              this._canvasIdleT = setTimeout(() => {
                this._canvasIdleT = 0;
                if (this.active) this.canvasRaf = requestAnimationFrame(tick);
              }, ms);
              return;
            }
            this._parked = true;
            return;
          }
          this._parked = false;
          if (plan.type === "raf") {
            this.canvasRaf = requestAnimationFrame(tick);
            return;
          }
          this._canvasIdleT = setTimeout(() => {
            this._canvasIdleT = 0;
            if (this.active) this.canvasRaf = requestAnimationFrame(tick);
          }, plan.ms);
        }, "schedule");
        const tick = /* @__PURE__ */ __name2(() => {
          this.canvasRaf = 0;
          if (!this.active) return;
          if ((this._canvasGear || "hot") === "hot") {
            const n = performance.now();
            const followerDirty = !!this._beforeFrame?.hasPending?.();
            if (!followerDirty && n - (this._lastHotFrameT || 0) < 14) {
              this.canvasRaf = requestAnimationFrame(tick);
              return;
            }
            this._lastHotFrameT = n;
          }
          try {
            this.frame();
            this._tickErrors = 0;
          } catch (err) {
            if (!this._tickErrorLogged) {
              this._tickErrorLogged = true;
              console.error("[cursor-smith] canvas tick error (loop kept alive):", err);
            }
            if (++this._tickErrors >= 5 && this._onFatal) {
              const onFatal = this._onFatal;
              this._onFatal = null;
              onFatal(err);
              return;
            }
          }
          schedule();
        }, "tick");
        this._canvasTick = tick;
        this._canvasGear = "hot";
        this.canvasRaf = requestAnimationFrame(tick);
        this.syncTorch();
      }
      /** One frame of update + conditional draw. */
      frame() {
        const focused = this.windowFocused();
        if (!focused) {
          if (this.ctx && this.canvas && !this._suspendCleared) {
            const win = this.canvas.ownerDocument.defaultView || window;
            this.ctx.clearRect(0, 0, win.innerWidth, win.innerHeight);
            this._suspendCleared = true;
            this._dirtyPrev = null;
            this._drawSig = null;
          }
          this._canvasGear = "idle";
          return;
        }
        this._suspendCleared = false;
        ensureCanvas(this);
        this._inFrame = true;
        const doc = this._doc || document;
        if (this._frameClip !== void 0 && this._frameClipFor && this._frameClipFor !== doc?.activeElement) {
          this._frameClip = void 0;
          this._frameClipFor = null;
        }
        try {
          this._beforeFrame?.();
          const activeEl = doc?.activeElement || null;
          let r;
          if (this._frameClip !== void 0 && (!this._frameClipFor || this._frameClipFor === activeEl)) {
            r = this._frameClip;
          } else {
            r = currentClipRect(this);
            this._frameClip = r;
            this._frameClipFor = activeEl;
            this._frameClipAt = performance.now();
          }
          if (r) {
            const prev = this._lastWrapperRect;
            this._clipTop = Math.round(r.top);
            applyClipRect(this, r);
            if (prev !== this._lastWrapperRect) this._dirtyFull = true;
          }
          this.updateActivePoint();
          this.updateSmoothCursor();
          this.updateGhost();
          this.updateCombo();
          this.updateSmearQuad();
          this.pruneTrail();
          if (this.heat > 0) {
            this.heat *= 0.985;
            if (this.heat < 1e-3) this.heat = 0;
          }
          if (this.settings.speedDemon && this.settings.speedDemonSparks && this.animActive) {
            maybeSpawnSpeedDemonSparks(this);
          }
          maybeSpawnStardust(this);
          maybeSpawnComboShower(this);
          this.decideGear();
        } finally {
          this._inFrame = false;
        }
      }
      /** Pick this frame's gear and decide whether the draw can be skipped. */
      decideGear() {
        const nowT = performance.now();
        const eff = this.settings;
        const animating = !!this._smoothMoving || !!this.pending || // A shake is a short, fast decay — it needs every frame it can get.
        !!this.shakeOffset() || // The ghost keeps easing after the caret has stopped, so the caret
        // settling is not enough to let the loop park.
        !!this._ghostMoving || this.trail.length > 0 || this.particles.length > 0 || this.flamePixels.length > 0 || this.thunderbolts.length > 0 || this.heat > 0 || !!this._smearMoving;
        const energyShimmer = !!eff.energyEffect && !!this.lastActive;
        const idleRamping = this._idleRamping();
        const recentInput = !!this.lastActive && nowT - (this._lastActivityT || 0) < 1200;
        let blinkFading = false;
        let blinkBucket = 1;
        if (eff.blinkingEnabled && this.lastActive) {
          const a = blinkPhase(this, nowT);
          blinkFading = a > 0.02 && a < 0.98;
          blinkBucket = a >= 0.5 ? 1 : 0;
        }
        const stardustLive = this.stardust.length > 0;
        const stardustActive = stardustLive || stardustArmed(this);
        this._canvasGear = animating || recentInput ? "hot" : blinkFading || stardustActive || idleRamping ? "warm" : energyShimmer ? "energy" : "idle";
        const staticFrame = !animating && !blinkFading && !energyShimmer && !stardustLive && !idleRamping;
        let doDraw = true;
        if (staticFrame) {
          const la = this.lastActive;
          const sig = [
            blinkBucket,
            this.isDarkTheme(),
            la ? `${Math.round(la.x * 2)},${Math.round(la.top * 2)},${Math.round(la.w * 2)},${Math.round(la.h * 2)},${la.char || ""}` : "none",
            eff.cursorStyle,
            eff.colorDark,
            eff.colorLight,
            eff.caretWidthPx,
            eff.cursorOpacity,
            eff.crtEffect,
            eff.glow,
            eff.showChar,
            eff.boxHollow,
            eff.boxHollowWidth,
            eff.lineSerifs,
            eff.underlineWidthPx,
            eff.blinkBreathing,
            eff.blinkBreathDepth,
            // Each of these changes painted pixels on a SETTLED cursor, so
            // omitting one makes editing it appear to do nothing until the
            // next keystroke wakes the loop.
            eff.idleFadeEnabled,
            Math.round(this.idleAlpha() * 20),
            eff.comboEnabled,
            eff.comboGlow,
            Math.round((this.comboLevel || 0) * 10),
            eff.ghostEnabled,
            eff.gradientEnabled,
            eff.gradientCount,
            eff.gradientDark1,
            eff.gradientDark2,
            eff.gradientDark3,
            eff.gradientDark4,
            eff.gradientLight1,
            eff.gradientLight2,
            eff.gradientLight3,
            eff.gradientLight4
          ].join("|");
          if (sig === this._drawSig) doDraw = false;
          else this._drawSig = sig;
        } else {
          this._drawSig = null;
        }
        if (this._dirtyFull) doDraw = true;
        if (doDraw) draw(this);
      }
      /** Start or stop the torch loop to match the current settings. */
      syncTorch() {
        if (!this.active) return;
        if (this.settings.torchEffect && !this.torchEngineActive) startTorch(this);
        else if (!this.settings.torchEffect && this.torchEngineActive) stopTorch(this);
      }
      stop() {
        this.active = false;
        this._parked = false;
        if (this.canvasRaf) {
          cancelAnimationFrame(this.canvasRaf);
          this.canvasRaf = 0;
        }
        if (this._canvasIdleT) {
          clearTimeout(this._canvasIdleT);
          this._canvasIdleT = 0;
        }
        this._canvasTick = null;
        this._beforeFrame = null;
        this._inFrame = false;
        this._frameClip = void 0;
        this._frameClipFor = null;
        this._frameClipAt = 0;
        this._keyHost = null;
        this._keyNonHost = null;
        stopTorch(this);
        for (const detach of this._detach) {
          try {
            detach();
          } catch {
          }
        }
        this._detach = [];
        closeAudio(this);
        destroyCanvas(this);
      }
      /** Clip rect the canvas wrapper paints inside for the focused field. */
      getClipRect(targetEl) {
        return currentClipRect(this, targetEl);
      }
      /** Re-measure after a viewport change. */
      resize() {
        this._chromeCache = null;
        resizeCanvas(this);
      }
    }, __name2(_a, "CursorEngine"), _a);
  }
});

// src/lifecycle.js
function isPromiseLike(value) {
  return value != null && typeof value.then === "function";
}
async function callSafely(disposer) {
  const result = disposer();
  if (isPromiseLike(result)) await result;
}
function createLifecycle() {
  let disposed = false;
  const disposers = [];
  const add = (disposer) => {
    if (typeof disposer !== "function") throw new TypeError("A disposer must be a function");
    if (disposed) {
      void callSafely(disposer).catch((error) => console.error("[roam-caret] Late cleanup failed", error));
      return disposer;
    }
    disposers.push(disposer);
    return disposer;
  };
  return {
    get disposed() {
      return disposed;
    },
    add,
    async command(commandApi, config) {
      if (!commandApi?.addCommand || !commandApi?.removeCommand) {
        throw new TypeError("A command API with addCommand/removeCommand is required");
      }
      await commandApi.addCommand(config);
      add(() => commandApi.removeCommand({ label: config.label }));
    },
    event(target, type, listener, options) {
      target.addEventListener(type, listener, options);
      add(() => target.removeEventListener(type, listener, options));
      return listener;
    },
    interval(callback, delay, ...args) {
      const id = globalThis.setInterval(callback, delay, ...args);
      add(() => globalThis.clearInterval(id));
      return id;
    },
    timeout(callback, delay, ...args) {
      const id = globalThis.setTimeout(callback, delay, ...args);
      add(() => globalThis.clearTimeout(id));
      return id;
    },
    observer(observer, target, options) {
      observer.observe(target, options);
      add(() => observer.disconnect());
      return observer;
    },
    node(node, parent = globalThis.document?.body) {
      if (!parent) throw new Error("A parent node is required outside the browser");
      parent.append(node);
      add(() => node.remove());
      return node;
    },
    pullWatch(dataApi, pattern, entity, callback) {
      if (!dataApi?.addPullWatch || !dataApi?.removePullWatch) {
        throw new TypeError("A Roam data API with addPullWatch/removePullWatch is required");
      }
      dataApi.addPullWatch(pattern, entity, callback);
      add(() => dataApi.removePullWatch(pattern, entity, callback));
      return callback;
    },
    async settingsPanel(extensionAPI, config) {
      await extensionAPI.settings.panel.create(config);
    },
    async dispose() {
      if (disposed) return;
      disposed = true;
      const errors = [];
      for (const disposer of disposers.splice(0).reverse()) {
        try {
          await callSafely(disposer);
        } catch (error) {
          errors.push(error);
        }
      }
      if (errors.length) throw new AggregateError(errors, "One or more extension cleanups failed");
    }
  };
}

// src/open-settings.js
var SETTINGS_TAB_SELECTOR = '[role="tab"]';
var DEPOT_BUTTON_SELECTOR = ".rm-left-sidebar__roam-depot";
function normalizedText(node) {
  return String(node?.textContent || node?.innerText || "").replace(/\s+/g, " ").trim();
}
function findRoamCaretSettingsTab(documentLike) {
  const tabs = Array.from(documentLike?.querySelectorAll?.(SETTINGS_TAB_SELECTOR) || []);
  const exactDev = tabs.find((tab) => normalizedText(tab) === "Roam Caret (dev)");
  if (exactDev) return exactDev;
  const exactRelease = tabs.find((tab) => normalizedText(tab) === "Roam Caret");
  if (exactRelease) return exactRelease;
  return tabs.find((tab) => /^Roam Caret(?:\s|\(|$)/i.test(normalizedText(tab))) || null;
}
function selectRoamCaretSettingsTab(documentLike) {
  const tab = findRoamCaretSettingsTab(documentLike);
  if (!tab || typeof tab.click !== "function") return false;
  tab.click();
  return true;
}
var defaultWait = (delay) => new Promise((resolve) => setTimeout(resolve, delay));
async function openRoamCaretSettings({
  documentLike = typeof document !== "undefined" ? document : null,
  roamAlphaAPI = typeof window !== "undefined" ? window.roamAlphaAPI : null,
  wait = defaultWait,
  attempts = 24,
  intervalMs = 50
} = {}) {
  if (!documentLike) return false;
  if (selectRoamCaretSettingsTab(documentLike)) return true;
  let depotButton = documentLike.querySelector?.(DEPOT_BUTTON_SELECTOR) || null;
  if (!depotButton) {
    try {
      await roamAlphaAPI?.ui?.leftSidebar?.open?.();
    } catch {
    }
    depotButton = documentLike.querySelector?.(DEPOT_BUTTON_SELECTOR) || null;
  }
  if (!depotButton || typeof depotButton.click !== "function") return false;
  depotButton.click();
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (selectRoamCaretSettingsTab(documentLike)) return true;
    await wait(intervalMs);
  }
  return false;
}

// src/extension.js
init_settings();
init_caret_measure();
init_caret_lite();
init_cursor_smith();
init_studio();

// src/ai-tools.js
init_cursor_smith();
var EXTENSION_TOOLS_KEY = "roam-caret";
var MAX_STYLE_NAME = 48;
var INERT_KEYS = /* @__PURE__ */ new Set(["overlayFlicker", "idleDrift", "rowTypeTint", "rowTypeTintAmount"]);
var TOOL_LOOK_KEYS = Object.freeze(LOOK_KEYS.filter((key) => !INERT_KEYS.has(key)));
var DESCRIBE_GROUPS = Object.freeze([
  "shape",
  "colour",
  "blink",
  "movement",
  "effects",
  "torch",
  "selection",
  "sound"
]);
var DESCRIBE_ENUM = Object.freeze(["all", ...DESCRIBE_GROUPS]);
var GUIDE = "Roam Caret draws the text cursor (caret). Call caret_get_look first, then caret_set_look with changes inside `look`. Everyday keys: cursorStyle (Line, Beam, Box, Underline), colorDark and colorLight (hex; set both unless one theme is named), caretWidthPx, cursorOpacity, glow, boxHollow, blinkingEnabled, blinkSpeed, smoothEnabled. Find other settings and effects with caret_get_look using `describe`. Any effect switches to the canvas engine, which costs more while typing, so add effects only when asked. Use `style` to start from a named style, `from_default` for the plain look, `save_as` to keep a named style, and `undo` to revert the last change. Use caret_diagnose to see why a caret is not showing in a field.";
var LOOK_GROUPS = Object.freeze({
  cursorStyle: "shape",
  caretWidthPx: "shape",
  cursorOpacity: "shape",
  glow: "shape",
  showChar: "shape",
  lineSerifs: "shape",
  underlineWidthPx: "shape",
  boxHollow: "shape",
  boxHollowWidth: "shape",
  colorDark: "colour",
  colorLight: "colour",
  gradientEnabled: "colour",
  gradientCount: "colour",
  gradientDark1: "colour",
  gradientDark2: "colour",
  gradientDark3: "colour",
  gradientDark4: "colour",
  gradientLight1: "colour",
  gradientLight2: "colour",
  gradientLight3: "colour",
  gradientLight4: "colour",
  blinkingEnabled: "blink",
  blinkSpeed: "blink",
  blinkOnOffBalance: "blink",
  blinkDelayMs: "blink",
  blinkBreathing: "blink",
  blinkBreathDepth: "blink",
  smoothEnabled: "movement",
  smoothStopBlinking: "movement",
  smoothness: "movement",
  catchUpSpeed: "movement",
  maxCatchUpSpeed: "movement",
  smoothAdaptive: "movement",
  snapOnNewline: "movement",
  moveDelayMs: "movement",
  smear: "movement",
  smearStiffness: "movement",
  smearTrailingStiffness: "movement",
  smearDamping: "movement",
  smearTaper: "movement",
  smearTaperAmount: "movement",
  ghostEnabled: "movement",
  ghostOpacity: "movement",
  ghostLag: "movement",
  popLetters: "effects",
  popRainbow: "effects",
  flameTrail: "effects",
  backspaceDisintegrate: "effects",
  thunderstrike: "effects",
  thunderstrikeSize: "effects",
  thunderstrikeStrength: "effects",
  stardustEnabled: "effects",
  stardustAlwaysOn: "effects",
  stardustDelayMs: "effects",
  stardustRate: "effects",
  stardustOrbit: "effects",
  stardustOrbitRadius: "effects",
  speedDemon: "effects",
  speedDemonSparks: "effects",
  speedDemonSensitivity: "effects",
  speedDemonSparkQuantity: "effects",
  speedDemonSparkTrail: "effects",
  energyEffect: "effects",
  energySpeed: "effects",
  energyAurora: "effects",
  crtEffect: "effects",
  trailLength: "effects",
  trailFadeMs: "effects",
  idleFadeEnabled: "effects",
  idleFadeDelayMs: "effects",
  idleFadeTo: "effects",
  comboEnabled: "effects",
  comboThreshold: "effects",
  comboGlow: "effects",
  comboShower: "effects",
  shakeEnabled: "effects",
  shakeStrength: "effects",
  shakeDurationMs: "effects",
  torchEffect: "torch",
  overlayFollowMode: "torch",
  overlayRadius: "torch",
  overlayDarkness: "torch",
  overlayIntensity: "torch",
  overlayColor: "torch",
  overlayBlinkSync: "torch",
  overlayBlinkDepth: "torch",
  overlaySpeed: "torch",
  selectionColorEnabled: "selection",
  selectionColorDark: "selection",
  selectionColorLight: "selection",
  soundEnabled: "sound",
  soundVolume: "sound",
  soundPitch: "sound",
  soundVariation: "sound"
});
var LOOK_DESCRIPTIONS = Object.freeze({
  cursorStyle: "Caret shape.",
  colorDark: "Caret colour when Roam is dark. Hex like #39ff14.",
  colorLight: "Caret colour when Roam is light. Hex.",
  gradientEnabled: "Paint the caret with a colour ramp instead of one colour. Uses the canvas.",
  gradientCount: "Number of gradient stops, 2 to 4.",
  gradientDark1: "Gradient stop 1 for dark Roam. Hex.",
  gradientDark2: "Gradient stop 2 for dark Roam. Hex.",
  gradientDark3: "Gradient stop 3 for dark Roam. Hex.",
  gradientDark4: "Gradient stop 4 for dark Roam. Hex.",
  gradientLight1: "Gradient stop 1 for light Roam. Hex.",
  gradientLight2: "Gradient stop 2 for light Roam. Hex.",
  gradientLight3: "Gradient stop 3 for light Roam. Hex.",
  gradientLight4: "Gradient stop 4 for light Roam. Hex.",
  caretWidthPx: "Line and Beam thickness in px.",
  cursorOpacity: "Caret opacity.",
  glow: "Soft halo around the caret.",
  showChar: "Solid Box only: draw the letter under the caret in inverted colour.",
  lineSerifs: "Line only: caps on the stem, the classic I-beam. Uses the canvas.",
  underlineWidthPx: "Underline bar thickness in px. 0 scales with the line height.",
  boxHollow: "Box only: outline with no fill.",
  boxHollowWidth: "Hollow Box outline width in px.",
  blinkingEnabled: "Blink on or off.",
  blinkSpeed: "Blink speed multiplier.",
  blinkOnOffBalance: "Share of each blink the caret is lit.",
  blinkDelayMs: "How long the caret stays lit after a key or move before blinking resumes, in ms.",
  blinkBreathing: "Shrink and swell instead of fading out. Needs blinkingEnabled.",
  blinkBreathDepth: "Breathing depth.",
  smoothEnabled: "The caret glides between positions instead of jumping.",
  smoothStopBlinking: "Smooth movement: do not blink while typing.",
  smoothness: "Smooth movement: glide amount.",
  catchUpSpeed: "Smooth movement: catch-up speed.",
  maxCatchUpSpeed: "Smooth movement: top catch-up speed when typing fast.",
  smoothAdaptive: "Smooth movement: speed up when typing fast.",
  snapOnNewline: "Jump to a new line instead of sweeping through the text between.",
  moveDelayMs: "Delay before the caret moves, in ms.",
  smear: "Motion smear: the caret stretches along its line of travel.",
  smearStiffness: "Motion smear stiffness.",
  smearTrailingStiffness: "Motion smear trailing stiffness.",
  smearDamping: "Motion smear damping.",
  smearTaper: "Motion smear: narrow the trailing end to a point.",
  smearTaperAmount: "Motion smear taper amount.",
  popLetters: "Typed characters fly off the caret.",
  popRainbow: "Popping letters: step each letter through the colour wheel.",
  flameTrail: "Pixel trail: a burst of fading pixels when the caret moves.",
  backspaceDisintegrate: "Needs flameTrail: deleting throws the pixels outward.",
  thunderstrike: "Needs flameTrail: Enter calls a bolt of pixel lightning onto the new line.",
  thunderstrikeSize: "Thunderstrike bolt size in px.",
  thunderstrikeStrength: "Thunderstrike strength.",
  stardustEnabled: "Stardust: a slow stream of drifting, fading motes.",
  stardustAlwaysOn: "Stardust: stream all the time, not only when idle.",
  stardustDelayMs: "Stardust: idle time before it starts, in ms.",
  stardustRate: "Stardust density.",
  stardustOrbit: "Stardust: motes circle the caret.",
  stardustOrbitRadius: "Stardust orbit radius in px.",
  speedDemon: "The caret heats toward white-hot as typing gets faster.",
  speedDemonSparks: "Speed demon: throw embers at high heat.",
  speedDemonSensitivity: "Speed demon sensitivity.",
  speedDemonSparkQuantity: "Speed demon spark quantity.",
  speedDemonSparkTrail: "Speed demon spark trail in px.",
  energyEffect: "Energy beam: a brightness wave travelling along the caret.",
  energySpeed: "Energy beam speed.",
  energyAurora: "Energy beam with gradientEnabled: warp and mix the gradient.",
  crtEffect: "CRT: a phosphor trail behind the caret.",
  trailLength: "CRT trail length.",
  trailFadeMs: "CRT trail fade time in ms.",
  torchEffect: "Torch: darken the page except a pool of light around the caret.",
  overlayFollowMode: "Torch follows the caret, the mouse pointer, or picks by itself.",
  overlayRadius: "Torch light size in px.",
  overlayDarkness: "Torch darkness outside the light.",
  overlayIntensity: "Torch warmth.",
  overlayColor: "Torch light colour. Hex.",
  overlayBlinkSync: "Torch light breathes with the caret's blink.",
  overlayBlinkDepth: "Torch blink depth.",
  overlaySpeed: "Torch follow speed.",
  idleFadeEnabled: "Dim the caret after typing stops.",
  idleFadeDelayMs: "Idle fade delay in ms.",
  idleFadeTo: "Idle fade: opacity to fade to.",
  selectionColorEnabled: "Selected text takes this colour instead of the caret colour.",
  selectionColorDark: "Selected text highlight colour for dark Roam. Hex.",
  selectionColorLight: "Selected text highlight colour for light Roam. Hex.",
  ghostEnabled: "Ghost: a second, fainter caret trailing behind the real one.",
  ghostOpacity: "Ghost caret opacity.",
  ghostLag: "Ghost caret catch-up.",
  comboEnabled: "Combo: typing streaks escalate the caret.",
  comboThreshold: "Keys for a full combo.",
  comboGlow: "Combo: glow with the streak.",
  comboShower: "Combo: throw sparks at a high streak.",
  shakeEnabled: "A short kick on Backspace or Delete.",
  shakeStrength: "Shake strength in px.",
  shakeDurationMs: "Shake duration in ms.",
  soundEnabled: "Typewriter click on every key. Turn on only when the user asks for sound.",
  soundVolume: "Typewriter sound volume.",
  soundPitch: "Typewriter sound pitch.",
  soundVariation: "Typewriter sound variation."
});
var NEEDS = {
  popRainbow: [(s) => s.popLetters === true, "popLetters is on"],
  backspaceDisintegrate: [(s) => s.flameTrail === true, "flameTrail is on"],
  thunderstrike: [(s) => s.flameTrail === true, "flameTrail is on"],
  stardustAlwaysOn: [(s) => s.stardustEnabled === true, "stardustEnabled is on"],
  stardustOrbit: [(s) => s.stardustEnabled === true, "stardustEnabled is on"],
  speedDemonSparks: [(s) => s.speedDemon === true, "speedDemon is on"],
  energyAurora: [(s) => s.energyEffect === true && s.gradientEnabled === true, "energyEffect and gradientEnabled are on"],
  blinkBreathing: [(s) => s.blinkingEnabled === true, "blinkingEnabled is on"],
  smear: [(s) => s.cursorStyle !== "Beam", "cursorStyle is not Beam"],
  smearTaper: [(s) => s.smear === true, "smear is on"],
  comboGlow: [(s) => s.comboEnabled === true, "comboEnabled is on"],
  comboShower: [(s) => s.comboEnabled === true, "comboEnabled is on"],
  overlayBlinkSync: [(s) => s.torchEffect === true, "torchEffect is on"],
  smoothStopBlinking: [(s) => s.smoothEnabled === true, "smoothEnabled is on"],
  smoothAdaptive: [(s) => s.smoothEnabled === true, "smoothEnabled is on"],
  boxHollow: [(s) => s.cursorStyle === "Box", "cursorStyle is Box"],
  showChar: [(s) => s.cursorStyle === "Box" && s.boxHollow !== true, "cursorStyle is Box and boxHollow is off"],
  lineSerifs: [(s) => s.cursorStyle === "Line", "cursorStyle is Line"]
};
var LOOK_KEY_SET = new Set(TOOL_LOOK_KEYS);
function hasOwn(obj, key) {
  return !!obj && Object.prototype.hasOwnProperty.call(obj, key);
}
function describeLookSettings(group, settings = DEFAULTS) {
  const list = [];
  for (const key of TOOL_LOOK_KEYS) {
    const keyGroup = LOOK_GROUPS[key];
    if (group !== "all" && keyGroup !== group) continue;
    const def = DEFAULTS[key];
    const value = hasOwn(settings, key) ? settings[key] : def;
    const description = LOOK_DESCRIPTIONS[key];
    if (typeof def === "boolean") {
      list.push({ key, group: keyGroup, type: "boolean", default: def, value, description });
    } else if (typeof def === "number") {
      const spec = NUM_SPECS[key];
      const item = { key, group: keyGroup, type: "number" };
      if (spec) {
        item.min = spec.min;
        item.max = spec.max;
        item.step = spec.step;
      }
      item.default = def;
      item.value = value;
      item.description = description;
      list.push(item);
    } else if (ENUMS[key]) {
      list.push({
        key,
        group: keyGroup,
        type: "string",
        options: [...ENUMS[key]],
        default: def,
        value,
        description
      });
    } else {
      list.push({ key, group: keyGroup, type: "string", default: def, value, description });
    }
  }
  return list;
}
function editDistance(a, b) {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    const ca = a[i - 1];
    for (let j = 1; j <= n; j++) {
      const cost = ca === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = cur;
  }
  return prev[n];
}
function suggestLookKeys(rawKey) {
  const raw = String(rawKey || "").toLowerCase();
  const norm = raw.replace(/[_-\s]+/g, "").replace(/colour/g, "color");
  if (!norm) return [];
  const exact = [];
  const sub2 = [];
  const near = [];
  const maxDist = Math.max(2, Math.min(4, Math.ceil(norm.length * 0.45)));
  for (const key of TOOL_LOOK_KEYS) {
    const kLow = key.toLowerCase();
    if (kLow === raw || kLow === norm) {
      exact.push(key);
    } else if (kLow.includes(norm) || norm.includes(kLow)) {
      sub2.push({ key, diff: Math.abs(kLow.length - norm.length) });
    } else {
      const dist = editDistance(norm, kLow);
      if (dist <= maxDist) near.push({ key, dist, diff: Math.abs(kLow.length - norm.length) });
    }
  }
  sub2.sort((a, b) => a.diff - b.diff || a.key.localeCompare(b.key));
  near.sort((a, b) => a.dist - b.dist || a.diff - b.diff || a.key.localeCompare(b.key));
  const out = [...exact];
  for (const item of sub2) {
    if (out.length >= 3) break;
    if (!out.includes(item.key)) out.push(item.key);
  }
  for (const item of near) {
    if (out.length >= 3) break;
    if (!out.includes(item.key)) out.push(item.key);
  }
  return out.slice(0, 3);
}
function validateLookPatch(patch) {
  const values = {};
  const adjusted = [];
  const errors = [];
  const unknown = [];
  for (const [key, value] of Object.entries(patch || {})) {
    if (!LOOK_KEY_SET.has(key)) {
      unknown.push(key);
      continue;
    }
    const def = DEFAULTS[key];
    if (typeof def === "boolean") {
      if (typeof value === "boolean") values[key] = value;
      else errors.push({ key, value, expected: "true or false" });
    } else if (typeof def === "number") {
      const spec = NUM_SPECS[key];
      if (typeof value !== "number" || !Number.isFinite(value)) {
        errors.push({
          key,
          value,
          expected: spec ? `a number from ${spec.min} to ${spec.max}` : "a number"
        });
        continue;
      }
      let applied;
      if (spec) {
        const stepped = Math.round(value / spec.step) * spec.step;
        applied = Number(Math.min(spec.max, Math.max(spec.min, stepped)).toFixed(4));
      } else {
        applied = Number(value.toFixed(4));
      }
      values[key] = applied;
      if (applied !== value) adjusted.push({ key, requested: value, applied });
    } else if (ENUMS[key]) {
      const members = ENUMS[key];
      let match = null;
      if (typeof value === "string") {
        if (members.includes(value)) match = value;
        else {
          const lower = value.toLowerCase();
          const hits = members.filter((m) => m.toLowerCase() === lower);
          if (hits.length === 1) match = hits[0];
        }
      }
      if (match === null) errors.push({ key, value, expected: `one of ${members.join(", ")}` });
      else values[key] = match;
    } else if (HEX_KEYS.has(key)) {
      const hex = normalizeHex(value, null);
      if (hex === null) errors.push({ key, value, expected: "a hex colour like #ff00aa" });
      else values[key] = hex;
    } else if (typeof value === "string") {
      values[key] = value;
    } else {
      errors.push({ key, value, expected: "text" });
    }
  }
  return { ok: unknown.length === 0 && errors.length === 0, values, adjusted, errors, unknown };
}
function notRunning(runtime2) {
  if (!runtime2 || typeof runtime2.lookState !== "function") {
    return { ok: false, code: "not-running", error: "Roam Caret is not running." };
  }
  return null;
}
function failed(error) {
  return { ok: false, code: "failed", error: String(error?.message || error) };
}
function styleLists(settings) {
  return { builtin: Object.keys(BUILTIN_PRESETS), saved: Object.keys(settings.presets || {}) };
}
function resolveStyle(name, settings) {
  const presets = settings.presets || {};
  if (hasOwn(BUILTIN_PRESETS, name)) return { name, snap: BUILTIN_PRESETS[name] };
  if (hasOwn(presets, name)) return { name, snap: presets[name] };
  const lower = name.toLowerCase();
  const hits = [
    ...Object.keys(BUILTIN_PRESETS).map((n) => [n, BUILTIN_PRESETS[n]]),
    ...Object.keys(presets).map((n) => [n, presets[n]])
  ].filter(([n]) => n.toLowerCase() === lower);
  if (hits.length === 1) return { name: hits[0][0], snap: hits[0][1] };
  if (hits.length > 1) return { ambiguous: true, matches: hits.map(([n]) => n) };
  return null;
}
function formatInvalidErrors(errors) {
  if (!errors?.length) return "Invalid value.";
  const first = errors[0];
  const tail = errors.length > 1 ? ` (and ${errors.length - 1} more)` : "";
  return `Invalid value for ${first.key}: expected ${first.expected}.${tail}`;
}
function matchSavedStyle(presets, name) {
  if (!presets || !name) return { match: null, matches: [] };
  if (hasOwn(presets, name)) return { match: name, matches: [name] };
  const lower = String(name).toLowerCase();
  const hits = Object.keys(presets).filter((k) => k.toLowerCase() === lower);
  if (hits.length === 1) return { match: hits[0], matches: hits };
  return { match: null, matches: hits };
}
var SET_LOOK_CONTROL_KEYS = /* @__PURE__ */ new Set([
  "look",
  "style",
  "from_default",
  "save_as",
  "replace_saved",
  "enabled",
  "undo"
]);
function findBuiltinCaseInsensitive(name) {
  if (!name) return null;
  if (hasOwn(BUILTIN_PRESETS, name)) return name;
  const lower = name.toLowerCase();
  for (const key of Object.keys(BUILTIN_PRESETS)) {
    if (key.toLowerCase() === lower) return key;
  }
  return null;
}
function diffPrevious(before, after) {
  const previous = {};
  for (const key of TOOL_LOOK_KEYS) {
    if (before[key] !== after[key]) previous[key] = before[key];
  }
  const beforeEnabled = before.enabled !== false;
  const afterEnabled = after.enabled !== false;
  if (beforeEnabled !== afterEnabled) previous.enabled = beforeEnabled;
  return previous;
}
function createGetLookTool(runtime2, version) {
  return {
    name: "caret_get_look",
    description: "Read how the text cursor (caret) looks now: its shape, colour (color), glow, blink and effects where they differ from the usual values, the active style, the built-in and stored style names, the theme, and what the look costs while typing. With describe, also explains every setting.",
    readOnly: true,
    parameters: {
      type: "object",
      properties: {
        include_defaults: {
          type: "boolean",
          description: "Return every setting, not only the changed ones."
        },
        describe: {
          type: "string",
          enum: [...DESCRIBE_ENUM],
          description: "Also return the settings of this group with type, range, options and meaning."
        }
      },
      additionalProperties: false
    },
    async execute(rawArgs) {
      const missing = notRunning(runtime2);
      if (missing) return missing;
      try {
        const args = rawArgs == null ? {} : rawArgs;
        if (typeof args !== "object" || Array.isArray(args)) {
          return { ok: false, code: "invalid-arguments", error: "Arguments must be an object." };
        }
        const { include_defaults, describe } = args;
        const typeErrors = [];
        if (include_defaults !== void 0 && typeof include_defaults !== "boolean") {
          typeErrors.push({ key: "include_defaults", value: include_defaults, expected: "true or false" });
        }
        let describeGroup = null;
        if (describe !== void 0) {
          if (typeof describe === "string") {
            const lower = describe.toLowerCase();
            const match = DESCRIBE_ENUM.find((g) => g === lower);
            if (match) describeGroup = match;
          }
          if (!describeGroup) {
            typeErrors.push({ key: "describe", value: describe, expected: `one of ${DESCRIBE_ENUM.join(", ")}` });
          }
        }
        if (typeErrors.length) {
          return { ok: false, code: "invalid-value", errors: typeErrors, error: formatInvalidErrors(typeErrors) };
        }
        const { settings, mode, mobile, theme } = runtime2.lookState();
        const look = {};
        for (const key of TOOL_LOOK_KEYS) {
          if (include_defaults === true || settings[key] !== DEFAULTS[key]) look[key] = settings[key];
        }
        const because = canvasBecause(settings);
        const result = {
          ok: true,
          version,
          enabled: settings.enabled !== false,
          mode,
          mobile,
          theme: theme || "light",
          usesCanvas: because.length > 0,
          canvasBecause: because,
          activeStyle: settings.activePreset || null,
          look,
          styles: styleLists(settings)
        };
        if (describeGroup) result.settings = describeLookSettings(describeGroup, settings);
        return result;
      } catch (error) {
        return failed(error);
      }
    }
  };
}
function createSetLookTool(runtime2) {
  return {
    name: "caret_set_look",
    description: 'Change the text cursor (caret) live and keep the change. Put the settings in `look`, for example {"cursorStyle":"Box","colorDark":"#8fd3ff","glow":true}. Nothing is applied if a value is invalid. Can start from a named style, keep the result as a named style, or undo the last change.',
    parameters: {
      type: "object",
      properties: {
        look: {
          type: "object",
          description: "Settings to change, by key. Keys not given stay as they are. caret_get_look with describe names them all."
        },
        style: {
          type: "string",
          description: "Start from this built-in or stored style, then apply `look`."
        },
        from_default: {
          type: "boolean",
          description: "Start from the plain look, then apply `look`."
        },
        save_as: {
          type: "string",
          description: "Keep the result as a style with this name."
        },
        replace_saved: {
          type: "boolean",
          description: "Let save_as replace a stored style of the same name."
        },
        enabled: {
          type: "boolean",
          description: "Turn Roam Caret on or off."
        },
        undo: {
          type: "boolean",
          description: "Put back the look from before the last caret_set_look call. Pass nothing else."
        }
      }
    },
    async execute(rawArgs) {
      const missing = notRunning(runtime2);
      if (missing) return missing;
      try {
        const args = rawArgs == null ? {} : rawArgs;
        if (typeof args !== "object" || Array.isArray(args)) {
          return { ok: false, code: "invalid-arguments", error: "Arguments must be an object." };
        }
        const { look, style, from_default, save_as, replace_saved, enabled, undo } = args;
        const typeErrors = [];
        if (undo !== void 0 && typeof undo !== "boolean") {
          typeErrors.push({ key: "undo", value: undo, expected: "true or false" });
        }
        if (undo !== void 0) {
          const hasOther = Object.keys(args).some((k) => k !== "undo" && args[k] !== void 0);
          if (hasOther) {
            typeErrors.push({ key: "undo", value: undo, expected: "undo alone with no other arguments" });
          }
        }
        if (look !== void 0 && (look === null || typeof look !== "object" || Array.isArray(look))) {
          typeErrors.push({ key: "look", value: look, expected: "an object of settings" });
        }
        if (style !== void 0 && (typeof style !== "string" || !style.trim())) {
          typeErrors.push({ key: "style", value: style, expected: "a style name" });
        }
        if (from_default !== void 0 && typeof from_default !== "boolean") {
          typeErrors.push({ key: "from_default", value: from_default, expected: "true or false" });
        }
        if (enabled !== void 0 && typeof enabled !== "boolean") {
          typeErrors.push({ key: "enabled", value: enabled, expected: "true or false" });
        }
        if (replace_saved !== void 0 && typeof replace_saved !== "boolean") {
          typeErrors.push({ key: "replace_saved", value: replace_saved, expected: "true or false" });
        }
        if (save_as !== void 0 && (typeof save_as !== "string" || [...save_as.trim()].length < 1 || [...save_as.trim()].length > MAX_STYLE_NAME)) {
          typeErrors.push({ key: "save_as", value: save_as, expected: `a style name of 1 to ${MAX_STYLE_NAME} characters` });
        }
        const lookPatch = /* @__PURE__ */ Object.create(null);
        if (look && typeof look === "object" && !Array.isArray(look)) {
          for (const [k, v] of Object.entries(look)) lookPatch[k] = v;
        }
        for (const [k, v] of Object.entries(args)) {
          if (SET_LOOK_CONTROL_KEYS.has(k)) continue;
          if (hasOwn(lookPatch, k) && !Object.is(lookPatch[k], v)) {
            typeErrors.push({ key: k, value: v, expected: "one value (given in both look and top level)" });
          } else {
            lookPatch[k] = v;
          }
        }
        if (typeErrors.length) {
          return { ok: false, code: "invalid-value", errors: typeErrors, error: formatInvalidErrors(typeErrors) };
        }
        if (undo === true) {
          const runUndo = async () => {
            const snap = runtime2.getUndoSnapshot?.();
            if (!snap) {
              return { ok: false, code: "nothing-to-undo", error: "There is no previous caret_set_look change to undo." };
            }
            const before = runtime2.lookState().settings;
            const restorePatch = {
              ...pickLook(snap.look),
              activePreset: snap.activePreset || "",
              enabled: snap.enabled !== false
            };
            if (typeof runtime2.commitLookPatch === "function") {
              await runtime2.commitLookPatch(restorePatch);
            } else {
              runtime2.applyLookPatch(restorePatch);
            }
            const { settings, mode, mobile } = runtime2.lookState();
            const previous = diffPrevious(before, settings);
            const applied = {};
            for (const key of Object.keys(previous)) {
              if (LOOK_KEY_SET.has(key)) applied[key] = settings[key];
            }
            runtime2.setUndoSnapshot?.({
              look: pickLook(before),
              activePreset: before.activePreset || "",
              enabled: before.enabled !== false,
              savedStyle: null
            });
            const because = canvasBecause(settings);
            const usesCanvas = because.length > 0;
            const notes = [];
            if (snap.savedStyle) {
              notes.push(`The saved style "${snap.savedStyle}" was kept; use caret_delete_style to delete it.`);
            }
            if (settings.enabled === false) notes.push("Roam Caret is off. Pass enabled true to show the caret.");
            if (mobile) notes.push("The caret does not draw on mobile. The look is saved for desktop.");
            if (usesCanvas) notes.push("This look uses the canvas engine (effects on).");
            return {
              ok: true,
              undone: true,
              applied,
              previous,
              adjusted: [],
              enabled: settings.enabled !== false,
              mode,
              usesCanvas,
              canvasBecause: because,
              activeStyle: settings.activePreset || null,
              saved: null,
              notes
            };
          };
          return typeof runtime2.runToolSerialized === "function" ? await runtime2.runToolSerialized(runUndo) : await runUndo();
        }
        if (Object.keys(lookPatch).length === 0 && style === void 0 && from_default !== true && save_as === void 0 && enabled === void 0) {
          return { ok: false, code: "nothing-to-do", error: "Pass at least one setting to change." };
        }
        const checked = validateLookPatch(lookPatch);
        if (checked.unknown.length) {
          const did_you_mean = /* @__PURE__ */ Object.create(null);
          for (const key of checked.unknown) did_you_mean[key] = suggestLookKeys(key);
          return {
            ok: false,
            code: "unknown-setting",
            unknown: checked.unknown,
            did_you_mean,
            error: "Unknown setting. Call caret_get_look with describe to see every setting key."
          };
        }
        if (checked.errors.length) {
          return { ok: false, code: "invalid-value", errors: checked.errors, error: formatInvalidErrors(checked.errors) };
        }
        const { values, adjusted } = checked;
        const run = async () => {
          const before = runtime2.lookState().settings;
          let resolved = null;
          if (style !== void 0) {
            resolved = resolveStyle(style, before);
            if (!resolved) {
              return {
                ok: false,
                code: "unknown-style",
                style,
                styles: styleLists(before),
                error: `Unknown style "${style}". Pick one from styles.builtin or styles.saved.`
              };
            }
            if (resolved.ambiguous) {
              return {
                ok: false,
                code: "ambiguous-style",
                style,
                matches: resolved.matches,
                styles: styleLists(before),
                error: `More than one style matches "${style}" (${resolved.matches.join(", ")}). Pass the exact name.`
              };
            }
          }
          const name = save_as === void 0 ? null : save_as.trim();
          if (name !== null) {
            const problem = runtime2.styleSaveProblem(name);
            if (problem) return { ok: false, code: "cannot-save-style", error: problem };
            const { match: existing, matches } = matchSavedStyle(before.presets, name);
            if (matches.length > 0 && replace_saved !== true) {
              const label = existing || matches[0];
              return {
                ok: false,
                code: "style-exists",
                error: `A saved style named "${label}" already exists. Choose another name, or pass replace_saved true to replace it.`
              };
            }
            if (!existing && matches.length > 1) {
              return {
                ok: false,
                code: "ambiguous-style",
                matches,
                error: `More than one stored style matches "${name}" (${matches.join(", ")}). Pass the exact name to replace it.`
              };
            }
          }
          let patch = {};
          if (from_default === true) patch = { ...normalizePresetSnapshot(DEFAULTS) };
          if (resolved) patch = { ...patch, ...pickLook(resolved.snap) };
          patch = { ...patch, ...values };
          if (resolved && Object.keys(values).length === 0) patch.activePreset = resolved.name;
          else if (from_default === true && !resolved) patch.activePreset = "";
          if (enabled !== void 0) patch.enabled = enabled;
          let saved = null;
          if (typeof runtime2.commitLookPatch === "function") {
            saved = await runtime2.commitLookPatch(patch, { saveAs: name });
          } else {
            runtime2.applyLookPatch(patch);
            if (name !== null) saved = await runtime2.saveStyle(name);
          }
          const { settings, mode, mobile } = runtime2.lookState();
          const previous = diffPrevious(before, settings);
          const changedAnything = Object.keys(previous).length > 0 || (before.activePreset || "") !== (settings.activePreset || "");
          if (changedAnything) {
            runtime2.setUndoSnapshot?.({
              look: pickLook(before),
              activePreset: before.activePreset || "",
              enabled: before.enabled !== false,
              savedStyle: saved
            });
          }
          const applied = {};
          for (const key of Object.keys(patch)) {
            if (!LOOK_KEY_SET.has(key)) continue;
            if (resolved || from_default === true) {
              if (hasOwn(values, key) || settings[key] !== DEFAULTS[key]) applied[key] = settings[key];
            } else {
              applied[key] = settings[key];
            }
          }
          const because = canvasBecause(settings);
          const usesCanvas = because.length > 0;
          const notes = [];
          if (settings.enabled === false) notes.push("Roam Caret is off. Pass enabled true to show the caret.");
          if (mobile) notes.push("The caret does not draw on mobile. The look is saved for desktop.");
          if (usesCanvas) notes.push("This look uses the canvas engine (effects on).");
          for (const key of Object.keys(values)) {
            const need = NEEDS[key];
            if (values[key] === true && need && !need[0](settings)) {
              notes.push(`${key} has no effect until ${need[1]}.`);
            }
          }
          return {
            ok: true,
            applied,
            previous,
            adjusted,
            enabled: settings.enabled !== false,
            mode,
            usesCanvas,
            canvasBecause: because,
            activeStyle: settings.activePreset || null,
            saved,
            notes
          };
        };
        return typeof runtime2.runToolSerialized === "function" ? await runtime2.runToolSerialized(run) : await run();
      } catch (error) {
        return failed(error);
      }
    }
  };
}
function createDiagnoseTool(runtime2, version) {
  return {
    name: "caret_diagnose",
    description: "Explain where Roam Caret draws the text cursor (caret) and where it leaves the browser's own: the field in focus now, the fields used most recently, the reason for each (a password field, a dialog on top, selected text and so on), and the time one caret update takes.",
    readOnly: true,
    parameters: {
      type: "object",
      properties: {},
      additionalProperties: false
    },
    async execute(rawArgs) {
      const missing = notRunning(runtime2);
      if (missing) return missing;
      try {
        const args = rawArgs == null ? {} : rawArgs;
        if (typeof args !== "object" || Array.isArray(args)) {
          return { ok: false, code: "invalid-arguments", error: "Arguments must be an object." };
        }
        if (typeof runtime2.diagnoseState !== "function") {
          return { ok: false, code: "not-running", error: "Roam Caret diagnostics are not available." };
        }
        const diag = runtime2.diagnoseState();
        const notes = [];
        if (diag.nowInChat) {
          notes.push("Focus is currently in the chat input; see `recent` for the field used before it.");
        } else {
          notes.push("`recent` lists the fields used most recently, newest first.");
        }
        return {
          ok: true,
          version: diag.version ?? version,
          enabled: diag.enabled,
          mobile: diag.mobile,
          engine: diag.engine,
          theme: diag.theme,
          now: diag.now,
          recent: diag.recent,
          cost: diag.cost,
          notes
        };
      } catch (error) {
        return failed(error);
      }
    }
  };
}
function createDeleteStyleTool(runtime2) {
  return {
    name: "caret_delete_style",
    description: "Delete one stored text cursor (caret) style by name. Built-in styles cannot be deleted.",
    parameters: {
      type: "object",
      properties: {
        name: {
          type: "string",
          description: "The stored style to delete."
        }
      },
      required: ["name"],
      additionalProperties: false
    },
    async execute(rawArgs) {
      const missing = notRunning(runtime2);
      if (missing) return missing;
      try {
        const args = rawArgs == null ? {} : rawArgs;
        if (typeof args !== "object" || Array.isArray(args)) {
          return { ok: false, code: "invalid-arguments", error: "Arguments must be an object." };
        }
        const rawName = args.name;
        if (typeof rawName !== "string" || !rawName.trim()) {
          return {
            ok: false,
            code: "invalid-value",
            errors: [{ key: "name", value: rawName, expected: "a stored style name" }],
            error: "Pass the name of a stored style to delete."
          };
        }
        const trimmed = rawName.trim();
        const run = async () => {
          const before = runtime2.lookState().settings;
          const presets = before.presets || {};
          const { match: matched, matches } = matchSavedStyle(presets, trimmed);
          if (!matched) {
            if (matches.length > 1) {
              return {
                ok: false,
                code: "ambiguous-style",
                matches,
                error: `More than one stored style matches "${trimmed}" (${matches.join(", ")}). Pass the exact name to delete it.`
              };
            }
            const builtin = findBuiltinCaseInsensitive(trimmed);
            if (builtin) {
              return {
                ok: false,
                code: "builtin-style",
                error: `"${builtin}" is a built-in style and cannot be deleted.`
              };
            }
            return {
              ok: false,
              code: "unknown-style",
              styles: styleLists(before),
              error: `No stored style named "${trimmed}" was found.`
            };
          }
          await runtime2.deleteSavedStyle(matched);
          const after = runtime2.lookState().settings;
          return {
            ok: true,
            deleted: matched,
            styles: styleLists(after)
          };
        };
        return typeof runtime2.runToolSerialized === "function" ? await runtime2.runToolSerialized(run) : await run();
      } catch (error) {
        return failed(error);
      }
    }
  };
}
function createCaretExtensionTools({ runtime: runtime2, version }) {
  return {
    name: "Roam Caret (text cursor)",
    version,
    description: "The text cursor (caret): read and change how it looks, and check why it is not showing in a field.",
    group: "Appearance",
    guide: GUIDE,
    tools: [
      createGetLookTool(runtime2, version),
      createSetLookTool(runtime2),
      createDiagnoseTool(runtime2, version),
      createDeleteStyleTool(runtime2)
    ]
  };
}
function installCaretExtensionTools(win, registration) {
  if (!win) return () => {
  };
  const registry = win.RoamExtensionTools = win.RoamExtensionTools || {};
  registry[EXTENSION_TOOLS_KEY] = registration;
  return () => {
    if (win.RoamExtensionTools?.[EXTENSION_TOOLS_KEY] === registration) {
      delete win.RoamExtensionTools[EXTENSION_TOOLS_KEY];
    }
  };
}

// src/extension.js
init_theme();
var VERSION = "0.9.1";
var CANVAS_Z_INDEX = 40;
var VERSION_FLAG = "__ROAM_CURSOR_SMITH_VERSION";
var DIAG_FLAG = "__ROAM_CARET_DIAG";
var DIAG_RING = 20;
var HEX62 = /^#[0-9a-fA-F]{6}$/;
var MAX_PRESET_NAME = 48;
var activeLifecycle = null;
var runtime = null;
var engineModule = null;
var engineLoadPromise = null;
async function loadCursorEngine() {
  if (engineModule) return engineModule;
  if (!engineLoadPromise) {
    engineLoadPromise = Promise.resolve().then(() => (init_cursor_engine(), cursor_engine_exports)).then((mod) => {
      engineModule = mod;
      return mod;
    }).catch((err) => {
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
  return typeof document !== "undefined" && !!document.body && typeof document.createElement === "function";
}
function canStartEngine() {
  return canStartLite() && typeof requestAnimationFrame === "function";
}
function lookKey(snap) {
  return JSON.stringify(pickLook(snap));
}
function hasOwn2(obj, key) {
  return !!obj && Object.prototype.hasOwnProperty.call(obj, key);
}
var FORBIDDEN_STYLE_KEYS = /* @__PURE__ */ new Set(["__proto__", "constructor", "prototype"]);
var BUILTIN_LOWER = new Set(Object.keys(BUILTIN_PRESETS).map((name) => name.toLowerCase()));
function isReservedName(name) {
  if (!name || FORBIDDEN_STYLE_KEYS.has(name)) return true;
  const lower = name.toLowerCase();
  return lower === "custom" || lower === "current" || BUILTIN_LOWER.has(lower);
}
function findSavedStyleKey(presets, name) {
  if (!presets || !name) return null;
  if (hasOwn2(presets, name)) return name;
  const lower = name.toLowerCase();
  for (const key of Object.keys(presets)) {
    if (key.toLowerCase() === lower) return key;
  }
  return null;
}
function uniquePresetName(name, snap, presets = {}) {
  const key = lookKey(snap);
  const free = (candidate) => {
    if (isReservedName(candidate)) return false;
    const existing = findSavedStyleKey(presets, candidate);
    return !existing || lookKey(presets[existing]) === key;
  };
  const base = String(name || "").trim().slice(0, MAX_PRESET_NAME) || "Imported preset";
  if (free(base)) return base;
  for (let i = 2; i < 1e3; i += 1) {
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
var CursorSmithRuntime = class {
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
        globalThis[VERSION_FLAG] = void 0;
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
    const live = (!!this._engine || !!this._lite || !!this._native) && !!this._settings.enabled && !this.mobile;
    try {
      document.body?.classList?.toggle(BODY_ACTIVE_CLASS, live);
      document.body?.classList?.toggle(
        BODY_HIDE_NATIVE_CLASS,
        live && !!this._settings.hideNativeCaret && !this._native
      );
    } catch {
    }
  }
  ensureDiag() {
    if (this._diag) return this._diag;
    const runtime2 = this;
    this._diag = {
      measureCount: 0,
      measures: [],
      // Bench kill switch: detaches every listener, observer, frame and the
      // blink, and hides the caret. Nothing is persisted or written.
      suspend: () => runtime2.suspend(),
      resume: () => runtime2.resume(),
      get suspended() {
        return runtime2._suspended;
      }
    };
    try {
      (typeof document !== "undefined" && document.defaultView || globalThis)[DIAG_FLAG] = this._diag;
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
      const win = typeof document !== "undefined" && document.defaultView || globalThis;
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
        lifecycle: this.lifecycle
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
    if (this.lifecycle.disposed || this._suspended || this.mobile || !this._settings.enabled || this._canvasFollower || !canStartLite()) return;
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
        recorder: this._diagRecorder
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
        recorder: this._diagRecorder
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
        recorder: this._diagRecorder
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
    if (this.lifecycle.disposed || this._suspended || this.mobile || !this._settings.enabled || this._engine || !canStartEngine()) return !!this._engine;
    if (!needsCanvas(this._settings)) return false;
    const ticket = this._engineTicket = (this._engineTicket || 0) + 1;
    this.ensureMeasurer();
    this.startCanvasFollower();
    try {
      const mod = await loadCursorEngine();
      if (ticket !== this._engineTicket) return false;
      if (this.lifecycle.disposed || this._suspended || !needsCanvas(this._settings) || this._engine) {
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
        onFatal: (err) => this.engineFailed(err)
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
        callback: () => this.openSettings()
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
          if (!ok && needsCanvas(this._settings) && !this._engine && ticket === this._engineTicket && !this._suspended) {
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
        onSaveStyle: (name) => this.saveStyle(typeof name === "string" ? name : void 0),
        onCopyCode: () => this.copyShareCode(),
        onImport: () => this.importShareCode(),
        onStudio: () => this.openSettings()
      }
    });
  }
  async rebuildPanel() {
    if (this.lifecycle.disposed || !this._depotPanelReady) return;
    await mirrorToDepot(this.extensionAPI, this._settings, void 0, () => this.lifecycle.disposed);
    if (this.lifecycle.disposed || !this._depotPanelReady) return;
    await this.lifecycle.settingsPanel(this.extensionAPI, this.depotPanelConfig());
  }
  async setFromDepot(id, raw) {
    if (this.lifecycle.disposed) return;
    if (id === "cs-import-code") {
      await this.extensionAPI.settings.set("cs-import-code", raw);
      return;
    }
    if (id === STYLE_NAME_ID) {
      await this.extensionAPI.settings.set(STYLE_NAME_ID, String(raw ?? ""));
      return;
    }
    if (id === SAVED_STYLES_ID) {
      const name = String(raw ?? "");
      const snap = hasOwn2(this._settings.presets, name) ? this._settings.presets[name] : null;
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
      if (!HEX62.test(raw)) return;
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
      suspended: this._suspended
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
    const hadPrev = hasOwn2(prevPresets, name);
    const prevSnap = hadPrev ? prevPresets[name] : void 0;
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
    const epoch = this._persistEpoch = (this._persistEpoch || 0) + 1;
    this.renderPanel();
    try {
      await persistOptions(this.extensionAPI, nextSettings);
    } catch (err) {
      if (!this.lifecycle.disposed) {
        const rollback = (base) => {
          const restored = { ...base };
          const curPresets = { ...base.presets || {} };
          if (hadPrev && !hasOwn2(curPresets, name)) curPresets[name] = prevSnap;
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
    const engine = this._engine ? "canvas" : this._lite ? "lite" : this._native ? "browser" : this._canvasFollower && this._mode === "canvas" ? "canvas" : "browser";
    const ctrl = this._canvasFollower || this._lite || this._native;
    const snap = ctrl?.diagnose?.() || this._diagRecorder.snapshot(activeEl, doc);
    let now = snap.now;
    let nowInChat = !!snap.nowInChat;
    if (this._suspended || this.mobile || !enabled || this._engineFailed) {
      const field = describeField(activeEl, doc);
      const reason = this._suspended ? DIAG_REASONS.SUSPENDED : this.mobile ? DIAG_REASONS.MOBILE : !enabled ? DIAG_REASONS.OFF : DIAG_REASONS.ENGINE_FAILED;
      now = { field, caret: field ? "browser" : "none", reason };
      nowInChat = field ? isChatField(activeEl) : false;
    }
    const rawMeasures = Array.isArray(this._diag?.measures) ? this._diag.measures.filter((v) => typeof v === "number" && Number.isFinite(v)) : [];
    let msPerUpdate = null;
    if (rawMeasures.length > 0) {
      const sorted = [...rawMeasures].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      const medianVal = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
      const p90Val = sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.9) - 1)];
      msPerUpdate = {
        median: Number(medianVal.toFixed(2)),
        p90: Number(p90Val.toFixed(2)),
        samples: sorted.length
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
        msPerUpdate
      }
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
    this._toolQueue = next.catch(() => {
    });
    return next;
  }
  _buildNextSettings(patch) {
    const next = normalizeSettings({ ...this._settings, ...patch });
    if (next.activePreset && !hasOwn2(patch, "activePreset") && !this._matchesActivePreset(next)) {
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
        hadPrev: hasOwn2(prevPresets, saveAs),
        prevSnap: prevPresets[saveAs],
        nextSnap: snap,
        removed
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
    const epoch = this._persistEpoch = (this._persistEpoch || 0) + 1;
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
            const curPresets = { ...base.presets || {} };
            const { savedName, hadPrev, prevSnap, nextSnap, removed } = presetChange;
            if (hasOwn2(curPresets, savedName) && nextSnap && lookKey(curPresets[savedName]) === lookKey(nextSnap)) {
              if (hadPrev) curPresets[savedName] = prevSnap;
              else delete curPresets[savedName];
            }
            for (const { name, prev: oldSnap } of removed) {
              if (!hasOwn2(curPresets, name)) curPresets[name] = oldSnap;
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
    if (nextSettings.activePreset && this._settings.activePreset === nextSettings.activePreset && (hasOwn2(nextPatch, "activePreset") || saveAs !== null)) {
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
    const typed = typedName == null ? this.styleName() : String(typedName).trim().slice(0, MAX_PRESET_NAME);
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
    if (this._settings.activePreset && !hasOwn2(patch, "activePreset") && !this._matchesActivePreset(this._settings)) {
      this._settings.activePreset = "";
      for (const id of ["cs-preset", SAVED_STYLES_ID]) if (!depotIds.includes(id)) depotIds.push(id);
    }
    this._committedSettings = this._settings;
    this._persistEpoch = (this._persistEpoch || 0) + 1;
    if (hasOwn2(patch, "activePreset") && this._settings.activePreset) {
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
    try {
      document.body?.classList?.remove(STUDIO_OPEN_CLASS);
    } catch {
    }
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
          repository: "https://github.com/Svyk/roam-caret"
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
        }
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
  diagnoseCaret(ms = 5e3) {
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
          h: Math.round(r.height)
        },
        css: {
          display: cs.display,
          visibility: cs.visibility,
          opacity: cs.opacity
        }
      };
    };
    const log = [];
    const sample = (reason) => {
      const active = document.activeElement;
      const textarea = active && (active.tagName === "TEXTAREA" || active.tagName === "INPUT") ? active : null;
      log.push({
        reason,
        t: Math.round(performance.now()),
        measureCount: this._measureCount,
        active: active ? describe(active) : null,
        textarea: textarea ? {
          id: textarea.id,
          cls: textarea.className,
          selectionStart: textarea.selectionStart,
          selectionEnd: textarea.selectionEnd
        } : null,
        mode: this._mode,
        parked: this._engine ? !!this._engine._parked : null,
        latest: this._measurer?.latest?.() || null,
        engine: this._engine ? {
          gear: this._engine._canvasGear,
          source: this._engine._caretSource,
          hasCaret: !!this._engine.lastActive
        } : null
      });
    };
    sample("start");
    const mo = typeof MutationObserver === "function" ? new MutationObserver(() => {
      if (log.length < 60) sample("mutation");
    }) : null;
    try {
      mo?.observe(document.body, {
        subtree: true,
        attributes: true,
        attributeFilter: ["class", "style"],
        childList: true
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
    this.toast(`Diagnosing for ${ms / 1e3}s — click into a block and type.`);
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
};
async function onload({ extensionAPI, extension }) {
  if (!extensionAPI) throw new TypeError("Roam did not provide extensionAPI");
  if (activeLifecycle) await activeLifecycle.dispose();
  const lifecycle = createLifecycle();
  activeLifecycle = lifecycle;
  const mobile = isMobileHost(extensionAPI);
  try {
    globalThis[VERSION_FLAG] = VERSION;
    runtime = new CursorSmithRuntime({ extensionAPI, lifecycle, mobile });
    runtime.ensureDiag();
    await mirrorToDepot(extensionAPI, runtime._settings, void 0, () => lifecycle.disposed);
    if (lifecycle.disposed) return async () => {
    };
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
      }
    });
    await lifecycle.command(palette, {
      label: "Roam Caret: Studio",
      callback: () => runtime.openSettings()
    });
    await lifecycle.command(palette, {
      label: "Roam Caret: Toggle on/off",
      callback: () => runtime.toggleEnabled()
    });
    await lifecycle.command(palette, {
      label: "Roam Caret: Random look",
      callback: () => runtime.randomize()
    });
    await lifecycle.command(palette, {
      label: "Roam Caret: Cycle preset",
      callback: () => runtime.cyclePreset()
    });
    await lifecycle.command(palette, {
      label: "Roam Caret: Diagnose caret (5s)",
      callback: () => runtime.diagnoseCaret()
    });
    if (!mobile) runtime.applySettings();
    lifecycle.add(installCaretExtensionTools(
      typeof window !== "undefined" ? window : null,
      createCaretExtensionTools({ runtime, version: VERSION })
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
async function onunload() {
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
function getRuntime() {
  return runtime;
}
var extension_default = { onload, onunload, getRuntime };
export {
  VERSION,
  extension_default as default,
  findSavedStyleKey,
  getRuntime,
  isReservedName,
  onload,
  onunload,
  uniquePresetName
};
