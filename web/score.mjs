// Points, the live rating, and the flow bar that opens Fever.
// A coin is the base. The other pickups are worth more. The rating
// climbs with points and drops one step when the runner hits something solid.

import { clampMult } from "./runstate.mjs";

export const GRADES = ["", "Sprout", "Runner", "Bloom", "Shine", "Lumen"];
export const GRADE_STEP = 100;
// A clean pass pays a little. It stays under a coin.
export const NICE_POINTS = 20;

export function lootWorth(name) {
  if (name === "blossom") return 40;
  if (name === "apple") return 55;
  if (name === "star") return 80;
  if (name === "gem") return 120;
  return 25;
}

export function gradeLabel(grade) {
  const g = Math.max(1, Math.min(5, grade | 0));
  return GRADES[g] + " " + "★".repeat(g) + "☆".repeat(5 - g);
}

export function takePoints(grade, bank, gained) {
  let g = grade;
  let b = bank + gained;
  // One step per pickup, so a big gem does not skip the whole rating.
  if (g < 5 && b >= GRADE_STEP) {
    g += 1;
    b = Math.min(GRADE_STEP - 1, b - GRADE_STEP);
  }
  return { grade: g, bank: b };
}

export function dropGrade(grade) {
  return grade > 1 ? grade - 1 : 1;
}

// The step already added `worth` once. A combo adds the extra copies,
// then the run multiplier scales the whole award. Combo resets when the
// gap since the last pickup is 2.4s or more. mult 1 keeps the old totals.
export function awardPickup(worth, combo, comboUntil, now, grade, bank, mult = 1) {
  const base = Number.isFinite(worth) && worth > 0 ? worth : 25;
  const scale = clampMult(mult);
  const nextCombo = now < comboUntil ? Math.min(5, combo + 1) : 1;
  const gained = Math.round(base * nextCombo * scale);
  const extra = gained - base;
  const rated = takePoints(grade, bank, gained);
  const text = nextCombo > 1 ? "+" + gained + " ×" + nextCombo : "+" + gained;
  return {
    extra,
    gained,
    combo: nextCombo,
    comboUntil: now + 2400,
    grade: rated.grade,
    bank: rated.bank,
    text,
    gainUntil: now + 1100,
  };
}

// Sliding under a bar, or leaving a bursting popper's lane, pays this.
// The run multiplier scales the skill points. One grade step still.
export function praise(grade, bank, mult = 1) {
  const points = Math.round(NICE_POINTS * clampMult(mult));
  const rated = takePoints(grade, bank, points);
  return { points, grade: rated.grade, bank: rated.bank, text: "Nice! +" + points };
}

// Passing close to a hurdle or a block. Under Nice, so a skim is a
// small skill mark and a clean slide still reads as the bigger one.
export const NEAR_POINTS = 15;
export const OVERTAKE_POINTS = 30;

export function nearMiss(grade, bank, mult = 1) {
  const points = Math.round(NEAR_POINTS * clampMult(mult));
  const rated = takePoints(grade, bank, points);
  return { points, grade: rated.grade, bank: rated.bank, text: "Close! +" + points };
}

export function overtake(grade, bank, mult = 1) {
  const points = Math.round(OVERTAKE_POINTS * clampMult(mult));
  const rated = takePoints(grade, bank, points);
  return { points, grade: rated.grade, bank: rated.bank, text: "Overtake! +" + points };
}

// One grab from the side line. The gem's own worth is already in the
// pickup. This is the extra skill mark, on the same multiplier as Nice.
export const DARING_POINTS = 24;

export function daring(grade, bank, mult = 1) {
  const points = Math.round(DARING_POINTS * clampMult(mult));
  const rated = takePoints(grade, bank, points);
  return { points, grade: rated.grade, bank: rated.bank, text: "Daring! +" + points };
}

// The spark already uses this window. A pot one lane over, or a hurdle
// just cleared, counts. q[3] is the height the spark compares against.
export function skimmed(x, y, lane, q) {
  const k = q[0];
  if (k !== 3 && k !== 7) return false;
  const end = q[1] + q[2];
  if (x < end - 0.05 || x > end + 0.35) return false;
  const pl = q.length > 5 ? q[5] : -1;
  if (k === 7 && pl >= 0 && Math.abs(pl - lane) === 1) return true;
  if (k === 3 && (pl < 0 || pl === lane) && y > q[3] && y < q[3] + 0.55) return true;
  return false;
}

// One award the first time x pulls past this rival. Starting ahead
// does not pay. `mark` is the rival's memory from the previous step.
export function trackOvertake(mark, x, rivalMid) {
  const seen = !!(mark && mark.seen);
  const behind = !!(mark && mark.behind);
  const done = !!(mark && mark.done);
  if (done) return { seen: true, behind: false, done: true, award: false };
  if (!seen) {
    return { seen: true, behind: x + 0.15 < rivalMid, done: false, award: false };
  }
  if (behind && x > rivalMid + 0.35) {
    return { seen: true, behind: false, done: true, award: true };
  }
  return { seen: true, behind, done: false, award: false };
}

