// Frame-rate independent camera ease. At 60 Hz the channels match the old
// per-frame factors. At 30/120/144 Hz they stay within 2% at the same time.
// A 144 Hz panel next to a 60 Hz panel has not been filmed.
import { readFileSync } from "node:fs";
import { PRESENT, decayLinear, stepPresent } from "../web/feel.mjs";

function fail(msg) {
  throw new Error(msg);
}

function assert(cond, msg) {
  if (!cond) fail(msg);
}

const MARKS = [0.1, 0.2, 0.5];
const WISH = {
  leanTarget: 0, camY: 1.6, camFov: 0.8,
  followL: 1.8, followS: 20, followH: 0.4,
};

function blank() {
  return {
    lean: 1, land: 1, pulse: 1, reject: 1, camY: 2, camFov: 0.9,
    followL: 0, followS: 0, followH: 2,
  };
}

function stepOld(s) {
  return {
    lean: s.lean + (0 - s.lean) * 0.2,
    land: Math.max(0, s.land - 0.08),
    pulse: Math.max(0, s.pulse - 0.015),
    reject: Math.max(0, s.reject - 0.01),
    camY: s.camY + (1.6 - s.camY) * 0.08,
    camFov: s.camFov + (0.8 - s.camFov) * 0.08,
    followL: s.followL + (1.8 - s.followL) * 0.12,
    followS: s.followS + (20 - s.followS) * 0.18,
    followH: s.followH + (0.4 - s.followH) * 0.16,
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

const keys = ["lean", "land", "pulse", "reject", "camY", "camFov", "followL", "followS", "followH"];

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
let widest = { fps: 60, max: match.max, where: match.where };

for (const fps of [30, 120, 144]) {
  const other = run((s, dt) => stepPresent(s, dt, WISH), 1 / fps);
  const gap = worst(at60, other);
  assert(gap.max <= 0.02, fps + " Hz drifted at " + gap.where + " by " + gap.max);
  if (gap.max > widest.max) widest = { fps, max: gap.max, where: gap.where };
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
assert(render.includes("PRESENT.followHK"), "road height follow eases per second");
assert(!render.includes("shakeOffset"), "the camera no longer shakes in metres");
assert(render.includes("0.014 * sparkFrames"), "spark life uses the frame dt");
assert(!render.includes("life - 0.014;"), "spark life no longer steps per frame");
assert(!render.includes("reject - 0.01"), "reject no longer steps per frame");

// The old decay was `x += (target-x)*r` or `x -= r` with no dt. A line
// that still does that, and does not scale by the frame, fails the check.
const dtWord = /frameDt|sparkFrames|dustFrames|\bdt\b/;
const bare = [];
const lines = render.split("\n");
for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  if (dtWord.test(line)) continue;
  if (/\+=\s*\([^)]*\)\s*\*\s*[0-9]/.test(line) || /-=\s*[0-9]*\.[0-9]+/.test(line)) {
    bare.push((i + 1) + ": " + line.trim());
  }
}
assert(bare.length === 0, "per-frame decay without dt:\n" + bare.join("\n"));

// Land, pulse, and reject are the squeezes you can time. From full to
// clear, 144 Hz and 60 Hz may differ by at most one 60 Hz frame.
function untilClear(perSecond, fps) {
  let value = 1;
  const dt = 1 / fps;
  let t = 0;
  for (let n = 0; n < 10000 && value > 1e-8; n++) {
    value = decayLinear(value, perSecond, dt);
    t += dt;
  }
  return t;
}
let clearGap = 0;
for (const perSecond of [PRESENT.landPerS, PRESENT.pulsePerS, PRESENT.rejectPerS]) {
  const t60 = untilClear(perSecond, 60);
  const t144 = untilClear(perSecond, 144);
  const gap = Math.abs(t60 - t144);
  if (gap > clearGap) clearGap = gap;
  assert(gap <= 1 / 60 + 1e-9, "clear time at " + perSecond + "/s differs by " + gap + " s");
}

console.log("decay ok  widest " + widest.max.toFixed(4) + " at " + widest.fps + " Hz " + widest.where + "  clear gap " + clearGap.toFixed(4) + " s");
