// JS twin of lib/law.aura: parse, compose, and face only. The core
// owns the seeded offer; the page renders what the core sends.
export const LAW_VER = "1";
export const LAW_KNOBS = [
  "gravity", "jump", "slide", "air", "magnet", "pickup-pad",
  "coyote", "jump-buffer", "slide-buffer",
];
export const LAW_TAGS = ["air", "slide", "gather", "heavy", "steady", "soft", "bounce"];
export const LAW_ICONS = ["feather", "boot", "spring", "magnet", "slide", "cushion", "pocket", "bounce"];

const T = (delta, absolute = {}) => ({ delta, absolute });
const F = (zhLabel, zhSay, enLabel, enSay, icon) => ({
  zh: { label: zhLabel, say: zhSay },
  en: { label: enLabel, say: enSay },
  icon,
});

export const ARCHETYPES = {
  feather: { tags: ["air", "soft"], icon: "feather", face: F("羽毛", "落得更轻", "Feather", "Float down", "feather"), tiers: [T({ gravity: -2, jump: 0.6 }), T({ gravity: -4, jump: 1.2 }), T({ gravity: -6, jump: 1.8 })] },
  boot: { tags: ["heavy", "steady"], icon: "boot", face: F("重靴", "落点更准", "Boots", "Steady landing", "boot"), tiers: [T({ gravity: 2, jump: 0.8 }), T({ gravity: 4, jump: 1.6 }), T({ gravity: 6, jump: 2.4 })] },
  spring: { tags: ["air", "bounce"], icon: "spring", face: F("弹簧", "弹得更高", "Spring", "Higher hop", "spring"), tiers: [T({ jump: 0.6 }), T({ jump: 1.2 }), T({ jump: 1.8 })] },
  magnet: { tags: ["gather"], icon: "magnet", face: F("磁铁", "吸得更远", "Magnet", "Pull further", "magnet"), tiers: [T({ magnet: 2.4 }, { magnet: 2.4 }), T({ magnet: 2.7 }, { magnet: 2.7 }), T({ magnet: 3 }, { magnet: 3 })] },
  slide: { tags: ["slide"], icon: "slide", face: F("长滑", "滑得更久", "Long slide", "Slide longer", "slide"), tiers: [T({ slide: 0.06 }), T({ slide: 0.12 }), T({ slide: 0.18 })] },
  cushion: { tags: ["soft", "steady"], icon: "cushion", face: F("软垫", "落地更稳", "Cushion", "Softer landing", "cushion"), tiers: [T({ coyote: 0.02, "jump-buffer": 0.02, "slide-buffer": 0.02 }), T({ coyote: 0.04, "jump-buffer": 0.04, "slide-buffer": 0.04 }), T({ coyote: 0.06, "jump-buffer": 0.06, "slide-buffer": 0.06 })] },
  pocket: { tags: ["gather"], icon: "pocket", face: F("大口袋", "收得更宽", "Pocket", "Wider pickup", "pocket"), tiers: [T({ "pickup-pad": 0.04 }), T({ "pickup-pad": 0.08 }), T({ "pickup-pad": 0.12 })] },
  bounce: { tags: ["air", "bounce"], icon: "bounce", face: F("弹跳", "再跳一次", "Bounce", "One more hop", "bounce"), tiers: [T({ jump: 0.4 }), T({ jump: 0.8 }), T({ jump: 0.4, air: 1 }, { air: 1 })] },
  light: { tags: ["steady", "soft"], icon: "feather", face: F("轻身", "走得更轻", "Light", "Lighter step", "feather"), tiers: [T({ gravity: -10 }, { gravity: 22 }), T({ gravity: -12 }, { gravity: 20 }), T({ gravity: -14 }, { gravity: 18 })] },
  double: { tags: ["air", "bounce"], icon: "bounce", face: F("二段跳", "空中再跳", "Double", "Jump again", "bounce"), tiers: [T({ air: 1 }, { air: 1 }), T({ air: 1, jump: 0.4 }, { air: 1 }), T({ air: 1, jump: 0.8 }, { air: 1 })] },
};

const ORDER = Object.keys(ARCHETYPES);
const EMPTY = {};

export function parseLawId(raw) {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 40) return null;
  const parts = raw.split(".");
  if (parts.length !== 2 && parts.length !== 3) return null;
  const archetype = parts[0];
  if (!Object.hasOwn(ARCHETYPES, archetype)) return null;
  const tier = Math.floor(Number(parts[1]));
  const ver = parts.length === 3 ? parts[2] : "1";
  if (!Number.isFinite(tier) || tier < 1 || tier > 3 || ver !== LAW_VER) return null;
  return { archetype, tier, ver: LAW_VER };
}

