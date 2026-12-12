// The level step, seen from the view: a venue's props rotate with the
// shift, a moon night moves the disc without touching a painted world,
// and a painted world keeps its own sky.
//
// Continuity around a gate. GATE_N = 8. Mileage samples step progress by
// 0.04, from 0.88 of level 1 through 0.12 of level 2, seed 42, garden.
// The biome blend samples 8 adjacent frames (1/60 s over WORLD_BLEND_S)
// at the start, the middle, and the end. Adjacent samples must move by
// at most SKY_EPS = 0.12 on any continuous channel (sky, fog, sun, road,
// light). The two ends of one level, and of a garden-to-city blend, are
// farther than that, so a hard cut fails. The same (seed, level, progress)
// is identical. A normal gate eases for 3–6 s. Reduced motion is a shorter
// crossfade.
import { skyAt, skyStep } from "../web/sky.mjs";
import {
  BIOME_PROPS,
  VENUE_PROP_KINDS,
  WORLD_BLEND_FAST,
  WORLD_BLEND_S,
  dressMileage,
  dressPalette,
  moteSplit,
  palette,
  propOrder,
  transitionPalette,
  weatherSlots,
  weatherSplit,
} from "../web/render.mjs";

let failed = 0;
function check(name, ok) {
  if (!ok) {
    failed += 1;
    console.error("fail", name);
  } else {
    console.log("ok", name);
  }
}

const base = palette(0, null);
const kinds = (rows) => rows.map((r) => r.kind).join(",");

check("garden-pool", kinds(propOrder("garden", 0)) === "tree,bush,fern,mushroom");
check("shift-rotates", kinds(propOrder("garden", 1)) === "bush,fern,mushroom,tree");
check("shift-wraps", kinds(propOrder("garden", 7)) === kinds(propOrder("garden", 3)));
check("shift-negative", kinds(propOrder("garden", -1)) === kinds(propOrder("garden", 3)));
check("unknown-biome", kinds(propOrder("nowhere", 0)) === kinds(propOrder("garden", 0)));
check("all-pools-drawn", Object.values(BIOME_PROPS).every((pool) => pool.every((p) => VENUE_PROP_KINDS.has(p.kind))));
check("pool-shape", Object.values(BIOME_PROPS).every((pool) => pool.length >= 3
  && pool.every((p) => p.density > 0 && p.density <= 0.55 && p.scale >= 0.55 && p.scale <= 1.45)));

const moon = dressPalette(base, "garden", "night", null, { body: "moon", uv: [0.3, 0.7], shift: 2 });
check("moon-pale", moon.sun[0] > 0.7 && moon.sun[2] > 0.9);
check("moon-stars", moon.stars >= 0.7);
check("sun-uv-applied", moon.sunUv[0] === 0.3 && moon.sunUv[1] === 0.7);
check("props-rotated", kinds(moon.props) === kinds(propOrder("garden", 2)));

const stars = dressPalette(base, "space", "night", null, { body: "stars", uv: [0.5, 0.8], shift: 0 });
check("stars-full", stars.stars === 1 && stars.disc <= 0.2);

const noon = dressPalette(base, "garden", "day", null, { body: "sun", uv: [0.2, 0.56], shift: 0 });
check("sun-keeps-disc", noon.disc === 1);

const spec = {
  id: "painted-place", label: "painted", recipe: "mix",
  sky: [0.2, 0.3, 0.6], horizon: [0.9, 0.5, 0.4], fog: [0.8, 0.6, 0.5], fogAmt: 0.2,
  body: "sun", road: [0.5, 0.4, 0.3], curb: [0.4, 0.3, 0.2], ground: [0.3, 0.5, 0.3],
  surface: "stone", light: 0.8, mood: 0.5, particles: "none", particleAmt: 0,
  props: [{ kind: "rock", density: 0.2, scale: 1 }], form: "",
};
const painted = dressPalette(base, "garden", "night", spec, { body: "moon", uv: [0.1, 0.9], shift: 3 });
check("painted-body-wins", painted.disc === 1);
check("painted-props-win", kinds(painted.props) === "rock");
check("painted-uv-kept", painted.sunUv[0] !== 0.1);

const thin = dressPalette(base, "coast", "sunset", null, undefined);
check("no-step-keeps-scale", !thin.props);

const SKY_EPS = 0.12;
const GATE_N = 8;
const COLOR_KEYS = ["sky0", "sky1", "sky", "fog", "sun", "path", "grass", "hill", "hill2"];

