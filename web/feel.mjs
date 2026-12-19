// Picture feel for Medium and High. Pure numbers, no GL and no sim.
// Low keeps the camera and the shaders it already has. These helpers
// are presentation only: they do not move the runner, the rival, or a hit box.
// The rates are the feel table. A tune reads through on the next frame.

import { feelNum, gradeRow } from "./feel-table.mjs";

const GRADE = {
  // Higher tiers mix this in. Most families stay above 1 so the grade
  // does not grey the picture the way a filmic shoulder can. City sits
  // just under 1 so the street mean stays near the middle of the band.
  garden: { sat: 1.18, contrast: 1.1, lift: [0.004, 0.002, 0.0], gain: [1.04, 1.03, 0.98] },
  city: { sat: 0.96, contrast: 1.04, lift: [0.0, 0.0, 0.0], gain: [1.0, 0.98, 0.9] },
  // Warm dust stays warm, but the gain does not pile more yellow on the sky.
  beijing: { sat: 1.06, contrast: 1.14, lift: [0.0, 0.0, 0.008], gain: [0.94, 0.98, 1.04] },
  space: { sat: 1.24, contrast: 1.16, lift: [0.004, 0.008, 0.02], gain: [0.92, 0.98, 1.12] },
  coast: { sat: 1.16, contrast: 1.08, lift: [0.002, 0.008, 0.006], gain: [1.02, 1.04, 1.0] },
  ice: { sat: 1.02, contrast: 1.08, lift: [0.008, 0.016, 0.024], gain: [0.88, 1.0, 1.08] },
};

function clampGain(g) {
  return Math.max(0.55, Math.min(1.45, g));
}

// Colour grade for the post pass. Built-in venues have a family. An evolved
// palette (any sky the trial kept) tints the gain, so a new world does not
// wear the garden grade unchanged. Aurora ice is its own cool family.
export function sceneGrade(pal) {
  const src = pal || {};
  const biome = typeof src.biome === "string" ? src.biome : "garden";
  const ice = biome === "aurora-ice"
    || src.surface === "ice"
    || src.particles === "snow"
    || src.body === "aurora";
  const family = ice ? GRADE.ice : (GRADE[biome] || GRADE.garden);
  const sky = Array.isArray(src.sky) ? src.sky : [0.55, 0.72, 0.95];
  const fog = Array.isArray(src.fog) ? src.fog : sky;
  const gain = [0, 1, 2].map((i) => {
    const channel = sky[i] >= 0 && sky[i] <= 1 ? sky[i] : 0.5;
    return clampGain(family.gain[i] * (0.84 + 0.28 * channel));
  });
  const shaft = [0, 1, 2].map((i) => {
    const c = fog[i] >= 0 && fog[i] <= 1 ? fog[i] : 0.8;
    return c;
  });
  return {
    sat: family.sat,
    contrast: family.contrast,
    lift: family.lift.slice(),
    gain,
    shaft,
    family: ice ? "ice" : (GRADE[biome] ? biome : "garden"),
  };
}

// Extra field of view above the speed the low camera already uses.
// Nothing until 8 m/s, full budget at 16 m/s.
export function fovKick(speed, amount) {
  const a = amount > 0 ? amount : 0;
  if (!(a > 0)) return 0;
  const t = Math.min(1, Math.max(0, (Number(speed) || 0) - 8) / 8);
  return a * t;
}

// Critically damped lane follow. One step must not snap to the target.
export function laneEase(lat, vel, target, dt, tier) {
  const step = dt > 0 ? Math.min(0.05, dt) : 1 / 60;
  const omega = tier === "high" ? feelNum("lane-omega-high") : feelNum("lane-omega-low");
  const zeta = feelNum("lane-zeta");
  let v = Number.isFinite(vel) ? vel : 0;
  let x = Number.isFinite(lat) ? lat : target;
  const goal = Number.isFinite(target) ? target : 0;
  const acc = (goal - x) * omega * omega - 2 * zeta * omega * v;
  v += acc * step;
  x += v * step;
  if (Math.abs(goal - x) > 2.2) {
    x = goal + Math.sign(x - goal) * 2.2;
    v = 0;
  }
  return { lat: x, vel: v };
}

export function shakeOffset(amp, time) {
  const a = amp > 0 ? amp : 0;
  if (!(a > 0)) return [0, 0, 0];
  const t = Number(time) || 0;
  return [
    Math.sin(t * 61.7) * a,
    Math.cos(t * 47.3) * a * 0.4,
    Math.cos(t * 53.1) * a,
  ];
}

