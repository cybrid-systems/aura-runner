// Replay the committed input traces on the JS twin and check the feel
// windows. tests/replay_test.aura runs the same files on lib/phys.aura.
// A miss prints the first frame and the component (x, y, vy, event).
//
// Two layers:
// - Pinned expects in tests/replays/ stay put when the feel table moves,
//   so a takeoff, forgive, or buffer edit fails the recording.
// - Window checks recompute N = round(seconds * 60) from the feel table,
//   so a retune does not edit those assertions.
import { readFileSync, readdirSync } from "node:fs";
import { DT, makePlayer, pressJump, pressSlide, rulesOf, step } from "../web/sim.mjs";
import { feelNum } from "../web/feel-table.mjs";
import { planCatchup } from "../web/feel.mjs";

const MM = 0.001;
const HEIGHTS = [0.062, 0.187, 0.373];
const FILES = [
  "tests/replays/hurt-edge.replay",
  "tests/replays/buffer-edge.replay",
  "tests/replays/takeoff-height.replay",
  "tests/replays/coyote-edge.replay",
  "tests/replays/pit-edge.replay",
  "tests/replays/two-jumps.replay",
  "tests/replays/grace-window.replay",
  "tests/replays/pickup-edge.replay",
  "tests/replays/slide-gate.replay",
  "tests/replays/catchup-4.replay",
  "tests/replays/held-seq.replay",
];
const REQUIRED = [
  "buffer-edge", "coyote-edge", "pit-edge", "two-jumps",
  "grace-window", "pickup-edge", "slide-gate", "catchup-4",
];

export function windowFrames(secs) {
  return Math.floor(secs * 60 + 0.5);
}

function fail(file, run, frame, comp, got, want) {
  const where = frame === null || frame === undefined ? "" : ` frame ${frame}`;
  return `replay fail ${file} ${run}${where} ${comp} got ${got} want ${want}`;
}

function far(a, b, tol) {
  const d = a - b;
  return (d < 0 ? -d : d) > tol;
}

export function rulesFor(speed, air) {
  const rules = rulesOf(
    feelNum("g"), feelNum("jump"), speed, feelNum("slide"),
    feelNum("coyote"), feelNum("forgive"),
    feelNum("pickup-pad"), feelNum("jump-buffer"), feelNum("slide-buffer"),
  );
  rules.air = air;
  return rules;
}

export function parseReplay(text, file) {
  const runs = [];
  let name = "";
  let cur = null;
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith(";")) continue;
    const tok = line.split(/\s+/);
    const op = tok[0];
    const need = () => {
      if (!cur) throw new Error(`${file}:${i + 1} missing run`);
      return cur;
    };
    if (op === "name") name = tok[1];
    else if (op === "run") {
      cur = {
        id: tok[1], speed: 8, air: 0, pieces: [],
        start: { x: 1, y: 0, vy: 0, coyote: feelNum("coyote") },
        ats: new Map(), held: new Map(), poses: new Map(), expects: [],
        acc: null, cap: 4, expectSteps: null, expectRest: null,
      };
      runs.push(cur);
    } else if (op === "speed") need().speed = Number(tok[1]);
    else if (op === "air") need().air = Number(tok[1]);
    else if (op === "piece") {
      need().pieces.push([1, 2, 3, 4, 5].map((k) => Number(tok[k])));
    } else if (op === "start") {
      const run = need();
      run.start = {
        x: Number(tok[1]), y: Number(tok[2]),
        vy: Number(tok[3]), coyote: Number(tok[4]),
      };
    } else if (op === "at") need().ats.set(Number(tok[1]), tok[2]);
    else if (op === "held") need().held.set(Number(tok[1]), Number(tok[2]) > 0 ? 1 : 0);
    else if (op === "pose") need().poses.set(Number(tok[1]), { y: Number(tok[2]), vy: Number(tok[3]) });
    else if (op === "acc") need().acc = Number(tok[1]);
    else if (op === "cap") need().cap = Number(tok[1]);
    else if (op === "expect-steps") need().expectSteps = Number(tok[1]);
    else if (op === "expect-rest") need().expectRest = Number(tok[1]);
    else if (op === "expect") {
      need().expects.push({
        frame: Number(tok[1]), x: Number(tok[2]), y: Number(tok[3]),
        vy: Number(tok[4]), event: tok[5],
      });
    } else throw new Error(`${file}:${i + 1} bad line ${line}`);
  }
  return { name, runs, file };
}

// The presented frame keeps at most `cap` physics steps. This is the
// page loop in web/main.mjs: guard < (catching ? CATCH_CAP : 4).
export function pageSteps(acc, cap) {
  let left = acc;
  let guard = 0;
  const freeze = 0;
  while (!(freeze > 0) && left >= DT && guard < cap) {
    left -= DT;
    guard += 1;
  }
  return { steps: guard, rest: left };
}

