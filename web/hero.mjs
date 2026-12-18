// Hero base styles, refined 3D/2D rendering, and EDSL decoration protocol.
// Pure, deterministic, 60fps-friendly; shared by WebGL2 (render.mjs) and Canvas2D (fallback.mjs).

export const HERO_STYLE_IDS = ["lumen", "mecha", "kitsune", "origami", "knight"];
export const HERO_DECOR_IDS = ["cape", "scarf", "halo", "crown", "horns", "wings", "orbit", "trail"];
export const HERO_DECOR_CAP = 4;
export const HERO_STORAGE_KEY = "lumen-hero-style";
export const DEFAULT_HERO_FORM = "(hero lumen (decor (scarf 1.0 0.9) (halo 1.0 0.85)))";

export const HERO_STYLES = {
  lumen: {
    id: "lumen",
    zh: "光灵旅人",
    en: "Lumen Keeper",
    colors: {
      primary: [0.96, 0.58, 0.30],
      secondary: [0.22, 0.18, 0.30],
      accent: [1.0, 0.94, 0.82],
      glow: [1.0, 0.82, 0.38],
    },
    metal: 0.14,
    sheen: 0.42,
    rough: 0.38,
  },
  mecha: {
    id: "mecha",
    zh: "星辉机甲",
    en: "Starlight Mecha",
    colors: {
      primary: [0.88, 0.93, 0.98],
      secondary: [0.20, 0.31, 0.50],
      accent: [1.0, 0.72, 0.28],
      glow: [0.28, 0.90, 1.0],
    },
    metal: 0.72,
    sheen: 0.22,
    rough: 0.24,
  },
  kitsune: {
    id: "kitsune",
    zh: "灵狐游侠",
    en: "Spirit Kitsune",
    colors: {
      primary: [0.92, 0.30, 0.27],
      secondary: [0.24, 0.16, 0.28],
      accent: [0.99, 0.96, 0.91],
      glow: [1.0, 0.80, 0.36],
    },
    metal: 0.08,
    sheen: 0.55,
    rough: 0.42,
  },
  origami: {
    id: "origami",
    zh: "折纸行者",
    en: "Origami Strider",
    colors: {
      primary: [0.93, 0.97, 0.95],
      secondary: [0.18, 0.55, 0.62],
      accent: [0.95, 0.38, 0.34],
      glow: [1.0, 0.86, 0.46],
    },
    metal: 0.10,
    sheen: 0.62,
    rough: 0.34,
  },
  knight: {
    id: "knight",
    zh: "星渊骑士",
    en: "Astral Knight",
    colors: {
      primary: [0.84, 0.87, 0.95],
      secondary: [0.25, 0.22, 0.48],
      accent: [0.95, 0.73, 0.30],
      glow: [0.74, 0.62, 1.0],
    },
    metal: 0.66,
    sheen: 0.28,
    rough: 0.26,
  },
};

export const HERO_DECORS = {
  cape: { id: "cape", zh: "流光披风", en: "Flowing Cape" },
  scarf: { id: "scarf", zh: "疾风围巾", en: "Wind Scarf" },
  halo: { id: "halo", zh: "悬浮光环", en: "Floating Halo" },
  crown: { id: "crown", zh: "星辉王冠", en: "Star Crown" },
  horns: { id: "horns", zh: "灵角饰", en: "Astral Horns" },
  wings: { id: "wings", zh: "能量羽翼", en: "Energy Wings" },
  orbit: { id: "orbit", zh: "星轨浮游灵", en: "Orbiting Wisps" },
  trail: { id: "trail", zh: "星尘光痕", en: "Starlight Trail" },
};

const STYLE_SET = new Set(HERO_STYLE_IDS);
const STYLE_OR_KEEP = new Set([...HERO_STYLE_IDS, "keep"]);
const DECOR_SET = new Set(HERO_DECOR_IDS);

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function luma(c) {
  return 0.25 * c[0] + 0.5 * c[1] + 0.25 * c[2];
}

function mix3(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function shade(c, k) {
  return [clamp(c[0] * k, 0, 1), clamp(c[1] * k, 0, 1), clamp(c[2] * k, 0, 1)];
}

function color3(v) {
  return Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1);
}

