// Twin of lib/sky.aura. The integer mix matches sky-mix, so a resume
// that only has seed, level, and mileage paints the same disc the core
// stored at the gate. skyStep is skyAt at progress 0.

const SKY_LOOKS = [
  ["sun", "day"],
  ["sun", "sunset"],
  ["moon", "night"],
  ["stars", "night"],
  ["aurora", "night"],
  ["sun", "neon"],
];
const SKY_LOOTS = ["coin", "star", "gem", "blossom", "apple"];

function skyInt(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return 0;
  return Math.floor(Math.abs(x));
}

function skyMix(a, b) {
  return (skyInt(a) * 1103515 + skyInt(b) * 12345 + 2531011) % 2147483646;
}

function skyRound(v) {
  return Math.floor(v * 1000 + 0.5) / 1000;
}

function skyUniform(h, lo, hi) {
  const u = (h % 10000) / 10000;
  return skyRound(lo + (hi - lo) * u);
}

function skyLook(seed, level) {
  const lv = Number.isFinite(level) && level >= 1 ? Math.floor(level) : 1;
  const h = skyMix(seed, lv);
  const start = Math.floor(skyMix(seed, 0) / 3) % 6;
  const look = SKY_LOOKS[(lv - 1 + start) % 6];
  const loot = SKY_LOOTS[(lv - 1) % 5];
  return {
    level: lv,
    mood: look[1],
    body: look[0],
    loot,
    sun: [skyUniform(h, 0.2, 0.8), skyUniform(Math.floor(h / 11), 0.56, 0.86)],
    start,
    shift: h % 7,
  };
}

export function skyEase(progress) {
  const u = Math.max(0, Math.min(1, Number(progress) || 0));
  return u * u * (3 - 2 * u);
}

function easeSun(a, b, u) {
  if (u <= 0) return a.slice();
  if (u >= 1) return b.slice();
  return [skyRound(a[0] + (b[0] - a[0]) * u), skyRound(a[1] + (b[1] - a[1]) * u)];
}

export function skyAt(seed, level, progress) {
  const now = skyLook(seed, level);
  const next = skyLook(seed, now.level + 1);
  const ease = skyEase(progress);
  return {
    level: now.level,
    mood: now.mood,
    body: now.body,
    loot: now.loot,
    sun: easeSun(now.sun, next.sun, ease),
    start: now.start,
    shift: now.shift,
    ease,
    sun0: now.sun.slice(),
    nextMood: next.mood,
    nextBody: next.body,
    nextSun: next.sun.slice(),
    nextShift: next.shift,
  };
}

export function skyStep(seed, level) {
  const now = skyLook(seed, level);
  return {
    level: now.level,
    mood: now.mood,
    body: now.body,
    loot: now.loot,
    sun: now.sun.slice(),
    start: now.start,
    shift: now.shift,
  };
}
