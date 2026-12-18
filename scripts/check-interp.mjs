// Fixed step, interpolated picture. Constant speed at 75–165 Hz must
// not alternate between a step and a stall. 60 Hz lands on a real sim
// sample. A teleport shows the new pose, not a point halfway back.
import { readFileSync } from "node:fs";
import { DT } from "../web/sim.mjs";
import { clampAlpha, createPresent, mixPose } from "../web/present.mjs";

function fail(msg) {
  throw new Error(msg);
}

function assert(cond, msg) {
  if (!cond) fail(msg);
}

const SPEED = 8;
const FRAME_CAP = 0.05;
const ACC_CAP = 0.25;
const STEP_CAP = 4;
const RATES = [75, 90, 120, 144, 165];

function between(v, a, b) {
  const lo = a < b ? a : b;
  const hi = a < b ? b : a;
  return v >= lo - 1e-9 && v <= hi + 1e-9;
}

// The picture uses the same accumulator caps as the frame loop.
function run(hz, frames, spikeAt) {
  let x = 0;
  let prev = 0;
  let acc = 0;
  const shown = [];
  const raw = [];
  const lag = [];
  for (let i = 0; i < frames; i++) {
    const frameDt = spikeAt === i ? 0.25 : Math.min(FRAME_CAP, 1 / hz);
    acc = Math.min(ACC_CAP, Math.max(0, acc + frameDt));
    let guard = 0;
    while (acc >= DT && guard < STEP_CAP) {
      prev = x;
      x += SPEED * DT;
      acc -= DT;
      guard++;
    }
    const alpha = clampAlpha(acc, DT);
    const pose = mixPose({ x: prev, y: 0, lx: 0 }, { x, y: 0, lx: 0 }, alpha);
    shown.push(pose.x);
    raw.push(x);
    lag.push(x - pose.x);
    assert(between(pose.x, prev, x), hz + " Hz sample " + i + " left [prev, cur]");
  }
  return { shown, raw, lag };
}

function cv(values) {
  const d = [];
  for (let i = 4; i < values.length; i++) d.push(values[i] - values[i - 1]);
  let mean = 0;
  for (let i = 0; i < d.length; i++) mean += d[i];
  mean /= d.length;
  let varSum = 0;
  for (let i = 0; i < d.length; i++) {
    const e = d[i] - mean;
    varSum += e * e;
  }
  const std = Math.sqrt(varSum / d.length);
  return std / mean;
}

const at60 = run(60, 180);
const old = [];
{
  let x = 0;
  let acc = 0;
  for (let i = 0; i < 180; i++) {
    acc = Math.min(ACC_CAP, acc + Math.min(FRAME_CAP, 1 / 60));
    let guard = 0;
    while (acc >= DT && guard < STEP_CAP) {
      x += SPEED * DT;
      acc -= DT;
      guard++;
    }
    old.push(x);
  }
}
for (let i = 1; i < at60.shown.length; i++) {
  const step = at60.shown[i] - at60.shown[i - 1];
  const was = old[i] - old[i - 1];
  assert(Math.abs(step - was) <= 1e-6, "60 Hz travel drifted by " + (step - was));
  assert(Math.abs(at60.shown[i] - old[i - 1]) <= 1e-6, "60 Hz sample is not the previous sim pose");
}

const cvs = {};
for (let r = 0; r < RATES.length; r++) {
  const hz = RATES[r];
  const got = run(hz, 240);
  const score = cv(got.shown);
  cvs[hz] = score;
  assert(score <= 0.05, hz + " Hz displacement cv " + score);
  let worst = 0;
  for (let i = 0; i < got.lag.length; i++) if (got.lag[i] > worst) worst = got.lag[i];
  assert(worst <= SPEED * DT + 1e-9, hz + " Hz present lag " + worst + " m");
}

const spike = run(60, 40, 30);
for (let i = 1; i < spike.shown.length; i++) {
  assert(spike.shown[i] + 1e-9 >= spike.shown[i - 1], "spike frame " + i + " rewound");
}

const present = createPresent();
present.seed({ x: 2, y: 1, lx: 0 });
const body = { x: 2, y: 1, lx: 0 };
const rival = [10, 6, 1, 1, 0];
present.note(body, [rival]);
body.x = 9;
rival[1] = 1;
present.snap(body, [rival]);
const jumped = present.frame(0.5);
assert(Math.abs(jumped.pose.x - 9) <= 1e-9, "a snap renders the new pose, not the midpoint");
const viewed = present.pieces([rival], jumped.alpha);
assert(viewed[0][1] === rival[1], "a snapped mover stays on its new x");
assert(viewed[0] === rival || viewed[0][1] === 1, "snap did not keep the pre-teleport x");
assert(rival[1] === 1, "the view must not write the sim piece");

present.note({ x: 9, y: 1, lx: 0 }, [rival]);
const before = rival[1];
rival[1] = before - 0.2;
present.commit({ x: 9.1, y: 1, lx: 0.2 });
const mid = present.frame(0);
const blended = present.pieces([rival], mid.alpha);
assert(blended[0] !== rival, "a moving rival is drawn from a copy");
assert(Math.abs(blended[0][1] - before) <= 1e-9, "alpha 0 draws the rival where the previous step left it");
assert(rival[1] === before - 0.2, "blending must not write the sim piece");
const hero = mixPose({ x: 9, y: 1, lx: 0 }, { x: 9.1, y: 1, lx: 0.2 }, 0);
assert(Math.abs(hero.x - mid.pose.x) <= 1e-9, "alpha 0 is the previous pose");

const main = readFileSync(new URL("../web/main.mjs", import.meta.url), "utf8");
assert(main.includes("present.note("), "the step records the previous pose");
assert(main.includes("present.commit("), "a normal step keeps both samples");
assert(main.includes("present.snap("), "a teleport snaps the previous pose");
assert(main.includes("clampAlpha(acc, DT)"), "the blend uses the accumulator");
assert(main.includes("window.__lumenShown"), "the shown pose is published after each picture");
assert(main.includes("frameArgs.x = drawPortal.usePitPose ? drawPortal.pitX : shown.pose.x"),
  "the picture reads the blended pose");

let lag60 = 0;
for (let i = 0; i < at60.lag.length; i++) if (at60.lag[i] > lag60) lag60 = at60.lag[i];
const worstCv = Math.max(...RATES.map((hz) => cvs[hz]));
const poseHook = main.slice(main.indexOf("window.__lumenPose"));
assert(poseHook.includes("present.snap("), "a posed teleport snaps before the next picture");
assert(main.includes("frameArgs.pieces = drawPieces"), "the picture draws the blended pieces");
assert(!main.includes("reduced, pieces,"), "the live piece list is not passed beside the blended one");
console.log(
  "interp ok  60 Hz lag " + lag60.toFixed(4) + " m (" + ((lag60 / SPEED) * 1000).toFixed(2) +
  " ms)  widest cv " + worstCv.toExponential(2)
);
