import {
  BUILTIN_PRESETS,
  DEFAULTS,
  ENUMS,
  HEX_KEYS,
  LOOK_KEYS,
  NUM_SPECS,
  canvasBecause,
  normalizeHex,
  normalizePresetSnapshot,
  pickLook,
} from "./cursor-smith.js";

export const EXTENSION_TOOLS_KEY = "roam-caret";

const MAX_STYLE_NAME = 48;

// In DEFAULTS, but no caret code reads them. A test fails if that stops being true.
const INERT_KEYS = new Set(["overlayFlicker", "idleDrift", "rowTypeTint", "rowTypeTintAmount"]);
export const TOOL_LOOK_KEYS = Object.freeze(LOOK_KEYS.filter((key) => !INERT_KEYS.has(key)));

export const DESCRIBE_GROUPS = Object.freeze([
  "shape",
  "colour",
  "blink",
  "movement",
  "effects",
  "torch",
  "selection",
  "sound",
]);

export const DESCRIBE_ENUM = Object.freeze(["all", ...DESCRIBE_GROUPS]);

const GUIDE = "Roam Caret draws the text cursor (caret). Call caret_get_look first, then caret_set_look with changes inside `look`. Everyday keys: cursorStyle (Line, Beam, Box, Underline), colorDark and colorLight (hex; set both unless one theme is named), caretWidthPx, cursorOpacity, glow, boxHollow, blinkingEnabled, blinkSpeed, smoothEnabled. Find other settings and effects with caret_get_look using `describe`. Any effect switches to the canvas engine, which costs more while typing, so add effects only when asked. Use `style` to start from a named style, `from_default` for the plain look, `save_as` to keep a named style, and `undo` to revert the last change. Use caret_diagnose to see why a caret is not showing in a field.";

export const LOOK_GROUPS = Object.freeze({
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
  soundVariation: "sound",
});

export const LOOK_DESCRIPTIONS = Object.freeze({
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
  soundVariation: "Typewriter sound variation.",
});

const NEEDS = {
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
  lineSerifs: [(s) => s.cursorStyle === "Line", "cursorStyle is Line"],
};

const LOOK_KEY_SET = new Set(TOOL_LOOK_KEYS);

function hasOwn(obj, key) {
  return !!obj && Object.prototype.hasOwnProperty.call(obj, key);
}

