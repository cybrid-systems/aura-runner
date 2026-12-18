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

// 按地面材质的程序化音效参数（噪声滤波 + 共振体音色）
export const SURFACE_AUDIO = Object.freeze({
  ice:   Object.freeze({ filter: "highpass", freq: 2600, Q: 2.2, noiseGain: 0.20, bodyFreq: 310, decay: 0.065, slideFreq: 3200 }),
  sand:  Object.freeze({ filter: "lowpass",  freq: 520,  Q: 0.8, noiseGain: 0.26, bodyFreq: 115, decay: 0.11,  slideFreq: 680 }),
  dust:  Object.freeze({ filter: "lowpass",  freq: 580,  Q: 0.9, noiseGain: 0.24, bodyFreq: 125, decay: 0.10,  slideFreq: 740 }),
  lava:  Object.freeze({ filter: "lowpass",  freq: 280,  Q: 1.6, noiseGain: 0.28, bodyFreq: 92,  decay: 0.13,  slideFreq: 380 }),
  wood:  Object.freeze({ filter: "bandpass", freq: 420,  Q: 4.5, noiseGain: 0.18, bodyFreq: 210, decay: 0.085, slideFreq: 860 }),
  plank: Object.freeze({ filter: "bandpass", freq: 440,  Q: 4.2, noiseGain: 0.18, bodyFreq: 215, decay: 0.085, slideFreq: 880 }),
  grass: Object.freeze({ filter: "bandpass", freq: 960,  Q: 1.1, noiseGain: 0.17, bodyFreq: 145, decay: 0.08,  slideFreq: 1250 }),
  stone: Object.freeze({ filter: "bandpass", freq: 1450, Q: 1.8, noiseGain: 0.19, bodyFreq: 175, decay: 0.07,  slideFreq: 1650 }),
  reef:  Object.freeze({ filter: "bandpass", freq: 720,  Q: 1.5, noiseGain: 0.21, bodyFreq: 155, decay: 0.095, slideFreq: 980 }),
});

export function surfaceProfile(surface) {
  const key = typeof surface === "string" ? surface.trim().toLowerCase() : "";
  return SURFACE_AUDIO[key] || SURFACE_AUDIO.stone;
}

// 车道（0 左 / 1 中 / 2 右）或横向坐标映射到立体声声像 [-0.85, 0.85]
export function lanePan(laneOrX, isLane = true) {
  const v = Number(laneOrX);
  if (!Number.isFinite(v)) return 0;
  const raw = isLane ? (v - 1) * 0.45 : (v / 1.8) * 0.45;
  return Math.max(-0.85, Math.min(0.85, raw));
}

// 擦边音从障碍所在一侧扫向角色车道
export function nearPan(playerLane, obstacleSide) {
  const base = lanePan(playerLane, true);
  const side = Number.isFinite(obstacleSide) ? Math.sign(obstacleSide) : 0;
  const startPan = Math.max(-0.85, Math.min(0.85, base + side * 0.55));
  return { startPan, endPan: base };
}

// 轻 / 中 / 重三档落地分级（按落地瞬间竖直冲击速度 m/s）
export function classifyLanding(impactVy) {
  const v = Math.abs(Number(impactVy) || 0);
  if (v < 6.5) {
    return { tier: "light", intensity: 0.35, camDip: 0.04, spring: 0.35, dust: 2, dustScale: 0.45, audioGain: 0.55, pitchMul: 1.18 };
  }
  if (v < 11.0) {
    return { tier: "medium", intensity: 0.68, camDip: 0.10, spring: 0.68, dust: 5, dustScale: 0.72, audioGain: 0.85, pitchMul: 1.0 };
  }
  return { tier: "heavy", intensity: 1.0, camDip: 0.18, spring: 1.0, dust: 8, dustScale: 1.05, audioGain: 1.15, pitchMul: 0.82 };
}

// 擦边 2-3 帧视觉微慢动作参数（不影响固定步长物理确定性）
export const NEAR_SLOW_S = 0.048;
export const NEAR_SLOW_SCALE = 0.55;

// 下坡滑铲惯性加成（坡度越陡，滑铲延展和低尘越多）
export function downhillSlideBonus(grade) {
  const g = Number(grade);
  if (!Number.isFinite(g) || g >= -0.015) return 0;
  return Math.max(0, Math.min(0.35, (-g - 0.015) * 2.2));
}
