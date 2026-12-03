// Input channel checks for #83. Lane edges keep their order. keyup and
// touchend clear `held` before the next step. Gesture thresholds agree
// across three made-up panels when the move is the same length in
// millimetres. The kid cuts have not been playtested. A fake gamepad
// clears one short course: slide the bar, change lanes, jump the pit.
import { readFileSync } from "node:fs";
import {
  GESTURE, KID_GESTURE, REF_DEVICE, createInput, cssPxPerMm, gestureLimits,
  gestureSample, gestureStart,
} from "../web/input.mjs";
import { DT, makePlayer, pressJump, pressLane, pressSlide, rulesOf, step } from "../web/sim.mjs";
import { feelNum } from "../web/feel-table.mjs";

function fail(msg) {
  console.error("input fail " + msg);
  process.exit(1);
}

function assert(cond, msg) {
  if (!cond) fail(msg);
}

const DEVICES = [
  REF_DEVICE,
  { physW: 2048, physH: 2732, dpr: 2, diagMm: 280 },
  { physW: 1920, physH: 1080, dpr: 1, diagMm: 610 },
];

const CORPUS = [
  { group: "tap", label: "tap", x: 0, y: 0 },
  { group: "tap", label: "tap", x: 1, y: 0 },
  { group: "tap", label: "tap", x: 0, y: -2 },
  { group: "tap", label: "tap", x: -1.5, y: 1 },
  { group: "tap", label: "tap", x: 2, y: 2 },
  { group: "jitter", label: "tap", x: 4.35, y: 0 },
  { group: "jitter", label: "tap", x: 4.45, y: 0 },
  { group: "jitter", label: "tap", x: -4.55, y: 0 },
  { group: "jitter", label: "tap", x: 4.65, y: 0 },
  { group: "jitter", label: "tap", x: 4.7, y: 0 },
  { group: "slide", label: "slide", x: 0.2, y: 6 },
  { group: "slide", label: "slide", x: 0, y: 8 },
  { group: "slide", label: "slide", x: -0.3, y: 10 },
  { group: "slide", label: "slide", x: 0.1, y: 12 },
  { group: "lane", label: "right", x: 8, y: 0.2 },
  { group: "lane", label: "right", x: 10, y: 0 },
  { group: "lane", label: "right", x: 12, y: -0.2 },
  { group: "lane", label: "right", x: 14, y: 0.1 },
  { group: "lane", label: "left", x: -8, y: 0.2 },
  { group: "lane", label: "left", x: -10, y: 0 },
  { group: "lane", label: "left", x: -12, y: 0.3 },
  { group: "lane", label: "left", x: -14, y: 0 },
];

function classify(device, profile, row) {
  const lim = gestureLimits(device, profile);
  const k = cssPxPerMm(device);
  let g = gestureStart(0, 0, 0, 0);
  g = gestureSample(g, row.x * k, row.y * k, 120, true, false, lim);
  if (g.jump) return "tap";
  if (g.slide) return "slide";
  if (g.lane < 0) return "left";
  if (g.lane > 0) return "right";
  return "none";
}

function score(profile) {
  let hit = 0;
  let jitter = 0;
  let jitterTap = 0;
  const labels = [];
  for (let i = 0; i < CORPUS.length; i++) {
    const row = CORPUS[i];
    const got = classify(REF_DEVICE, profile, row);
    labels.push(got);
    if (got === row.label) hit += 1;
    if (row.group === "jitter") {
      jitter += 1;
      if (got === "tap") jitterTap += 1;
    }
  }
  return { hit, n: CORPUS.length, jitter, jitterTap, labels };
}

const refLim = gestureLimits(REF_DEVICE, "");
assert(refLim.slidePx === GESTURE.slidePx && refLim.lanePx === GESTURE.lanePx && refLim.tapPx === GESTURE.tapPx, "reference scale drifted");
const kidLim = gestureLimits(REF_DEVICE, "kid");
assert(kidLim.tapPx === KID_GESTURE.tapPx && kidLim.lanePx === KID_GESTURE.lanePx && kidLim.slidePx === KID_GESTURE.slidePx, "kid scale drifted");

const base = score("");
const kid = score("kid");
assert(CORPUS.length >= 20, "corpus " + CORPUS.length);
assert(base.hit === 17 && base.n === 22, "default hits " + base.hit);
assert(kid.hit === 22, "kid hits " + kid.hit);
assert(kid.hit >= base.hit, "kid accuracy fell");
assert(base.jitterTap === 0 && kid.jitterTap === 5 && kid.jitter === 5, "jitter " + base.jitterTap + " to " + kid.jitterTap);

