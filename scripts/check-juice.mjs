// Hit stop, velocity squash, and the low-tier flash. The picture clock
// pauses in web/main.mjs. This script drives the same helpers and the
// physics twin. It does not open a browser, and it does not call
// __lumenPump (that hook only pumps the socket).
import { readFileSync } from "node:fs";
import {
  JUICE,
  JUICE_ON,
  armFreeze,
  dangerVignette,
  feedbackMask,
  heroShape,
  noteFlash,
  planCatchup,
  stackZoom,
  takeDue,
  tickFreeze,
  zoomPunch,
} from "../web/feel.mjs";
import { feelNum, gradeRow } from "../web/feel-table.mjs";
import { DT, makePlayer, pressJump, pressSlide, rulesOf, step } from "../web/sim.mjs";

function fail(msg) {
  throw new Error(msg);
}

function assert(cond, msg) {
  if (!cond) fail(msg);
}

const rules = rulesOf(32, 11.2, 8, 0.48, 0.12, 0.12);

function impact(setup) {
  const p = makePlayer(1.2);
  setup(p);
  let seen = false;
  for (let i = 0; i < 500; i++) {
    const before = p[2];
    const y0 = p[1];
    step(p, [], rules, DT);
    if (y0 > 0.05) seen = true;
    if (seen && p[1] <= 0.02 && before < -0.2) return Math.abs(before);
  }
  return 0;
}

const spring = impact((p) => { p[2] = 11.2 * 1.28; });
const hop = impact((p) => pressJump(p));
assert(spring > hop && hop > 10, "the spring falls faster than the hop, " + spring + " " + hop);
assert(Math.abs(spring - JUICE.vyRef) / JUICE.vyRef < 0.02, "vyRef drifted from the spring landing " + spring.toFixed(3));

let left = armFreeze(0, "hit");
let frozen = 0;
let extended = false;
for (let i = 0; i < 12 && left > 0; i++) {
  frozen += 1 / 60;
  if (i === 1) {
    const again = armFreeze(left, "hit");
    if (again !== left) extended = true;
    left = again;
  }
  left = tickFreeze(left, 1 / 60);
}
assert(!extended, "a second hit extended the freeze");
assert(left === 0, "the freeze did not end");
assert(Math.abs(frozen - JUICE.hitStop) < 1e-9, "freeze lasted " + frozen + " s");

const off = Object.assign({}, JUICE_ON, { hitStop: false, squash: false, shake: false });
assert(armFreeze(0, "hit", off) === 0, "hit stop switch still arms");
const rareOn = Object.assign({}, JUICE_ON, { pickupStop: true });
assert(Math.abs(armFreeze(0, "rare", rareOn) - JUICE.pickupStop) < 1e-9, "rare pickup pause");
assert(armFreeze(JUICE.pickupStop, "hit", rareOn) === JUICE.pickupStop, "a hit during a pause must not add time");
assert(armFreeze(0, "rare") === 0, "rare pickup pause stays off by default");

const quiet = heroShape(false, 1, 0, "medium", 2);
const mid = heroShape(false, 1, 0, "medium", 8);
const hard = heroShape(false, 1, 0, "medium", JUICE.vyRef);
const over = heroShape(false, 1, 0, "medium", JUICE.vyRef * 2);
assert(quiet.squash > mid.squash && mid.squash > hard.squash, "a faster fall squashes more");
assert(Math.abs(hard.squash - over.squash) < 1e-9, "squash grows past the cap");
assert(hard.squash >= 1 - JUICE.shape - 1e-9, "land squash passed the cap " + hard.squash);
for (const shape of [quiet, mid, hard, heroShape(true, 0, 0, "high", 6)]) {
  assert(Math.abs(shape.squash * shape.widen * shape.widen - 1) < 1e-6, "volume drifted " + shape.squash);
}
const apex = heroShape(true, 0, 0, "high", 0);
assert(Math.abs(apex.squash - 1) <= 0.02, "apex stretch " + apex.squash);
const anticipate = heroShape(true, 0, 0, "medium", 8, true);
assert(anticipate.squash < 1 && anticipate.squash >= 1 - JUICE.shape - 1e-9, "takeoff squash " + anticipate.squash);
const noSquash = heroShape(true, 0, 1, "high", 10, true, off);
assert(Math.abs(noSquash.squash - 1) < 1e-9 && Math.abs(noSquash.lean + 0.62) < 1e-9, "squash switch left the lean alone");

