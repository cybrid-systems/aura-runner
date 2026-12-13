// Software input lag, and the touch rule that a still finger jumps
// without waiting for touchend. Swipes that cross their threshold
// inside the commit window never jump.
import { readFileSync } from "node:fs";
import { GESTURE, gestureSample, gestureStart, holdJump } from "../web/input.mjs";
import { LATENCY_BUDGET_MS, SOFTWARE_FRAME_MS, createLatency, percentile } from "../web/latency.mjs";
import { OVER_GUARD_MS, applyOverKeys, gapLine, overKeyAction, overKeyKind, overReady, overShows, restartPlan } from "../web/over.mjs";
import { DT, makePlayer, pressJump, rulesOf, step } from "../web/sim.mjs";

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

assert(holdJump(0, { jump: 1, slide: 0, lane: 0 }, false) === 1, "keydown holds the jump key");
assert(holdJump(1, { jump: 0, slide: 0, lane: 0 }, true) === 0, "keyup clears the jump key");
assert(holdJump(0, { jump: 1, slide: 0, lane: 0 }, true) === 0, "a tap that ends on the same event does not stay held");
assert(holdJump(0, { jump: 0, slide: 1, lane: 0 }, false) === 0, "a slide does not hold jump");
assert(holdJump(1, { jump: 0, slide: 0, lane: -1 }, false) === 0, "a lane change clears jump held");
assert(holdJump(1, { jump: 0, slide: 0, lane: 0 }, false) === 1, "an empty sample keeps the level");
assert(holdJump(0, { jump: 1, slide: 0, lane: 0 }, false) === 1, "a gamepad button holds while it is down");

function holdTrace(points) {
  let g = gestureStart(points[0].x, points[0].y, points[0].t, points[0].t);
  let level = 0;
  let peak = 0;
  let jumps = 0;
  for (let i = 1; i < points.length; i++) {
    const p = points[i];
    if (g.done) {
      if (p.up || p.cancel) level = holdJump(level, { jump: 0, slide: 0, lane: 0 }, true);
      break;
    }
    g = gestureSample(g, p.x, p.y, p.t, !!p.up, !!p.cancel);
    const released = !!p.up || !!p.cancel;
    if (g.jump || g.slide || g.lane || released) level = holdJump(level, g, released);
    if (level) peak = 1;
    if (g.jump) jumps += 1;
  }
  return { level, peak, jumps };
}

const stillHold = holdTrace([
  { x: 0, y: 0, t: 0 },
  { x: 1, y: 1, t: 16 },
  { x: 1, y: 1, t: GESTURE.commitMs },
  { x: 1, y: 1, t: 280, up: true },
]);
assert(stillHold.peak === 1 && stillHold.level === 0 && stillHold.jumps === 1, "a still finger holds until the finger lifts");

const swipeHold = holdTrace([
  { x: 0, y: 0, t: 0 },
  { x: 0, y: 16, t: 12 },
  { x: 0, y: 40, t: 24 },
  { x: 0, y: 40, t: 48, up: true },
]);
assert(swipeHold.peak === 0 && swipeHold.jumps === 0, "a down swipe does not leave jump held");

const tapHold = holdTrace([
  { x: 0, y: 0, t: 0 },
  { x: 4, y: -3, t: 18, up: true },
]);
assert(tapHold.level === 0 && tapHold.peak === 0 && tapHold.jumps === 1, "a short tap jumps and does not stay held");

// Flat road, same rules as the golden jumper. The runner stands on it.
const RULES = rulesOf(32, 11.2, 5, 0.48, 0.12, 0.12);
const FLAT = [[1, 0, 80, 0.45, 0]];

function jumpTaken(p) {
  const before = p[2];
  pressJump(p);
  step(p, FLAT, RULES, DT);
  return before <= 0 && p[2] > 0 && p[1] > 0;
}

const idle = makePlayer(1);
const idleBefore = idle[2];
step(idle, FLAT, RULES, DT);
assert(!(idleBefore <= 0 && idle[2] > 0), "standing on the flat road is not a jump");

