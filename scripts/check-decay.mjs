// Frame-rate independent camera ease. At 60 Hz the channels match the old
// per-frame factors. At 30/120/144 Hz they stay within 2% at the same time.
import { readFileSync } from "node:fs";
import { stepPresent } from "../web/feel.mjs";

function fail(msg) {
  throw new Error(msg);
}

function assert(cond, msg) {
  if (!cond) fail(msg);
}

const MARKS = [0.1, 0.2, 0.5];
const WISH = { leanTarget: 0, camY: 1.6, camFov: 0.8 };

function blank() {
  return { lean: 1, land: 1, pulse: 1, reject: 1, camY: 2, camFov: 0.9 };
}

function stepOld(s) {
  return {
    lean: s.lean + (0 - s.lean) * 0.2,
    land: Math.max(0, s.land - 0.08),
    pulse: Math.max(0, s.pulse - 0.015),
    reject: Math.max(0, s.reject - 0.01),
    camY: s.camY + (1.6 - s.camY) * 0.08,
    camFov: s.camFov + (0.8 - s.camFov) * 0.08,
  };
}

function run(step, dt) {
  let s = blank();
  let t = 0;
  const out = [];
  for (let i = 0; i < MARKS.length; i++) {
    const mark = MARKS[i];
    while (t + dt < mark - 1e-12) {
      s = step(s, dt);
      t += dt;
    }
    const partial = mark - t;
    if (partial > 1e-12) {
      s = step(s, partial);
      t = mark;
    }
    out.push(s);
  }
  return out;
}

function runOld() {
  let s = blank();
  const out = [];
  const dt = 1 / 60;
  let t = 0;
  for (let i = 0; i < MARKS.length; i++) {
    while (t + 1e-12 < MARKS[i]) {
      s = stepOld(s);
      t += dt;
    }
    out.push(s);
  }
  return out;
}

const keys = ["lean", "land", "pulse", "reject", "camY", "camFov"];

function dev(a, b) {
  const scale = Math.max(Math.abs(a), Math.abs(b), 1e-3);
  return Math.abs(a - b) / scale;
}

function worst(left, right) {
  let max = 0;
  let where = "";
  for (let i = 0; i < left.length; i++) {
    for (let k = 0; k < keys.length; k++) {
      const key = keys[k];
      const d = dev(left[i][key], right[i][key]);
      if (d > max) {
        max = d;
        where = MARKS[i] + "s " + key;
      }
    }
  }
  return { max, where };
}

const at60 = run((s, dt) => stepPresent(s, dt, WISH), 1 / 60);
const old = runOld();
const match = worst(at60, old);
assert(match.max <= 0.01, "60 Hz drifted from the old per-frame ease at " + match.where + " by " + match.max);

for (const fps of [30, 120, 144]) {
  const other = run((s, dt) => stepPresent(s, dt, WISH), 1 / fps);
  const gap = worst(at60, other);
  assert(gap.max <= 0.02, fps + " Hz drifted at " + gap.where + " by " + gap.max);
}

const render = readFileSync(new URL("../web/render.mjs", import.meta.url), "utf8");
assert(render.includes("PRESENT.leanK"), "lean uses the shared coefficient");
assert(render.includes("PRESENT.landPerS"), "land decays per second");
assert(render.includes("PRESENT.pulsePerS"), "pulse decays per second");
assert(render.includes("PRESENT.rejectPerS"), "reject decays per second");
assert(render.includes("PRESENT.camYK"), "camY eases per second");
assert(render.includes("PRESENT.camFovK"), "camFov eases per second");
assert(render.includes("PRESENT.followLK"), "low follow eases per second");
assert(render.includes("PRESENT.followSK"), "forward follow eases per second");
assert(!render.includes("shakeOffset"), "the camera no longer shakes in metres");
assert(render.includes("0.014 * sparkFrames"), "spark life uses the frame dt");
assert(!render.includes("life - 0.014;"), "spark life no longer steps per frame");
assert(!render.includes("reject - 0.01"), "reject no longer steps per frame");

console.log("decay ok");