export function roll(run, count) {
  const rules = rulesFor(run.speed, run.air);
  const pieces = run.pieces.map((q) => q.slice());
  const p = makePlayer(run.start.x);
  p[1] = run.start.y;
  p[2] = run.start.vy;
  p[4] = run.start.coyote;
  let n = count;
  let steps = null;
  let rest = null;
  if (run.acc !== null && run.acc !== undefined) {
    const capped = pageSteps(run.acc, run.cap);
    steps = capped.steps;
    rest = capped.rest;
    n = capped.steps;
  }
  const frames = [];
  for (let i = 0; i < n; i++) {
    const pose = run.poses.get(i);
    if (pose) {
      p[1] = pose.y;
      p[2] = pose.vy;
    }
    const act = run.ats.get(i);
    if (act === "jump") pressJump(p, rules["jump-buffer"]);
    else if (act === "slide") pressSlide(p, rules["slide-buffer"]);
    const held = run.held && run.held.get(i) ? 1 : 0;
    const event = step(p, pieces, rules, DT, Infinity, held);
    frames.push({ x: p[0], y: p[1], vy: p[2], event });
  }
  return { frames, steps, rest };
}

export function compareRun(file, run) {
  if (!run.expects.length) return fail(file, run.id, null, "expects", 0, ">0");
  const sim = roll(run, run.expects.length);
  if (run.acc !== null && run.acc !== undefined) {
    if (sim.steps !== run.expectSteps) {
      return fail(file, run.id, null, "steps", sim.steps, run.expectSteps);
    }
    if (far(sim.rest, run.expectRest, 1e-6)) {
      return fail(file, run.id, null, "rest", sim.rest, run.expectRest);
    }
    if (sim.frames.length !== run.expects.length) {
      return fail(file, run.id, null, "frames", sim.frames.length, run.expects.length);
    }
  }
  for (let i = 0; i < run.expects.length; i++) {
    const want = run.expects[i];
    const got = sim.frames[i];
    if (!got) return fail(file, run.id, want.frame, "frames", i, want.frame);
    if (want.frame !== i) return fail(file, run.id, i, "frame", want.frame, i);
    if (far(got.x, want.x, MM)) return fail(file, run.id, i, "x", got.x, want.x);
    if (far(got.y, want.y, MM)) return fail(file, run.id, i, "y", got.y, want.y);
    if (far(got.vy, want.vy, MM)) return fail(file, run.id, i, "vy", got.vy, want.vy);
    if (got.event !== want.event) return fail(file, run.id, i, "event", got.event, want.event);
  }
  return null;
}

function heightFault() {
  const run = {
    id: "rise", speed: feelNum("speed"), air: 0,
    pieces: [[1, 0, 80, 0.45, 0]],
    start: { x: 1, y: 0, vy: 0, coyote: feelNum("coyote") },
    ats: new Map([[0, "jump"]]), poses: new Map(), expects: [],
    acc: null,
  };
  const sim = roll(run, 3);
  for (let i = 0; i < 3; i++) {
    if (far(sim.frames[i].y, HEIGHTS[i], MM)) {
      return fail("height", "rise", i + 1, "y", sim.frames[i].y, HEIGHTS[i]);
    }
  }
  return null;
}

function bufferFault(slide) {
  const secs = feelNum(slide ? "slide-buffer" : "jump-buffer");
  const n = windowFrames(secs);
  const hit = bufferJump(n, slide);
  const late = bufferJump(n + 1, slide);
  const tag = slide ? "slide-buffer" : "jump-buffer";
  if (slide) {
    if (!(hit.slide > 0)) return fail("window", tag, n, "slide", hit.slide, ">0");
    if (late.slide > 0) return fail("window", tag, n + 1, "slide", late.slide, 0);
  } else {
    if (!(hit.y > 0.02)) return fail("window", tag, n, "y", hit.y, ">0.02");
    if (late.y > 0.001 || late.thrust > 0) return fail("window", tag, n + 1, "y", late.y, 0);
  }
  return null;
}

function bufferJump(k, slide) {
  const rules = rulesFor(8, 0);
  const pieces = [[1, 0, 80, 0.45, 0]];
  const p = makePlayer(1);
  p[4] = 0;
  p[1] = 8;
  p[2] = 0;
  if (slide) pressSlide(p, rules["slide-buffer"]);
  else pressJump(p, rules["jump-buffer"]);
  for (let i = 0; i < k - 1; i++) step(p, pieces, rules, DT);
  p[1] = 0;
  p[2] = 0;
  step(p, pieces, rules, DT);
  return { y: p[1], thrust: p[14], slide: p[3] };
}

function coyoteAt(at) {
  const pieces = [[1, 0, 10, 0.45, 0], [2, 10, 40, 1.2, -1.2], [1, 50, 30, 0.45, 0]];
  const rules = rulesFor(8, 0);
  const p = makePlayer(9.8);
  let seen = -1;
  for (let i = 0; i < 40; i++) {
    const over = p[0] >= 10 && p[0] < 50;
    if (over && seen < 0) seen = i;
    const since = seen < 0 ? -1 : i - seen;
    if (since === at) pressJump(p, rules["jump-buffer"]);
    const ev = step(p, pieces, rules, DT);
    if (since === at) return p[14] > 0 && ev !== "oops" && ev !== "dead";
    if (ev === "oops" || ev === "dead" || p[5] <= 0) return false;
  }
  return false;
}