// Level 1 asks for a clean run. Then a combo, then the rival, and around.
export function challengeFor(level) {
  const n = Number.isFinite(level) ? Math.max(1, Math.round(level)) : 1;
  const k = n % 3;
  if (k === 1) return { id: "clean", text: "Don't bump" };
  if (k === 2) return { id: "combo", text: "×3 combo" };
  return { id: "overtake", text: "Pass them" };
}

export function challengeMet(id, stats) {
  const s = stats || {};
  if (id === "clean") return (s.bumps | 0) === 0;
  if (id === "combo") return (s.combo | 0) >= 3;
  if (id === "overtake") return (s.overtakes | 0) >= 1;
  return false;
}

// Near, Nice, an overtake, and a finished coin line. The amounts differ
// so a chain reads as a chain. Idle decay is 12 a second: one near fades
// unless the next trick arrives. A full bar is Fever for 8 seconds of
// the 60 Hz step. Pickup score doubles, then the run cap still holds.
export const FLOW_MAX = 100;
export const FLOW_NEAR = 16;
export const FLOW_NICE = 22;
export const FLOW_OVERTAKE = 30;
export const FLOW_LINE = 42;
export const FLOW_DARING = 18;
export const FLOW_DECAY = 12;
export const FEVER_S = 8;
export const FEVER_FRAMES = 480;
export const FEVER_SCORE = 2;
// lib/cards.aura CARD-MAGNET-R. Fever reuses that radius.
export const FEVER_MAGNET = 2.4;
// lib/coins.aura clusters a line when the gap is within step * 1.7.
export const LINE_GAP = 2.2;
export const LINE_MIN = 3;

const FLOW_SCALE = 1000;
const DECAY_FRAME = (FLOW_DECAY * FLOW_SCALE) / 60;

export function flowBlank() {
  return { bar: 0, left: 0, frames: 0, on: false, mercy: false, started: false, ended: false };
}

function packFlow(milli, frames, on, mercy) {
  const m = Math.max(0, Math.min(FLOW_MAX * FLOW_SCALE, milli | 0));
  const f = on ? Math.max(0, frames | 0) : 0;
  const live = !!on && f > 0;
  return {
    bar: m / FLOW_SCALE,
    left: f / 60,
    frames: f,
    on: live,
    mercy: live && !!mercy,
    started: false,
    ended: false,
  };
}

function readFlow(state) {
  const s = state || flowBlank();
  const milli = Math.round((Number(s.bar) || 0) * FLOW_SCALE);
  const frames = Number.isFinite(s.frames) ? (s.frames | 0) : Math.round((Number(s.left) || 0) * 60);
  const on = !!s.on && frames > 0;
  return { milli, frames, on, mercy: on && !!s.mercy };
}

function framesOf(dt) {
  if (!(dt > 0)) return 0;
  const n = dt * 60;
  const r = Math.round(n);
  return Math.abs(n - r) < 1e-6 ? r : Math.max(0, Math.floor(n + 1e-9));
}

function flowAdd(kind) {
  if (kind === "near") return FLOW_NEAR;
  if (kind === "nice") return FLOW_NICE;
  if (kind === "overtake") return FLOW_OVERTAKE;
  if (kind === "line") return FLOW_LINE;
  if (kind === "daring") return FLOW_DARING;
  return 0;
}

// Adds one trick. A full bar starts Fever and does not stack a second one.
export function flowFill(state, kind, enabled = true) {
  const s = readFlow(state);
  if (!enabled) return packFlow(s.milli, s.frames, s.on, s.mercy);
  if (s.on) return packFlow(FLOW_MAX * FLOW_SCALE, s.frames, true, s.mercy);
  const add = flowAdd(kind);
  const milli = Math.min(FLOW_MAX * FLOW_SCALE, s.milli + Math.round(add * FLOW_SCALE));
  if (milli >= FLOW_MAX * FLOW_SCALE) {
    const next = packFlow(FLOW_MAX * FLOW_SCALE, FEVER_FRAMES, true, true);
    next.started = true;
    return next;
  }
  return packFlow(milli, 0, false, false);
}

// One step. dt is seconds. Fever counts 60 Hz frames so a replay lands
// on the same frame. Decay waits while the burst is on.
export function flowTick(state, dt, enabled = true) {
  const s = readFlow(state);
  if (!enabled) return flowBlank();
  const step = framesOf(dt);
  if (!s.on) return packFlow(Math.max(0, s.milli - DECAY_FRAME * step), 0, false, false);
  const left = s.frames - step;
  if (left <= 0) {
    const done = flowBlank();
    done.ended = true;
    return done;
  }
  return packFlow(FLOW_MAX * FLOW_SCALE, left, true, s.mercy);
}

// The first hit of a burst can end it without spending a heart.
// Mercy off, a second hit, or a hit with Fever off still spends one.
export function flowHit(state, mercyOn, enabled = true) {
  const s = readFlow(state);
  const cur = packFlow(s.milli, s.frames, s.on, s.mercy);
  if (!enabled || !cur.on) return { ...cur, spendHeart: true };
  if (mercyOn && cur.mercy) {
    const done = flowBlank();
    done.ended = true;
    done.spendHeart = false;
    return done;
  }
  const stay = packFlow(FLOW_MAX * FLOW_SCALE, s.frames, true, false);
  stay.spendHeart = true;
  return stay;
}