for (let d = 1; d < DEVICES.length; d++) {
  for (let i = 0; i < CORPUS.length; i++) {
    const row = CORPUS[i];
    const a = classify(DEVICES[0], "", row);
    const b = classify(DEVICES[d], "", row);
    if (a !== b) fail("device " + d + " " + row.group + " " + a + " vs " + b);
    const ak = classify(DEVICES[0], "kid", row);
    const bk = classify(DEVICES[d], "kid", row);
    if (ak !== bk) fail("kid device " + d + " " + row.group + " " + ak + " vs " + bk);
  }
}
const px10 = DEVICES.map((d) => 10 * cssPxPerMm(d));
assert(px10[0] !== px10[1] && px10[1] !== px10[2] && px10[0] !== px10[2], "panels collapsed to one pixel size");

function mount() {
  const win = {};
  const elL = {};
  function add(map, type, fn) {
    if (!map[type]) map[type] = [];
    map[type].push(fn);
  }
  const el = {
    tabIndex: 0,
    focus() {},
    addEventListener(type, fn) { add(elL, type, fn); },
  };
  let now = 0;
  let pads = [null];
  globalThis.performance = { now() { return now; } };
  navigator.getGamepads = () => pads;
  globalThis.window = {
    addEventListener(type, fn) { add(win, type, fn); },
  };
  const input = createInput(el);
  return {
    input,
    setNow(t) { now = t; },
    setPad(p) { pads = [p]; },
    key(type, code, stamp) {
      const ev = {
        code, timeStamp: stamp, repeat: false,
        metaKey: false, ctrlKey: false, altKey: false,
        target: { tagName: "CANVAS" },
        preventDefault() {},
      };
      for (const fn of win[type] || []) fn(ev);
    },
    touch(type, x, y, stamp) {
      const ev = {
        timeStamp: stamp,
        changedTouches: [{ identifier: 1, clientX: x, clientY: y }],
      };
      for (const fn of elL[type] || []) fn(ev);
    },
  };
}

function dirsOf(inp) {
  return (inp.lanes || []).map((ev) => ev.dir);
}

const rules = rulesOf(
  feelNum("g"), feelNum("jump"), 8, feelNum("slide"),
  feelNum("coyote"), feelNum("forgive"),
);
const flat = [[1, 0, 80, 0.45, 0]];

const order = mount();
order.key("keydown", "ArrowLeft", 10);
order.key("keydown", "ArrowRight", 18);
const both = order.input.consume();
assert(dirsOf(both).join(",") === "-1,1", "lane order " + dirsOf(both).join(","));
assert(both.laneAt === 10, "first lane stamp " + both.laneAt);
{
  const p = makePlayer(1);
  const path = [p[9]];
  for (let i = 0; i < both.lanes.length; i++) {
    pressLane(p, both.lanes[i].dir);
    path.push(p[9]);
  }
  assert(path.join(",") === "1,0,1", "lane path " + path.join(","));
}

const twice = mount();
twice.key("keydown", "ArrowRight", 4);
twice.key("keydown", "ArrowRight", 8);
const rights = twice.input.consume();
{
  const p = makePlayer(1);
  p[9] = 0;
  for (let i = 0; i < rights.lanes.length; i++) pressLane(p, rights.lanes[i].dir);
  assert(rights.lanes.length === 2 && p[9] === 2, "two rights end at " + p[9]);
}

const keys = mount();
keys.key("keydown", "KeyW", 10);
const down = keys.input.consume();
assert(down.held === 1 && down.jump === 1, "keydown holds");
keys.key("keyup", "KeyW", 30);
const up = keys.input.consume();
assert(up.held === 0, "keyup held " + up.held);
{
  const p = makePlayer(1);
  step(p, flat, rules, DT, Infinity, up.held);
  assert(p[14] === 0 && p[1] === 0, "the step after keyup does not hop");
}

const finger = mount();
finger.touch("touchstart", 10, 10, 0);
finger.setNow(GESTURE.commitMs);
const still = finger.input.consume();
assert(still.jump === 1 && still.held === 1, "a still finger holds");
finger.touch("touchend", 11, 11, 80);
const lifted = finger.input.consume();
assert(lifted.held === 0, "touchend held " + lifted.held);
{
  const p = makePlayer(1);
  step(p, flat, rules, DT, Infinity, lifted.held);
  assert(p[14] === 0, "the step after touchend does not hop");
}