function coyoteFault() {
  const n = windowFrames(feelNum("coyote"));
  if (!coyoteAt(n - 1)) return fail("window", "coyote", n - 1, "thrust", 0, ">0");
  if (coyoteAt(n)) return fail("window", "coyote", n, "thrust", ">0", 0);
  return null;
}

function edgeStep(kind, x, speed) {
  const pieces = [[1, 0, 40, 0.45, 0], [kind, x, 0.42, kind === 5 ? 0.42 : 1.2, kind === 5 ? 0.4 : 0]];
  const rules = rulesFor(speed, 0);
  const p = makePlayer(1);
  const event = step(p, pieces, rules, DT);
  return event;
}

function boxFault() {
  const pw = feelNum("pw");
  const forgive = feelNum("forgive");
  const pad = feelNum("pickup-pad");
  const hurt = 1 + pw / 2 - forgive;
  const pick = 1 + pw / 2 + pad;
  const hurtIn = edgeStep(3, hurt - 0.001, 0);
  const hurtOut = edgeStep(3, hurt + 0.001, 0);
  const pickIn = edgeStep(5, pick - 0.001, 0);
  const pickOut = edgeStep(5, pick + 0.01, 0);
  if (hurtIn !== "bump") return fail("window", "hurt-in", 0, "event", hurtIn, "bump");
  if (hurtOut !== "ok") return fail("window", "hurt-out", 0, "event", hurtOut, "ok");
  if (pickIn !== "coin") return fail("window", "pickup-in", 0, "event", pickIn, "coin");
  if (pickOut !== "ok") return fail("window", "pickup-out", 0, "event", pickOut, "ok");
  const top = feelNum("sh") - feelNum("forgive");
  if (!(top < 0.58)) return fail("window", "slide-top", null, "y", top, "<0.58");
  return null;
}

function graceFault() {
  const n = windowFrames(feelNum("grace"));
  const run = {
    id: "grace", speed: 0, air: 0,
    pieces: [[1, 0, 40, 0.45, 0], [3, 1, 0.42, 1.2, 0]],
    start: { x: 1, y: 0, vy: 0, coyote: feelNum("coyote") },
    ats: new Map(), poses: new Map(), expects: [], acc: null,
  };
  const sim = roll(run, n + 2);
  if (sim.frames[0].event !== "bump") return fail("window", "grace", 0, "event", sim.frames[0].event, "bump");
  for (let i = 1; i <= n; i++) {
    if (sim.frames[i].event !== "ok") return fail("window", "grace", i, "event", sim.frames[i].event, "ok");
  }
  const again = sim.frames[n + 1].event;
  if (again !== "bump") return fail("window", "grace", n + 1, "event", again, "bump");
  return null;
}

function catchupFault() {
  const page = readFileSync("web/main.mjs", "utf8");
  if (!page.includes("guard < (catching ? CATCH_CAP : 4)")) {
    return fail("window", "catchup", null, "cap", "missing", 4);
  }
  const loop = pageSteps(0.2, 4);
  const planned = planCatchup(0.2, 0, DT, 4);
  if (loop.steps !== 4) return fail("window", "catchup", null, "steps", loop.steps, 4);
  if (planned.steps !== 4) return fail("window", "catchup", null, "steps", planned.steps, 4);
  if (far(loop.rest, planned.rest, 1e-9)) {
    return fail("window", "catchup", null, "rest", loop.rest, planned.rest);
  }
  return null;
}

function windowFault() {
  return bufferFault(false) || bufferFault(true) || coyoteFault() || boxFault() || graceFault() || catchupFault();
}

function replayFault() {
  const seen = new Set();
  for (const file of FILES) {
    const text = readFileSync(file, "utf8");
    const parsed = parseReplay(text, file);
    if (!parsed.name) return fail(file, "-", null, "name", "", "set");
    seen.add(parsed.name);
    for (const run of parsed.runs) {
      const msg = compareRun(parsed.name, run);
      if (msg) return msg;
    }
  }
  for (const name of REQUIRED) {
    if (!seen.has(name)) return fail(name, "-", null, "file", "missing", name);
  }
  const extra = readdirSync("tests/replays").filter((f) => f.endsWith(".replay"));
  if (extra.length < 8) return fail("replays", "-", null, "count", extra.length, ">=8");
  return null;
}

function main() {
  const only = process.argv[2] || "";
  const checks = only === "--windows"
    ? [windowFault]
    : [heightFault, replayFault, windowFault];
  for (const check of checks) {
    const msg = check();
    if (msg) {
      console.error(msg);
      process.exit(1);
    }
  }
  console.log(only === "--windows" ? "windows ok" : "replay ok");
}

const invoked = process.argv[1] && process.argv[1].endsWith("check-replay.mjs");
if (invoked) main();