// Fever doubles the pickup multiplier. The product still stops at the cap.
export function feverPickupMult(runMult, feverOn) {
  const base = clampMult(runMult);
  if (!feverOn) return base;
  return clampMult(base * FEVER_SCORE);
}

// Off returns the card radius unchanged, including zero.
export function feverMagnet(base, on) {
  const n = Number(base);
  const have = Number.isFinite(n) && n > 0 ? n : 0;
  if (!on) return have;
  return have > FEVER_MAGNET ? have : FEVER_MAGNET;
}

// Bloom stays at or under the tier's own amount. Trail brightness stays
// inside the quad that tier already draws.
export function feverBloom(amount, time) {
  const amt = Number(amount);
  if (!(amt > 0)) return 0;
  const wave = 0.5 + 0.5 * Math.sin((Number(time) || 0) * 7);
  return amt * (0.78 + 0.22 * wave);
}

export function feverTrailEmit(emit, fever) {
  const e = Number(emit);
  const n = Number.isFinite(e) ? e : 0;
  if (!fever) return n;
  return Math.min(1, n * 1.22);
}

// Coins that arrive together. A later chunk does not rewrite an id
// already stamped, so a finished line cannot shrink after prune.
export function stampCoinLines(pieces, gap = LINE_GAP) {
  const idx = [];
  for (let i = 0; i < pieces.length; i++) {
    const q = pieces[i];
    if (!q) continue;
    if (q[0] === 5 || q.line || (q[0] === 0 && q.paid > 0)) idx.push(i);
  }
  idx.sort((a, b) => pieces[a][1] - pieces[b][1] || a - b);
  let cluster = [];
  const flush = () => {
    if (!cluster.length) return;
    let id = "";
    for (let k = 0; k < cluster.length; k++) {
      const have = pieces[cluster[k]].line;
      if (have) {
        id = have;
        break;
      }
    }
    if (!id) id = "L" + pieces[cluster[0]][1].toFixed(2);
    const n = cluster.length;
    for (let k = 0; k < cluster.length; k++) {
      const q = pieces[cluster[k]];
      q.line = id;
      q.lineN = n;
    }
    cluster = [];
  };
  for (let k = 0; k < idx.length; k++) {
    if (cluster.length) {
      const prev = pieces[cluster[cluster.length - 1]][1];
      if (pieces[idx[k]][1] - prev > gap) flush();
    }
    cluster.push(idx[k]);
  }
  flush();
  return pieces;
}

// True once, on the step that takes the last coin of a line of 3 or more.
export function lineCleared(pieces) {
  const groups = new Map();
  for (let i = 0; i < pieces.length; i++) {
    const q = pieces[i];
    if (!q || !q.line) continue;
    let g = groups.get(q.line);
    if (!g) {
      g = { n: q.lineN | 0, live: 0, fresh: 0 };
      groups.set(q.line, g);
    }
    if (q[0] === 5) g.live += 1;
    else if (q[0] === 0 && q.paid > 0) g.fresh += 1;
  }
  for (const g of groups.values()) {
    if (g.n >= LINE_MIN && g.live === 0 && g.fresh > 0) return true;
  }
  return false;
}

// One script of frame events. The same list always yields the same
// score and the same Fever start and end frames.
export function playFlow(script) {
  const frames = script.frames | 0;
  const enabled = script.enabled !== false && script.enabled !== 0;
  const mercy = script.mercy !== false && script.mercy !== 0;
  const dt = Number.isFinite(script.dt) ? script.dt : 1 / 60;
  const events = (script.events || []).map((ev, i) => ({ ...ev, i }));
  events.sort((a, b) => a.frame - b.frame || a.i - b.i);
  let state = flowBlank();
  let score = 0;
  let hearts = 0;
  let start = -1;
  let end = -1;
  let ei = 0;
  for (let f = 0; f < frames; f++) {
    const was = !!state.on;
    const ticked = flowTick(state, dt, enabled);
    if (was && ticked.ended && end < 0) end = f;
    state = ticked;
    while (ei < events.length && events[ei].frame === f) {
      const ev = events[ei++];
      if (ev.kind === "hit") {
        const hit = flowHit(state, mercy, enabled);
        if (was && state.on && hit.ended && end < 0) end = f;
        if (hit.spendHeart) hearts += 1;
        state = hit;
      } else if (ev.kind === "coin") {
        const mult = feverPickupMult(ev.mult == null ? (script.mult || 1) : ev.mult, enabled && state.on);
        const got = awardPickup(ev.worth || script.worth || 25, 0, 0, 0, 1, 0, mult);
        score += got.gained;
      } else {
        const filled = flowFill(state, ev.kind, enabled);
        if (filled.started && start < 0) start = f;
        state = filled;
      }
    }
  }
  return { score, hearts, start, end, on: !!state.on, bar: state.bar };
}
