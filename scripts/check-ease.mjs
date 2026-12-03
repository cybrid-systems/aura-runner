// Twin of tests/ease_test.aura. The trial lives on the Aura side.
// This file checks the same numbers, and that assist-off does not
// move a hop on the JS step.
import { easeBlank, easeEvent, easeFixed, easeValue } from "../web/ease.mjs";
import { DT, makePlayer, pressJump, rulesOf, step } from "../web/sim.mjs";
import fs from "node:fs";

const lines = [];
function fail(msg) {
  console.error(msg);
  process.exit(1);
}

function take(st, kind, t) {
  const [next, chg] = easeEvent(st, kind, t);
  if (chg) {
    lines.push(`ease ${chg.name} ${easeFixed(chg.old)} ${easeFixed(chg.new)} ${chg.why}`);
  }
  return next;
}

function hits(st, times) {
  let cur = st;
  for (const t of times) cur = take(cur, "hit", t);
  return cur;
}

function clears(st, n) {
  let cur = st;
  for (let i = 0; i < n; i++) cur = take(cur, "clear", 0);
  return cur;
}

let run = easeBlank(true);
run = hits(run, [0, 10, 20]);
run = hits(run, [30, 40, 50]);
run = hits(run, [70, 80, 90]);
run = hits(run, [100, 110, 120]);
run = clears(run, 64);

const want = [
  "ease forgive 0.12 0.14 hits",
  "ease coyote 0.12 0.14 hits",
  "ease jump-buffer 0.14 0.16 hits",
  "ease slide-buffer 0.14 0.16 hits",
  "ease forgive 0.14 0.13 clears",
  "ease coyote 0.14 0.13 clears",
  "ease jump-buffer 0.16 0.15 clears",
  "ease slide-buffer 0.16 0.15 clears",
  "ease forgive 0.13 0.12 clears",
  "ease coyote 0.13 0.12 clears",
  "ease jump-buffer 0.15 0.14 clears",
  "ease slide-buffer 0.15 0.14 clears",
];
if (lines.length !== want.length) fail(`lines ${lines.length} want ${want.length}\n${lines.join("\n")}`);
for (let i = 0; i < want.length; i++) {
  if (lines[i] !== want[i]) fail(`line ${i} got ${lines[i]} want ${want[i]}`);
}
if (easeFixed(easeValue(run, "forgive")) !== "0.12") fail("forgive baseline");
if (easeFixed(easeValue(run, "coyote")) !== "0.12") fail("coyote baseline");
if (easeFixed(easeValue(run, "jump-buffer")) !== "0.14") fail("jump baseline");
if (easeFixed(easeValue(run, "slide-buffer")) !== "0.14") fail("slide baseline");

function quiet(st, kind, t) {
  const before = [st.forgive, st.coyote, st["jump-buffer"], st["slide-buffer"]].join(",");
  const [next, chg] = easeEvent(st, kind, t);
  const after = [next.forgive, next.coyote, next["jump-buffer"], next["slide-buffer"]].join(",");
  if (chg || before !== after) fail(`quiet ${kind} ${t}`);
  return next;
}
let gap = easeBlank(true);
gap = quiet(gap, "hit", 0);
gap = quiet(gap, "hit", 10);
gap = quiet(gap, "hit", 71);
let broke = easeBlank(true);
broke = quiet(broke, "hit", 0);
broke = quiet(broke, "hit", 10);
broke = quiet(broke, "clear", 11);
broke = quiet(broke, "hit", 12);

let topped = easeBlank(true);
let t = 0;
for (let g = 0; g < 14; g++) {
  topped = hits(topped, [t, t + 1, t + 2]);
  t += 10;
}
for (const name of ["forgive", "coyote", "jump-buffer", "slide-buffer"]) {
  if (easeFixed(easeValue(topped, name)) !== "0.20") fail(`cap ${name} ${easeFixed(easeValue(topped, name))}`);
}
const held = easeValue(topped, "forgive");
topped = hits(topped, [200, 201, 202]);
if (easeValue(topped, "forgive") !== held) fail("cap moved");
for (const name of ["forgive", "coyote", "jump-buffer", "slide-buffer"]) {
  if (easeValue(topped, name) > 0.20 + 1e-9) fail(`over ${name}`);
  if (easeValue(topped, name) < (name.endsWith("buffer") ? 0.14 : 0.12) - 1e-9) fail(`under ${name}`);
}

function hop() {
  const rules = rulesOf(32, 11.2, 8, 0.48, 0.12, 0.12);
  const p = makePlayer(1);
  pressJump(p);
  let acc = "";
  for (let i = 0; i < 12; i++) {
    step(p, [], rules, DT, Infinity, 0);
    acc += String(p[1]) + ";";
  }
  return acc;
}
const bare = hop();
let off = easeBlank(false);
off = easeEvent(off, "hit", 0)[0];
off = easeEvent(off, "hit", 1)[0];
off = easeEvent(off, "hit", 2)[0];
off = easeEvent(off, "clear", 3)[0];
if (easeFixed(off.forgive) !== "0.12" || easeFixed(off.coyote) !== "0.12") fail("off values");
if (hop() !== bare) fail("off trace");

const main = fs.readFileSync(new URL("../web/main.mjs", import.meta.url), "utf8");
const easeAt = main.indexOf('msg.arm === "ease"');
if (easeAt < 0) fail("page has no ease arm");
const cueAt = main.indexOf("const cue = msg.cue", easeAt);
if (cueAt < 0) fail("remember lost its cue");
const branch = main.slice(easeAt, cueAt);
if (!branch.includes("return")) fail("ease arm does not return");
if (branch.includes("showCue") || branch.includes("animate")) fail("ease arm shows or moves");

const css = fs.readFileSync(new URL("../web/style.css", import.meta.url), "utf8");
const reduce = css.indexOf("@media (prefers-reduced-motion: reduce)");
if (reduce < 0) fail("reduced motion query missing");
const block = css.slice(reduce, reduce + 220);
if (block.includes("ease-list") || block.includes("ease-note")) fail("reduced motion gained an ease rule");

console.log(lines.join("\n"));
console.log("ease ok  steps 12  cap 0.20  off-match 1");
