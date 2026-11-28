import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";

import { transform } from "esbuild";

import { renderArtifacts } from "../build.mjs";

// Rendered in memory. build.test.js rewrites extension.css, extension.js and deploy/ in a
// parallel test process, so a read from disk can find them missing or half-written.
// verify:generated proves the files on disk equal this render.
const built = () => renderArtifacts(fileURLToPath(new URL("../", import.meta.url)));

const EASING_KEYWORDS = new Set(["ease", "ease-in", "ease-out", "ease-in-out", "linear", "step-start", "step-end"]);
const BEHAVIOR_KEYWORDS = new Set(["allow-discrete", "normal"]);
const TIME = /^[+-]?(?:\d+\.?\d*|\.\d+)m?s$/;

function splitTopLevel(text, separator) {
  const items = [];
  let depth = 0;
  let current = "";
  for (const character of text) {
    if (character === "(") depth += 1;
    if (character === ")") depth -= 1;
    const splits = depth === 0 && (separator === "," ? character === "," : /\s/.test(character));
    if (splits) {
      items.push(current);
      current = "";
    } else {
      current += character;
    }
  }
  items.push(current);
  return items.map((item) => item.trim()).filter((item) => item !== "");
}

function transitionValueProblem(property, value) {
  const text = value.toLowerCase().replace(/!\s*important\s*$/, "").trim();
  if (text.includes("var(")) return "cannot read a var() transition";
  const items = splitTopLevel(text, ",");
  if (property === "transition-property") {
    return items.includes("all") ? "transition-property: all" : null;
  }
  if (text === "none") return null;
  for (const item of items) {
    const names = splitTopLevel(item, " ").filter((token) => {
      if (TIME.test(token)) return false;
      if (EASING_KEYWORDS.has(token) || BEHAVIOR_KEYWORDS.has(token)) return false;
      return !/^(?:cubic-bezier|steps|linear)\(/.test(token);
    });
    if (names.length === 0) return "transition names no property (that is all)";
    if (names.includes("all")) return "transition: all";
  }
  return null;
}

async function transitionProblems(css) {
  const { code } = await transform(css, { loader: "css", minify: false, legalComments: "none" });
  const problems = [];
  let selector = "";
  for (const line of code.split("\n")) {
    if (line.trimEnd().endsWith("{")) selector = line.trim().slice(0, -1).trim();
    const match = line.match(/^\s*(transition(?:-property)?)\s*:\s*(.+?);?\s*$/i);
    if (!match) continue;
    const problem = transitionValueProblem(match[1].toLowerCase(), match[2]);
    if (problem) problems.push(`${selector}: ${problem}`);
  }
  return problems;
}

test("the transition check flags all, an unnamed shorthand and transition-property: all", async () => {
  const inputs = [
    "a{transition:all .2s}",
    "a{transition:.2s ease-in}",
    "a{transition:100ms}",
    "a{transition:opacity .2s, 1s linear}",
    "a{transition-property:all}",
    "a{transition-property:opacity, all}",
    "a{transition:var(--t)}",
    "@media (min-width:1px){a{transition:all 1s}}",
    "a{TRANSITION: ALL 1s}",
    "a{transition: all 1s !important}",
    "a{transition: 1s cubic-bezier(0.1, 0.7, 1, 0.1)}",
  ];
  for (const input of inputs) {
    const problems = await transitionProblems(input);
    assert.equal(problems.length, 1, `${input} -> ${JSON.stringify(problems)}`);
  }
});

test("the transition check passes none and named properties", async () => {
  const inputs = [
    "a{transition:none}",
    "a{transition:opacity .2s ease}",
    "a{transition:opacity .2s cubic-bezier(.1,.7,1,.1), transform 1s steps(4, end)}",
    "a{transition-property:opacity,transform}",
    "/* transition: all */ a{color:red}",
    "a{transition:opacity 0.2s ease allow-discrete}",
    ".overall{transition:opacity 1s}",
  ];
  for (const input of inputs) {
    assert.deepEqual(await transitionProblems(input), [], input);
  }
});

test("no sheet transitions every property", async () => {
  const sheets = [
    ["src/extension.css", await readFile(new URL("../src/extension.css", import.meta.url), "utf8")],
    ["built extension.css", (await built()).css],
  ];
  for (const [name, css] of sheets) {
    const problems = await transitionProblems(css);
    assert.deepEqual(problems, [], `${name}: ${problems.join("; ")}`);
  }
});

test("the sheet turns off Roam's transition on fold arrows, indent guides and bullets", async () => {
  const { css } = await built();
  assert.ok(css.includes(".rm-caret,\n.rm-multibar,\n.rm-bullet::after {\n  transition: none;\n}\n"));
});

test("the bundle sets no transition on every property", async () => {
  const { javascript: js } = await built();
  for (const match of js.matchAll(/\btransition(?:-property)?\s*:\s*([^;{}`'"\n]+);/gi)) {
    const property = match[0].split(":")[0].trim().toLowerCase();
    assert.equal(transitionValueProblem(property, match[1]), null, match[0]);
  }
  assert.doesNotMatch(js, /\.style\.transition(?:Property)?\s*=|setProperty\(\s*["']transition/);
});
