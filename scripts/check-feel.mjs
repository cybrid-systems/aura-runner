// The JS twin of the feel table. Defaults stay on the golden numbers.
// Export then import is the same trajectory. A present tune does not
// move it. Out of range, an unfair flag, and a charter genome roll back.
import { readFileSync } from "node:fs";
import { DT, makePlayer, pressJump, rulesOf, step } from "../web/sim.mjs";
import {
  exportFeel, feelDefaults, feelNum, importFeel, jumpHeight, proposeFeel,
  proposeHeight, resetFeel,
} from "../web/feel-table.mjs";
import { JUICE, PRESENT } from "../web/feel.mjs";
import { CAM_AHEAD, CAM_BACK, CAM_EYE_Y, CAM_LOOK_Y, pullCam } from "../web/render.mjs";
import { openFair } from "../web/tune.mjs";

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

if (feelNum("takeoff") !== 1 / 20) fail("takeoff");
if (feelNum("grace") !== 1.5 || feelNum("drag") !== 1.15 || feelNum("drag-scale") !== 0.45) fail("penalty");
if (feelNum("ph") !== 1.05 || feelNum("pw") !== 0.56 || feelNum("sh") !== 0.46) fail("box");
if (feelNum("pickup-pad") !== 0.1 || feelNum("jump-buffer") !== 0.14 || feelNum("slide-buffer") !== 0.14) fail("buffer");
if (feelNum("pickup-stop") !== 0.03) fail("pickup-stop");
if (PRESENT.leanK !== 13.4 || JUICE.hitStop !== 4 / 60) fail("present");
pullCam();
if (CAM_EYE_Y !== 2.05 || CAM_BACK !== 4.5 || CAM_LOOK_Y !== 0.55 || CAM_AHEAD !== 6.4) fail("camera");

const boxed = rulesOf(32, 11.2, 5, 0.48, 0.12, 0.12);
if (boxed.ph !== 1.05 || boxed.pw !== 0.56 || boxed.sh !== 0.46) fail("rules box");
if (boxed["jump-buffer"] !== 0.14 || boxed["slide-buffer"] !== 0.14 || boxed["pickup-pad"] !== 0.1) fail("rules buffer");

const sexpr = readFileSync("web/feel.sexpr.mjs", "utf8");
if (sexpr.split("`").length !== 3) fail("feel file backticks");

const banned = [
  ["lib/phys.aura", "(define TAKEOFF-S"],
  ["lib/phys.aura", "(define GRACE-S"],
  ["lib/phys.aura", "(define DRAG-S"],
  ["lib/phys.aura", "\"ph\" 1.05"],
  ["web/sim.mjs", "const TAKEOFF_S"],
  ["web/sim.mjs", "const GRACE_S"],
  ["web/feel.mjs", "leanK: 13.4"],
  ["web/feel.mjs", "hitStop: 4 / 60"],
  ["web/render.mjs", "CAM_EYE_Y = 2.05"],
  ["core/main.aura", "\"ph\" 1.05"],
];
for (const [file, needle] of banned) {
  if (readFileSync(file, "utf8").includes(needle)) fail(`${needle} still in ${file}`);
}

const main = readFileSync("core/main.aura", "utf8");
const at = main.indexOf("(define (on-feel");
const to = main.indexOf("(define (dispatch");
if (at < 0 || to < at) fail("on-feel");
if (main.slice(at, to).includes("publish-named!")) fail("tune publishes");
if (!main.includes("(if feel-pin")) fail("feel pin");

function trace() {
  const v = feelNum;
  const rules = rulesOf(v("g"), v("jump"), 5, v("slide"), v("coyote"), v("forgive"), v("pickup-pad"), v("jump-buffer"), v("slide-buffer"));
  const open = [[1, 0, 80, 0.45, 0]];
  const p = makePlayer(1);
  pressJump(p);
  const out = [];
  for (let i = 0; i < 70; i++) {
    step(p, open, rules, DT);
    out.push(p[0], p[1], p[2]);
  }
  return out;
}

function same(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false;
  return true;
}

resetFeel();
const base = trace();
const exported = exportFeel();
const back = importFeel(exported, openFair);
if (!back.ok) fail(`import ${back.hint}`);
if (!same(base, trace())) fail("roundtrip moved");

const tuned = proposeFeel("takeoff", 0.08, openFair);
if (!tuned.ok) fail(`takeoff ${tuned.hint}`);
if (same(base, trace())) fail("takeoff did not move");
const again = importFeel(exported, openFair);
if (!again.ok) fail(`reimport ${again.hint}`);
if (!same(base, trace())) fail("reimport moved");

resetFeel();
const still = trace();
const shake = proposeFeel("shake-decay", 2, openFair);
if (!shake.ok) fail(`shake ${shake.hint}`);
if (!same(still, trace())) fail("shake moved the trace");

resetFeel();
const g0 = feelNum("g");
const unfair = proposeFeel("g", 20, () => false);
if (unfair.ok || unfair.hint !== "这次不公平，已回到上一份" || feelNum("g") !== g0) fail(`fair ${unfair.hint}`);
const range = proposeFeel("g", 50, openFair);
if (range.ok || range.hint !== "超出范围" || feelNum("g") !== g0) fail(`range ${range.hint}`);
const missing = proposeFeel("nope", 1, openFair);
if (missing.hint !== "没有这项") fail(`missing ${missing.hint}`);
const charter = importFeel("(define (step x) 1)", openFair);
if (charter.ok || charter.hint !== "被宪法拒绝" || feelNum("g") !== g0) fail(`charter ${charter.hint}`);
const unread = importFeel("(nope)", openFair);
if (unread.ok || unread.hint !== "这份配置读不了") fail(`unread ${unread.hint}`);

resetFeel();
const snapped = proposeHeight(jumpHeight(feelDefaults()), openFair);
if (!snapped.ok || !Object.is(feelNum("jump"), 11.2)) fail("height snap");
resetFeel();
if (feelNum("takeoff") !== 1 / 20) fail("left dirty");

console.log("feel table ok");
