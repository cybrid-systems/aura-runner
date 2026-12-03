// Pickup pitch, decorative snap, and the three hear modes.
// The numbers are starting values. They have not been playtested.
//
// A pickup chain climbs one semitone at a time, up to an octave, and
// falls back to the base pitch after 0.7 s without a pickup. That gap
// is the middle of the 0.6–0.8 s note. Action cues are not moved onto
// a beat. A combo chord or a level stinger waits for the beat only
// when that beat is already inside 45 ms. 45 ms is inside the 40–50 ms
// window inferred from the 100 ms and 125 ms notice limits.

import { quantize } from "./music.mjs";

export const COMBO_GAP_S = 0.7;
export const COMBO_CAP = 12;
export const SNAP_S = 0.045;
export const SNAP_TOL_S = 0.005;
export const SFX_BLOCK_S = 0.01;
export const ACTION_DUCK = 0.85;

export function comboStep(state, now) {
  const at = Number(now);
  const prevAt = state && Number.isFinite(state.at) ? state.at : -Infinity;
  const prevN = state && Number.isFinite(state.n) ? state.n : -1;
  const gap = at - prevAt;
  const fresh = !(gap >= 0) || gap >= COMBO_GAP_S;
  const n = fresh ? 0 : Math.min(COMBO_CAP, prevN + 1);
  return { n, at };
}

export function comboRatio(n) {
  const k = Math.max(0, Math.min(COMBO_CAP, Math.round(Number(n)) || 0));
  return 2 ** (k / 12);
}

// The action cue starts at the audio clock. The offset is the wait
// until the oscillator, and it stays inside one interactive block.
export function actionWhen(currentTime) {
  const now = Number.isFinite(currentTime) ? currentTime : 0;
  return now;
}

export function decorateWhen(now, bpm, swing) {
  const beat = quantize(now, bpm, swing);
  const wait = beat - now;
  if (wait <= SNAP_S + 1e-9) return { when: beat, snapped: true, beat, wait };
  return { when: now, snapped: false, beat, wait };
}

export function nextHear(mode) {
  if (mode === "all") return "music";
  if (mode === "music") return "mute";
  return "all";
}

export function hearBus(mode, volume) {
  const v = Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : 0;
  if (mode === "mute") return { music: 0, sfx: 0 };
  if (mode === "music") return { music: v, sfx: 0 };
  return { music: v, sfx: v };
}

export function percentile(values, q) {
  if (!values || !values.length) return 0;
  const copy = values.slice().sort((a, b) => a - b);
  const i = Math.min(copy.length - 1, Math.max(0, Math.floor(q * (copy.length - 1))));
  return copy[i];
}
