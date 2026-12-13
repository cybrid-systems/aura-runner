// The sent-road fallback: no hard stop, no rewind, and a smooth return
// to full speed when the next chunk arrives. The default step is
// unchanged, so the physics goldens stay put.
import { DT, makePlayer, rulesOf, step } from "../web/sim.mjs";
import { SUPPLY_MIN_SCALE, roadScale } from "../web/supply.mjs";

function fail(msg) {
  throw new Error(msg);
}
function assert(cond, msg) {
  if (!cond) fail(msg);
}

const rules = rulesOf(32, 11.2, 8, 0.48, 0.12, 0.12);
const ground = [[1, 0, 400, 0.45, 0]];

// The limiter is 1 far from the tail and shrinks inside the lead.
const far = roadScale(1000, 0, 1, DT);
assert(far.scale === 1 && !far.limited, "far road must not limit");
let scale = 1;
for (let i = 0; i < 20; i++) scale = roadScale(92, 85, scale, DT).scale;
assert(scale < 0.9 && scale >= SUPPLY_MIN_SCALE, "near tail must ease, scale " + scale);

// A starved road: the body keeps moving (never rewinds) and the step
// shrinks well before the hard cap. Ten frames must be slower than the
// free step, and no frame may jump forward by the free distance.
function runSupply(frames, stopAt, extendAt) {
  const p = makePlayer(70);
  const xs = [];
  const steps = [];
  let s = 1;
  for (let i = 0; i < frames; i++) {
    const stop = i >= extendAt ? stopAt + 80 : stopAt;
    s = roadScale(stop, p[0], s, DT).scale;
    const before = p[0];
    step(p, ground.map((q) => q.slice()), rules, DT, stop, false, s);
    xs.push(p[0]);
    steps.push(p[0] - before);
  }
  return { xs, steps, scale: s };
}

const starved = runSupply(240, 80, 120);
const free = 8 * DT;
for (let i = 1; i < starved.xs.length; i++) {
  assert(starved.xs[i] + 1e-9 >= starved.xs[i - 1], "supply frame " + i + " rewound");
  assert(starved.steps[i] <= free + 1e-9, "supply frame " + i + " ran past the free step");
}
const eased = starved.steps.slice(20, 120).filter((d) => d > 1e-6 && d < free * 0.95).length;
assert(eased >= 20, "expected a smooth slowdown, eased frames " + eased);
assert(starved.xs.slice(0, 121).every((x) => x <= 80 + 1e-6), "crossed the sent cap");

const recovered = runSupply(360, 80, 120);
assert(recovered.scale > 0.99, "scale did not recover after a new chunk: " + recovered.scale);
assert(recovered.steps[300] > free * 0.9, "travel did not recover: " + recovered.steps[300]);

// The default step is bit-identical: the 69-line aura golden already
// covers it, so this only pins the new argument's default.
const a = makePlayer(1);
const b = makePlayer(1);
step(a, ground.map((q) => q.slice()), rules, DT);
step(b, ground.map((q) => q.slice()), rules, DT, Infinity, false, 1);
assert(a.every((v, i) => v === b[i]), "default roadScale changed the step");

console.log("supply ok  starved max-step " + Math.max(...starved.steps.slice(20, 120)).toFixed(4) +
  " m  eased " + eased + " frames  recovered " + recovered.steps[300].toFixed(4) + " m");
