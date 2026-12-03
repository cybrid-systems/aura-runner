// JS-twin spike for a variable jump (#82). Off unless rules.varJump is 1.
// Aura has no rule-var-jump, and the default step does not read these
// fields. The heights below are this twin's run. Nobody has playtested
// the multipliers. A one-frame vy halving is rules.varSnap === 1, kept
// for the comparison. It is not the default, and it does not pass the
// air-phase bound.
import { DT, makePlayer, pressJump, rulesOf, step } from "../web/sim.mjs";
import { feelNum } from "../web/feel-table.mjs";

const ROAD = [1, 0, 80, 0.45, 0];
const TAKEOFF_Y = [0.062222222222222213, 0.18666666666666665, 0.3733333333333333];
const FULL_APEX = 2.457777777777778;
const SETS = [
  { name: "soft", varJump: 1, varCut: 2, varFall: 1.3, varHalf: 1, varMin: 0.06, tap: 1.2622222222222221, tapAt: 12, tapLand: 27, fullLand: 51 },
  { name: "mid", varJump: 1, varCut: 3, varFall: 1.45, varHalf: 1, varMin: 0.06, tap: 0.9333333333333333, tapAt: 8, tapLand: 20, fullLand: 50 },
  { name: "hard", varJump: 1, varCut: 4, varFall: 1.6, varHalf: 1, varMin: 0.06, tap: 0.7733333333333334, tapAt: 7, tapLand: 17, fullLand: 49 },
];

function fail(msg) {
  console.error(`varjump fail ${msg}`);
  process.exit(1);
}

function rules(extra) {
  const r = rulesOf(
    feelNum("g"), feelNum("jump"), feelNum("speed"), feelNum("slide"),
    feelNum("coyote"), feelNum("forgive"),
  );
  if (extra) Object.assign(r, extra);
  return r;
}

function hop(extra, holdFrames) {
  const r = rules(extra);
  const p = makePlayer(1);
  const pieces = [ROAD.slice()];
  pressJump(p);
  let apex = -1;
  let apexAt = -1;
  let land = -1;
  let airRatio = 0;
  let posErr = 0;
  const ys = [];
  let prevVy = 0;
  for (let i = 0; i < 200; i++) {
    const y0 = p[1];
    step(p, pieces, r, DT, Infinity, i < holdFrames);
    const ratio = Math.abs(p[2] - prevVy) / (r.g * DT);
    const onGround = p[1] <= 1e-9;
    if (!onGround) {
      const err = Math.abs(p[1] - (y0 + p[2] * DT));
      if (err > posErr) posErr = err;
      if (ratio > airRatio) airRatio = ratio;
    } else if (land < 0 && i > 3) {
      land = i;
    }
    if (i < 3) ys.push(p[1]);
    if (p[1] > apex) {
      apex = p[1];
      apexAt = i;
    }
    prevVy = p[2];
    if (land >= 0) break;
  }
  return { apex, apexAt, land, airRatio, posErr, ys };
}

function fieldsMatch(extraA, extraB, frames, held) {
  const a = rules(extraA);
  const b = rules(extraB);
  const pa = makePlayer(1);
  const pb = makePlayer(1);
  const roadA = [ROAD.slice()];
  const roadB = [ROAD.slice()];
  pressJump(pa);
  pressJump(pb);
  for (let i = 0; i < frames; i++) {
    step(pa, roadA, a, DT, Infinity, held);
    step(pb, roadB, b, DT, Infinity, held);
    for (let k = 0; k < pa.length; k++) {
      if (pa[k] !== pb[k]) return `frame ${i} field ${k} ${pa[k]} ${pb[k]}`;
    }
  }
  return "";
}

// Flag off: a held key still hops once after landing (#77). The rise
// itself, through the landing frame, does not depend on held.
function riseIgnoresHeld() {
  const r = rules(null);
  const pa = makePlayer(1);
  const pb = makePlayer(1);
  const roadA = [ROAD.slice()];
  const roadB = [ROAD.slice()];
  pressJump(pa);
  pressJump(pb);
  for (let i = 0; i < 200; i++) {
    step(pa, roadA, r, DT, Infinity, false);
    step(pb, roadB, r, DT, Infinity, true);
    for (let k = 0; k < pa.length; k++) {
      if (pa[k] !== pb[k]) return `frame ${i} field ${k}`;
    }
    if (i > 3 && pa[1] <= 1e-9) return "";
  }
  return "no landing";
}

