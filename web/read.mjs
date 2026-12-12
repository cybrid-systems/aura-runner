// How well a danger or a reward reads against the road and the fog.
// The mix is the mesh fog: (1 - exp(-dist * 0.0055)), capped by
// min(fog amount, 0.38), then multiplied by (1 - 0.82 * emit).
// CIE76 ΔE is the lightness and hue separation of that fogged swatch.
// Deuteranopia is the Machado 2009 severity-1 matrix on linear sRGB.
// Far props use the same pull as the mesh shader: smoothstep from 18 m
// to 36 m, 55% of the way toward luma. This file does not draw.

import { deltaE } from "./grade.mjs";

export function relLuma(c) {
  const lin = (u) => (u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
}

export function lumaGap(a, b) {
  return Math.abs(relLuma(a) - relLuma(b));
}

export function sat(c) {
  const max = Math.max(c[0], c[1], c[2]);
  const min = Math.min(c[0], c[1], c[2]);
  return max > 1e-4 ? (max - min) / max : 0;
}

export function hueOf(c) {
  const max = Math.max(c[0], c[1], c[2]);
  const min = Math.min(c[0], c[1], c[2]);
  const d = max - min;
  if (d < 1e-4) return 0;
  let h;
  if (max === c[0]) h = (c[1] - c[2]) / d + (c[1] < c[2] ? 6 : 0);
  else if (max === c[1]) h = (c[2] - c[0]) / d + 2;
  else h = (c[0] - c[1]) / d + 4;
  return h / 6;
}

// A swatch with almost no saturation has no hue. The gap is reported
// as half a turn so a grey road is judged on luminance, not on a
// meaningless angle.
export const HUE_GREY = 0.08;
export function hueGap(a, b) {
  if (sat(a) < HUE_GREY || sat(b) < HUE_GREY) return 0.5;
  const d = Math.abs(hueOf(a) - hueOf(b));
  return Math.min(d, 1 - d);
}

export const FOG_CAP = 0.38;
export const FOG_K = 0.0055;
export const EMIT_KEEP = 0.82;
export function fogMix(dist, requested, emit) {
  const cap = Math.min(FOG_CAP, Math.max(0, Number(requested) || 0));
  const base = 1 - Math.exp(-Math.max(0, dist) * FOG_K);
  const fog = Math.max(0, Math.min(cap, base));
  const punch = Math.max(0, Math.min(1, Number(emit) || 0));
  return fog * (1 - EMIT_KEEP * punch);
}

export function mix3(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function seenRaw(rgb, fog, fogAmt, dist, emit) {
  return mix3(rgb, fog, fogMix(dist, fogAmt, emit));
}

export const FAR_START = 18;
export const FAR_END = 36;
export const FAR_PULL = 0.55;
export function smoothstep(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}
export function farChroma(rgb, dist) {
  const k = smoothstep(FAR_START, FAR_END, dist) * FAR_PULL;
  const y = rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
  return [rgb[0] + (y - rgb[0]) * k, rgb[1] + (y - rgb[1]) * k, rgb[2] + (y - rgb[2]) * k];
}

// Machado 2009 deuteranopia, severity 1, applied to linear sRGB.
const DEUTAN = [
  [0.367322, 0.860646, -0.227968],
  [0.280085, 0.672501, 0.047413],
  [-0.011820, 0.042940, 0.968881],
];
export function deutanLuma(c) {
  const lin = (u) => (u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4);
  const l = [lin(c[0]), lin(c[1]), lin(c[2])];
  let y = 0;
  const w = [0.2126, 0.7152, 0.0722];
  for (let i = 0; i < 3; i++) {
    const v = DEUTAN[i][0] * l[0] + DEUTAN[i][1] * l[1] + DEUTAN[i][2] * l[2];
    y += w[i] * Math.max(0, v);
  }
  return y;
}
export function deutanGap(a, b) {
  return Math.abs(deutanLuma(a) - deutanLuma(b));
}

// Bodies the mesh already draws. Emit is the value pushed for the
// readable piece. Kind 5 is the reward disc. Kind 8 is the gate bar.
export const MARKS = {
  hurdle: { rgb: [0.28, 0.62, 0.98], emit: 0.42, kind: 0 },
  gate: { rgb: [1.0, 0.72, 0.18], emit: 0.78, kind: 8 },
  pot: { rgb: [0.98, 0.48, 0.16], emit: 0.48, kind: 0 },
  coin: { rgb: [1.0, 0.84, 0.32], emit: 0.72, kind: 5 },
};
export const DANGERS = ["hurdle", "gate", "pot"];
export const DISTS = [6, 18, 36];

// Built-in minimum ΔE is 13.9 (city hurdle at 36 m). A fog painted as
// the coin measures 0. The deutan pair of a fogged gate and coin stays
// at least 0.107 (space, day, 36 m). Sky saturation peaks at 0.71
// (Xi'an). A city wall after the 36 m pull peaks at 0.58.
export const READ_DE = 10;
export const READ_DEUTAN = 0.08;
export const READ_SKY = 0.82;
export const READ_FAR = 0.72;

export function markView(name, road, fog, fogAmt, dist) {
  const mark = MARKS[name];
  const seen = seenRaw(mark.rgb, fog, fogAmt, dist, mark.emit);
  const ground = seenRaw(road, fog, fogAmt, dist, 0);
  return {
    name,
    seen,
    ground,
    deRoad: deltaE(seen, ground),
    deFog: deltaE(seen, fog),
    lumaRoad: lumaGap(seen, ground),
    lumaFog: lumaGap(seen, fog),
    hueRoad: hueGap(seen, ground),
    hueFog: hueGap(seen, fog),
  };
}

export function pairDeutan(road, fog, fogAmt, dist) {
  const coin = seenRaw(MARKS.coin.rgb, fog, fogAmt, dist, MARKS.coin.emit);
  let gap = 1;
  let which = "hurdle";
  for (const name of DANGERS) {
    const mark = MARKS[name];
    const seen = seenRaw(mark.rgb, fog, fogAmt, dist, mark.emit);
    const g = deutanGap(seen, coin);
    if (g < gap) {
      gap = g;
      which = name;
    }
  }
  return { gap, which };
}

export function readOk(road, fog, fogAmt, dist) {
  for (const name of ["hurdle", "gate", "pot", "coin"]) {
    const row = markView(name, road, fog, fogAmt, dist);
    if (row.deRoad < READ_DE || row.deFog < READ_DE) return false;
  }
  if (pairDeutan(road, fog, fogAmt, dist).gap < READ_DEUTAN) return false;
  return true;
}

export function skyOk(rgb) {
  return sat(rgb) <= READ_SKY;
}

export function farOk(rgb, dist) {
  return sat(farChroma(rgb, dist)) <= READ_FAR;
}
