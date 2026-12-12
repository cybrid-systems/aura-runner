// Stardust and trail colours. Cosmetic only: nothing here changes a
// score, a heart, or a multiplier. Cape with no colour is the trail
// the picture already drew.

export const META_VERSION = 1;
export const META_KEY = "lumen-meta";
export const DUST_MAX = 99999;
export const DUST_RUN_MAX = 500;
const LEVEL_MAX = 9999;

export const TRAILS = [
  { id: "cape", cost: 0, rgb: null, shape: 2, en: "Cape", zh: "披风" },
  { id: "mint", cost: 8, rgb: [0.45, 0.95, 0.72], shape: 2, en: "Mint", zh: "薄荷" },
  { id: "gold", cost: 16, rgb: [1.0, 0.9, 0.35], shape: 2, en: "Gold", zh: "金色" },
  { id: "rose", cost: 24, rgb: [1.0, 0.45, 0.62], shape: 1, en: "Rose", zh: "玫瑰" },
  { id: "spark", cost: 36, rgb: [0.62, 0.82, 1.0], shape: 0, en: "Spark", zh: "星点" },
];

function clampInt(v, lo, hi, fallback) {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(lo, Math.min(hi, Math.round(n)));
}

function clampShape(v) {
  const s = v | 0;
  return s === 0 || s === 1 || s === 2 ? s : 2;
}

export function blankMeta() {
  return {
    version: META_VERSION,
    dust: 0,
    earned: 0,
    trail: "cape",
    owned: ["cape"],
    levels: 0,
    lumen: false,
  };
}

export function sanitizeMeta(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return blankMeta();
  let version = raw.version;
  if (version == null && Number.isFinite(Number(raw.dust))) version = 1;
  if (version !== 1) return blankMeta();
  const dust = clampInt(raw.dust, 0, DUST_MAX, 0);
  let earned = clampInt(raw.earned, 0, DUST_MAX, dust);
  if (earned < dust) earned = dust;
  const known = new Set(TRAILS.map((row) => row.id));
  const owned = [];
  const list = Array.isArray(raw.owned) ? raw.owned : [];
  for (let i = 0; i < list.length; i++) {
    if (known.has(list[i]) && !owned.includes(list[i])) owned.push(list[i]);
  }
  if (!owned.includes("cape")) owned.unshift("cape");
  const trail = known.has(raw.trail) && owned.includes(raw.trail) ? raw.trail : "cape";
  return {
    version: 1,
    dust,
    earned,
    trail,
    owned,
    levels: clampInt(raw.levels, 0, LEVEL_MAX, 0),
    lumen: raw.lumen === true,
  };
}

export function readMeta(storage) {
  try {
    if (!storage || typeof storage.getItem !== "function") return blankMeta();
    const text = storage.getItem(META_KEY);
    if (!text) return blankMeta();
    return sanitizeMeta(JSON.parse(text));
  } catch {
    return blankMeta();
  }
}

export function saveMeta(storage, meta) {
  const clean = sanitizeMeta(meta);
  if (storage && typeof storage.setItem === "function") {
    storage.setItem(META_KEY, JSON.stringify(clean));
  }
  return clean;
}

// Score already earned, plus a little for each job still complete.
export function grantDust(points, jobsDone) {
  const score = Math.max(0, Math.floor(Number(points) || 0));
  const jobs = Math.max(0, jobsDone | 0);
  return Math.min(DUST_RUN_MAX, Math.floor(score / 40) + jobs * 6);
}

export function addDust(meta, gain) {
  const cur = sanitizeMeta(meta);
  const n = Math.max(0, gain | 0);
  return sanitizeMeta({ ...cur, dust: cur.dust + n, earned: cur.earned + n });
}

export function buyTrail(meta, id) {
  const cur = sanitizeMeta(meta);
  const row = TRAILS.find((item) => item.id === id);
  if (!row) return meta;
  if (cur.owned.includes(id)) {
    if (cur.trail === id) return meta;
    return { ...cur, trail: id };
  }
  if (row.cost <= 0 || cur.dust < row.cost) return meta;
  return sanitizeMeta({
    ...cur,
    dust: cur.dust - row.cost,
    trail: id,
    owned: cur.owned.concat(id),
  });
}

// Null means the picture keeps pal.cape and shape 2.
export function trailLook(meta) {
  if (!meta || meta.trail === "cape") return null;
  const row = TRAILS.find((item) => item.id === meta.trail);
  if (!row || !row.rgb) return null;
  return { rgb: row.rgb, shape: row.shape | 0 };
}

// Low tier and reduced motion stay one solid shape. No new pass.
export function trailSolid(look, tier, reduced) {
  if (!look || !Array.isArray(look.rgb) || look.rgb.length !== 3) {
    return { rgb: null, shape: 2 };
  }
  const low = tier === "low" || !!reduced;
  return { rgb: look.rgb, shape: low ? 2 : clampShape(look.shape) };
}