// Event stamps fall inside a 60 Hz frame and are consumed on the next
// boundary, which is the steady keyboard path. The sample is recorded
// only after the twin's step leaves the ground. A hitch is separate:
// extra physics steps still stamp the sim at that same animation frame.
const book = createLatency();
const frame = SOFTWARE_FRAME_MS;
const samples = 60;
const expected = [];
for (let i = 0; i < samples; i++) {
  const frameStart = i * frame;
  const consumedAt = frameStart + frame;
  const eventAt = frameStart + ((i + 1) / samples) * frame;
  expected.push({ eventAt, consumedAt });
  book.closePaint(consumedAt);
  const player = makePlayer(1);
  assert(player[2] <= 0, "the runner starts at rest");
  book.arm("jump", eventAt, consumedAt);
  assert(jumpTaken(player), "the consuming frame's step leaves the ground");
  book.markSim("jump", consumedAt);
}
book.closePaint(expected[samples - 1].consumedAt + frame);
const rows = book.rows();
assert(rows.length === samples, "every jump was presented");
const software = [];
for (let i = 0; i < rows.length; i++) {
  const lag = rows[i].simAt - rows[i].eventAt;
  software.push(lag);
  assert(rows[i].eventAt === expected[i].eventAt, "the sample keeps the event stamp");
  assert(rows[i].consumedAt === expected[i].consumedAt, "the sample keeps the consuming frame");
  assert(rows[i].simAt === expected[i].consumedAt, "sim is stamped on the consuming frame");
  assert(lag >= 0 && lag <= frame + 1e-6, "sample " + i + " lag " + lag);
}
const p95 = percentile(software, 0.95);
assert(p95 <= frame + 1e-6, "keyboard jump software p95 " + p95 + " ms");
const jumped = book.summary();
assert(jumped.jump.n === samples, "summary counts the jumps");
assert(jumped.jump.simP50 <= 1e-6 && jumped.jump.simP95 <= 1e-6, "the sim segment stays inside the consuming frame");

const hitch = createLatency();
const hitchEvent = 1000;
const hitchFrame = hitchEvent + 40;
hitch.closePaint(hitchFrame);
hitch.arm("jump", hitchEvent, hitchFrame);
const runner = makePlayer(1);
let acc = Math.min(0.25, 0.05);
let guard = 0;
let marked = 0;
pressJump(runner);
while (acc >= DT && guard < 4) {
  const before = runner[2];
  step(runner, FLAT, RULES, DT);
  if (before <= 0 && runner[2] > 0) {
    hitch.markSim("jump", hitchFrame);
    marked += 1;
  }
  acc -= DT;
  guard += 1;
}
assert(marked === 1, "a hitch marks the jump once");
assert(guard >= 2, "a 50 ms frame takes more than one physics step");
hitch.closePaint(hitchFrame + frame);
const hitchRow = hitch.rows()[0];
assert(hitchRow && hitchRow.simAt === hitchFrame, "a hitch still stamps sim at the animation frame");
assert(hitchRow.simAt - hitchRow.eventAt > frame, "the extra steps do not add a second sim wait");

const late = createLatency();
late.arm("jump", 0, 10);
late.markSim("jump", 20);
late.closePaint(LATENCY_BUDGET_MS + 40);
const sum = late.summary();
assert(sum.jump.n === 1 && sum.jump.late, "a total past the budget is late");
assert(Math.abs(sum.jump.consumeP50 - 10) < 1e-6 && Math.abs(sum.jump.consumeP95 - 10) < 1e-6, "event to rAF");
assert(Math.abs(sum.jump.simP50 - 10) < 1e-6 && Math.abs(sum.jump.simP95 - 10) < 1e-6, "rAF to sim");
assert(Math.abs(sum.jump.paintP50 - (LATENCY_BUDGET_MS + 20)) < 1e-6, "sim to next rAF p50");
assert(Math.abs(sum.jump.paintP95 - (LATENCY_BUDGET_MS + 20)) < 1e-6, "sim to next rAF");