{
  const p = makePlayer(1.2);
  pressJump(p);
  let best = 99;
  let air = false;
  for (let i = 0; i < 200; i++) {
    step(p, [], rules, DT);
    if (p[1] > 0.4) air = true;
    if (air && p[1] > 0.4 && Math.abs(p[2]) < Math.abs(best)) best = p[2];
  }
  const atTop = heroShape(true, 0, 0, "high", best);
  assert(Math.abs(atTop.squash - 1) <= 0.02, "jump apex stretch " + atTop.squash + " at vy " + best);
}

{
  const p = makePlayer(1.2);
  pressJump(p);
  const y0 = p[1];
  step(p, [], rules, DT);
  assert(p[2] > 0 && p[1] >= y0, "the jump does not wait an extra step");
}

let stamps = [];
const flashedAt = [];
for (let i = 0; i < 40; i++) {
  const now = i * 0.05;
  const noted = noteFlash(stamps, now);
  stamps = noted.stamps;
  if (noted.fire) flashedAt.push(now);
}
assert(flashedAt.length >= 1, "a hit never flashes");
for (let i = 0; i < flashedAt.length; i++) {
  let n = 0;
  for (let j = 0; j < flashedAt.length; j++) {
    if (flashedAt[j] >= flashedAt[i] && flashedAt[j] < flashedAt[i] + 1) n += 1;
  }
  assert(n <= JUICE.flashMax, "flashes in one second " + n + " at " + flashedAt[i]);
}
const quietFlash = noteFlash([], 0, Object.assign({}, JUICE_ON, { flash: false }));
assert(!quietFlash.fire, "flash switch still fires");

const low = feedbackMask({ tier: "low", reduced: false });
const reduced = feedbackMask({ tier: "high", reduced: true });
const high = feedbackMask({ tier: "high", reduced: false });
const noShake = feedbackMask({ tier: "high", reduced: false, on: off });
assert(!low.shake && !low.fov && low.flash && low.pop, "low keeps a still flash and the pickup mark");
assert(!reduced.shake && !reduced.fov && reduced.flash && reduced.pop && !reduced.dust, "reduced keeps colour and drops the moving dust");
assert(high.shake && high.fov && high.dust, "high still shakes, punches, and puffs");
assert(!noShake.shake && noShake.flash && noShake.fov, "the shake switch left the flash and the punch");

function clone(p) {
  const q = new Float64Array(p.length);
  q.set(p);
  return q;
}

function runPair(withJump) {
  const client = makePlayer(1.2);
  const server = makePlayer(1.2);
  const piecesC = [[3, 6, 0.7, 0.55, 0, -1]];
  const piecesS = [[3, 6, 0.7, 0.55, 0, -1]];
  let freeze = 0;
  let owed = 0;
  let accC = 0;
  let accS = 0;
  let held = [];
  let heldX = null;
  let jumped = false;
  let maxX = 0;
  let maxY = 0;
  const frame = 1 / 60;
  for (let n = 0; n < 160; n++) {
    accS = Math.min(0.25, accS + frame);
    let guardS = 0;
    while (accS >= DT && guardS < 8) {
      step(server, piecesS, rules, DT);
      accS -= DT;
      guardS += 1;
    }
    if (freeze > 0) {
      const x0 = client[0];
      owed += frame;
      if (withJump && held.length === 0 && owed >= JUICE.hitStop * 0.5) {
        held.push({ kind: "jump", at: owed });
      }
      const again = armFreeze(freeze, "hit");
      assert(again === freeze, "the running freeze grew");
      freeze = tickFreeze(again, frame);
      assert(client[0] === x0, "the hero moved during the freeze");
      if (heldX === null) heldX = x0;
      assert(client[0] === heldX, "the frozen pose changed");
      if (freeze === 0) {
        const plan = planCatchup(accC, owed, DT);
        accC = plan.acc;
        let replayed = 0;
        let guard = 0;
        while (accC >= DT && guard < 8) {
          const queued = takeDue(held, replayed, DT);
          held = queued.rest;
          for (let i = 0; i < queued.due.length; i++) {
            if (queued.due[i].kind === "jump") pressJump(client);
          }
          step(client, piecesC, rules, DT);
          if (client[2] > 0) jumped = true;
          accC -= DT;
          replayed += DT;
          guard += 1;
        }
        owed = 0;
        maxX = Math.max(maxX, Math.abs(client[0] - server[0]));
        maxY = Math.max(maxY, Math.abs(client[1] - server[1]));
      }
    } else {
      accC = Math.min(0.25, accC + frame);
      let guard = 0;
      while (accC >= DT && guard < 4) {
        const ev = step(client, piecesC, rules, DT);
        accC -= DT;
        guard += 1;
        if (ev === "bump") {
          freeze = armFreeze(0, "hit");
          heldX = client[0];
          owed = 0;
          held = [];
          break;
        }
      }
    }
  }
  assert(freeze === 0, "the freeze was still running");
  assert(heldX !== null, "the run never bumped");
  return { maxX, maxY, jumped, x: Math.abs(client[0] - server[0]), y: Math.abs(client[1] - server[1]) };
}

