// Today's road. ?daily=1 still seals the neutral style bucket in
// evolver.mjs. This module only names the seed, the day's best, and
// how many days in a row the child has played. A gap starts again at 1.
// Nothing here says the run was lost.

const DAY_MOD = 2147483646;

export function utcDay(date) {
  const when = date instanceof Date ? date : new Date(date);
  const y = when.getUTCFullYear();
  const m = String(when.getUTCMonth() + 1).padStart(2, "0");
  const d = String(when.getUTCDate()).padStart(2, "0");
  return `${y}${m}${d}`;
}

export function nextUtcDay(dayKey) {
  const key = String(dayKey || "");
  const y = Number(key.slice(0, 4));
  const m = Number(key.slice(4, 6));
  const d = Number(key.slice(6, 8));
  if (!y || !m || !d) return "";
  return utcDay(new Date(Date.UTC(y, m - 1, d) + 86400000));
}

function fnv(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// Same UTC date, same seed, in every timezone. 1..2147483646.
export function dailySeed(dayKey) {
  const h = fnv("lumen-" + String(dayKey || ""));
  return (h % DAY_MOD) + 1;
}

export function dailySeedFor(date) {
  return dailySeed(utcDay(date));
}

// An explicit ?seed= wins, so a shared link still matches after midnight.
// ?daily=1 with no seed uses today's UTC hash. Anything else stays 42.
export function pageSeed(params, date) {
  const raw = params && typeof params.get === "function" ? params.get("seed") : null;
  if (raw != null && raw !== "") {
    const n = Number(raw);
    if (Number.isFinite(n) && n > 0) return n;
  }
  if (params && typeof params.get === "function" && params.get("daily") === "1") {
    return dailySeedFor(date || new Date());
  }
  return 42;
}

export function dailyKey(dayKey) {
  return "lumen-daily-" + String(dayKey || "");
}

export const STREAK_KEY = "lumen-daily-streak";

function clampInt(v, lo, hi, fallback) {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(lo, Math.min(hi, Math.round(n)));
}

function clampMeters(v) {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(1000000, n);
}

export function blankDaily() {
  return { points: 0, meters: 0, level: 1 };
}

export function sanitizeDaily(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return blankDaily();
  return {
    points: clampInt(raw.points, 0, 500000, 0),
    meters: clampMeters(raw.meters),
    level: clampInt(raw.level, 1, 40, 1),
  };
}

export function betterDaily(prev, run) {
  const a = sanitizeDaily(prev);
  const b = sanitizeDaily(run);
  return {
    points: Math.max(a.points, b.points),
    meters: Math.max(a.meters, b.meters),
    level: Math.max(a.level, b.level),
  };
}

export function readDaily(storage, dayKey) {
  try {
    if (!storage || typeof storage.getItem !== "function") return blankDaily();
    return sanitizeDaily(JSON.parse(storage.getItem(dailyKey(dayKey)) || "null"));
  } catch {
    return blankDaily();
  }
}

export function writeDaily(storage, dayKey, row) {
  const clean = sanitizeDaily(row);
  if (storage && typeof storage.setItem === "function") {
    storage.setItem(dailyKey(dayKey), JSON.stringify(clean));
  }
  return clean;
}

export function blankStreak() {
  return { last: "", streak: 0 };
}

export function sanitizeStreak(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return blankStreak();
  const last = typeof raw.last === "string" && /^\d{8}$/.test(raw.last) ? raw.last : "";
  const streak = last ? clampInt(raw.streak, 0, 9999, 0) : 0;
  return { last, streak };
}

// Same day keeps the count. The next UTC day adds one. A gap starts at 1.
export function noteStreak(prev, dayKey) {
  const cur = sanitizeStreak(prev);
  const day = String(dayKey || "");
  if (!/^\d{8}$/.test(day)) return cur;
  if (cur.last === day) return { last: day, streak: Math.max(1, cur.streak) };
  if (cur.last && nextUtcDay(cur.last) === day) {
    return { last: day, streak: Math.min(9999, Math.max(1, cur.streak) + 1) };
  }
  return { last: day, streak: 1 };
}

export function readStreak(storage) {
  try {
    if (!storage || typeof storage.getItem !== "function") return blankStreak();
    return sanitizeStreak(JSON.parse(storage.getItem(STREAK_KEY) || "null"));
  } catch {
    return blankStreak();
  }
}

export function writeStreak(storage, row) {
  const clean = sanitizeStreak(row);
  if (storage && typeof storage.setItem === "function") {
    storage.setItem(STREAK_KEY, JSON.stringify(clean));
  }
  return clean;
}

// Plain text and one link. No picture.
export function shareDaily(origin, path, seed, cards, dayKey, score, lang) {
  const link = `${origin}${path}?daily=1&seed=${seed}&cards=${cards}`;
  const n = Math.max(0, Math.floor(Number(score) || 0));
  const head = lang === "zh"
    ? `今日 ${dayKey} / 得分 ${n}`
    : `Daily ${dayKey} / Score ${n}`;
  return head + "\n" + link;
}