export function lawSpec(raw) {
  const id = parseLawId(raw);
  if (!id) return { ok: false, id: "", why: "id" };
  const a = ARCHETYPES[id.archetype];
  const t = a.tiers[id.tier - 1];
  if (!t) return { ok: false, id: "", why: "id" };
  return {
    ok: true,
    id: `${id.archetype}.${id.tier}.${LAW_VER}`,
    archetype: id.archetype,
    tier: id.tier,
    ver: LAW_VER,
    delta: t.delta,
    absolute: t.absolute,
    tags: a.tags,
    face: a.face,
    legacy: id.archetype === "light" || id.archetype === "double" || id.archetype === "magnet",
  };
}

const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const num = (v, d) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const get = (h, k, d) => (h && Object.hasOwn(h, k) ? h[k] : d);

export function composeLaw(base, ids) {
  if (!base || typeof base !== "object") return base;
  const parsed = (Array.isArray(ids) ? ids : []).map(lawSpec).filter((s) => s.ok);
  if (!parsed.length) return { ...base };
  // One slot per archetype, highest tier, ordered by the table order.
  const slots = [];
  for (const s of parsed) {
    const have = slots.find((x) => x.archetype === s.archetype);
    if (!have) slots.push(s);
    else if (s.tier > have.tier) slots[slots.indexOf(have)] = s;
  }
  slots.sort((a, b) => ORDER.indexOf(a.archetype) - ORDER.indexOf(b.archetype));
  const use = slots.slice(0, 3);
  const sum = (k) => use.reduce((n, s) => n + num(get(s.delta, k, 0), 0), 0);
  const abs = (k) => {
    let out = null;
    for (const s of use) {
      const v = get(s.absolute, k, null);
      if (typeof v === "number") out = v;
    }
    return out;
  };
  const val = (k, d, lo, hi) => {
    const a = abs(k);
    return clamp(a === null ? num(get(base, k, d), d) + sum(k) : a, lo, hi);
  };
  return {
    ...base,
    g: val("gravity", 32, 18, 40),
    jump: val("jump", 11.2, 9, 16),
    slide: val("slide", 0.48, 0.2, 1),
    air: val("air", 0, 0, 1) >= 0.5 ? 1 : 0,
    magnet: val("magnet", 0, 0, 3),
    "pickup-pad": val("pickup-pad", 0.1, 0, 0.5),
    coyote: val("coyote", 0.12, 0.1, 0.2),
    "jump-buffer": val("jump-buffer", 0.14, 0.1, 0.2),
    "slide-buffer": val("slide-buffer", 0.14, 0.1, 0.2),
  };
}

export function lawFace(id, lang) {
  const s = lawSpec(id);
  if (!s.ok) return { label: "?", icon: "", say: "", tier: 0 };
  const row = s.face[lang === "en" ? "en" : "zh"];
  return { label: row.label, icon: s.face.icon, say: row.say, tier: s.tier };
}

function numText(n) {
  let s = String(Number(n));
  if (!s.includes(".") && !s.includes("e")) s += ".0";
  return s;
}

export function lawForm(id) {
  const s = lawSpec(id);
  if (!s.ok) return "";
  const ruleOf = (k) => {
    const a = get(s.absolute, k, null);
    const d = get(s.delta, k, null);
    const v = typeof a === "number" ? a : typeof d === "number" ? d : null;
    return v === null ? "" : ` (rule ${k} ${numText(v)})`;
  };
  return `(law ${s.archetype} (tier ${s.tier})${LAW_KNOBS.map(ruleOf).join("")}` +
    ` (icon ${s.face.icon}) (tags${s.tags.map((t) => " " + t).join("")}))`;
}

export function sameLawValues(a, b) {
  const keys = ["g", "jump", "slide", "air", "magnet", "pickup-pad", "coyote", "jump-buffer", "slide-buffer"];
  return keys.every((k) => Math.abs(num(get(a, k, -1), -9) - num(get(b, k, -2), -8)) < 1e-12);
}

export function lawBase() {
  return {
    g: 32, jump: 11.2, slide: 0.48, air: 0, magnet: 0,
    "pickup-pad": 0.1, coyote: 0.12, "jump-buffer": 0.14, "slide-buffer": 0.14,
  };
}

export function lawIds() {
  return ORDER.flatMap((a) => [1, 2, 3].map((t) => `${a}.${t}.${LAW_VER}`));
}

void EMPTY;