// A per-frame blend `x += (target-x)*r` at 60 Hz is `1-exp(-k*dt)`
// with k = -60*ln(1-r). The rounded figures are the ones the feel notes
// named (13.4, 7.7, 11.9, 5.0). followH was the same kind of bug at 0.16.
export const PRESENT = {
  get leanK() { return feelNum("lean-k"); },
  get landPerS() { return feelNum("land-per-s"); },
  get pulsePerS() { return feelNum("pulse-per-s"); },
  get rejectPerS() { return feelNum("reject-per-s"); },
  get followLK() { return feelNum("follow-l-k"); },
  get followSK() { return feelNum("follow-s-k"); },
  get followHK() { return feelNum("follow-h-k"); },
  get camYK() { return feelNum("cam-y-k"); },
  get camFovK() { return feelNum("cam-fov-k"); },
};

export function approachExp(current, target, k, dt) {
  if (!(dt > 0) || !(k > 0)) return target;
  const a = 1 - Math.exp(-k * dt);
  return current + (target - current) * a;
}

export function decayLinear(value, perSecond, dt) {
  if (!(value > 0)) return 0;
  if (!(dt > 0) || !(perSecond > 0)) return value;
  return Math.max(0, value - perSecond * dt);
}

// Channels the camera eases. wish.land / pulse / reject set the channel
// to 1 before the decay, matching the renderer's landing frame.
export function stepPresent(s, dt, wish) {
  const w = wish || {};
  const cur = s || {};
  const leanTarget = Number.isFinite(w.leanTarget) ? w.leanTarget : 0;
  const camY = Number.isFinite(cur.camY) ? cur.camY : 0;
  const camFov = Number.isFinite(cur.camFov) ? cur.camFov : 0;
  let land = Number(cur.land) || 0;
  let pulse = Number(cur.pulse) || 0;
  let reject = Number(cur.reject) || 0;
  if (w.land) land = 1;
  if (w.pulse) pulse = 1;
  if (w.reject) reject = 1;
  const followL = Number(cur.followL) || 0;
  const followS = Number(cur.followS) || 0;
  const followH = Number(cur.followH) || 0;
  return {
    lean: approachExp(Number(cur.lean) || 0, leanTarget, PRESENT.leanK, dt),
    land: decayLinear(land, PRESENT.landPerS, dt),
    pulse: decayLinear(pulse, PRESENT.pulsePerS, dt),
    reject: decayLinear(reject, PRESENT.rejectPerS, dt),
    camY: approachExp(camY, Number.isFinite(w.camY) ? w.camY : camY, PRESENT.camYK, dt),
    camFov: approachExp(camFov, Number.isFinite(w.camFov) ? w.camFov : camFov, PRESENT.camFovK, dt),
    followL: approachExp(followL, Number.isFinite(w.followL) ? w.followL : followL, PRESENT.followLK, dt),
    followS: approachExp(followS, Number.isFinite(w.followS) ? w.followS : followS, PRESENT.followSK, dt),
    followH: approachExp(followH, Number.isFinite(w.followH) ? w.followH : followH, PRESENT.followHK, dt),
  };
}

// Trauma in [0, 1], linear decay, shake = trauma². Rotation only.
// Rates are starting values for a later playtest. 0.5 at 1/s stays
// visibly loud (trauma² > 0.05) for about 0.28 s.
export const SHAKE = {
  get decay() { return feelNum("shake-decay"); },
  get maxDeg() { return feelNum("shake-max-deg"); },
  get near() { return feelNum("shake-near"); },
  get hit() { return feelNum("shake-hit"); },
  get loud() { return feelNum("shake-loud"); },
};

export function noteTrauma(trauma, ev) {
  const src = ev || {};
  if (src.reduced) return 0;
  const add = src.hit ? SHAKE.hit : src.near ? SHAKE.near : 0;
  const base = Math.max(0, Math.min(1, Number(trauma) || 0));
  if (!(add > 0)) return base;
  return Math.min(1, base + add);
}

export function decayTrauma(trauma, dt, rate) {
  const base = Math.max(0, Number(trauma) || 0);
  const step = dt > 0 ? dt : 0;
  const speed = rate > 0 ? rate : SHAKE.decay;
  return Math.max(0, base - speed * step);
}