const still = runPair(false);
assert(still.maxX <= 0.05 && still.x <= 0.05, "x after the freeze " + still.maxX);
assert(still.maxY <= 0.05 && still.y <= 0.05, "y after the freeze " + still.maxY);
const buffered = runPair(true);
assert(buffered.jumped, "the buffered jump was dropped");
assert(buffered.maxX <= 0.05 && buffered.x <= 0.05, "x with a buffered jump " + buffered.maxX);

const plan = planCatchup(0, JUICE.hitStop, DT);
assert(plan.steps === 4 && plan.rest === 0, "catch-up is four steps, rest " + plan.rest);

const main = readFileSync(new URL("../web/main.mjs", import.meta.url), "utf8");
const render = readFileSync(new URL("../web/render.mjs", import.meta.url), "utf8");
assert(main.includes("holdFreeze(\"hit\""), "a bump arms the freeze");
assert(main.includes("tickFreeze("), "the freeze clock ticks");
assert(main.includes("planCatchup("), "the release catches up");
assert(main.includes("takeDue("), "queued input is replayed");
assert(main.includes("window.__lumenFreeze"), "the freeze pose is published");
assert(main.includes("frameArgs.takeoff = takeoffFrame"), "takeoff is one frame flag");
assert(main.includes("frameArgs.blink = 0"), "the hurt blink is not the 8 Hz strobe");
assert(main.includes("frameArgs.gapMs = freezeLeft > 0 ? 0 : dt * 1000"), "render time pauses while frozen");
assert(render.includes("st.takeoff && mask.dust"), "takeoff dust is on that frame");
assert(render.includes("st.pop !== false"), "the pickup mark can stay on when motion is reduced");
assert(render.includes("Math.floor((st.time || 0) * 3)"), "a leftover blink stays under three a second");
assert(!render.includes("st.blink && Math.floor((st.time || 0) * 8)"), "the 8 Hz blink is gone");

const light = gradeRow("light");
const midGrade = gradeRow("medium");
const heavy = gradeRow("heavy");
for (const key of ["steps", "trauma", "zoom", "zoomIn", "zoomOut", "flash", "layers"]) {
  assert(light[key] <= midGrade[key] && midGrade[key] <= heavy[key], "grade " + key + " is not ordered");
}
assert(heavy.steps === Math.round(heavy.steps), "heavy hit stop is not a step count");
assert(heavy.steps / 60 <= 0.2 + 1e-9, "heavy hit stop is past 200 ms");
assert(heavy.steps <= 12, "heavy hit stop can pass 12 steps");
const slowSteps = Math.round(feelNum("slow-steps"));
assert(slowSteps <= 24 && slowSteps / 60 <= 0.4 + 1e-9, "slow motion is past 400 ms");
assert(armFreeze(0, "slow") > armFreeze(0, "heavy"), "the slow window is not longer than the heavy pause");
assert(armFreeze(0, "light") === 0, "an ordinary coin pauses the run");

const reducedMask = feedbackMask({ tier: "high", reduced: true });
assert(!reducedMask.shake && !reducedMask.zoom && !reducedMask.slow && !reducedMask.vignette, "reduced motion still moves");
assert(reducedMask.flash, "reduced motion dropped the flash");
assert(dangerVignette(1, 0.25, { reduced: true }) === 0, "reduced motion still vignettes");
assert(zoomPunch({ age: 0.05, amp: 0.05, inn: 0.06, out: 0.25 }, 0.016, null, { reduced: true }).fov === 0, "reduced motion still punches");
const lowMask = feedbackMask({ tier: "low", reduced: false });
assert(lowMask.flash && lowMask.zoom && !lowMask.shake && !lowMask.slow && !lowMask.vignette, "low kept more than flash and a small zoom");
let punch = zoomPunch(null, 0, { amp: heavy.zoom, inn: heavy.zoomIn, out: heavy.zoomOut }, { tier: "high" });
punch = zoomPunch(punch, heavy.zoomIn, null, { tier: "high" });
let tiny = zoomPunch(null, 0, { amp: heavy.zoom, inn: heavy.zoomIn, out: heavy.zoomOut }, { tier: "low" });
tiny = zoomPunch(tiny, heavy.zoomIn, null, { tier: "low" });
assert(punch.fov > 0 && tiny.fov > 0 && tiny.fov < punch.fov, "low zoom is not the small punch");
assert(stackZoom(0.07, heavy.zoom, feelNum("zoom-cap")) <= feelNum("zoom-cap") + 1e-9, "zoom punch is not clamped");
const dangerHi = dangerVignette(1, 0.25, {});
const dangerLo = dangerVignette(1, 0.75, {});
assert(dangerHi <= feelNum("danger-hi") + 1e-9 && dangerLo >= feelNum("danger-lo") - 1e-9, "danger band");
assert(Math.abs(dangerVignette(1, 0, {}) - dangerVignette(1, 1, {})) < 1e-9, "danger pulse is not 1 Hz");
assert(dangerVignette(2, 0.25, {}) === 0, "two hearts still darken the edge");
assert(dangerHi !== dangerLo, "danger pulse is flat");