function colorDist(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function cssRgb(c, alpha = 1) {
  const r = Math.round(clamp(c[0], 0, 1) * 255);
  const g = Math.round(clamp(c[1], 0, 1) * 255);
  const b = Math.round(clamp(c[2], 0, 1) * 255);
  return alpha < 1 ? "rgba(" + r + "," + g + "," + b + "," + alpha.toFixed(3) + ")" : "rgb(" + r + "," + g + "," + b + ")";
}

export function isHeroStyle(id) {
  return typeof id === "string" && STYLE_SET.has(id);
}

export function heroStyleLabel(id, lang) {
  const s = HERO_STYLES[id] || HERO_STYLES.lumen;
  return lang === "zh" ? s.zh : s.en;
}

export function heroDecorLabel(id, lang) {
  const d = HERO_DECORS[id];
  if (!d) return String(id || "");
  return lang === "zh" ? d.zh : d.en;
}

export function readHeroStyle(storage) {
  try {
    const v = storage && typeof storage.getItem === "function" ? storage.getItem(HERO_STORAGE_KEY) : null;
    return isHeroStyle(v) ? v : "lumen";
  } catch {
    return "lumen";
  }
}

export function writeHeroStyle(storage, style) {
  if (!isHeroStyle(style)) return false;
  try {
    if (storage && typeof storage.setItem === "function") storage.setItem(HERO_STORAGE_KEY, style);
    return true;
  } catch {
    return false;
  }
}

export function acceptHeroSpec(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const style = typeof raw.style === "string" && STYLE_OR_KEEP.has(raw.style) ? raw.style : null;
  if (!style) return null;
  const out = { style, decor: [] };
  if (raw.primary != null) {
    if (!color3(raw.primary) || luma(raw.primary) < 0.1) return null;
    out.primary = raw.primary.slice(0, 3);
  }
  if (raw.secondary != null) {
    if (!color3(raw.secondary)) return null;
    out.secondary = raw.secondary.slice(0, 3);
  }
  if (raw.accent != null) {
    if (!color3(raw.accent)) return null;
    out.accent = raw.accent.slice(0, 3);
  }
  if (raw.glow != null) {
    if (!color3(raw.glow) || luma(raw.glow) < 0.18) return null;
    out.glow = raw.glow.slice(0, 3);
  }
  if (raw.decor != null) {
    if (!Array.isArray(raw.decor) || raw.decor.length > HERO_DECOR_CAP) return null;
    const seen = new Set();
    for (const item of raw.decor) {
      if (!item || typeof item !== "object" || !DECOR_SET.has(item.kind) || seen.has(item.kind)) return null;
      const scale = Number(item.scale);
      const intensity = Number(item.intensity);
      if (!Number.isFinite(scale) || scale < 0.5 || scale > 1.8) return null;
      if (!Number.isFinite(intensity) || intensity < 0.2 || intensity > 1.5) return null;
      const row = { kind: item.kind, scale, intensity };
      if (item.color != null) {
        if (!color3(item.color)) return null;
        row.color = item.color.slice(0, 3);
      }
      seen.add(item.kind);
      out.decor.push(row);
    }
  }
  return out;
}

// Lightweight S-expression parser matching lib/sexp.aura for standalone (hero ...) forms.
function parseSexp(text) {
  if (typeof text !== "string" || !text.trim() || text.length > 600) return null;
  if (/["\\]/.test(text)) return null;
  const tokens = text.replace(/\(/g, " ( ").replace(/\)/g, " ) ").trim().split(/\s+/).filter(Boolean);
  let i = 0;
  function read() {
    if (i >= tokens.length) return null;
    const tok = tokens[i++];
    if (tok === ")") return null;
    if (tok === "(") {
      const list = [];
      while (i < tokens.length && tokens[i] !== ")") {
        const v = read();
        if (v === null) return null;
        list.push(v);
      }
      if (i >= tokens.length || tokens[i] !== ")") return null;
      i++;
      return list;
    }
    if (/^-?(?:\d+\.?\d*|\.\d+)$/.test(tok)) return Number(tok);
    return tok;
  }
  const form = read();
  if (form === null || i !== tokens.length) return null;
  return form;
}

export function parseHeroEdsl(text) {
  const form = parseSexp(text);
  if (!Array.isArray(form) || form.length < 2 || form[0] !== "hero" || typeof form[1] !== "string") {
    return { ok: false, why: "shape" };
  }
  const style = form[1];
  if (!STYLE_OR_KEEP.has(style)) return { ok: false, why: "hero-style" };
  const raw = { style, decor: [] };
  const seenClauses = new Set();
  for (let k = 2; k < form.length; k++) {
    const cl = form[k];
    if (!Array.isArray(cl) || cl.length < 2 || typeof cl[0] !== "string") return { ok: false, why: "hero" };
    const head = cl[0];
    if (seenClauses.has(head)) return { ok: false, why: "hero" };
    seenClauses.add(head);
    if (head === "primary" || head === "secondary" || head === "accent" || head === "glow") {
      if (cl.length !== 4) return { ok: false, why: "hero-color" };
      const c = [cl[1], cl[2], cl[3]];
      if (!color3(c)) return { ok: false, why: "hero-color" };
      if (head === "primary" && luma(c) < 0.1) return { ok: false, why: "hero-color" };
      if (head === "glow" && luma(c) < 0.18) return { ok: false, why: "hero-color" };
      raw[head] = c;
    } else if (head === "decor") {
      const items = cl.slice(1);
      if (items.length > HERO_DECOR_CAP) return { ok: false, why: "hero-decor" };
      const seenDecor = new Set();
      for (const it of items) {
        if (!Array.isArray(it) || (it.length !== 3 && it.length !== 6) || typeof it[0] !== "string") {
          return { ok: false, why: "hero-decor" };
        }
        const kind = it[0];
        if (!DECOR_SET.has(kind) || seenDecor.has(kind)) return { ok: false, why: "hero-decor" };
        const scale = it[1];
        const intensity = it[2];
        if (typeof scale !== "number" || scale < 0.5 || scale > 1.8) return { ok: false, why: "hero-decor" };
        if (typeof intensity !== "number" || intensity < 0.2 || intensity > 1.5) return { ok: false, why: "hero-decor" };
        const row = { kind, scale, intensity };
        if (it.length === 6) {
          const c = [it[3], it[4], it[5]];
          if (!color3(c)) return { ok: false, why: "hero-color" };
          row.color = c;
        }
        seenDecor.add(kind);
        raw.decor.push(row);
      }
    } else {
      return { ok: false, why: "hero" };
    }
  }
  const spec = acceptHeroSpec(raw);
  if (!spec) return { ok: false, why: "hero" };
  return { ok: true, spec, form: formatHeroEdsl(spec) };
}

function fmtNum(n) {
  return Number(n).toFixed(2).replace(/\.?0+$/, (m) => (m.startsWith(".") ? ".0" : ""));
}

export function formatHeroEdsl(spec) {
  if (!spec || !STYLE_OR_KEEP.has(spec.style)) return DEFAULT_HERO_FORM;
  const parts = ["(hero", spec.style];
  for (const key of ["primary", "secondary", "accent", "glow"]) {
    if (color3(spec[key])) {
      parts.push("(" + key + " " + spec[key].map(fmtNum).join(" ") + ")");
    }
  }
  if (Array.isArray(spec.decor) && spec.decor.length > 0) {
    const dItems = spec.decor.map((d) => {
      const base = "(" + d.kind + " " + fmtNum(d.scale) + " " + fmtNum(d.intensity);
      return color3(d.color) ? base + " " + d.color.map(fmtNum).join(" ") + ")" : base + ")";
    });
    parts.push("(decor " + dItems.join(" ") + ")");
  }
  return parts.join(" ") + ")";
}

// Keep hero silhouette readable against road and sky in every world.
function guardContrast(rgb, road, fallback) {
  if (!color3(road)) return rgb;
  if (colorDist(rgb, road) >= 0.28) return rgb;
  const roadL = luma(road);
  const target = roadL > 0.52 ? [0.16, 0.14, 0.24] : [0.98, 0.94, 0.84];
  const lifted = mix3(rgb, target, 0.45);
  return colorDist(lifted, road) >= 0.24 ? lifted : fallback;
}

export function resolveHeroLook({ baseStyle, worldHero, customHero, pal } = {}) {
  const chosenBase = isHeroStyle(baseStyle) ? baseStyle : "lumen";
  const wh = acceptHeroSpec(worldHero);
  const ch = acceptHeroSpec(customHero);

  let style = chosenBase;
  if (wh && wh.style !== "keep") style = wh.style;
  if (ch && ch.style !== "keep") style = ch.style;

  const preset = HERO_STYLES[style] || HERO_STYLES.lumen;
  let primary = preset.colors.primary.slice();
  let secondary = preset.colors.secondary.slice();
  let accent = preset.colors.accent.slice();
  let glow = preset.colors.glow.slice();

  // Subtle harmony with world palette only for default lumen when no explicit override
  if (style === "lumen" && pal && color3(pal.cape)) {
    glow = mix3(glow, pal.cape, 0.35);
  }
  for (const src of [wh, ch]) {
    if (!src) continue;
    if (src.primary) primary = src.primary.slice();
    if (src.secondary) secondary = src.secondary.slice();
    if (src.accent) accent = src.accent.slice();
    if (src.glow) glow = src.glow.slice();
  }

  const road = pal && color3(pal.path) ? pal.path : null;
  primary = guardContrast(primary, road, preset.colors.primary);

  // Merge decorations: custom overrides same-kind from world; capped at HERO_DECOR_CAP.
  const merged = new Map();
  if (wh && Array.isArray(wh.decor)) {
    for (const d of wh.decor) merged.set(d.kind, { ...d });
  }
  if (ch && Array.isArray(ch.decor)) {
    for (const d of ch.decor) merged.set(d.kind, { ...d });
  }
  const decor = [...merged.values()].slice(0, HERO_DECOR_CAP);

  return {
    style,
    primary,
    secondary,
    accent,
    glow,
    metal: preset.metal,
    sheen: preset.sheen,
    rough: preset.rough,
    decor,
  };
}

// ============================================================================
// WebGL2 3D Refined Hero + EDSL Decorations Renderer
// Shapes: 0=beveled box, 1=sphere, 2=octahedron, 3=cylinder, 4=cone, 5=torus
// ============================================================================
export function drawHero3D(push, ctx) {
  const {
    spot,
    py,
    floorY = 0,
    pScale = 1,
    sliding = false,
    air = false,
    squash = 1,
    widen = 1,
    leanLat = 0,
    posture = 0,
    swing = 0,
    stride = 0,
    pulse = 0,
    speed = 8,
    time = 0,
    reduced = false,
    look,
    spin = 0,
  } = ctx;

  let count = 0;
  const emitPart = (x, y, z, sx, sy, sz, shape, rgb, rough, emit, yaw, metal, sheen) => {
    push(x, y, z, sx * pScale, sy * pScale, sz * pScale, shape, rgb, rough, emit, yaw == null ? spin : yaw, metal || 0, sheen || 0, 0);
    count += 1;
  };

  const s = look.style || "lumen";
  const pri = look.primary;
  const sec = look.secondary;
  const acc = look.accent;
  const glw = look.glow;
  const met = look.metal;
  const shn = look.sheen;
  const rgh = look.rough;
  const priDark = shade(pri, 0.72);
  const secHi = mix3(sec, acc, 0.25);

  const bob = reduced || sliding || air ? 0 : Math.abs(stride) * 0.035;
  const legSwing = air ? -0.14 : (reduced ? 0 : swing * 0.30);
  const legLiftL = air ? 0.08 : (reduced ? 0 : Math.max(0, swing) * 0.08);
  const legLiftR = air ? 0.04 : (reduced ? 0 : Math.max(0, -swing) * 0.08);
  const armSwing = air ? 0.16 : (reduced ? 0 : -swing * 0.28);

  const torsoY = py + (sliding ? 0.28 : (0.56 * squash + bob)) * pScale - posture * 0.10;
  const headY = torsoY + (sliding ? 0.17 : 0.40 * squash) * pScale - posture * 0.16;
  const hipSpot = spot((sliding ? 0.06 : posture * 0.38), leanLat * pScale);
  const headSpot = spot(sliding ? 0.20 : posture * 0.92, leanLat * 0.28 * pScale);

  // --- 1. Articulated Legs & Boots ---
  if (!sliding) {
    const legShape = s === "origami" ? 2 : (s === "mecha" || s === "knight" ? 0 : 3);
    const lLeg = spot(legSwing * pScale, (-0.14 + leanLat * 0.85) * pScale);
    const rLeg = spot(-legSwing * pScale, (0.14 + leanLat * 0.85) * pScale);
    // Upper leg / thigh
    emitPart(lLeg.x, py + (0.31 + legLiftL) * pScale, lLeg.z, 0.13, 0.24, 0.14, legShape, sec, rgh + 0.08, 0.04, spin, met * 0.6, shn);
    emitPart(rLeg.x, py + (0.31 + legLiftR) * pScale, rLeg.z, 0.13, 0.24, 0.14, legShape, sec, rgh + 0.08, 0.04, spin, met * 0.6, shn);
    // Sculpted boots / greaves / thrusters
    const lBoot = spot((legSwing * 1.15 + 0.03) * pScale, (-0.14 + leanLat * 0.85) * pScale);
    const rBoot = spot((-legSwing * 1.15 + 0.03) * pScale, (0.14 + leanLat * 0.85) * pScale);
    const bootCol = s === "mecha" || s === "knight" ? pri : secHi;
    emitPart(lBoot.x, py + (0.12 + legLiftL * 0.9) * pScale, lBoot.z, 0.15, 0.16, 0.21, 0, bootCol, rgh, s === "mecha" ? 0.14 : 0.05, spin, met, shn);
    emitPart(rBoot.x, py + (0.12 + legLiftR * 0.9) * pScale, rBoot.z, 0.15, 0.16, 0.21, 0, bootCol, rgh, s === "mecha" ? 0.14 : 0.05, spin, met, shn);
    if (s === "mecha") {
      // Ankle thruster glow nodes
      const lJet = spot((legSwing * 1.15 - 0.10) * pScale, (-0.14 + leanLat * 0.85) * pScale);
      const rJet = spot((-legSwing * 1.15 - 0.10) * pScale, (0.14 + leanLat * 0.85) * pScale);
      emitPart(lJet.x, py + (0.12 + legLiftL) * pScale, lJet.z, 0.07, 0.07, 0.08, 1, glw, 0.12, 0.92, spin, 0.2, 0);
      emitPart(rJet.x, py + (0.12 + legLiftR) * pScale, rJet.z, 0.07, 0.07, 0.08, 1, glw, 0.12, 0.92, spin, 0.2, 0);
    }
  } else {
    // Aerodynamic slide pose legs tucked low
    const sLeg = spot(-0.22 * pScale, leanLat * 0.8 * pScale);
    emitPart(sLeg.x, py + 0.13 * pScale, sLeg.z, 0.36, 0.15, 0.42, 0, sec, rgh + 0.1, 0.04, spin, met * 0.5, shn);
  }

  // --- 2. Sculpted Torso, Belt/Sash, Pauldrons & Articulated Arms ---
  const tw = (sliding ? 0.48 : 0.42 * widen);
  const th = (sliding ? 0.26 : 0.38 * squash);
  const td = (sliding ? 0.56 : 0.32);

  if (s === "origami") {
    // Faceted folded origami torso (stacked inverted diamonds)
    emitPart(hipSpot.x, torsoY, hipSpot.z, tw * 1.12, th * 1.18, td * 1.12, 2, pri, rgh, 0.22, spin, met, shn);
    emitPart(hipSpot.x, torsoY - 0.10 * pScale, hipSpot.z, tw * 0.92, th * 0.55, td * 0.95, 2, sec, rgh, 0.16, spin, met, shn);
    const seal = spot(0.16 * pScale, leanLat * 0.9 * pScale);
    emitPart(seal.x, torsoY + 0.03 * pScale, seal.z, 0.12, 0.14, 0.07, 2, acc, 0.22, 0.48, spin, 0.1, shn);
  } else if (s === "mecha") {
    // V-tapered armored torso + reactor core + dorsal jet vents
    emitPart(hipSpot.x, torsoY + 0.04 * pScale, hipSpot.z, tw * 1.08, th * 0.72, td * 1.02, 0, pri, rgh, 0.18, spin, met, shn);
    emitPart(hipSpot.x, torsoY - 0.10 * pScale, hipSpot.z, tw * 0.74, th * 0.46, td * 0.84, 3, sec, rgh + 0.08, 0.08, spin, met, 0);
    const core = spot(0.15 * pScale, leanLat * 0.9 * pScale);
    emitPart(core.x, torsoY + 0.05 * pScale, core.z, 0.13, 0.13, 0.08, 2, glw, 0.10, 0.95, spin, 0.2, 0);
    const pack = spot(-0.18 * pScale, leanLat * 0.9 * pScale);
    emitPart(pack.x, torsoY + 0.04 * pScale, pack.z, 0.28, 0.24, 0.14, 0, sec, rgh, 0.10, spin, met, 0);
    emitPart(pack.x, torsoY - 0.06 * pScale, pack.z, 0.22, 0.08, 0.16, 0, glw, 0.12, 0.85, spin, 0.2, 0);
  } else if (s === "knight") {
    // Armored cuirass + twilight surcoat + golden chest crest
    emitPart(hipSpot.x, torsoY + 0.03 * pScale, hipSpot.z, tw * 1.04, th * 0.88, td * 1.04, 0, pri, rgh, 0.16, spin, met, shn);
    emitPart(hipSpot.x, torsoY - 0.12 * pScale, hipSpot.z, tw * 0.96, th * 0.44, td * 0.96, 3, sec, rgh + 0.1, 0.08, spin, 0.2, shn);
    const crest = spot(0.16 * pScale, leanLat * 0.9 * pScale);
    emitPart(crest.x, torsoY + 0.04 * pScale, crest.z, 0.15, 0.18, 0.07, 2, acc, 0.20, 0.42, spin, 0.78, 0.2);
  } else if (s === "kitsune") {
    // Layered haori tunic + dark obi sash + glowing spirit bead
    emitPart(hipSpot.x, torsoY + 0.02 * pScale, hipSpot.z, tw * 0.98, th * 0.96, td * 0.96, 3, pri, rgh, 0.24, spin, met, shn);
    emitPart(hipSpot.x, torsoY - 0.08 * pScale, hipSpot.z, tw * 1.04, 0.11, td * 1.04, 3, sec, rgh + 0.05, 0.08, spin, 0.1, shn);
    const bead = spot(0.16 * pScale, leanLat * 0.9 * pScale);
    emitPart(bead.x, torsoY - 0.06 * pScale, bead.z, 0.11, 0.11, 0.11, 1, glw, 0.14, 0.85, spin, 0.2, 0);
  } else {
    // Lumen Keeper: tapered lantern tunic + belt + glowing lantern core
    emitPart(hipSpot.x, torsoY, hipSpot.z, tw * 0.96, th * 0.96, td * 0.96, 3, pri, rgh, 0.26, spin, met, shn);
    emitPart(hipSpot.x, torsoY - 0.09 * pScale, hipSpot.z, tw * 1.02, 0.09, td * 1.02, 3, sec, rgh + 0.08, 0.06, spin, 0.2, shn);
    const lantern = spot(0.15 * pScale, leanLat * 0.9 * pScale);
    emitPart(lantern.x, torsoY + 0.03 * pScale, lantern.z, 0.12, 0.14, 0.10, 2, glw, 0.12, 0.88 + pulse * 0.1, spin, 0.1, 0);
  }

  // Shoulders / Pauldrons & Swinging Arms
  const shY = torsoY + (sliding ? 0.04 : 0.13 * squash) * pScale;
  const armY = torsoY + (sliding ? -0.02 : -0.02 + (air ? 0.10 : 0)) * pScale;
  const shShape = s === "origami" ? 2 : (s === "mecha" ? 0 : 1);
  const shCol = s === "knight" || s === "mecha" ? acc : priDark;
  for (const side of [-1, 1]) {
    const shSpot = spot(posture * 0.35, (side * 0.27 + leanLat * 0.85) * pScale);
    emitPart(shSpot.x, shY, shSpot.z, s === "knight" ? 0.18 : 0.15, 0.15, 0.16, shShape, shCol, rgh, 0.18, spin, met, shn);
    const aSwing = side < 0 ? armSwing : -armSwing;
    const armSpot = spot((aSwing + (sliding ? 0.10 : 0.02)) * pScale, (side * 0.29 + leanLat * 0.8) * pScale);
    emitPart(armSpot.x, armY, armSpot.z, 0.11, 0.24, 0.12, s === "origami" ? 2 : 3, pri, rgh, 0.18, spin, met * 0.6, shn);
    const handSpot = spot((aSwing * 1.25 + 0.06) * pScale, (side * 0.29 + leanLat * 0.8) * pScale);
    emitPart(handSpot.x, armY - 0.11 * pScale, handSpot.z, 0.10, 0.10, 0.10, 1, acc, rgh * 0.8, 0.26, spin, met * 0.4, 0);
  }

  // --- 3. Sculpted Head, Visor/Eyes, and Style Signature Features ---
  const hs = sliding ? 0.32 : 0.40;
  const headCol = s === "lumen" || s === "kitsune" ? acc : pri;
  const headShape = s === "origami" ? 2 : (s === "mecha" ? 0 : 1);
  emitPart(headSpot.x, headY, headSpot.z, hs, hs * 0.94, hs * 0.96, headShape, headCol, rgh * 0.75, 0.28, spin, met * 0.7, shn);

  // Expressive Eyes or Glowing Visor (facing forward +Z along road)
  if (s === "mecha") {
    const vis = spot((sliding ? 0.32 : posture * 0.92 + 0.17) * pScale, leanLat * 0.28 * pScale);
    emitPart(vis.x, headY + 0.01 * pScale, vis.z, 0.30, 0.08, 0.08, 0, glw, 0.08, 1.0, spin, 0.3, 0);
    // Twin V-fin antenna crests
    for (const side of [-1, 1]) {
      const fin = spot((sliding ? 0.20 : posture * 0.92 + 0.04) * pScale, (leanLat * 0.28 + side * 0.16) * pScale);
      emitPart(fin.x, headY + 0.24 * pScale, fin.z, 0.07, 0.24, 0.07, 4, acc, 0.20, 0.45, spin, 0.75, 0);
    }
  } else if (s === "knight") {
    // Visor slit + luminous eyes + plumed helmet crest
    const vis = spot((sliding ? 0.32 : posture * 0.92 + 0.16) * pScale, leanLat * 0.28 * pScale);
    emitPart(vis.x, headY + 0.01 * pScale, vis.z, 0.26, 0.07, 0.07, 0, sec, 0.20, 0.15, spin, 0.6, 0);
    emitPart(vis.x, headY + 0.01 * pScale, vis.z, 0.18, 0.045, 0.08, 0, glw, 0.10, 0.98, spin, 0.2, 0);
    if (!sliding) {
      const plumeBob = reduced ? 0 : Math.sin(time * 9) * 0.025;
      const plume = spot(-0.04 * pScale, leanLat * 0.25 * pScale);
      emitPart(plume.x, headY + (0.24 + plumeBob) * pScale, plume.z, 0.10, 0.20, 0.28, 2, sec, 0.30, 0.28, spin, 0.2, shn);
      emitPart(plume.x, headY + (0.31 + plumeBob) * pScale, plume.z, 0.06, 0.14, 0.20, 4, acc, 0.22, 0.48, spin, 0.6, 0);
    }
  } else if (s === "kitsune") {
    // Twin tall pointed fox ears + inner glow + animated fluffy tail!
    for (const side of [-1, 1]) {
      const ear = spot((sliding ? 0.18 : posture * 0.92 - 0.02) * pScale, (leanLat * 0.28 + side * 0.15) * pScale);
      emitPart(ear.x, headY + 0.25 * pScale, ear.z, 0.13, 0.26, 0.12, 4, acc, 0.32, 0.26, spin, 0, shn);
      const earTip = spot((sliding ? 0.19 : posture * 0.92 - 0.01) * pScale, (leanLat * 0.28 + side * 0.15) * pScale);
      emitPart(earTip.x, headY + 0.33 * pScale, earTip.z, 0.07, 0.10, 0.07, 4, pri, 0.25, 0.45, spin, 0, shn);
      const eye = spot((sliding ? 0.33 : posture * 0.92 + 0.16) * pScale, (leanLat * 0.28 + side * 0.09) * pScale);
      emitPart(eye.x, headY + 0.01 * pScale, eye.z, 0.06, 0.055, 0.06, 1, sec, 0.12, 0.10, spin, 0, 0);
    }
    // Fluffy spirit tail swaying behind
    const tailSway = reduced ? 0 : Math.sin(time * 7.5) * 0.12;
    for (let ti = 0; ti < 3; ti++) {
      const tSpot = spot((-0.24 - ti * 0.15) * pScale, (leanLat * 0.4 + tailSway * (ti + 1) * 0.45) * pScale);
      const ts = (0.16 + ti * 0.04) * (ti === 2 ? 0.85 : 1);
      emitPart(tSpot.x, torsoY + (-0.08 + ti * 0.08) * pScale, tSpot.z, ts, ts, ts * 1.15, 1, ti === 2 ? acc : pri, 0.35, ti === 2 ? 0.55 : 0.22, spin, 0, shn);
    }
  } else if (s === "origami") {
    // Folded kabuto paper crest + crisp geometric eyes
    if (!sliding) {
      const fold = spot(posture * 0.92 * pScale, leanLat * 0.28 * pScale);
      emitPart(fold.x, headY + 0.22 * pScale, fold.z, 0.32, 0.18, 0.14, 4, sec, 0.28, 0.25, spin, 0.1, shn);
      emitPart(fold.x, headY + 0.28 * pScale, fold.z, 0.12, 0.16, 0.12, 2, acc, 0.20, 0.58, spin, 0.15, shn);
    }
    for (const side of [-1, 1]) {
      const eye = spot((sliding ? 0.32 : posture * 0.92 + 0.15) * pScale, (leanLat * 0.28 + side * 0.08) * pScale);
      emitPart(eye.x, headY + 0.01 * pScale, eye.z, 0.055, 0.055, 0.055, 2, sec, 0.15, 0.25, spin, 0.1, 0);
    }
  } else {
    // Lumen Keeper: warm brow band, luminous eyes, and iconic animated crown flame
    const band = spot((sliding ? 0.20 : posture * 0.92) * pScale, leanLat * 0.28 * pScale);
    emitPart(band.x, headY + 0.10 * pScale, band.z, hs * 1.02, 0.09, hs * 1.02, 5, pri, 0.30, 0.24, spin, 0.15, shn);
    for (const side of [-1, 1]) {
      const eye = spot((sliding ? 0.33 : posture * 0.92 + 0.16) * pScale, (leanLat * 0.28 + side * 0.085) * pScale);
      emitPart(eye.x, headY + 0.01 * pScale, eye.z, 0.06, 0.06, 0.06, 1, glw, 0.10, 0.92, spin, 0.1, 0);
    }
    if (!sliding) {
      const flame = reduced ? 0 : Math.sin(time * 11) * 0.035;
      const tuft = spot(-0.02 * pScale, leanLat * 0.22 * pScale);
      emitPart(tuft.x, headY + (0.28 + flame + pulse * 0.05) * pScale, tuft.z, 0.14, 0.26, 0.14, 4, glw, 0.10, 1.0, spin, 0.1, 0);
    }
  }

  // --- 4. Composable EDSL Decorations (dynamic, physics-reactive) ---
  if (Array.isArray(look.decor) && look.decor.length > 0) {
    const neckY = torsoY + (sliding ? 0.08 : 0.19 * squash) * pScale;
    const speedK = clamp((speed - 6) / 10, 0, 1.2);
    for (const dec of look.decor) {
      const dScale = dec.scale || 1;
      const dInt = dec.intensity || 1;
      const dCol = dec.color || glw;
      const dSub = mix3(dCol, pri, 0.35);
      const dEmit = clamp(0.28 + 0.55 * dInt, 0.15, 1.0);

      if (dec.kind === "cape") {
        const segs = reduced ? 2 : 4;
        for (let i = 0; i < segs; i++) {
          const frac = i / Math.max(1, segs - 1);
          const wave = reduced ? 0 : Math.sin(time * (6.2 + speedK * 3.0) - i * 0.9) * (0.04 + 0.045 * frac) * dInt;
          const lift = reduced ? 0 : Math.cos(time * 5.0 - i * 0.7) * 0.025 * frac + speedK * 0.06 * frac;
          const at = spot((-0.18 - i * (0.14 + speedK * 0.03) * dScale) * pScale, (leanLat * 0.35 + wave) * pScale);
          const col = i === 0 ? acc : (i === segs - 1 ? dCol : dSub);
          emitPart(
            at.x,
            neckY + (-0.04 - i * 0.085 + lift) * dScale * pScale,
            at.z,
            (0.46 - i * 0.045) * dScale,
            Math.max(0.10, (sliding ? 0.16 : 0.24 - i * 0.025) * dScale),
            0.09 * dScale,
            0,
            col,
            0.34,
            i === segs - 1 ? dEmit * 0.7 : 0.18 * dInt,
            spin,
            0.12,
            0.65
          );
        }
      } else if (dec.kind === "scarf") {
        // Neck wrap torus + twin fluttering tails
        const collar = spot(posture * 0.35 * pScale, leanLat * 0.5 * pScale);
        emitPart(collar.x, neckY + 0.03 * pScale, collar.z, 0.38 * dScale, 0.14 * dScale, 0.38 * dScale, 5, dCol, 0.35, 0.28 * dInt, spin, 0.05, 0.55);
        const segs = reduced ? 2 : 4;
        for (let i = 0; i < segs; i++) {
          const flutter = reduced ? 0 : Math.sin(time * (9.5 + speedK * 3.5) - i * 1.1) * (0.06 + i * 0.03) * dInt;
          const tailAt = spot((-0.18 - i * 0.15 * dScale) * pScale, (leanLat * 0.3 + 0.10 + flutter) * pScale);
          emitPart(
            tailAt.x,
            neckY + (0.02 - i * 0.035 + (reduced ? 0 : Math.cos(time * 8 - i) * 0.03)) * dScale * pScale,
            tailAt.z,
            (0.14 - i * 0.015) * dScale,
            (0.085 - i * 0.008) * dScale,
            0.18 * dScale,
            0,
            i % 2 === 0 ? dCol : acc,
            0.30,
            0.32 * dInt,
            spin,
            0.05,
            0.5
          );
        }
      } else if (dec.kind === "halo") {
        const hover = reduced ? 0 : Math.sin(time * 3.8) * 0.04;
        const hSpin = reduced ? spin : spin + time * 1.4;
        const hAt = spot((sliding ? 0.14 : posture * 0.85 - 0.02) * pScale, leanLat * 0.25 * pScale);
        const hY = headY + (0.34 + hover) * dScale * pScale;
        emitPart(hAt.x, hY, hAt.z, 0.44 * dScale, 0.10 * dScale, 0.44 * dScale, 5, dCol, 0.10, dEmit, hSpin, 0.35, 0);
        // 3 tiny halo glint nodes
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2 + (reduced ? 0 : time * 2.2);
          const nAt = spot((sliding ? 0.14 : posture * 0.85 - 0.02 + Math.sin(a) * 0.22 * dScale) * pScale, (leanLat * 0.25 + Math.cos(a) * 0.22 * dScale) * pScale);
          emitPart(nAt.x, hY + 0.02 * pScale, nAt.z, 0.065 * dScale, 0.065 * dScale, 0.065 * dScale, 2, acc, 0.08, 1.0, hSpin, 0.2, 0);
        }
      } else if (dec.kind === "crown") {
        const cAt = spot((sliding ? 0.18 : posture * 0.9) * pScale, leanLat * 0.28 * pScale);
        const cY = headY + (sliding ? 0.18 : 0.23) * pScale;
        emitPart(cAt.x, cY, cAt.z, 0.34 * dScale, 0.09 * dScale, 0.34 * dScale, 5, dCol, 0.18, 0.45 * dInt, spin, 0.78, 0);
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2;
          const spAt = spot(((sliding ? 0.18 : posture * 0.9) + Math.sin(a) * 0.13 * dScale) * pScale, (leanLat * 0.28 + Math.cos(a) * 0.13 * dScale) * pScale);
          emitPart(spAt.x, cY + 0.09 * dScale * pScale, spAt.z, 0.06 * dScale, (k === 0 ? 0.15 : 0.11) * dScale, 0.06 * dScale, 4, k === 0 ? acc : dCol, 0.14, dEmit, spin, 0.7, 0);
        }
      } else if (dec.kind === "horns") {
        for (const side of [-1, 1]) {
          const base = spot((sliding ? 0.16 : posture * 0.88 - 0.02) * pScale, (leanLat * 0.28 + side * 0.17 * dScale) * pScale);
          emitPart(base.x, headY + 0.16 * dScale * pScale, base.z, 0.09 * dScale, 0.16 * dScale, 0.09 * dScale, 4, dCol, 0.22, 0.48 * dInt, spin, 0.35, 0.3);
          const tip = spot((sliding ? 0.12 : posture * 0.82 - 0.08) * pScale, (leanLat * 0.28 + side * 0.24 * dScale) * pScale);
          emitPart(tip.x, headY + 0.28 * dScale * pScale, tip.z, 0.065 * dScale, 0.18 * dScale, 0.065 * dScale, 4, acc, 0.15, dEmit, spin, 0.25, 0.2);
        }
      } else if (dec.kind === "wings") {
        const flap = reduced ? 0.15 : Math.sin(time * (air ? 13.0 : 6.8)) * (air ? 0.22 : 0.12) * dInt;
        for (const side of [-1, 1]) {
          for (let f = 0; f < 3; f++) {
            const span = (0.30 + f * 0.18) * dScale;
            const wAt = spot((-0.18 - f * 0.05) * pScale, (leanLat * 0.35 + side * span) * pScale);
            const wY = torsoY + (0.14 + f * 0.09 + flap * (f + 1) * 0.55) * dScale * pScale;
            emitPart(
              wAt.x,
              wY,
              wAt.z,
              (0.24 - f * 0.03) * dScale,
              (0.11 - f * 0.015) * dScale,
              (0.08 + f * 0.015) * dScale,
              2,
              f === 2 ? acc : dCol,
              0.12,
              clamp(dEmit - f * 0.08, 0.2, 1.0),
              spin + side * (0.28 + flap * 0.6),
              0.15,
              0.5
            );
          }
        }
      } else if (dec.kind === "orbit") {
        const orbN = 3;
        for (let k = 0; k < orbN; k++) {
          const a = (k / orbN) * Math.PI * 2 + (reduced ? 0 : time * (2.6 + 0.4 * dInt));
          const rad = 0.54 * dScale;
          const oAt = spot(Math.sin(a) * rad * 0.72 * pScale, (leanLat * 0.4 + Math.cos(a) * rad) * pScale);
          const oY = torsoY + (0.12 + Math.sin(a * 2 + k) * 0.18 * dScale) * pScale;
          emitPart(oAt.x, oY, oAt.z, 0.11 * dScale, 0.14 * dScale, 0.11 * dScale, 2, k === 0 ? acc : dCol, 0.08, dEmit, spin + a, 0.2, 0);
        }
      } else if (dec.kind === "trail") {
        const nodes = reduced ? 2 : 4;
        for (let k = 1; k <= nodes; k++) {
          const fade = 1 - k / (nodes + 1);
          const drift = reduced ? 0 : Math.sin(time * 8 - k * 1.3) * 0.07;
          const tAt = spot((-0.36 - k * (0.24 + speedK * 0.08) * dScale) * pScale, (leanLat * 0.25 + drift) * pScale);
          const sz = (0.14 * fade + 0.04) * dScale;
          emitPart(tAt.x, Math.max(floorY + 0.22, torsoY - 0.06 + fade * 0.18) * pScale, tAt.z, sz, sz * 1.2, sz, 2, k % 2 === 0 ? acc : dCol, 0.08, dEmit * fade, spin + k * 0.5, 0.15, 0);
        }
      }
    }
  }

  return count;
}

// ============================================================================
// Canvas2D Fallback Renderer (web/fallback.mjs)
// ============================================================================
export function drawHero2D(c, ctx) {
  const {
    cx,
    hy,
    pScale = 1,
    sliding = false,
    time = 0,
    reduced = false,
    look,
  } = ctx;
  if (!c || !look || pScale <= 0.05) return 0;

  let ops = 0;
  const sc = pScale;
  const s = look.style || "lumen";
  const pri = look.primary;
  const sec = look.secondary;
  const acc = look.accent;
  const glw = look.glow;
  const bob = reduced || sliding ? 0 : Math.sin(time * 10) * 2.2 * sc;
  const swing = reduced || sliding ? 0 : Math.sin(time * 10) * 5.5 * sc;

  c.save();
  c.translate(cx, hy + bob);

  // Back decorations (cape, scarf, wings, trail)
  for (const dec of look.decor || []) {
    const dc = dec.color || glw;
    const ds = (dec.scale || 1) * sc;
    if (dec.kind === "wings") {
      const flap = reduced ? 0 : Math.sin(time * 7) * 5 * ds;
      c.fillStyle = cssRgb(dc, 0.85);
      for (const side of [-1, 1]) {
        c.beginPath();
        c.moveTo(side * 8 * sc, -4 * sc);
        c.lineTo(side * 34 * ds, -18 * ds + flap);
        c.lineTo(side * 26 * ds, 6 * ds + flap * 0.5);
        c.closePath();
        c.fill();
        ops++;
      }
    } else if (dec.kind === "cape") {
      const sway = reduced ? 0 : Math.sin(time * 6) * 4 * ds;
      c.fillStyle = cssRgb(dc, 0.82);
      c.beginPath();
      c.moveTo(-12 * ds, -8 * sc);
      c.lineTo(12 * ds, -8 * sc);
      c.lineTo(18 * ds + sway, 16 * ds);
      c.lineTo(-18 * ds + sway, 16 * ds);
      c.closePath();
      c.fill();
      ops++;
    } else if (dec.kind === "scarf") {
      const fl = reduced ? 0 : Math.sin(time * 9) * 5 * ds;
      c.fillStyle = cssRgb(dc, 0.92);
      c.fillRect(-11 * ds, -11 * sc, 22 * ds, 5 * ds);
      c.beginPath();
      c.moveTo(6 * ds, -9 * sc);
      c.lineTo(24 * ds, -4 * ds + fl);
      c.lineTo(20 * ds, 4 * ds + fl);
      c.lineTo(4 * ds, -5 * sc);
      c.closePath();
      c.fill();
      ops++;
    } else if (dec.kind === "trail") {
      for (let k = 1; k <= 3; k++) {
        c.fillStyle = cssRgb(dc, 0.65 - k * 0.16);
        c.beginPath();
        c.arc((-10 - k * 9) * ds, (4 + k * 2) * sc, (5.5 - k) * ds, 0, Math.PI * 2);
        c.fill();
        ops++;
      }
    }
  }

  // Legs
  if (!sliding) {
    c.fillStyle = cssRgb(sec);
    c.fillRect(-9 * sc, 8 * sc + swing * 0.35, 6 * sc, 12 * sc);
    c.fillRect(3 * sc, 8 * sc - swing * 0.35, 6 * sc, 12 * sc);
    ops += 2;
  }

  // Torso (distinct silhouette per style)
  const ty = sliding ? 4 * sc : -6 * sc;
  const tw = (sliding ? 26 : 22) * sc;
  const th = (sliding ? 14 : 20) * sc;
  c.fillStyle = cssRgb(pri);
  if (s === "origami") {
    c.beginPath();
    c.moveTo(0, ty - th * 0.65);
    c.lineTo(tw * 0.65, ty);
    c.lineTo(0, ty + th * 0.65);
    c.lineTo(-tw * 0.65, ty);
    c.closePath();
    c.fill();
  } else {
    c.fillRect(-tw * 0.5, ty - th * 0.5, tw, th);
  }
  ops++;

  // Chest core / sash
  c.fillStyle = cssRgb(s === "mecha" || s === "lumen" ? glw : acc);
  c.beginPath();
  c.arc(0, ty, 4 * sc, 0, Math.PI * 2);
  c.fill();
  ops++;

  // Head
  const headY = sliding ? -8 * sc : -22 * sc;
  const headR = (sliding ? 9 : 11) * sc;
  c.fillStyle = cssRgb(s === "lumen" || s === "kitsune" ? acc : pri);
  if (s === "origami") {
    c.beginPath();
    c.moveTo(0, headY - headR * 1.15);
    c.lineTo(headR * 1.1, headY);
    c.lineTo(0, headY + headR * 1.1);
    c.lineTo(-headR * 1.1, headY);
    c.closePath();
    c.fill();
  } else if (s === "mecha") {
    c.fillRect(-headR, headY - headR * 0.9, headR * 2, headR * 1.8);
  } else {
    c.beginPath();
    c.arc(0, headY, headR, 0, Math.PI * 2);
    c.fill();
  }
  ops++;

  // Style signature head details
  if (s === "kitsune") {
    c.fillStyle = cssRgb(pri);
    for (const side of [-1, 1]) {
      c.beginPath();
      c.moveTo(side * 3 * sc, headY - headR * 0.7);
      c.lineTo(side * 11 * sc, headY - headR * 1.75);
      c.lineTo(side * 11 * sc, headY - headR * 0.4);
      c.closePath();
      c.fill();
      ops++;
    }
  } else if (s === "mecha") {
    c.fillStyle = cssRgb(glw);
    c.fillRect(-headR * 0.75, headY - 2.5 * sc, headR * 1.5, 4 * sc);
    ops++;
  } else if (s === "knight") {
    c.fillStyle = cssRgb(glw);
    c.fillRect(-headR * 0.55, headY - 2 * sc, headR * 1.1, 3 * sc);
    c.fillStyle = cssRgb(acc);
    c.beginPath();
    c.moveTo(0, headY - headR * 1.65);
    c.lineTo(5 * sc, headY - headR * 0.8);
    c.lineTo(-5 * sc, headY - headR * 0.8);
    c.closePath();
    c.fill();
    ops += 2;
  } else if (s === "origami") {
    c.fillStyle = cssRgb(sec);
    c.beginPath();
    c.moveTo(0, headY - headR * 1.8);
    c.lineTo(8 * sc, headY - headR * 0.9);
    c.lineTo(-8 * sc, headY - headR * 0.9);
    c.closePath();
    c.fill();
    ops++;
  } else if (s === "lumen") {
    c.fillStyle = cssRgb(glw);
    c.beginPath();
    c.moveTo(0, headY - headR * 1.75);
    c.lineTo(4.5 * sc, headY - headR * 0.85);
    c.lineTo(-4.5 * sc, headY - headR * 0.85);
    c.closePath();
    c.fill();
    ops++;
  }

  // Front/Top decorations (halo, crown, horns, orbit)
  for (const dec of look.decor || []) {
    const dc = dec.color || glw;
    const ds = (dec.scale || 1) * sc;
    if (dec.kind === "halo") {
      const hover = reduced ? 0 : Math.sin(time * 3.8) * 2.5 * ds;
      c.strokeStyle = cssRgb(dc);
      c.lineWidth = Math.max(1.5, 2.5 * ds);
      c.beginPath();
      c.ellipse(0, headY - headR * 1.55 + hover, 12 * ds, 3.6 * ds, 0, 0, Math.PI * 2);
      c.stroke();
      ops++;
    } else if (dec.kind === "crown") {
      c.fillStyle = cssRgb(dc);
      c.beginPath();
      c.moveTo(-9 * ds, headY - headR * 0.85);
      c.lineTo(-7 * ds, headY - headR * 1.55);
      c.lineTo(-2 * ds, headY - headR * 1.1);
      c.lineTo(0, headY - headR * 1.75);
      c.lineTo(2 * ds, headY - headR * 1.1);
      c.lineTo(7 * ds, headY - headR * 1.55);
      c.lineTo(9 * ds, headY - headR * 0.85);
      c.closePath();
      c.fill();
      ops++;
    } else if (dec.kind === "horns") {
      c.fillStyle = cssRgb(dc);
      for (const side of [-1, 1]) {
        c.beginPath();
        c.moveTo(side * 6 * ds, headY - headR * 0.65);
        c.lineTo(side * 15 * ds, headY - headR * 1.65);
        c.lineTo(side * 11 * ds, headY - headR * 0.45);
        c.closePath();
        c.fill();
        ops++;
      }
    } else if (dec.kind === "orbit") {
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2 + (reduced ? 0 : time * 2.8);
        c.fillStyle = cssRgb(k === 0 ? acc : dc);
        c.beginPath();
        c.arc(Math.cos(a) * 24 * ds, ty + Math.sin(a) * 10 * ds, 3.5 * ds, 0, Math.PI * 2);
        c.fill();
        ops++;
      }
    }
  }

  c.restore();
  return ops;
}