const main = readFileSync(new URL("../web/main.mjs", import.meta.url), "utf8");
const inputSrc = readFileSync(new URL("../web/input.mjs", import.meta.url), "utf8");
assert(main.includes('latency.arm("jump", inp.jumpAt, now)'), "jump lag starts at the event stamp");
assert(main.includes("held: jumpHeld ? 1 : 0"), "the tick sends the jump key level");
assert(main.includes("step(player, pieces, rules, DT, roadStop, jumpHeld, roadScaleNow)"), "the local step reads held");
assert(main.includes('pressJump(player, rules["jump-buffer"])'), "the press uses the jump buffer rule");
assert(main.includes('pressSlide(player, rules["slide-buffer"])'), "the press uses the slide buffer rule");
assert(main.includes('num(msg["jump-buffer"], rules["jump-buffer"])'), "a rebound jump buffer stays");
assert(main.includes('num(msg["slide-buffer"], rules["slide-buffer"])'), "a rebound slide buffer stays");
assert(inputSrc.includes('addEventListener("keyup"'), "keyup clears the jump key");
assert(/if \(before <= 0 && player\[2\] > 0\) \{\s*latency\.markSim\("jump", now\)/.test(main), "the sim stamp waits for the step that leaves the ground");
assert(main.includes("raf p50"), "?stats shows each segment's p50");
assert(!main.includes("inputAt = now"), "the rAF stamp is not the start of the sample");
const audio = readFileSync(new URL("../web/audio.mjs", import.meta.url), "utf8");
assert(audio.includes('latencyHint: "interactive"'), "audio context asks for interactive latency");
assert(audio.includes("outputLatency"), "output latency is readable");

// Restart is local. The consuming frame resets the run, and the next
// frame is the first one that can take input after that picture.
const restartBook = createLatency();
const restartSoft = [];
const restartShown = [];
for (let i = 0; i < samples; i++) {
  const frameStart = 10000 + i * frame;
  const consumedAt = frameStart + frame;
  const eventAt = frameStart + ((i + 1) / samples) * frame;
  restartBook.closePaint(consumedAt);
  restartBook.arm("restart", eventAt, consumedAt);
  restartBook.markSim("restart", consumedAt);
}
restartBook.closePaint(10000 + samples * frame + frame);
const restartRows = restartBook.rows().filter((row) => row.kind === "restart");
assert(restartRows.length === samples, "every restart was presented");
for (let i = 0; i < restartRows.length; i++) {
  const soft = restartRows[i].simAt - restartRows[i].eventAt;
  const shown = restartRows[i].paintAt - restartRows[i].eventAt;
  restartSoft.push(soft);
  restartShown.push(shown);
  assert(soft >= 0 && soft <= frame + 1e-6, "restart software sample " + i + " lag " + soft);
  assert(shown >= frame - 1e-6 && shown <= frame * 2 + 1e-6, "restart shown sample " + i + " lag " + shown);
}
const restartSoftP95 = percentile(restartSoft, 0.95);
const restartShownP95 = percentile(restartShown, 0.95);
assert(restartSoftP95 <= 500, "restart software p95 " + restartSoftP95 + " ms");
assert(restartShownP95 <= 500, "restart shown p95 " + restartShownP95 + " ms");
const restartSum = restartBook.summary();
assert(restartSum.restart.n === samples, "summary counts restarts");
assert(Math.abs(restartSum.restart.p95 - restartShownP95) < 1e-6, "restart→playable p95 is the shown bound");

assert(OVER_GUARD_MS === 400, "the mis-tap window is 400 ms");
assert(overReady(1000, 1000) === false, "the window is closed at the opening");
assert(overReady(1399, 1000) === false, "399 ms is still inside the window");
assert(overReady(1400, 1000) === true, "400 ms opens the window");
assert(overKeyKind("KeyR", "r") === "", "R is not a guarded key");
assert(overKeyKind("Space", " ") === "restart" && overKeyKind("Enter", "Enter") === "restart", "Space and Enter restart");
assert(overKeyKind("ArrowUp", "ArrowUp") === "jump" && overKeyKind("KeyW", "w") === "jump", "the jump key is guarded");
assert(overKeyAction("restart", 1399, 1000) === "drop", "Space inside the window does not restart");
assert(overKeyAction("restart", 1400, 1000) === "restart", "Space after the window restarts");
assert(overKeyAction("jump", 1200, 1000) === "drop", "a jump inside the window is swallowed");

const mash = [];
for (let i = 0; i < 10; i++) mash.push({ kind: "restart", at: 1000 + 10 + i * 20 });
mash.push({ kind: "jump", at: 1015 });
const mashed = applyOverKeys(1000, mash);
assert(mashed.restarts === 0 && mashed.over && mashed.dropped === 11 && mashed.jumps === 0, "ten spaces and a jump stay on the over screen");

const lateMash = [];
for (let i = 0; i < 10; i++) lateMash.push({ kind: "restart", at: 1400 + i * 30 });
const after = applyOverKeys(1000, lateMash);
assert(after.restarts === 1 && after.restartAt === 1400 && after.jumps === 0 && !after.over, "the first Space after the window restarts once, and the rest are not jumps");

assert(gapLine({ points: 0, meters: 0, level: 1 }, { points: 50, meters: 10, level: 2 }) === "", "no record, no gap");
const behind = gapLine({ points: 80, meters: 30, level: 4 }, { points: 50, meters: 12, level: 2 });
assert(behind === "Short 30 points · Short 18 m · Best level 4", "gap " + behind);
assert(gapLine({ points: 10, meters: 0, level: 1 }, { points: 40, meters: 3, level: 1 }) === "Best 10 points", "a beaten record still names the best");

const off = restartPlan(false, 5, 2);
assert(off.level === 1 && off.points === 0 && off.form === 0 && off.resume === null, "the default restart is level 1");
const on = restartPlan(true, 5, 2);
assert(on.level === 5 && on.points === 0 && on.form === 2 && on.resume.level === 5 && on.resume.points === 0, "from this level starts that level at score 0");
const onFirst = restartPlan(true, 1, 0);
assert(onFirst.level === 1 && onFirst.resume === null, "level 1 with the switch on matches the default");

assert(/if \(restartAt\) \{\s*const at = restartAt;\s*restartAt = 0;\s*latency\.arm\("restart", at, now\);\s*restart\(\);\s*jumpHeld = 0;\s*latency\.markSim\("restart", now\)/.test(main), "restart→playable is stamped on the local reset, in that same turn");
assert(main.includes('line("restart", "restart→playable")'), "?stats names restart→playable");
assert(main.includes("gapLine("), "the over screen prints the gap");
assert(main.includes('"Not yet"'), "the button says it is not ready");
assert(main.includes('classList.toggle("wait"'), "the button keeps a not-ready look");
assert(main.includes("overKeyAction(kind, at, overAt)"), "Space and Enter ask the guard");
assert(main.includes("input.quiet"), "a restart drops the keys that were already down");
assert(inputSrc.includes("function quiet()"), "quiet clears the jump level");
assert(main.includes('localStorage.getItem(RESTART_HERE_KEY) === "1"'), "from this level is off unless the setting says so");
const clickAt = main.indexOf('playAgainBtn.addEventListener("click"');
assert(clickAt > 0, "the play-again button has a click path");
const click = main.slice(clickAt, clickAt + 220);
assert(click.includes("requestRestart") && !click.includes("overReady") && !click.includes("overKeyAction"), "the button does not wait out the guard");
const againAt = main.indexOf('againBtn.addEventListener("click"');
const againClick = main.slice(againAt, againAt + 180);
assert(againClick.includes("requestRestart") && !againClick.includes("overKeyAction"), "the Restart button is immediate");
assert(!main.includes('if (inp.restart) {\n    restart();'), "R is not a second unmeasured restart");

console.log("latency ok  keyboard software p95 " + p95.toFixed(3) + " ms  restart software p95 " + restartSoftP95.toFixed(3) + " ms  restart shown p95 " + restartShownP95.toFixed(3) + " ms");

// The end-of-run card drops lines that say nothing: level 1, ×1, and a
// 0 · 0 race that never happened.
{
  const first = overShows({ level: 1, bestMult: 1, you: 0, rival: 0 });
  if (first.level || first.mult || first.race) throw new Error("first run card shows empty lines " + JSON.stringify(first));
  const later = overShows({ level: 3, bestMult: 4, you: 0, rival: 1 });
  if (!later.level || !later.mult || !later.race) throw new Error("later card hides real lines " + JSON.stringify(later));
}