export function describeLookSettings(group, settings = DEFAULTS) {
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
        description,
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

export function suggestLookKeys(rawKey) {
  const raw = String(rawKey || "").toLowerCase();
  const norm = raw.replace(/[_-\s]+/g, "").replace(/colour/g, "color");
  if (!norm) return [];
  const exact = [];
  const sub = [];
  const near = [];
  const maxDist = Math.max(2, Math.min(4, Math.ceil(norm.length * 0.45)));
  for (const key of TOOL_LOOK_KEYS) {
    const kLow = key.toLowerCase();
    if (kLow === raw || kLow === norm) {
      exact.push(key);
    } else if (kLow.includes(norm) || norm.includes(kLow)) {
      sub.push({ key, diff: Math.abs(kLow.length - norm.length) });
    } else {
      const dist = editDistance(norm, kLow);
      if (dist <= maxDist) near.push({ key, dist, diff: Math.abs(kLow.length - norm.length) });
    }
  }
  sub.sort((a, b) => a.diff - b.diff || a.key.localeCompare(b.key));
  near.sort((a, b) => a.dist - b.dist || a.diff - b.diff || a.key.localeCompare(b.key));
  const out = [...exact];
  for (const item of sub) {
    if (out.length >= 3) break;
    if (!out.includes(item.key)) out.push(item.key);
  }
  for (const item of near) {
    if (out.length >= 3) break;
    if (!out.includes(item.key)) out.push(item.key);
  }
  return out.slice(0, 3);
}

export function validateLookPatch(patch) {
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
          expected: spec ? `a number from ${spec.min} to ${spec.max}` : "a number",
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

function notRunning(runtime) {
  if (!runtime || typeof runtime.lookState !== "function") {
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
    ...Object.keys(presets).map((n) => [n, presets[n]]),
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

const SET_LOOK_CONTROL_KEYS = new Set([
  "look",
  "style",
  "from_default",
  "save_as",
  "replace_saved",
  "enabled",
  "undo",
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

function createGetLookTool(runtime, version) {
  return {
    name: "caret_get_look",
    description: "Read how the text cursor (caret) looks now: its shape, colour (color), glow, blink and effects where they differ from the usual values, the active style, the built-in and stored style names, the theme, and what the look costs while typing. With describe, also explains every setting.",
    readOnly: true,
    parameters: {
      type: "object",
      properties: {
        include_defaults: {
          type: "boolean",
          description: "Return every setting, not only the changed ones.",
        },
        describe: {
          type: "string",
          enum: [...DESCRIBE_ENUM],
          description: "Also return the settings of this group with type, range, options and meaning.",
        },
      },
      additionalProperties: false,
    },
    async execute(rawArgs) {
      const missing = notRunning(runtime);
      if (missing) return missing;
      try {
        const args = rawArgs == null ? {} : rawArgs;
        if (typeof args !== "object" || Array.isArray(args)) {
          return { ok: false, code: "invalid-arguments", error: "Arguments must be an object." };
        }
        const { include_defaults, describe } = args;
        const typeErrors = [];
        if (include_defaults !== undefined && typeof include_defaults !== "boolean") {
          typeErrors.push({ key: "include_defaults", value: include_defaults, expected: "true or false" });
        }
        let describeGroup = null;
        if (describe !== undefined) {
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

        const { settings, mode, mobile, theme } = runtime.lookState();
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
          styles: styleLists(settings),
        };
        if (describeGroup) result.settings = describeLookSettings(describeGroup, settings);
        return result;
      } catch (error) {
        return failed(error);
      }
    },
  };
}

function createSetLookTool(runtime) {
  return {
    name: "caret_set_look",
    description: "Change the text cursor (caret) live and keep the change. Put the settings in `look`, for example {\"cursorStyle\":\"Box\",\"colorDark\":\"#8fd3ff\",\"glow\":true}. Nothing is applied if a value is invalid. Can start from a named style, keep the result as a named style, or undo the last change.",
    parameters: {
      type: "object",
      properties: {
        look: {
          type: "object",
          description: "Settings to change, by key. Keys not given stay as they are. caret_get_look with describe names them all.",
        },
        style: {
          type: "string",
          description: "Start from this built-in or stored style, then apply `look`.",
        },
        from_default: {
          type: "boolean",
          description: "Start from the plain look, then apply `look`.",
        },
        save_as: {
          type: "string",
          description: "Keep the result as a style with this name.",
        },
        replace_saved: {
          type: "boolean",
          description: "Let save_as replace a stored style of the same name.",
        },
        enabled: {
          type: "boolean",
          description: "Turn Roam Caret on or off.",
        },
        undo: {
          type: "boolean",
          description: "Put back the look from before the last caret_set_look call. Pass nothing else.",
        },
      },
    },
    async execute(rawArgs) {
      const missing = notRunning(runtime);
      if (missing) return missing;
      try {
        const args = rawArgs == null ? {} : rawArgs;
        if (typeof args !== "object" || Array.isArray(args)) {
          return { ok: false, code: "invalid-arguments", error: "Arguments must be an object." };
        }
        const { look, style, from_default, save_as, replace_saved, enabled, undo } = args;

        const typeErrors = [];
        if (undo !== undefined && typeof undo !== "boolean") {
          typeErrors.push({ key: "undo", value: undo, expected: "true or false" });
        }
        if (undo !== undefined) {
          const hasOther = Object.keys(args).some((k) => k !== "undo" && args[k] !== undefined);
          if (hasOther) {
            typeErrors.push({ key: "undo", value: undo, expected: "undo alone with no other arguments" });
          }
        }
        if (look !== undefined && (look === null || typeof look !== "object" || Array.isArray(look))) {
          typeErrors.push({ key: "look", value: look, expected: "an object of settings" });
        }
        if (style !== undefined && (typeof style !== "string" || !style.trim())) {
          typeErrors.push({ key: "style", value: style, expected: "a style name" });
        }
        if (from_default !== undefined && typeof from_default !== "boolean") {
          typeErrors.push({ key: "from_default", value: from_default, expected: "true or false" });
        }
        if (enabled !== undefined && typeof enabled !== "boolean") {
          typeErrors.push({ key: "enabled", value: enabled, expected: "true or false" });
        }
        if (replace_saved !== undefined && typeof replace_saved !== "boolean") {
          typeErrors.push({ key: "replace_saved", value: replace_saved, expected: "true or false" });
        }
        if (save_as !== undefined
          && (typeof save_as !== "string" || [...save_as.trim()].length < 1 || [...save_as.trim()].length > MAX_STYLE_NAME)) {
          typeErrors.push({ key: "save_as", value: save_as, expected: `a style name of 1 to ${MAX_STYLE_NAME} characters` });
        }

        // Merge `look` with legacy top-level look keys into a null-prototype object
        // so caller-supplied keys like "__proto__" stay unknown settings.
        const lookPatch = Object.create(null);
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
            const snap = runtime.getUndoSnapshot?.();
            if (!snap) {
              return { ok: false, code: "nothing-to-undo", error: "There is no previous caret_set_look change to undo." };
            }
            const before = runtime.lookState().settings;
            const restorePatch = {
              ...pickLook(snap.look),
              activePreset: snap.activePreset || "",
              enabled: snap.enabled !== false,
            };
            if (typeof runtime.commitLookPatch === "function") {
              await runtime.commitLookPatch(restorePatch);
            } else {
              runtime.applyLookPatch(restorePatch);
            }
            const { settings, mode, mobile } = runtime.lookState();
            const previous = diffPrevious(before, settings);
            const applied = {};
            for (const key of Object.keys(previous)) {
              if (LOOK_KEY_SET.has(key)) applied[key] = settings[key];
            }
            runtime.setUndoSnapshot?.({
              look: pickLook(before),
              activePreset: before.activePreset || "",
              enabled: before.enabled !== false,
              savedStyle: null,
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
              notes,
            };
          };
          return typeof runtime.runToolSerialized === "function"
            ? await runtime.runToolSerialized(runUndo)
            : await runUndo();
        }

        if (
          Object.keys(lookPatch).length === 0
          && style === undefined
          && from_default !== true
          && save_as === undefined
          && enabled === undefined
        ) {
          return { ok: false, code: "nothing-to-do", error: "Pass at least one setting to change." };
        }

        const checked = validateLookPatch(lookPatch);
        if (checked.unknown.length) {
          const did_you_mean = Object.create(null);
          for (const key of checked.unknown) did_you_mean[key] = suggestLookKeys(key);
          return {
            ok: false,
            code: "unknown-setting",
            unknown: checked.unknown,
            did_you_mean,
            error: "Unknown setting. Call caret_get_look with describe to see every setting key.",
          };
        }
        if (checked.errors.length) {
          return { ok: false, code: "invalid-value", errors: checked.errors, error: formatInvalidErrors(checked.errors) };
        }
        const { values, adjusted } = checked;

        const run = async () => {
          const before = runtime.lookState().settings;
          let resolved = null;
          if (style !== undefined) {
            resolved = resolveStyle(style, before);
            if (!resolved) {
              return {
                ok: false,
                code: "unknown-style",
                style,
                styles: styleLists(before),
                error: `Unknown style "${style}". Pick one from styles.builtin or styles.saved.`,
              };
            }
            if (resolved.ambiguous) {
              return {
                ok: false,
                code: "ambiguous-style",
                style,
                matches: resolved.matches,
                styles: styleLists(before),
                error: `More than one style matches "${style}" (${resolved.matches.join(", ")}). Pass the exact name.`,
              };
            }
          }

          const name = save_as === undefined ? null : save_as.trim();
          if (name !== null) {
            const problem = runtime.styleSaveProblem(name);
            if (problem) return { ok: false, code: "cannot-save-style", error: problem };
            // The Save button overwrites because the user typed the name. An agent may have picked it.
            const { match: existing, matches } = matchSavedStyle(before.presets, name);
            if (matches.length > 0 && replace_saved !== true) {
              const label = existing || matches[0];
              return {
                ok: false,
                code: "style-exists",
                error: `A saved style named "${label}" already exists. Choose another name, or pass replace_saved true to replace it.`,
              };
            }
            if (!existing && matches.length > 1) {
              return {
                ok: false,
                code: "ambiguous-style",
                matches,
                error: `More than one stored style matches "${name}" (${matches.join(", ")}). Pass the exact name to replace it.`,
              };
            }
          }

          let patch = {};
          if (from_default === true) patch = { ...normalizePresetSnapshot(DEFAULTS) };
          if (resolved) patch = { ...patch, ...pickLook(resolved.snap) };
          patch = { ...patch, ...values };
          if (resolved && Object.keys(values).length === 0) patch.activePreset = resolved.name;
          else if (from_default === true && !resolved) patch.activePreset = "";
          if (enabled !== undefined) patch.enabled = enabled;

          let saved = null;
          if (typeof runtime.commitLookPatch === "function") {
            saved = await runtime.commitLookPatch(patch, { saveAs: name });
          } else {
            runtime.applyLookPatch(patch);
            if (name !== null) saved = await runtime.saveStyle(name);
          }

          const { settings, mode, mobile } = runtime.lookState();
          const previous = diffPrevious(before, settings);
          const changedAnything = Object.keys(previous).length > 0
            || (before.activePreset || "") !== (settings.activePreset || "");
          if (changedAnything) {
            runtime.setUndoSnapshot?.({
              look: pickLook(before),
              activePreset: before.activePreset || "",
              enabled: before.enabled !== false,
              savedStyle: saved,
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
            notes,
          };
        };

        return typeof runtime.runToolSerialized === "function"
          ? await runtime.runToolSerialized(run)
          : await run();
      } catch (error) {
        return failed(error);
      }
    },
  };
}

function createDiagnoseTool(runtime, version) {
  return {
    name: "caret_diagnose",
    description: "Explain where Roam Caret draws the text cursor (caret) and where it leaves the browser's own: the field in focus now, the fields used most recently, the reason for each (a password field, a dialog on top, selected text and so on), and the time one caret update takes.",
    readOnly: true,
    parameters: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    async execute(rawArgs) {
      const missing = notRunning(runtime);
      if (missing) return missing;
      try {
        const args = rawArgs == null ? {} : rawArgs;
        if (typeof args !== "object" || Array.isArray(args)) {
          return { ok: false, code: "invalid-arguments", error: "Arguments must be an object." };
        }
        if (typeof runtime.diagnoseState !== "function") {
          return { ok: false, code: "not-running", error: "Roam Caret diagnostics are not available." };
        }
        const diag = runtime.diagnoseState();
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
          notes,
        };
      } catch (error) {
        return failed(error);
      }
    },
  };
}

function createDeleteStyleTool(runtime) {
  return {
    name: "caret_delete_style",
    description: "Delete one stored text cursor (caret) style by name. Built-in styles cannot be deleted.",
    parameters: {
      type: "object",
      properties: {
        name: {
          type: "string",
          description: "The stored style to delete.",
        },
      },
      required: ["name"],
      additionalProperties: false,
    },
    async execute(rawArgs) {
      const missing = notRunning(runtime);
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
            error: "Pass the name of a stored style to delete.",
          };
        }
        const trimmed = rawName.trim();
        const run = async () => {
          const before = runtime.lookState().settings;
          const presets = before.presets || {};
          const { match: matched, matches } = matchSavedStyle(presets, trimmed);
          if (!matched) {
            if (matches.length > 1) {
              return {
                ok: false,
                code: "ambiguous-style",
                matches,
                error: `More than one stored style matches "${trimmed}" (${matches.join(", ")}). Pass the exact name to delete it.`,
              };
            }
            const builtin = findBuiltinCaseInsensitive(trimmed);
            if (builtin) {
              return {
                ok: false,
                code: "builtin-style",
                error: `"${builtin}" is a built-in style and cannot be deleted.`,
              };
            }
            return {
              ok: false,
              code: "unknown-style",
              styles: styleLists(before),
              error: `No stored style named "${trimmed}" was found.`,
            };
          }
          await runtime.deleteSavedStyle(matched);
          const after = runtime.lookState().settings;
          return {
            ok: true,
            deleted: matched,
            styles: styleLists(after),
          };
        };
        return typeof runtime.runToolSerialized === "function"
          ? await runtime.runToolSerialized(run)
          : await run();
      } catch (error) {
        return failed(error);
      }
    },
  };
}

export function createCaretExtensionTools({ runtime, version }) {
  return {
    name: "Roam Caret (text cursor)",
    version,
    description: "The text cursor (caret): read and change how it looks, and check why it is not showing in a field.",
    group: "Appearance",
    guide: GUIDE,
    tools: [
      createGetLookTool(runtime, version),
      createSetLookTool(runtime),
      createDiagnoseTool(runtime, version),
      createDeleteStyleTool(runtime),
    ],
  };
}

export function installCaretExtensionTools(win, registration) {
  if (!win) return () => {};
  const registry = (win.RoamExtensionTools = win.RoamExtensionTools || {});
  registry[EXTENSION_TOOLS_KEY] = registration;
  return () => {
    if (win.RoamExtensionTools?.[EXTENSION_TOOLS_KEY] === registration) {
      delete win.RoamExtensionTools[EXTENSION_TOOLS_KEY];
    }
  };
}
