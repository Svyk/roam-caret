import {
  BUILTIN_PRESETS,
  DEFAULTS,
  ENUMS,
  HEX_KEYS,
  LOOK_KEYS,
  NUM_SPECS,
  needsCanvas,
  normalizeHex,
  normalizePresetSnapshot,
  pickLook,
} from "./cursor-smith.js";

export const EXTENSION_TOOLS_KEY = "roam-caret";

const MAX_STYLE_NAME = 48;

// In DEFAULTS, but no caret code reads them. A test fails if that stops being true.
const INERT_KEYS = new Set(["overlayFlicker", "idleDrift", "rowTypeTint", "rowTypeTintAmount"]);
export const TOOL_LOOK_KEYS = Object.freeze(LOOK_KEYS.filter((key) => !INERT_KEYS.has(key)));

const GUIDE = "Roam Caret draws the text cursor. Call caret_get_look first, then caret_set_look with only the keys to change; the change shows at once and is saved. Colours are hex. Set colorDark and colorLight together unless the user names one theme. A Line with glow and every effect off is the browser's own caret and the fastest. Any effect (smear, trails, stardust, torch, gradient, sound) switches to the canvas engine, which costs more while typing, so add effects only when asked. A sub-option does nothing until its parent is on (thunderstrike needs flameTrail). Use style to start from a named look, from_default to start from the defaults, and save_as to keep the result under a name.";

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

export function lookSchemaProperties() {
  const props = {};
  for (const key of TOOL_LOOK_KEYS) {
    const def = DEFAULTS[key];
    const description = LOOK_DESCRIPTIONS[key];
    if (typeof def === "boolean") {
      props[key] = { type: "boolean", description };
    } else if (typeof def === "number") {
      const spec = NUM_SPECS[key];
      props[key] = spec
        ? { type: "number", minimum: spec.min, maximum: spec.max, description }
        : { type: "number", description };
    } else if (ENUMS[key]) {
      props[key] = { type: "string", enum: [...ENUMS[key]], description };
    } else {
      props[key] = { type: "string", description };
    }
  }
  return props;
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
  return hits.length === 1 ? { name: hits[0][0], snap: hits[0][1] } : null;
}

function formatInvalidErrors(errors) {
  if (!errors?.length) return "Invalid value.";
  const first = errors[0];
  const tail = errors.length > 1 ? ` (and ${errors.length - 1} more)` : "";
  return `Invalid value for ${first.key}: expected ${first.expected}.${tail}`;
}

function findSavedCaseInsensitive(presets, name) {
  if (!presets || !name) return null;
  if (hasOwn(presets, name)) return name;
  const lower = name.toLowerCase();
  for (const key of Object.keys(presets)) {
    if (key.toLowerCase() === lower) return key;
  }
  return null;
}

function createGetLookTool(runtime, version) {
  return {
    name: "caret_get_look",
    description: "Read the current Roam Caret text cursor look: shape, colours, glow, blink and effects, the active style, and the names of the built-in and saved styles. Returns only the settings that differ from the defaults unless include_defaults is true.",
    readOnly: true,
    parameters: {
      type: "object",
      properties: {
        include_defaults: {
          type: "boolean",
          description: "Return every look setting, not only the ones changed from the defaults.",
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
        const { include_defaults } = args;
        const { settings, mode, mobile } = runtime.lookState();
        const look = {};
        for (const key of TOOL_LOOK_KEYS) {
          if (include_defaults === true || settings[key] !== DEFAULTS[key]) look[key] = settings[key];
        }
        return {
          ok: true,
          version,
          enabled: settings.enabled !== false,
          mode,
          mobile,
          usesCanvas: needsCanvas(settings),
          activeStyle: settings.activePreset || null,
          look,
          styles: styleLists(settings),
        };
      } catch (error) {
        return failed(error);
      }
    },
  };
}

function createSetLookTool(runtime) {
  return {
    name: "caret_set_look",
    description: "Change the Roam Caret text cursor live: shape (Line, Beam, Box, Underline), colour, thickness, glow, blink, and effects such as trails, smear, stardust or a torch spotlight. Pass only the keys to change. Every value is checked first and nothing is applied if one is invalid. Can start from a named style or from the defaults, and can save the result as a named style.",
    parameters: {
      type: "object",
      properties: {
        style: {
          type: "string",
          description: "Start from this built-in or saved style (names come from caret_get_look), then apply the other keys.",
        },
        from_default: {
          type: "boolean",
          description: "Start from the default look, then apply the other keys.",
        },
        save_as: {
          type: "string",
          maxLength: MAX_STYLE_NAME,
          description: "Save the resulting look as a style with this name. It then shows in the Look menu.",
        },
        replace_saved: {
          type: "boolean",
          description: "Let save_as replace a saved style that already has that name.",
        },
        enabled: { type: "boolean", description: "Turn Roam Caret on or off." },
        ...lookSchemaProperties(),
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
        const { style, from_default, save_as, replace_saved, enabled, ...lookPatch } = args;

        const typeErrors = [];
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
        if (typeErrors.length) {
          return { ok: false, code: "invalid-value", errors: typeErrors, error: formatInvalidErrors(typeErrors) };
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
          return {
            ok: false,
            code: "unknown-setting",
            unknown: checked.unknown,
            error: "Unknown setting. caret_set_look lists every setting in its parameters.",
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
          }

          const name = save_as === undefined ? null : save_as.trim();
          if (name !== null) {
            const problem = runtime.styleSaveProblem(name);
            if (problem) return { ok: false, code: "cannot-save-style", error: problem };
            // The Save button overwrites because the user typed the name. An agent may have picked it.
            const existing = findSavedCaseInsensitive(before.presets, name);
            if (existing && replace_saved !== true) {
              return {
                ok: false,
                code: "style-exists",
                error: `A saved style named "${existing}" already exists. Choose another name, or pass replace_saved true to replace it.`,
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
          const applied = {};
          for (const key of Object.keys(patch)) {
            if (!LOOK_KEY_SET.has(key)) continue;
            if (resolved || from_default === true) {
              if (hasOwn(values, key) || settings[key] !== DEFAULTS[key]) applied[key] = settings[key];
            } else {
              applied[key] = settings[key];
            }
          }

          const notes = [];
          if (settings.enabled === false) notes.push("Roam Caret is off. Pass enabled true to show the caret.");
          if (mobile) notes.push("The caret does not draw on mobile. The look is saved for desktop.");
          const usesCanvas = needsCanvas(settings);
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
            adjusted,
            enabled: settings.enabled !== false,
            mode,
            usesCanvas,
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

export function createCaretExtensionTools({ runtime, version }) {
  return {
    name: "Roam Caret",
    version,
    description: "Read and change the text cursor's look live: shape, colours, glow, blink and effects.",
    group: "Appearance",
    guide: GUIDE,
    tools: [createGetLookTool(runtime, version), createSetLookTool(runtime)],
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
