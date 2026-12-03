// Software input lag, and the touch rule that a still finger jumps
// without waiting for touchend. Swipes that cross their threshold
// inside the commit window never jump.
import { readFileSync } from "node:fs";
import { GESTURE, gestureSample, gestureStart } from "../web/input.mjs";
import { LATENCY_BUDGET_MS, SOFTWARE_FRAME_MS, createLatency, percentile } from "../web/latency.mjs";

function fail(msg) {
  throw new Error(msg);
}

function assert(cond, msg) {
  if (!cond) fail(msg);
}

function play(points) {
  let g = gestureStart(points[0].x, points[0].y, points[0].t, points[0].t);
  let jumps = 0;
  let slides = 0;
  let lanes = 0;
  let jumpedAt = -1;
  for (let i = 1; i < points.length; i++) {
    const p = points[i];
    g = gestureSample(g, p.x, p.y, p.t, !!p.up, !!p.cancel);
    if (g.jump) {
      jumps += 1;
      jumpedAt = p.t;
    }
    if (g.slide) slides += 1;
    if (g.lane) lanes += 1;
    if (g.done) break;
  }
  return { jumps, slides, lanes, jumpedAt };
}

let falseJumps = 0;
const swipes = [];
for (let i = 0; i < 7; i++) swipes.push([0, 40 + i]);
for (let i = 0; i < 7; i++) swipes.push([50 + i, 0]);
for (let i = 0; i < 6; i++) swipes.push([-(50 + i), 0]);
assert(swipes.length === 20, "twenty swipes");
for (let i = 0; i < swipes.length; i++) {
  const dx = swipes[i][0];
  const dy = swipes[i][1];
  const got = play([
    { x: 0, y: 0, t: 0 },
    { x: dx * 0.4, y: dy * 0.4, t: 12 },
    { x: dx, y: dy, t: 24 },
    { x: dx, y: dy, t: 48, up: true },
  ]);
  falseJumps += got.jumps;
  if (dy > GESTURE.slidePx) assert(got.slides === 1 && got.lanes === 0, "down swipe " + i);
  else assert(got.lanes === 1 && got.slides === 0, "side swipe " + i);
}
assert(falseJumps === 0, "swipes jumped " + falseJumps + " times");

const held = play([
  { x: 0, y: 0, t: 0 },
  { x: 1, y: 1, t: 16 },
  { x: 1, y: 1, t: GESTURE.commitMs },
  { x: 1, y: 1, t: 280, up: true },
]);
assert(held.jumps === 1 && held.jumpedAt === GESTURE.commitMs, "a still finger jumps at the commit, not on release");

const tap = play([
  { x: 0, y: 0, t: 0 },
  { x: 4, y: -3, t: 18, up: true },
]);
assert(tap.jumps === 1 && tap.jumpedAt === 18, "a short tap still jumps");

const wobble = play([
  { x: 0, y: 0, t: 0 },
  { x: 18, y: 4, t: 30 },
  { x: 18, y: 4, t: 40 },
  { x: 18, y: 4, t: 70, up: true },
]);
assert(wobble.jumps === 1 && wobble.jumpedAt === 70, "a small move waits for release and still counts as a tap");
assert(wobble.lanes === 0, "a small move is not a lane change");

const cancelled = play([
  { x: 0, y: 0, t: 0 },
  { x: 1, y: 1, t: 10, up: true, cancel: true },
]);
assert(cancelled.jumps === 0, "a cancelled touch does not jump");

const book = createLatency();
const frame = SOFTWARE_FRAME_MS;
const software = [];
for (let i = 0; i < 40; i++) {
  const frameStart = i * frame;
  const eventAt = frameStart + ((i * 7) % frame);
  const consumedAt = frameStart + frame;
  book.arm("jump", eventAt, consumedAt);
  book.markSim("jump", consumedAt);
  book.closePaint(consumedAt + frame);
  const row = book.rows()[book.rows().length - 1];
  software.push(row.simAt - row.eventAt);
  assert(row.eventAt === eventAt, "the sample keeps the event stamp");
}
const p95 = percentile(software, 0.95);
assert(p95 <= frame + 1e-6, "keyboard jump software p95 " + p95 + " ms");

const late = createLatency();
late.arm("jump", 0, 10);
late.markSim("jump", 20);
late.closePaint(LATENCY_BUDGET_MS + 40);
const sum = late.summary();
assert(sum.jump.n === 1 && sum.jump.late, "a total past the budget is late");
assert(Math.abs(sum.jump.consumeP95 - 10) < 1e-6, "event to rAF");
assert(Math.abs(sum.jump.simP95 - 10) < 1e-6, "rAF to sim");
assert(Math.abs(sum.jump.paintP95 - (LATENCY_BUDGET_MS + 20)) < 1e-6, "sim to next rAF");

const main = readFileSync(new URL("../web/main.mjs", import.meta.url), "utf8");
assert(main.includes('latency.arm("jump", inp.jumpAt, now)'), "jump lag starts at the event stamp");
assert(!main.includes("inputAt = now"), "the rAF stamp is not the start of the sample");
const audio = readFileSync(new URL("../web/audio.mjs", import.meta.url), "utf8");
assert(audio.includes('latencyHint: "interactive"'), "audio context asks for interactive latency");
assert(audio.includes("outputLatency"), "output latency is readable");

console.log("latency ok");