const junk = { varJump: 0, varCut: 9, varFall: 9, varHalf: 0, varSnap: 1, varMin: 0.01 };
const offHeld = fieldsMatch(null, junk, 70, false);
if (offHeld) fail(`flag off held-up ${offHeld}`);
const offDown = fieldsMatch(null, junk, 70, true);
if (offDown) fail(`flag off held-down ${offDown}`);
const rise = riseIgnoresHeld();
if (rise) fail(`flag off rise ${rise}`);

const off = hop(null, 0);
if (off.apex !== 2.24 || off.apexAt !== 22 || off.land !== 45) {
  fail(`off apex ${off.apex} at ${off.apexAt} land ${off.land}`);
}
if (off.airRatio !== 7 || off.posErr !== 0) fail(`off air ${off.airRatio} pos ${off.posErr}`);
for (let i = 0; i < 3; i++) {
  if (off.ys[i] !== TAKEOFF_Y[i]) fail(`off y${i} ${off.ys[i]}`);
}

for (const set of SETS) {
  let prev = -1;
  for (let h = 0; h <= 80; h++) {
    const row = hop(set, h);
    if (prev >= 0 && row.apex < prev) fail(`${set.name} dip hold ${h} ${row.apex} < ${prev}`);
    prev = row.apex;
    if (h === 0) {
      if (row.apex !== set.tap || row.apexAt !== set.tapAt || row.land !== set.tapLand) {
        fail(`${set.name} tap ${row.apex} at ${row.apexAt} land ${row.land}`);
      }
    }
  }
  const full = hop(set, 200);
  if (full.apex !== FULL_APEX || full.apexAt !== 29 || full.land !== set.fullLand) {
    fail(`${set.name} full ${full.apex} at ${full.apexAt} land ${full.land}`);
  }
  if (!(set.tap < FULL_APEX - 0.05)) fail(`${set.name} tap not shorter`);
  if (full.airRatio !== 7 || hop(set, 0).airRatio !== 7) fail(`${set.name} air ${full.airRatio}`);
  if (full.posErr !== 0 || hop(set, 0).posErr !== 0) fail(`${set.name} position step`);
  for (let i = 0; i < 3; i++) {
    if (full.ys[i] !== TAKEOFF_Y[i]) fail(`${set.name} y${i} ${full.ys[i]}`);
  }
}

const bareTap = hop({ varJump: 1 }, 0);
const bareFull = hop({ varJump: 1 }, 200);
const midTap = hop(SETS[1], 0);
const midFull = hop(SETS[1], 200);
if (bareTap.apex !== midTap.apex || bareTap.land !== midTap.land) fail("omitted multipliers tap");
if (bareFull.apex !== midFull.apex || bareFull.land !== midFull.land) fail("omitted multipliers full");
const asTrue = hop({ varJump: true, varCut: 3, varFall: 1.45, varHalf: 1, varMin: 0.06 }, 0);
if (asTrue.apex !== midTap.apex || asTrue.land !== midTap.land) fail("varJump true");

const halfOff = hop({ varJump: 1, varCut: 3, varFall: 1.45, varHalf: 0, varMin: 0.06 }, 200);
if (halfOff.apex !== off.apex || halfOff.land !== 42) {
  fail(`half off ${halfOff.apex} land ${halfOff.land}`);
}

const snap = { varJump: 1, varSnap: 1, varFall: 1.3, varHalf: 1, varMin: 0.06, varCut: 1 };
const snapTap = hop(snap, 0);
const snapFull = hop(snap, 200);
if (snapTap.apex !== 0.8177777777777778 || snapTap.apexAt !== 12 || snapTap.land !== 25) {
  fail(`snap tap ${snapTap.apex} at ${snapTap.apexAt} land ${snapTap.land}`);
}
if (snapTap.airRatio !== 11.5) fail(`snap air ${snapTap.airRatio}`);
if (!(snapTap.airRatio > off.airRatio)) fail("snap should miss the air bound");
if (snapFull.apex !== FULL_APEX || snapFull.airRatio !== 7) fail("snap full hold");
let snapPrev = -1;
for (let h = 0; h <= 80; h++) {
  const row = hop(snap, h);
  if (snapPrev >= 0 && row.apex < snapPrev) fail(`snap dip hold ${h}`);
  snapPrev = row.apex;
}

console.log(`varjump ok  off ${off.apex} land ${off.land} air ${off.airRatio}  full ${FULL_APEX}  tap ${SETS.map((s) => s.tap).join(" ")}  lands ${SETS.map((s) => s.fullLand).join("/")}  snap-air ${snapTap.airRatio}`);