export function shakeScale(trauma) {
  const t = Math.max(0, Math.min(1, Number(trauma) || 0));
  return t * t;
}

function hash01(i) {
  let n = Math.imul(i | 0, 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n = (n ^ (n >>> 16)) >>> 0;
  return n / 4294967296;
}

export function valueNoise(t) {
  const x = Number.isFinite(t) ? t : 0;
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  const a = hash01(i);
  const b = hash01(i + 1);
  return a + (b - a) * u;
}

export function shakeAngles(trauma, time, maxDeg) {
  const s = shakeScale(trauma);
  if (!(s > 0)) return [0, 0, 0];
  const deg = maxDeg > 0 ? maxDeg : SHAKE.maxDeg;
  const max = (deg * Math.PI) / 180;
  const amp = max * s;
  const t = Number(time) || 0;
  let yaw = (valueNoise(t * 9.1) * 2 - 1) * amp;
  let pitch = (valueNoise(t * 8.3 + 17) * 2 - 1) * amp;
  let roll = (valueNoise(t * 7.7 + 41) * 2 - 1) * amp;
  // Yaw, pitch, and roll together stay inside the cap. Clamping the
  // look plane alone still left a full roll on top of a full yaw.
  const all = Math.hypot(yaw, pitch, roll);
  if (all > amp) {
    const k = amp / all;
    yaw *= k;
    pitch *= k;
    roll *= k;
  }
  return [yaw, pitch, roll];
}

// One frame's events. A hit counts on the frame the stumble starts, not
// for as long as the stumble stays up. A near miss counts on the frame
// the flag is set. Reduced motion and a tier that is off clear it.
export function absorbTrauma(trauma, ev) {
  const src = ev || {};
  if (src.reduced || src.off) return { trauma: 0, held: false };
  const struck = !!src.hit;
  const addHit = struck && !src.held;
  let t = Math.max(0, Number(trauma) || 0);
  if (src.near || addHit) t = noteTrauma(t, { near: !!src.near, hit: addHit });
  return { trauma: t, held: struck };
}

// Seconds trauma² stays above `floor`, decaying once per step the way
// the renderer does (the hit frame already loses one dt).
export function shakeLoudSeconds(trauma, dt, floor) {
  const step = dt > 0 ? dt : 1 / 60;
  const loud = floor > 0 ? floor : SHAKE.loud;
  let t = Math.max(0, Number(trauma) || 0);
  let time = 0;
  while (shakeScale(t) > loud && time < 5) {
    t = decayTrauma(t, step);
    time += step;
  }
  return time;
}

// Rotate the look ray about the eye. The eye does not move.
// yaw > 0 turns toward screen-right, pitch > 0 turns toward screen-up,
// roll > 0 rolls the up vector toward screen-right.
// Screen-right matches lookAt: right = up × (eye - at).
export function applyViewShake(eye, at, up, angles) {
  const e = eye || [0, 0, 0];
  const a = at || [0, 0, -1];
  const u = up || [0, 1, 0];
  const ang = angles || [0, 0, 0];
  const yaw = Number(ang[0]) || 0;
  const pitch = Number(ang[1]) || 0;
  const roll = Number(ang[2]) || 0;
  const fx = a[0] - e[0];
  const fy = a[1] - e[1];
  const fz = a[2] - e[2];
  const fl = Math.hypot(fx, fy, fz) || 1;
  const f0 = fx / fl;
  const f1 = fy / fl;
  const f2 = fz / fl;
  const z0 = -f0;
  const z1 = -f1;
  const z2 = -f2;
  let r0 = u[1] * z2 - u[2] * z1;
  let r1 = u[2] * z0 - u[0] * z2;
  let r2 = u[0] * z1 - u[1] * z0;
  const rl = Math.hypot(r0, r1, r2) || 1;
  r0 /= rl;
  r1 /= rl;
  r2 /= rl;
  const u0 = z1 * r2 - z2 * r1;
  const u1 = z2 * r0 - z0 * r2;
  const u2 = z0 * r1 - z1 * r0;
  const n0 = f0 + r0 * yaw + u0 * pitch;
  const n1 = f1 + r1 * yaw + u1 * pitch;
  const n2 = f2 + r2 * yaw + u2 * pitch;
  const nl = Math.hypot(n0, n1, n2) || 1;
  const c = Math.cos(roll);
  const s = Math.sin(roll);
  return {
    eye: [e[0], e[1], e[2]],
    at: [e[0] + (n0 / nl) * fl, e[1] + (n1 / nl) * fl, e[2] + (n2 / nl) * fl],
    up: [u0 * c + r0 * s, u1 * c + r1 * s, u2 * c + r2 * s],
  };
}

// One radial sample must not jump further than this many framebuffer
// pixels. Wider jumps reprint a lamp post as a stack of copies. The
// finish pass reads a pre-blurred image whose footprint is wider, so
// neighbours overlap into one streak.
export const BLUR_TAP_PX = 8;

// Pixel step of one speed-blur sample. distUv is the distance from the
// hero in UV. The cap is what keeps 12–18 m/s a smear instead of ghosts.
export function blurTapPx(distUv, blur, width) {
  const b = blur > 0 ? blur : 0;
  const w = width > 0 ? width : 0;
  const dir = Math.abs(Number(distUv) || 0) * b * 0.085;
  const step = dir * 0.45 * w;
  return Math.min(BLUR_TAP_PX, step);
}

// Radial blur weight. Quiet through 9 m/s so the opening stays sharp.
// The curve is already a quarter of the budget at 12 m/s and full at 18,
// which is the range that should read as speed. The hero is masked in
// the high finish pass, so a stronger weight does not smear the runner.
export function blurAmount(speed, budget) {
  const b = budget > 0 ? budget : 0;
  if (!(b > 0)) return 0;
  const s = Number(speed) || 0;
  if (s <= 9) return 0;
  const t = Math.min(1, (s - 9) / 9);
  const shaped = t * t * (3 - 2 * t);
  return b * shaped;
}

// Whoosh amplitude. age 0 is the pass, age 1 has settled.
// The renderer points it away from the obstacle.
export function whooshNudge(amp, age) {
  const a = amp > 0 ? amp : 0;
  if (!(a > 0)) return 0;
  const u = Math.max(0, Math.min(1, Number(age) || 0));
  return a * (1 - u) * (1 - u);
}

// Hit stop, squash, and the switches around them. The numbers live in
// the shared feel table. The 15% cap and the 0.03 s pickup pause have
// not been playtested. Pickup pause stays off until then.
// Hit stop is four physics steps so the catch-up lands on a step, inside
// the 50–100 ms starting band. vyRef is the spring landing measured on
// the twin (jump * 1.28). A flat jump lands at 11.2.
export const JUICE = {
  get hitStop() { return feelNum("hit-stop-steps") / 60; },
  get pickupStop() { return feelNum("pickup-stop"); },
  get shape() { return feelNum("squash"); },
  get vyRef() { return feelNum("vy-ref"); },
  get flashWindow() { return feelNum("flash-window"); },
  get flashMax() { return feelNum("flash-max"); },
  get anticipate() { return feelNum("anticipate"); },
};

export const JUICE_ON = {
  hitStop: true,
  pickupStop: false,
  squash: true,
  takeoff: true,
  flash: true,
  pop: true,
  shake: true,
  fov: true,
  slow: true,
};

export const CATCH_CAP = 8;

function juiceOn(on) {
  return on || JUICE_ON;
}

// A second hit while a freeze is running does not extend it.
// light / medium / heavy are success pauses, counted in sim steps and
// capped at 200 ms. Light defaults to 0 so an ordinary coin does not
// pause the run. slow is the gate and combo-cap highlight, capped at
// 400 ms. Neither changes the hurt pause or the rare pickup pause.
export function armFreeze(left, kind, on) {
  const enable = juiceOn(on);
  let want = 0;
  if (kind === "hit") want = enable.hitStop ? JUICE.hitStop : 0;
  else if (kind === "rare") want = enable.pickupStop ? JUICE.pickupStop : 0;
  else if (kind === "light" || kind === "medium" || kind === "heavy") {
    const steps = Math.min(12, Math.max(0, Math.round(gradeRow(kind).steps)));
    want = enable.hitStop ? steps / 60 : 0;
  } else if (kind === "slow") {
    const steps = Math.min(24, Math.max(0, Math.round(feelNum("slow-steps"))));
    want = enable.slow ? steps / 60 : 0;
  }
  const cur = left > 0 ? left : 0;
  if (!(want > 0) || cur > 0) return cur;
  return want;
}

export function tickFreeze(left, dt) {
  const cur = left > 0 ? left : 0;
  if (!(cur > 0)) return 0;
  const next = cur - (dt > 0 ? dt : 0);
  return next > 1e-8 ? next : 0;
}

// Steps owed after a freeze. The rest stays in the accumulator.
// 0.45 s covers a 400 ms slow window. A four-step hit stop stays under it.
export function planCatchup(acc, owed, dt, cap) {
  const step = dt > 0 ? dt : 1 / 60;
  const limit = cap > 0 ? cap : CATCH_CAP;
  let left = Math.min(0.45, Math.max(0, (acc > 0 ? acc : 0) + (owed > 0 ? owed : 0)));
  const sum = left;
  let n = 0;
  while (left + 1e-12 >= step && n < limit) {
    left -= step;
    n += 1;
  }
  if (left < 1e-12) left = 0;
  return { acc: sum, steps: n, rest: left };
}

// At most flashMax colour flashes in any flashWindow seconds.
export function noteFlash(stamps, now, on) {
  const enable = juiceOn(on);
  const prev = Array.isArray(stamps) ? stamps : [];
  const kept = [];
  for (let i = 0; i < prev.length; i++) {
    if (now - prev[i] < JUICE.flashWindow) kept.push(prev[i]);
  }
  if (!enable.flash || kept.length >= JUICE.flashMax) return { stamps: kept, fire: false };
  kept.push(now);
  return { stamps: kept, fire: true };
}

export function feedbackMask(opts) {
  const o = opts || {};
  const enable = juiceOn(o.on);
  const reduced = !!o.reduced;
  const still = reduced || o.tier === "low";
  return {
    shake: !still && !!enable.shake,
    fov: !still && !!enable.fov,
    // Low keeps a small punch. Reduced motion drops punch, slow, and the vignette.
    zoom: !reduced && (o.tier === "low" || !!enable.fov),
    slow: !reduced && o.tier !== "low" && !!enable.slow,
    vignette: !reduced && o.tier !== "low",
    dust: !reduced && !!enable.takeoff,
    squash: !!enable.squash,
    flash: !!enable.flash,
    pop: !!enable.pop,
    hitStop: !!enable.hitStop,
    pickupStop: !!enable.pickupStop,
  };
}

// Extra trauma from a success grade. Hurt and near-miss stay on noteTrauma.
export function gradeTrauma(trauma, amount, opts) {
  const src = opts || {};
  if (src.reduced || src.off) return 0;
  const base = Math.max(0, Math.min(1, Number(trauma) || 0));
  const add = amount > 0 ? amount : 0;
  if (!(add > 0)) return base;
  return Math.min(1, base + add);
}

// Field-of-view punch stacked on fovKick. age 0 is the start of the
// 60 ms attack. The release is the grade's zoom-out. Low is a small
// fraction of the same curve. The caller clamps the sum.
export function zoomPunch(state, dt, request, opts) {
  const o = opts || {};
  if (o.reduced || o.off) return { age: -1, amp: 0, inn: 0.06, out: 0.25, fov: 0, on: false };
  const s = state || { age: -1, amp: 0, inn: 0.06, out: 0.25 };
  let age = Number.isFinite(s.age) ? s.age : -1;
  let amp = s.amp > 0 ? s.amp : 0;
  let inn = s.inn > 0 ? s.inn : 0.06;
  let out = s.out > 0 ? s.out : 0.25;
  const req = request || null;
  if (req && req.amp > 0 && !(age >= 0 && req.amp < amp)) {
    age = 0;
    amp = req.amp;
    if (req.inn > 0) inn = req.inn;
    if (req.out > 0) out = req.out;
  }
  if (!(age >= 0) || !(amp > 0)) return { age: -1, amp: 0, inn, out, fov: 0, on: false };
  const next = age + (dt > 0 ? dt : 0);
  if (next > inn + out) return { age: -1, amp: 0, inn, out, fov: 0, on: false };
  let k = 0;
  if (next < inn) k = inn > 0 ? next / inn : 1;
  else k = 1 - Math.min(1, (next - inn) / (out > 0 ? out : 0.25));
  const scale = o.tier === "low" ? 0.35 : 1;
  const fov = Math.max(0, amp * Math.max(0, k) * scale);
  return { age: next, amp, inn, out, fov, on: true };
}

export function stackZoom(kick, punch, cap) {
  const k = kick > 0 ? kick : 0;
  const p = punch > 0 ? punch : 0;
  const limit = cap > 0 ? cap : feelNum("zoom-cap");
  const sum = k + p;
  return sum > limit ? limit : sum;
}

// One-hertz edge darkening while a single heart (or none) remains.
// The amount stays inside the tuned band. It is not a red flash.
export function dangerVignette(hearts, time, opts) {
  const o = opts || {};
  if (o.reduced || o.off) return 0;
  if (hearts === undefined || hearts === null || hearts === "") return 0;
  const h = hearts | 0;
  if (h > 1) return 0;
  const lo = feelNum("danger-lo");
  const hi = feelNum("danger-hi");
  const a = lo <= hi ? lo : hi;
  const b = lo <= hi ? hi : lo;
  const pulse = 0.5 + 0.5 * Math.sin((Number(time) || 0) * Math.PI * 2);
  return a + (b - a) * pulse;
}

// Inputs queued during a freeze. `at` is seconds since the freeze began.
export function takeDue(events, replayed, dt) {
  const end = replayed + (dt > 0 ? dt : 0);
  const due = [];
  const rest = [];
  const list = events || [];
  for (let i = 0; i < list.length; i++) {
    const ev = list[i];
    if (ev && ev.at <= end + 1e-9) due.push(ev);
    else rest.push(ev);
  }
  return { due, rest };
}

// Vertical scale from fall speed. Apex (vy 0) stays at 1. A landing
// squashes more as |vy| grows, and never past the cap. Width is
// 1/sqrt(scale) so the volume stays put. One takeoff frame compresses
// instead of stretching. Lean is the lane lean, not this scale.
export function heroShape(air, land, lean, tier, vy, anticipate, on) {
  const enable = juiceOn(on);
  const high = tier === "high";
  const side = Number(lean) || 0;
  const leanAmt = -side * (high ? 0.62 : 0.35);
  const cap = enable.squash ? JUICE.shape : 0;
  if (anticipate && enable.takeoff && cap > 0) {
    const squash = 1 - cap * JUICE.anticipate;
    return { squash, widen: 1 / Math.sqrt(squash), lean: leanAmt };
  }
  const ref = JUICE.vyRef > 0 ? JUICE.vyRef : 1;
  const t = Math.max(0, Math.min(1, Math.abs(Number(vy) || 0) / ref));
  const env = Math.max(0, Math.min(1, Number(land) || 0));
  const squash = air ? 1 + cap * t : 1 - cap * t * env;
  const widen = squash > 0 ? 1 / Math.sqrt(squash) : 1;
  return { squash, widen, lean: leanAmt };
}

// High road pattern. 0 flagstone, 1 asphalt, 2 ice, 3 sand,
// 4 planks, 5 lava, 6 cloud. A city stays asphalt in the snow.
export function groundId(pal) {
  const src = pal || {};
  const surface = typeof src.surface === "string" ? src.surface : "";
  const biome = typeof src.biome === "string" ? src.biome : "";
  if (biome === "city") return 1;
  if (biome === "aurora-ice" || surface === "ice" || src.particles === "snow" || src.body === "aurora") return 2;
  if (surface === "sand" || surface === "dust") return 3;
  if (surface === "plank") return 4;
  if (surface === "lava") return 5;
  if (surface === "cloud") return 6;
  return 0;
}

// 1 on an icy road, 0.85 on a city road, 0 everywhere else.
// High multiplies this by the reflect budget. Medium stays at 0.
export function glossFor(pal) {
  const src = pal || {};
  const biome = typeof src.biome === "string" ? src.biome : "";
  const surface = typeof src.surface === "string" ? src.surface : "";
  if (biome === "aurora-ice" || surface === "ice" || src.particles === "snow" || src.body === "aurora") return 1;
  if (biome === "city") return 0.85;
  return 0;
}

// Screen position of the sky disc. Matches the yaw shift in the sky shader.
export function sunScreen(yaw, fov, aspect, sunUv) {
  const span = Math.max((fov > 0 ? fov : 0.9) * Math.max(aspect > 0 ? aspect : 1, 0.3), 0.3);
  const uv = Array.isArray(sunUv) ? sunUv : [0.74, 0.78];
  const x = (uv[0] || 0) + (Number(yaw) || 0) / span;
  const y = uv[1] || 0;
  return [Math.max(0, Math.min(1, x)), Math.max(0, Math.min(1, y))];
}