const talk = mount();
talk.key("keydown", "Space", 12);
const space = talk.input.consume();
assert(space.jump === 0 && space.held === 0, "Space is not a jump");

const quieted = mount();
quieted.key("keydown", "KeyW", 15);
quieted.input.quiet();
const afterQuiet = quieted.input.consume();
assert(afterQuiet.jump === 0 && afterQuiet.held === 0 && afterQuiet.lanes.length === 0, "quiet drops the mash");

function pad(on) {
  const buttons = [];
  for (let i = 0; i < 16; i++) buttons.push({ pressed: false });
  if (on.a) buttons[0].pressed = true;
  if (on.b) buttons[1].pressed = true;
  if (on.left) buttons[14].pressed = true;
  if (on.right) buttons[15].pressed = true;
  return { buttons, axes: [on.ax || 0, 0] };
}

function control(i, skip) {
  if (!skip.slide && i === 0) return { b: true };
  if (i === 2) return { left: true };
  if (i === 4) return { right: true };
  if (i === 8 || i === 9) return { ax: -0.8 };
  if (i === 12) return { ax: 0.8 };
  if (!skip.jump && i >= 61 && i <= 63) return { a: true };
  return {};
}

const coursePieces = [
  [1, 0, 10, 0.45, 0],
  [4, 4, 0.7, 0.34, 0.66],
  [2, 10, 5.2, 1.2, -1.2],
  [1, 15.2, 40, 0.45, 0],
];

function course(skip) {
  const h = mount();
  const p = makePlayer(1);
  p[4] = feelNum("coyote");
  let jumps = 0;
  let slides = 0;
  let heldDown = 0;
  let heldUp = null;
  const dirs = [];
  for (let i = 0; i < 130; i++) {
    h.setNow(1000 + i * 16);
    h.setPad(pad(control(i, skip)));
    const inp = h.input.consume();
    if (inp.jump) {
      pressJump(p, rules["jump-buffer"]);
      jumps += 1;
    }
    if (inp.slide) {
      pressSlide(p, rules["slide-buffer"]);
      slides += 1;
    }
    for (let k = 0; k < inp.lanes.length; k++) {
      pressLane(p, inp.lanes[k].dir);
      dirs.push(inp.lanes[k].dir);
    }
    if (i >= 61 && i <= 63 && inp.held === 1) heldDown += 1;
    if (i === 64) heldUp = inp.held;
    const ev = step(p, coursePieces, rules, DT, Infinity, inp.held);
    if (ev === "bump" || ev === "oops" || ev === "dead" || p[5] <= 0) {
      return { alive: false, at: i, ev, x: p[0], jumps, slides, dirs, heldDown, heldUp };
    }
  }
  return { alive: p[5] > 0, x: p[0], jumps, slides, dirs, heldDown, heldUp };
}

const cleared = course({ slide: false, jump: false });
assert(cleared.alive && cleared.x > 16, "pad course " + cleared.ev + " at " + cleared.at + " x " + cleared.x);
assert(cleared.jumps === 1 && cleared.slides === 1, "pad edges " + cleared.jumps + " " + cleared.slides);
assert(cleared.dirs.join(",") === "-1,1,-1,1", "pad lanes " + cleared.dirs.join(","));
assert(cleared.heldDown === 3 && cleared.heldUp === 0, "pad held " + cleared.heldDown + " then " + cleared.heldUp);
const noSlide = course({ slide: true, jump: false });
const noJump = course({ slide: false, jump: true });
assert(!noSlide.alive && !noJump.alive, "the course can be cleared without its inputs");

const main = readFileSync(new URL("../web/main.mjs", import.meta.url), "utf8");
const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
assert(main.includes('params.get("kids") === "1"'), "kids mode is wired");
assert(main.includes('latency.arm("lane", inp.laneAt, now)'), "lane lag still uses the first stamp");
assert(main.includes("overKeyAction(kind, at, overAt)"), "the over screen still owns Space");
assert(readme.includes("A tap of Space does not jump."), "the Space decision is in the controls");

console.log(
  "input ok  lanes -1,1  held-next 0  default " + base.hit + "/" + base.n
  + "  kid " + kid.hit + "/" + kid.n
  + "  jitter " + base.jitterTap + "/" + base.jitter + " to " + kid.jitterTap + "/" + kid.jitter
  + "  pad-x " + cleared.x.toFixed(3),
);