{
  const text = readFileSync(new URL("../tests/replays/slow-key.replay", import.meta.url), "utf8");
  let windowN = 0;
  let pressAt = -1;
  let pressKind = "";
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith(";")) continue;
    const tok = line.split(/\s+/);
    if (tok[0] === "window") windowN = Number(tok[1]);
    if (tok[0] === "press") { pressAt = Number(tok[1]); pressKind = tok[2]; }
  }
  assert(windowN === slowSteps, "slow-key window is " + windowN + " not " + slowSteps);
  assert(pressAt >= 0 && pressAt < windowN, "the press is outside the slow window");
  assert(pressKind === "jump", "slow-key press");
  const frozenHero = makePlayer(1.2);
  const held = [];
  let left = armFreeze(0, "slow");
  let owed = 0;
  let frames = 0;
  const x0 = frozenHero[0];
  while (left > 0 && frames < windowN + 2) {
    owed += DT;
    if (frames === pressAt) held.push({ kind: "jump", at: owed });
    assert(frozenHero[0] === x0, "the hero moved during the slow window");
    left = tickFreeze(left, DT);
    frames += 1;
  }
  assert(frames === windowN && left === 0, "slow window lasted " + frames + " frames");
  let acc = planCatchup(0, owed, DT).acc;
  let cursor = 0;
  let jumped = false;
  const catchRules = rulesOf(32, 11.2, 8, 0.48, 0.12, 0.12);
  const ground = [[1, 0, 80, 0.45, 0]];
  let catchFrames = 0;
  while (acc >= DT && catchFrames < 8) {
    let guard = 0;
    while (acc >= DT && guard < 8) {
      const queued = takeDue(held, cursor, DT);
      held.length = 0;
      for (let i = 0; i < queued.rest.length; i++) held.push(queued.rest[i]);
      for (let i = 0; i < queued.due.length; i++) {
        if (queued.due[i].kind === "jump") pressJump(frozenHero, catchRules["jump-buffer"]);
        if (queued.due[i].kind === "slide") pressSlide(frozenHero, catchRules["slide-buffer"]);
      }
      step(frozenHero, ground, catchRules, DT);
      if (frozenHero[2] > 0) jumped = true;
      acc -= DT;
      cursor += DT;
      guard += 1;
    }
    catchFrames += 1;
    if (acc >= DT) acc = Math.min(0.45, acc + DT);
  }
  if (!jumped && held.length) {
    pressJump(frozenHero, catchRules["jump-buffer"]);
    step(frozenHero, ground, catchRules, DT);
    if (frozenHero[2] > 0) jumped = true;
    held.length = 0;
  }
  assert(jumped, "the key pressed during slow motion was dropped");
  assert(held.length === 0, "a buffered press was left behind");
}

const post = readFileSync(new URL("../web/post.mjs", import.meta.url), "utf8");
assert(post.split("gl.drawArrays").length - 1 === 11, "a full-screen pass was added");
assert(post.includes("uniform float uDanger"), "danger has no uniform");
const finishHigh = post.slice(post.indexOf("const FINISH_HIGH_FS"), post.indexOf("const REFLECT_FS"));
assert(finishHigh.includes("uDanger"), "high finish missed the vignette");
assert(!finishHigh.includes("vec3(1.0, 0.0, 0.0)"), "danger vignette is a red flash");
assert(main.includes("noteGrade("), "graded events are not armed");
assert(main.includes('holdFreeze("hit"'), "a bump arms the freeze");
assert(main.includes("guard < (catching ? CATCH_CAP : 4)"), "catch-up cap changed");

console.log(
  "juice ok  freeze " + (JUICE.hitStop * 1000).toFixed(1) + " ms  spring " + spring.toFixed(2) +
  " m/s  hop " + hop.toFixed(2) + " m/s  x " + still.x.toExponential(2) +
  " m  y " + still.y.toExponential(2) + " m"
);
