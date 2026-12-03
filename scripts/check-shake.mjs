// Trauma shake: loud long enough to see, never past the angle cap,
// and the same length at 30/60/120/144 fps. Reduced motion stays still.
import { readFileSync } from "node:fs";
import {
  SHAKE,
  absorbTrauma,
  applyViewShake,
  decayTrauma,
  noteTrauma,
  shakeAngles,
  shakeLoudSeconds,
  shakeScale,
} from "../web/feel.mjs";

function fail(msg) {
  throw new Error(msg);
}

function assert(cond, msg) {
  if (!cond) fail(msg);
}

const max = (SHAKE.maxDeg * Math.PI) / 180;
const loud = shakeLoudSeconds(SHAKE.hit, 1 / 60, SHAKE.loud);
assert(loud >= 0.2, "a hit must stay loud at least 0.2 s, got " + loud);
assert(loud >= 0.25 && loud <= 0.6, "a hit stays loud 0.25–0.6 s, got " + loud);

for (const fps of [30, 60, 120, 144]) {
  const d = shakeLoudSeconds(SHAKE.hit, 1 / fps, SHAKE.loud);
  const slack = 1 / Math.min(fps, 60);
  assert(Math.abs(d - loud) <= slack + 1e-9, fps + " Hz shake length " + d + " vs " + loud);
}

assert(noteTrauma(0.4, { reduced: true, hit: true }) === 0, "reduced motion clears trauma");
assert(noteTrauma(0, { near: true }) === SHAKE.near, "a near miss adds 0.2");
assert(noteTrauma(0, { hit: true, near: true }) === SHAKE.hit, "a hit wins over a near miss");
assert(noteTrauma(0.8, { hit: true }) === 1, "trauma stays inside 0..1");
assert(shakeScale(0) === 0 && Math.abs(shakeScale(0.5) - 0.25) < 1e-9, "shake is trauma squared");
assert(decayTrauma(0.5, 0.1) === 0.4, "trauma decays linearly");

const eye = [0, 2, -4];
const at = [0, 1.2, 0];
const up = [0, 1, 0];
const yaw = applyViewShake(eye, at, up, [0.05, 0, 0]);
assert(yaw.eye[0] === eye[0] && yaw.eye[1] === eye[1] && yaw.eye[2] === eye[2], "shake does not move the eye");
assert(yaw.at[0] < at[0], "positive yaw turns toward screen-right (-x when looking +z)");
const pitch = applyViewShake(eye, at, up, [0, 0.05, 0]);
assert(pitch.at[1] > at[1], "positive pitch turns upward");
const roll = applyViewShake(eye, at, up, [0, 0, 0.2]);
assert(roll.up[0] < 0, "positive roll tilts up toward screen-right");

function forward(from, to) {
  const f = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const len = Math.hypot(f[0], f[1], f[2]) || 1;
  return [f[0] / len, f[1] / len, f[2] / len];
}

function angle(a, b) {
  const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return Math.acos(Math.min(1, Math.max(-1, d)));
}

const base = forward(eye, at);
for (let i = 0; i < 240; i++) {
  const ang = shakeAngles(1, i * 0.016, SHAKE.maxDeg);
  assert(Math.abs(ang[0]) <= max + 1e-9 && Math.abs(ang[1]) <= max + 1e-9 && Math.abs(ang[2]) <= max + 1e-9, "axis past the cap");
  assert(Math.hypot(ang[0], ang[1]) <= max + 1e-9, "look deflection past the cap");
  assert(Math.hypot(ang[0], ang[1], ang[2]) <= max + 1e-9, "yaw, pitch, and roll together past the cap");
  const shaken = applyViewShake(eye, at, up, ang);
  const turned = angle(base, forward(shaken.eye, shaken.at));
  assert(turned <= max + 1e-4, "camera turned " + turned + " past " + max);
}
assert(shakeAngles(0, 1).every((v) => v === 0), "no trauma, no shake");

// The stumble stays above 0.92 for about 120 ms. Trauma is added on the
// first of those frames only, then decays, matching the renderer.
function play(fps, kind) {
  let trauma = 0;
  let held = false;
  const dt = 1 / fps;
  let loud = 0;
  let adds = 0;
  let stumble = kind === "hit" ? 1 : 0;
  const frames = Math.ceil(2.2 * fps);
  for (let i = 0; i < frames; i++) {
    const near = kind === "near" && i === 0;
    const struck = stumble > 0.92;
    const before = trauma;
    const absorbed = absorbTrauma(trauma, { near, hit: struck, held });
    if (absorbed.trauma > before + 1e-12) adds += 1;
    trauma = decayTrauma(absorbed.trauma, dt, SHAKE.decay);
    held = absorbed.held;
    if (shakeScale(trauma) > SHAKE.loud) loud += dt;
    if (kind === "hit") stumble = Math.max(0, stumble - dt / 1.5);
  }
  return { loud, adds };
}

const hit60 = play(60, "hit");
assert(hit60.adds === 1, "a stumble adds trauma once, got " + hit60.adds);
assert(hit60.loud >= 0.2, "the rendered hit stays loud at least 0.2 s, got " + hit60.loud);
assert(hit60.loud >= 0.25 && hit60.loud <= 0.6, "the rendered hit stays loud 0.25–0.6 s, got " + hit60.loud);
for (const fps of [30, 120, 144]) {
  const other = play(fps, "hit");
  const slack = 1 / Math.min(fps, 60);
  assert(other.adds === 1, fps + " Hz added trauma " + other.adds + " times");
  assert(Math.abs(other.loud - hit60.loud) <= slack + 1e-9, fps + " Hz loud " + other.loud + " vs " + hit60.loud);
}
const near60 = play(60, "near");
assert(near60.adds === 1, "a near miss adds trauma once");
assert(Math.abs(shakeScale(SHAKE.near) - SHAKE.near * SHAKE.near) < 1e-12, "near miss shake is the square");
const cleared = absorbTrauma(0.5, { reduced: true, hit: true });
assert(cleared.trauma === 0 && cleared.held === false, "reduced motion clears a hit");
const off = absorbTrauma(0.5, { off: true, hit: true });
assert(off.trauma === 0, "a tier that is off does not shake");

const render = readFileSync(new URL("../web/render.mjs", import.meta.url), "utf8");
const main = readFileSync(new URL("../web/main.mjs", import.meta.url), "utf8");
assert(render.includes("absorbTrauma(trauma"), "the camera uses the one-shot trauma step");
assert(render.includes("applyViewShake"), "the camera shakes by rotating");
assert(render.includes("reduced ? 0 : decayTrauma"), "reduced motion does not keep trauma");
assert(render.includes("trauma = 0"), "the low tier clears trauma");
assert(main.includes('matchMedia("(prefers-reduced-motion: reduce)")'), "the OS reduced-motion setting is read");
assert(main.includes('localStorage.getItem("lumen-motion") === "reduce"'), "lumen-motion=reduce is read");
assert(main.includes("nearSpark = false"), "a near miss flag lasts one frame");

console.log("shake ok  hit loud " + hit60.loud.toFixed(3) + " s  near peak " + shakeScale(SHAKE.near).toFixed(3));