function palDelta(a, b) {
  let m = 0;
  for (const k of COLOR_KEYS) {
    const av = a[k];
    const bv = b[k];
    if (!Array.isArray(av) || !Array.isArray(bv)) continue;
    for (let i = 0; i < av.length; i++) m = Math.max(m, Math.abs(av[i] - bv[i]));
  }
  m = Math.max(m, Math.abs((a.fogAmt || 0) - (b.fogAmt || 0)));
  m = Math.max(m, Math.abs((a.lightAmt || 0) - (b.lightAmt || 0)));
  m = Math.max(m, Math.abs((a.stars || 0) - (b.stars || 0)));
  m = Math.max(m, Math.abs((a.disc || 0) - (b.disc || 0)));
  const au = a.sunUv || [];
  const bu = b.sunUv || [];
  for (let i = 0; i < au.length; i++) m = Math.max(m, Math.abs((au[i] || 0) - (bu[i] || 0)));
  return m;
}

const gateFrames = [];
for (const p of [0.88, 0.92, 0.96, 1]) gateFrames.push(dressMileage(42, 1, p, "garden"));
for (const p of [0, 0.04, 0.08, 0.12]) gateFrames.push(dressMileage(42, 2, p, "garden"));
check("gate-count", gateFrames.length === GATE_N);
let gateStep = 0;
for (let i = 1; i < gateFrames.length; i++) gateStep = Math.max(gateStep, palDelta(gateFrames[i - 1], gateFrames[i]));
check("gate-continuous", gateStep <= SKY_EPS);
check("gate-join", palDelta(dressMileage(42, 1, 1, "garden"), dressMileage(42, 2, 0, "garden")) <= 1e-9);
const span = palDelta(dressMileage(42, 1, 0, "garden"), dressMileage(42, 1, 1, "garden"));
check("span-moves", span > SKY_EPS);

const fromBiome = dressPalette(base, "garden", "day");
const toBiome = dressPalette(base, "city", "day");
function blendEase(t) {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2 * u);
}
const frameT = (1 / 60) / WORLD_BLEND_S;
let blendStep = 0;
for (const center of [0, 0.5, 1]) {
  const frames = [];
  for (let i = 0; i < GATE_N; i++) {
    const t = Math.max(0, Math.min(1, center + (i - 3) * frameT));
    frames.push(transitionPalette(fromBiome, toBiome, blendEase(t)));
  }
  for (let i = 1; i < frames.length; i++) blendStep = Math.max(blendStep, palDelta(frames[i - 1], frames[i]));
}
check("blend-continuous", blendStep <= SKY_EPS);
check("blend-moves", palDelta(fromBiome, toBiome) > SKY_EPS);

const replayA = dressMileage(42, 3, 0.4, "coast");
const replayB = dressMileage(42, 3, 0.4, "coast");
check("replay", JSON.stringify(replayA) === JSON.stringify(replayB));
check("sky-replay", JSON.stringify(skyAt(42, 3, 0.4)) === JSON.stringify(skyAt(42, 3, 0.4)));

const step = skyStep(42, 1);
const opened = dressMileage(42, 1, 0, "garden");
const dressed = dressPalette(base, "garden", step.mood, null, { body: step.body, uv: step.sun, shift: step.shift });
check("progress-zero", palDelta(opened, dressed) <= 1e-9 && opened.mood === dressed.mood);

check("blend-seconds", WORLD_BLEND_S >= 3 && WORLD_BLEND_S <= 6);
check("blend-fast", WORLD_BLEND_FAST > 0 && WORLD_BLEND_FAST < 1 && WORLD_BLEND_FAST < WORLD_BLEND_S);

for (const u of [0, 0.25, 0.5, 0.75, 1]) {
  const split = weatherSplit(0.36, 0.1, u);
  const cap = Math.max(weatherSlots(0.36), weatherSlots(0.1));
  if (split.out + split.inn > cap || split.cap > 2 || split.out < 0 || split.inn < 0) {
    check("weather-cap", false);
  }
  const motes = moteSplit(36, u);
  if (motes.out + motes.inn !== 36) check("mote-cap", false);
}
check("weather-ends", weatherSplit(0.36, 0.28, 0).inn === 0 && weatherSplit(0.36, 0.28, 1).out === 0);
check("weather-skip", weatherSplit(0, 0.36, 0.5).out === 0 && weatherSplit(0.36, 0, 0.5).inn === 0);
check("mote-cap", moteSplit(0, 0.5).cap === 0);

if (failed) {
  console.error(`sky check failed: ${failed}`);
  process.exit(1);
}
console.log("sky ok");
