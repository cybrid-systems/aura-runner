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
// 人体工学层次化 FK 骨骼 + 物理步态 / 软体饰品动力学
// 局部坐标：+z 前进方向，+x 角色右侧，y 向上（0 = 路面）。
// 实例只能绕 y 轴旋转，因此用「沿骨节的短段 + 球形关节」保证任意姿态首尾相连。
// ============================================================================
const D2R = Math.PI / 180;
const HIP_HALF = 0.1;
const SHOULDER_HALF = 0.215;
const THIGH = 0.25;
const SHIN = 0.25;
const ANKLE_H = 0.065;
const SOLE = 0.045;
const HEEL_BACK = 0.065;
const TOE_FWD = 0.135;
const UPPER_ARM = 0.19;
const FOREARM = 0.18;
const SPINE = 0.13;
const CHEST = 0.13;
const NECK = 0.06;
const HEAD_UP = 0.17;
const KNEE_MAX = 150 * D2R;
const ELBOW_MAX = 150 * D2R;
const ROAD_TOP = 0.08; // render.mjs 路面顶面高度
export const HERO_RIG_LIMITS = { kneeMax: KNEE_MAX, elbowMax: ELBOW_MAX, sole: SOLE, roadTop: ROAD_TOP };

function clampN(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function lerpN(a, b, t) { return a + (b - a) * t; }
function smoothN(t) { const u = clampN(t, 0, 1); return u * u * (3 - 2 * u); }
function wrap01(u) { return u - Math.floor(u); }
function fin(v, d) { return Number.isFinite(v) ? v : d; }
const V = (x, y, z) => ({ x, y, z });
function vadd(a, b) { return V(a.x + b.x, a.y + b.y, a.z + b.z); }
function vsub(a, b) { return V(a.x - b.x, a.y - b.y, a.z - b.z); }
function vmul(a, k) { return V(a.x * k, a.y * k, a.z * k); }
function vlen(a) { return Math.hypot(a.x, a.y, a.z); }
function vdist(a, b) { return vlen(vsub(a, b)); }
function vnorm(a) { const l = vlen(a) || 1; return V(a.x / l, a.y / l, a.z / l); }

// 绕 x 轴：正角把「向下」的肢体末端摆向前方（+z）。
function pitchDown(v, a) { const c = Math.cos(a), s = Math.sin(a); return V(v.x, v.y * c + v.z * s, -v.y * s + v.z * c); }
// 绕 x 轴：正角把「向上」的躯干顶端倾向前方。
function pitchUp(v, a) { const c = Math.cos(a), s = Math.sin(a); return V(v.x, v.y * c - v.z * s, v.y * s + v.z * c); }
// 绕 z 轴：正角把顶端倒向 +x。
function rollV(v, r) { const c = Math.cos(r), s = Math.sin(r); return V(v.x * c + v.y * s, -v.x * s + v.y * c, v.z); }
// 绕 y 轴。
function yawV(v, a) { const c = Math.cos(a), s = Math.sin(a); return V(v.x * c + v.z * s, v.y, -v.x * s + v.z * c); }

// ---- 轻量级跨帧物理状态（每帧只推进一次，3D/2D 共用） ----
// 检测 FK 步态左右脚进入支撑相（脚跟触地瞬间）
export function detectFootStrike(prevPhase, curPhase) {
  if (!Number.isFinite(prevPhase) || !Number.isFinite(curPhase) || curPhase <= prevPhase) return null;
  const inv2Pi = 1 / (Math.PI * 2);
  const p0 = prevPhase * inv2Pi;
  const p1 = curPhase * inv2Pi;
  if (Math.floor(p1) > Math.floor(p0)) {
    return { foot: "L", side: -1, lat: -HIP_HALF };
  }
  if (Math.floor(p1 + 0.5) > Math.floor(p0 + 0.5)) {
    return { foot: "R", side: 1, lat: HIP_HALF };
  }
  return null;
}

const phys = {
  t: null, land: 0, landV: 0, wasAir: false, airT: 0, lastAirVy: 0,
  wasSliding: false, slideRebound: 0, prevPhase: null,
  haloA: 0, haloW: 0, orbitA: 0, orbitW: 0,
  chains: new Map(), wingPhase: 0, lastPose: null,
};

function resetPhys() {
  phys.land = 0; phys.landV = 0; phys.wasAir = false; phys.airT = 0; phys.lastAirVy = 0;
  phys.wasSliding = false; phys.slideRebound = 0; phys.prevPhase = null;
  phys.chains.clear();
}

function stepPhys(inp) {
  const t = fin(inp.time, 0);
  let dt = phys.t == null ? 1 / 60 : t - phys.t;
  if (dt < 0 || dt > 0.25) { resetPhys(); dt = 1 / 60; }
  dt = clampN(dt, 0, 0.05);
  phys.t = t;
  const air = !!inp.air;
  const sliding = !!inp.sliding;
  const vy = fin(inp.vy, 0);
  if (air) { phys.airT += dt; phys.lastAirVy = vy; }
  const extImpact = fin(inp.landImpact, 0);
  if (extImpact > 0 && !air && !sliding) {
    phys.land = Math.max(phys.land, clampN(extImpact, 0.25, 1));
    phys.landV = 0;
  } else if (phys.wasAir && !air && !sliding) {
    // 落地冲击：下坠越快，屈膝屈髋缓冲越深。
    const impact = clampN(Math.abs(Math.min(0, phys.lastAirVy)) / 9, 0.35, 1);
    phys.land = Math.max(phys.land, impact);
    phys.landV = 0;
  }
  if ((phys.wasSliding && !sliding && !air) || (inp.slideEnd && !air)) {
    phys.slideRebound = 1;
  }
  phys.slideRebound *= Math.exp(-12 * dt);
  if (phys.slideRebound < 0.005) phys.slideRebound = 0;
  if (!air) phys.airT = 0;
  phys.wasAir = air;
  phys.wasSliding = sliding;
  // 弹簧-阻尼弹性恢复（半隐式，跨刷新率稳定）。
  const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    const acc = -90 * phys.land - 13 * phys.landV;
    phys.landV += acc * h;
    phys.land += phys.landV * h;
  }
  if (phys.land < 0) { phys.land = 0; phys.landV = Math.max(0, phys.landV); }
  if (inp.reduced) { phys.land *= 0.5; }
  return dt;
}

// ---- 步态曲线 ----
const STANCE = 0.4;
function legCurve(u, amp) {
  // 返回 { hip, knee, foot, stance, lift }；hip/foot 为向前为正的俯仰角。
  if (u < STANCE) {
    const s = u / STANCE;
    const hip = lerpN(0.5, -0.5, s) * amp;
    let knee;
    if (s < 0.18) knee = lerpN(0.12, 0.42, s / 0.18);
    else if (s < 0.55) knee = lerpN(0.42, 0.18, (s - 0.18) / 0.37);
    else knee = lerpN(0.18, 0.12, (s - 0.55) / 0.45);
    let foot;
    if (s < 0.15) foot = lerpN(0.22, 0, s / 0.15); // 脚跟先着地（背屈）
    else if (s < 0.7) foot = 0;
    else foot = lerpN(0, -0.62, (s - 0.7) / 0.3); // 蹬离跖屈
    return { hip, knee, foot, stance: true, s };
  }
  const w = (u - STANCE) / (1 - STANCE);
  const hip = lerpN(-0.5, 0.5, smoothN(w)) * amp;
  const knee = 0.12 + 1.55 * Math.sin(Math.PI * Math.pow(w, 0.8));
  const foot = lerpN(-0.62, 0.22, smoothN(Math.min(1, w * 1.3))); // 摆动期背屈防绊
  return { hip, knee, foot, stance: false, w };
}


function shift0(hL, hR, cL, cR) {
  const ls = [solveLeg(hL, cL, -1), solveLeg(hR, cR, 1)];
  const st = ls.filter((l) => l.stance);
  const ref = st.length ? st : ls;
  return -Math.min(...ref.map((l) => l.soleY));
}

function solveLeg(hipJoint, c, side, liftY) {
  const thighDir = pitchDown(V(0, -1, 0), c.hip);
  const knee = vadd(hipJoint, vmul(thighDir, THIGH));
  const kneeFlex = clampN(c.knee, 0, KNEE_MAX);
  const shinDir = pitchDown(V(0, -1, 0), c.hip - kneeFlex);
  const ankle = vadd(knee, vmul(shinDir, SHIN));
  // 脚：足底方向 = 小腿方向 + 90° - 踝角；foot>0 背屈（脚尖抬起）。
  const shinAngle = c.hip - kneeFlex;
  const footAngle = shinAngle - clampN(c.foot, -0.9, 0.6);
  const fwd = V(0, Math.sin(footAngle) * -1, Math.cos(footAngle));
  // footAngle 0 => 脚尖朝 +z，脚底水平。正 footAngle（跖屈方向）让脚尖向下。
  const toeDir = V(0, -Math.sin(footAngle), Math.cos(footAngle));
  const down = V(0, -Math.cos(footAngle), -Math.sin(footAngle));
  const heel = vadd(vadd(ankle, vmul(toeDir, -HEEL_BACK)), vmul(down, SOLE));
  const toe = vadd(vadd(ankle, vmul(toeDir, TOE_FWD)), vmul(down, SOLE));
  void fwd;
  return { side, hipJoint, knee, ankle, heel, toe, toeDir, down, kneeFlex, stance: c.stance, soleY: Math.min(heel.y, toe.y), liftY };
}

function solveArm(shoulder, c, side) {
  const upperDir = pitchDown(V(0, -1, 0), c.shoulder);
  // 手臂略向外张
  upperDir.x = side * 0.12;
  const ud = vnorm(upperDir);
  const elbow = vadd(shoulder, vmul(ud, UPPER_ARM));
  const elbowFlex = clampN(c.elbow, 0, ELBOW_MAX);
  const foreDir = pitchDown(ud, elbowFlex);
  const hand = vadd(elbow, vmul(foreDir, FOREARM));
  return { side, shoulder, elbow, hand, elbowFlex, foreDir };
}

export function buildHeroPose(input = {}) {
  const inp = input || {};
  const speed = clampN(fin(inp.speed, 8), 0, 30);
  const time = fin(inp.time, 0);
  const reduced = !!inp.reduced;
  const sliding = !!inp.sliding;
  const air = !!inp.air && !sliding;
  const vy = fin(inp.vy, 0);
  const leanLat = clampN(fin(inp.leanLat, 0), -0.4, 0.4);
  const grade = clampN(fin(inp.posture, 0), -0.2, 0.2);
  const landImpact = fin(inp.landImpact, 0);
  const slideEnd = !!inp.slideEnd;
  const nearFlash = reduced ? 0 : clampN(fin(inp.nearFlash, 0), 0, 1);
  const nearSide = clampN(fin(inp.nearSide, 0), -1, 1);
  const hurtFlash = reduced ? 0 : clampN(fin(inp.hurtFlash, 0), 0, 1);
  const fever = clampN(fin(inp.fever, 0), 0, 1);
  const jumpCount = Math.max(1, Math.round(fin(inp.jumpCount, 1)));
  const dt = inp.noStep ? 0 : stepPhys({ time, air, vy, sliding, reduced, landImpact, slideEnd });

  const speedK = clampN((speed - 4) / 12, 0, 1.2);
  const freq = 9.2 + speed * 0.35 + fever * 0.55;
  const phase = reduced ? 0.9 : time * freq;
  const amp = 0.72 + 0.28 * speedK + fever * 0.08;

  let footStrike = null;
  if (!inp.noStep) {
    if (!air && !sliding && !reduced && speed > 0.5 && phys.prevPhase != null) {
      footStrike = detectFootStrike(phys.prevPhase, phase);
    }
    phys.prevPhase = phase;
  }

  const land = phys.land;
  const slideRebound = phys.slideRebound;
  const pose = {
    dt, phase, speed, air, sliding, reduced, land, slideRebound, footStrike,
    leanFwd: 0, bank: 0, headRoll: 0, pelvisYaw: 0, chestYaw: 0,
    pelvisRoll: 0, bob: 0, compression: land,
    legs: [], arms: [], mode: sliding ? "slide" : air ? "air" : "run",
    airborne: 0, nearFlash, hurtFlash, fever, tuck: 0,
  };

  // 躯干前倾：随速度增大，上坡更前倾、下坡略后仰，Fever 略加深冲刺倾角。
  let leanFwd = sliding ? -0.42 : 0.1 + 0.2 * speedK + grade * 1.1 + fever * 0.08;
  // 换道压弯 + 擦边闪避瞬时侧倾。
  const bank = reduced ? 0 : clampN(-leanLat * 1.6 + nearSide * 0.14 * nearFlash, -0.46, 0.46);
  pose.bank = bank;

  const uL = wrap01(phase / (Math.PI * 2));
  const uR = wrap01(uL + 0.5);
  let cL = legCurve(uL, amp);
  let cR = legCurve(uR, amp);
  let aL; let aR;

  if (air) {
    const rising = vy > 0.5;
    if (rising && jumpCount >= 2 && !reduced) {
      // 二段跳紧凑收腿（tuck）姿态
      cL = { hip: 1.18, knee: Math.min(KNEE_MAX, 2.02), foot: -0.35, stance: false };
      cR = { hip: 0.92, knee: Math.min(KNEE_MAX, 1.82), foot: -0.35, stance: false };
      aL = { shoulder: -0.55, elbow: 1.55 };
      aR = { shoulder: 0.55, elbow: 1.55 };
      leanFwd = 0.34;
      pose.tuck = 1;
    } else if (rising) {
      cL = { hip: 0.95, knee: 1.75, foot: -0.2, stance: false };
      cR = { hip: -0.35, knee: 0.55, foot: -0.55, stance: false };
      aL = { shoulder: -0.9, elbow: 1.2 };
      aR = { shoulder: 0.9, elbow: 1.2 };
      leanFwd = 0.22;
    } else {
      // 下落期预伸腿准备着陆
      const prep = clampN(-vy / 8, 0, 1);
      cL = { hip: lerpN(0.35, 0.55, prep), knee: lerpN(0.9, 0.35, prep), foot: 0.15, stance: false };
      cR = { hip: lerpN(-0.1, 0.1, prep), knee: lerpN(0.7, 0.3, prep), foot: 0.1, stance: false };
      aL = { shoulder: -0.35, elbow: 1.45 };
      aR = { shoulder: 0.45, elbow: 1.45 };
      leanFwd = 0.12;
    }
  } else if (sliding) {
    cL = { hip: 1.35, knee: 0.42, foot: -0.1, stance: true };
    cR = { hip: 0.55, knee: 2.25 - 0.0, foot: -0.4, stance: true };
    cR.knee = Math.min(cR.knee, KNEE_MAX);
    aL = { shoulder: -1.05, elbow: 0.55 };
    aR = { shoulder: -1.15, elbow: 0.5 };
  } else {
    // 摆臂与对侧腿同相：左臂配右腿
    const armOf = (uLegOpp) => {
      const sw = Math.cos(uLegOpp * Math.PI * 2); // +1 前摆
      return {
        shoulder: (-0.18 + 0.62 * sw) * (0.75 + 0.25 * speedK) + leanFwd * 0.6,
        elbow: (1.48 - 0.22 * sw) * D2R * 57.2958 / 57.2958 * 1, // placeholder replaced below
      };
    };
    aL = armOf(uR);
    aR = armOf(uL);
    const eL = Math.cos(uR * Math.PI * 2);
    const eR = Math.cos(uL * Math.PI * 2);
    aL.elbow = clampN((88 - 14 * eL + 6 * speedK) * D2R, 70 * D2R, 105 * D2R);
    aR.elbow = clampN((88 - 14 * eR + 6 * speedK) * D2R, 70 * D2R, 105 * D2R);
    if (reduced) {
      cL = { hip: 0.12, knee: 0.1, foot: 0, stance: true };
      cR = { hip: -0.12, knee: 0.12, foot: 0, stance: true };
      aL = { shoulder: 0.05, elbow: 85 * D2R };
      aR = { shoulder: -0.05, elbow: 85 * D2R };
    }
    // 落地缓冲：屈膝屈髋
    if (land > 0.001) {
      cL = { ...cL, knee: cL.knee + 0.75 * land, hip: cL.hip + 0.25 * land };
      cR = { ...cR, knee: cR.knee + 0.75 * land, hip: cR.hip + 0.25 * land };
      leanFwd += 0.18 * land;
    }
    if (slideRebound > 0.01 && !reduced) {
      leanFwd += 0.26 * slideRebound;
    }
  }
  // 受击微踉跄：短暂后仰与双臂平衡展开（保持在关节 ROM 与接地约束内）
  if (hurtFlash > 0.01 && !sliding) {
    leanFwd -= 0.16 * hurtFlash;
    aL = { shoulder: aL.shoulder - 0.22 * hurtFlash, elbow: clampN(aL.elbow - 0.18 * hurtFlash, 0.35, ELBOW_MAX) };
    aR = { shoulder: aR.shoulder + 0.22 * hurtFlash, elbow: clampN(aR.elbow - 0.18 * hurtFlash, 0.35, ELBOW_MAX) };
  }
  // 变道压弯交叉步平衡：外侧臂略微加宽摆动幅度
  if (!air && !sliding && !reduced && Math.abs(leanLat) > 0.04) {
    const asym = clampN(-leanLat * 0.45, -0.18, 0.18);
    aL = { ...aL, shoulder: aL.shoulder + asym };
    aR = { ...aR, shoulder: aR.shoulder - asym };
  }
  if (sliding) { cL.knee = Math.min(cL.knee, KNEE_MAX); cR.knee = Math.min(cR.knee, KNEE_MAX); }
  pose.leanFwd = clampN(leanFwd, -0.6, 0.6);

  // 落地缓冲：手臂随屈膝下沉再回摆，像真实落地时的平衡反应。
  if (land > 0.001 && !air && !sliding) {
    aL = { ...aL, shoulder: aL.shoulder - 0.42 * land, elbow: clampN(aL.elbow + 0.2 * land, 0, ELBOW_MAX) };
    aR = { ...aR, shoulder: aR.shoulder - 0.42 * land, elbow: clampN(aR.elbow + 0.2 * land, 0, ELBOW_MAX) };
  }
  // 滑铲结束回弹：起身时双臂向前上方带一下，重心跟上。
  if (slideRebound > 0.01 && !air && !sliding && !reduced) {
    aL = { ...aL, shoulder: aL.shoulder + 0.38 * slideRebound };
    aR = { ...aR, shoulder: aR.shoulder + 0.38 * slideRebound };
  }

  // 骨盆横滚 / 胸廓-骨盆反相扭转
  const sw = reduced ? 0 : Math.sin(phase);
  if (!air && !sliding && !reduced) {
    // 左腿摆动（uL>STANCE 且 sin<0? ）用左右支撑判定
    const leftSwing = uL >= STANCE ? 1 : 0;
    const rightSwing = uR >= STANCE ? 1 : 0;
    pose.pelvisRoll = (rightSwing - leftSwing) * 0.07 * smoothN(Math.abs(sw) * 1.5 + 0.2);
    pose.pelvisYaw = 0.16 * Math.cos(phase);
    pose.chestYaw = -0.22 * Math.cos(phase);
  }

  // ---- 骨盆为根 ----
  // 重心转移：支撑腿一侧骨盆略升高并向该侧移动，摆动腿一侧下沉（Trendelenburg 反相）。
  let shiftX = 0;
  let shiftY = 0;
  if (!air && !sliding && !reduced) {
    const stanceL = cL.stance ? 1 : 0;
    const stanceR = cR.stance ? 1 : 0;
    const side = stanceR - stanceL; // +1 右腿支撑
    const load = 0.7 + 0.3 * speedK;
    shiftX = side * 0.045 * load;
    shiftY = 0;
    pose.stanceSide = side;
  }
  // 变道：重心先向目标侧移动，身体再跟上（预备动作）。
  if (!sliding && !reduced) shiftX += clampN(leanLat * 0.05, -0.02, 0.02);
  const pelvis = V(shiftX, shiftY, 0);
  pose.weightShift = shiftX;
  const hipL = V(-HIP_HALF + shiftX, -0.03 + shiftY, 0);
  const hipR = V(HIP_HALF + shiftX, -0.03 + shiftY, 0);
  const orient = (p) => {
    let q = yawV(p, pose.pelvisYaw);
    q = rollV(q, pose.pelvisRoll + bank * 0.35);
    return q;
  };
  const hL = orient(hipL);
  const hR = orient(hipR);

  // 脊柱链
  const torsoTilt = (v) => {
    let q = pitchUp(v, pose.leanFwd);
    q = rollV(q, bank);
    q = yawV(q, pose.chestYaw * 0.5);
    return q;
  };
  const waist = vadd(pelvis, torsoTilt(V(0, SPINE, 0)));
  const chestTilt = (v) => {
    let q = pitchUp(v, pose.leanFwd * 1.05);
    q = rollV(q, bank * 1.05);
    q = yawV(q, pose.chestYaw);
    return q;
  };
  const chest = vadd(waist, chestTilt(V(0, CHEST, 0)));
  const neck = vadd(chest, chestTilt(V(0, NECK + 0.04, 0)));
  // 头部前庭稳定：头部滚转只跟随躯干的一小部分，并略微反向补偿俯仰
  const headRoll = bank * 0.28;
  const headTilt = (v) => {
    let q = pitchUp(v, pose.leanFwd * 0.35);
    q = rollV(q, headRoll);
    return q;
  };
  const head = vadd(neck, headTilt(V(0, HEAD_UP, 0.01)));
  pose.headRoll = headRoll;
  const shL = vadd(chest, chestTilt(V(-SHOULDER_HALF, -0.02, 0)));
  const shR = vadd(chest, chestTilt(V(SHOULDER_HALF, -0.02, 0)));

  // 摆动腿离地间隙：末端下探时继续屈膝，脚跟不刮地。
  if (!air && !sliding) {
    const clearSwing = (hipJ, c) => {
      if (c.stance) return c;
      let cc = c;
      for (let it = 0; it < 24; it++) {
        const l = solveLeg(hipJ, cc, 0);
        if (l.soleY + shift0(hL, hR, cL, cR) >= 0.015) break;
        cc = { ...cc, knee: Math.min(KNEE_MAX, cc.knee + 0.06) };
      }
      return cc;
    };
    cL = clearSwing(hL, cL);
    cR = clearSwing(hR, cR);
  }
  const legs = [solveLeg(hL, cL, -1), solveLeg(hR, cR, 1)];
  const arms = [solveArm(shL, aL, -1), solveArm(shR, aR, 1)];

  // ---- 接地：支撑脚精准贴合路面 ----
  let shift = 0;
  if (!air) {
    if (sliding) {
      shift = -Math.min(...legs.map((l) => l.soleY), ...arms.map((a) => a.hand.y - 0.04));
      // 滑铲以后腿/前腿最低点为准，手不强制触地
      shift = -Math.min(...legs.map((l) => l.soleY));
    } else {
      const stance = legs.filter((l) => l.stance);
      const ref = stance.length ? stance : legs;
      shift = -Math.min(...ref.map((l) => l.soleY));
    }
  } else {
    // 滞空：保持自然腿长，脚随身体离地
    shift = 0.0;
    const low = Math.min(...legs.map((l) => l.soleY));
    if (low < 0.02) shift = 0.02 - low;
  }
  const lift = (p) => V(p.x, p.y + shift, p.z);
  const moved = {
    pelvis: lift(pelvis), waist: lift(waist), chest: lift(chest), neck: lift(neck), head: lift(head),
    hips: [lift(hL), lift(hR)], shoulders: [lift(shL), lift(shR)],
  };
  for (const l of legs) {
    for (const k of ["hipJoint", "knee", "ankle", "heel", "toe"]) l[k] = lift(l[k]);
    l.soleY += shift;
  }
  for (const a of arms) for (const k of ["shoulder", "elbow", "hand"]) a[k] = lift(a[k]);
  Object.assign(pose, moved);
  pose.legs = legs;
  pose.arms = arms;
  pose.groundShift = shift;
  pose.lowestSole = Math.min(...legs.map((l) => l.soleY));
  pose.vy = vy;
  pose.time = time;
  pose.bankVel = bank;
  phys.lastPose = pose;
  return pose;
}

// ---- 软体链条（Verlet）----
function chainFor(key, n) {
  let c = phys.chains.get(key);
  if (!c || c.p.length !== n) {
    c = { p: [], prev: [], init: false };
    for (let i = 0; i < n; i++) { c.p.push(V(0, 0, 0)); c.prev.push(V(0, 0, 0)); }
    phys.chains.set(key, c);
  }
  return c;
}

// root/target 在局部坐标；返回各节点位置。gravity、风、惯性、离心侧甩共同驱动。
function stepChain(key, n, root, restDir, segLen, forces, dt, reduced) {
  const c = chainFor(key, n);
  if (!c.init) {
    for (let i = 0; i < n; i++) {
      const p = vadd(root, vmul(restDir, segLen * i));
      c.p[i] = p; c.prev[i] = p;
    }
    c.init = true;
  }
  c.p[0] = root; c.prev[0] = root;
  const h = reduced ? Math.min(dt, 1 / 60) : dt;
  const damp = reduced ? 0.55 : 0.82;
  const sub = Math.max(1, Math.ceil(h / (1 / 90)));
  const hs = h / sub;
  for (let s = 0; s < sub; s++) {
    for (let i = 1; i < n; i++) {
      const p = c.p[i];
      const vel = vmul(vsub(p, c.prev[i]), damp);
      const next = vadd(vadd(p, vel), vmul(forces, hs * hs * 60));
      c.prev[i] = p;
      c.p[i] = next;
    }
    for (let it = 0; it < 4; it++) {
      c.p[0] = root;
      for (let i = 1; i < n; i++) {
        const d = vsub(c.p[i], c.p[i - 1]);
        const l = vlen(d) || 1e-6;
        const corr = (l - segLen) / l;
        if (i === 1) c.p[i] = vsub(c.p[i], vmul(d, corr));
        else {
          c.p[i - 1] = vadd(c.p[i - 1], vmul(d, corr * 0.5));
          c.p[i] = vsub(c.p[i], vmul(d, corr * 0.5));
        }
      }
      // 弯曲刚度：朝向 restDir 轻微回正
      for (let i = 1; i < n; i++) {
        const target = vadd(c.p[i - 1], vmul(restDir, segLen));
        c.p[i] = vadd(c.p[i], vmul(vsub(target, c.p[i]), 0.08));
      }
    }
  }
  return c.p.map((p) => V(p.x, p.y, p.z));
}

function clothForces(pose, scale) {
  const speed = pose.speed;
  const vy = pose.vy;
  // 前进风把布料吹向后方（-z）；下坠（vy<0）气流向上（+y）翻卷。
  const windBack = -(2.2 + speed * 0.55) * scale;
  const vert = clampN(-vy * 1.6, -14, 22) * scale - 9.8 * 0.55 * scale;
  const side = pose.bank * speed * 0.35 * scale; // 转弯离心侧甩（向外侧）
  return V(side, vert, windBack);
}

function spinFollow(key, targetW, dt, reduced) {
  const wKey = key + "W";
  const aKey = key + "A";
  const w = phys[wKey];
  phys[wKey] = w + (targetW - w) * (1 - Math.exp(-(reduced ? 2 : 4) * dt));
  phys[aKey] += phys[wKey] * dt;
  return phys[aKey];
}


// ============================================================================
// WebGL2 3D：FK 骨骼驱动的 5 款造型 + 软体装饰
// Shapes: 0=beveled box, 1=sphere, 2=octahedron, 3=cylinder, 4=cone, 5=torus
// ============================================================================
export function drawHero3D(push, ctx) {
  const {
    spot,
    py,
    pScale = 1,
    spin = 0,
    pulse = 0,
    look,
  } = ctx;
  const portalFall = ctx.portalPhase === "falling" || ctx.portalPhase === "warp";
  const pose = buildHeroPose({
    speed: ctx.speed,
    time: ctx.time,
    reduced: ctx.reduced,
    sliding: ctx.sliding,
    air: ctx.air || portalFall,
    vy: portalFall ? -7 : ctx.vy,
    leanLat: ctx.leanLat,
    posture: ctx.posture,
    landImpact: ctx.landImpact,
    slideEnd: ctx.slideEnd,
    nearFlash: ctx.nearFlash,
    nearSide: ctx.nearSide,
    hurtFlash: ctx.hurtFlash,
    fever: ctx.fever,
    jumpCount: ctx.jumpCount,
  });
  const dt = Math.max(pose.dt, 0);
  const reduced = !!ctx.reduced;

  let count = 0;
  const baseY = py - ROAD_TOP;
  const W = (p) => {
    const at = spot(p.z * pScale, p.x * pScale);
    return { x: at.x, y: baseY + p.y * pScale, z: at.z };
  };
  const put = (p, sx, sy, sz, shape, rgb, rough, emit, yawOff = 0, metal = 0, sheen = 0) => {
    const w = W(p);
    push(w.x, w.y, w.z, sx * pScale, sy * pScale, sz * pScale, shape, rgb, rough, emit, spin + yawOff, metal, sheen, 0);
    count += 1;
  };
  const bone = (a, b, thick, shape, rgb, rough, emit, metal = 0, sheen = 0, segs = 3) => {
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const p = V(lerpN(a.x, b.x, t), lerpN(a.y, b.y, t), lerpN(a.z, b.z, t));
      const k = shape === 2 ? 1.25 : 1.08;
      put(p, thick * k, thick * k, thick * k, shape, rgb, rough, emit, 0, metal, sheen);
    }
  };

  const s = look.style || "lumen";
  const pri = look.primary;
  const sec = look.secondary;
  const acc = look.accent;
  const glw = look.glow;
  const met = look.metal;
  const shn = look.sheen;
  const rgh = look.rough;
  const priDark = shade(pri, 0.74);
  const limbShape = s === "origami" ? 2 : 3;
  const energyGlow = clampN(pose.fever * 0.22 + pose.nearFlash * 0.32, 0, 0.45);
  const armor = s === "mecha" || s === "knight";

  // ---- 腿：髋 → 大腿 → 膝 → 小腿 → 踝 → 脚（脚跟/前掌）----
  for (const leg of pose.legs) {
    const hip = leg.hipJoint;
    put(hip, 0.15, 0.15, 0.15, 1, sec, rgh + 0.05, 0.04, 0, met * 0.5, shn);
    bone(hip, leg.knee, 0.125, limbShape, sec, rgh + 0.06, 0.04, met * 0.5, shn, 3);
    put(leg.knee, armor ? 0.15 : 0.135, armor ? 0.15 : 0.135, 0.15, armor ? 0 : 1, armor ? pri : sec, rgh, armor ? 0.12 : 0.04, 0, met, shn);
    bone(leg.knee, leg.ankle, s === "mecha" ? 0.11 : 0.105, limbShape, armor ? priDark : sec, rgh + 0.04, 0.05, met * 0.7, shn, 3);
    if (s === "knight") {
      const mid = V(lerpN(leg.knee.x, leg.ankle.x, 0.45), lerpN(leg.knee.y, leg.ankle.y, 0.45), lerpN(leg.knee.z, leg.ankle.z, 0.45) + 0.03);
      put(mid, 0.15, 0.2, 0.15, 0, pri, rgh, 0.14, 0, met, shn);
    }
    put(leg.ankle, 0.1, 0.1, 0.1, 1, sec, rgh, 0.04, 0, met * 0.5, 0);
    // 脚：脚跟与前掌
    const up = vmul(leg.down, -1);
    const heelC = vadd(leg.heel, vmul(up, SOLE * 0.62));
    const toeC = vadd(leg.toe, vmul(up, SOLE * 0.58));
    const footYaw = 0;
    const footShape = s === "origami" ? 2 : 0;
    const footMid = V(lerpN(heelC.x, toeC.x, 0.5), lerpN(heelC.y, toeC.y, 0.5), lerpN(heelC.z, toeC.z, 0.5));
    put(footMid, 0.14, SOLE * 1.15, 0.27, footShape, armor ? pri : secHi(sec, acc), rgh, s === "mecha" ? 0.1 : 0.05, 0, met, shn);
    put(toeC, 0.145, SOLE * 0.95, 0.09, footShape, armor ? pri : acc, rgh, 0.06, 0, met, shn);
    // 踝到脚跟的连接
    bone(leg.ankle, heelC, 0.085, 1, sec, rgh, 0.04, met * 0.5, 0, 1);
    if (s === "mecha") {
      const jet = vadd(leg.ankle, V(0, 0.02, -0.09));
      put(jet, 0.06, 0.06, 0.07, 1, glw, 0.12, 0.92, 0, 0.2, 0);
    }
  }

  // ---- 躯干：骨盆 → 腰/脊柱 → 胸廓 → 颈 → 头 ----
  put(pose.pelvis, 0.3, 0.2, 0.22, s === "origami" ? 2 : 3, sec, rgh + 0.05, 0.06, pose.pelvisYaw, met * 0.5, shn);
  const torsoShape = s === "origami" ? 2 : s === "mecha" ? 0 : 3;
  bone(pose.pelvis, pose.waist, 0.25, torsoShape, pri, rgh, 0.2 + energyGlow * 0.45, met * 0.6, shn, 1);
  bone(pose.waist, pose.chest, s === "mecha" ? 0.34 : 0.31, torsoShape, pri, rgh, 0.24 + energyGlow * 0.55, met * 0.7, shn, 1);
  // 背部脊柱高光件（追尾视角视觉重心，Fever / 擦边时温和提亮）
  const spineBack = vadd(pose.chest, pitchUp(V(0, -0.04, -0.14), pose.leanFwd));
  put(spineBack, 0.1, 0.2, 0.06, s === "origami" ? 2 : 3, pose.fever > 0.2 || pose.nearFlash > 0.2 ? glw : acc, rgh * 0.7, 0.26 + energyGlow, pose.chestYaw, met * 0.5, shn);
  put(pose.waist, 0.3, 0.08, 0.24, s === "origami" ? 2 : 5, s === "kitsune" ? sec : priDark, rgh, 0.08, pose.chestYaw, met * 0.3, shn);
  const chestFront = vadd(pose.chest, pitchUp(V(0, -0.02, 0.15), pose.leanFwd));
  if (s === "lumen") put(chestFront, 0.12, 0.14, 0.08, 2, glw, 0.12, 0.88 + pulse * 0.1, 0, 0.1, 0);
  else if (s === "mecha") {
    put(chestFront, 0.13, 0.13, 0.08, 2, glw, 0.1, 0.95, 0, 0.2, 0);
    const pack = vadd(pose.chest, V(0, 0.0, -0.17));
    put(pack, 0.26, 0.24, 0.12, 0, sec, rgh, 0.1, 0, met, 0);
    put(vadd(pack, V(0, -0.1, -0.02)), 0.2, 0.07, 0.1, 0, glw, 0.12, 0.85, 0, 0.2, 0);
  } else if (s === "knight") put(chestFront, 0.14, 0.17, 0.07, 2, acc, 0.2, 0.42, 0, 0.78, 0.2);
  else if (s === "kitsune") put(vadd(pose.waist, V(0, -0.02, 0.14)), 0.1, 0.1, 0.1, 1, glw, 0.14, 0.85, 0, 0.2, 0);
  else put(chestFront, 0.11, 0.13, 0.07, 2, acc, 0.22, 0.48, 0, 0.1, shn);
  if (s === "knight") {
    const skirt = vadd(pose.pelvis, V(0, -0.08, -0.02));
    put(skirt, 0.34, 0.2, 0.28, 3, sec, rgh + 0.1, 0.08, pose.pelvisYaw, 0.2, shn);
  }
  bone(pose.chest, pose.neck, 0.1, 1, s === "lumen" || s === "kitsune" ? acc : priDark, rgh, 0.12, met * 0.3, 0, 1);

  // ---- 手臂：胸 → 锁骨/肩 → 上臂 → 肘 → 前臂 → 手 ----
  for (const arm of pose.arms) {
    const clav = V(lerpN(pose.chest.x, arm.shoulder.x, 0.5), lerpN(pose.chest.y, arm.shoulder.y, 0.5) + 0.02, pose.chest.z);
    bone(vadd(pose.chest, V(0, 0.03, 0)), clav, 0.08, 1, priDark, rgh, 0.12, met * 0.4, 0, 1);
    const shShape = s === "origami" ? 2 : s === "knight" || s === "mecha" ? 0 : 1;
    put(arm.shoulder, s === "knight" ? 0.18 : 0.15, 0.15, 0.16, shShape, armor ? acc : priDark, rgh, 0.18, 0, met, shn);
    bone(arm.shoulder, arm.elbow, 0.1, limbShape, pri, rgh, 0.18, met * 0.6, shn, 2);
    put(arm.elbow, 0.1, 0.1, 0.1, 1, priDark, rgh, 0.12, 0, met * 0.5, 0);
    bone(arm.elbow, arm.hand, 0.088, limbShape, pri, rgh, 0.18, met * 0.6, shn, 2);
    put(arm.hand, 0.1, 0.1, 0.1, s === "origami" ? 2 : 1, acc, rgh * 0.8, 0.26, 0, met * 0.4, 0);
  }

  // ---- 头与造型特征 ----
  const head = pose.head;
  const hs = 0.38;
  const headCol = s === "lumen" || s === "kitsune" ? acc : pri;
  const headShape = s === "origami" ? 2 : s === "mecha" ? 0 : 1;
  put(head, hs, hs * 0.96, hs * 0.96, headShape, headCol, rgh * 0.75, 0.28, 0, met * 0.7, shn);
  const face = (dx, dy, dz) => vadd(head, rollV(pitchUp(V(dx, dy, dz), pose.leanFwd * 0.35), pose.headRoll));
  const t = fin(ctx.time, 0);
  if (s === "mecha") {
    put(face(0, 0.01, 0.17), 0.3, 0.08, 0.08, 0, glw, 0.08, 1.0, 0, 0.3, 0);
    for (const side of [-1, 1]) put(face(side * 0.16, 0.24, 0.02), 0.06, 0.22, 0.06, 4, acc, 0.2, 0.45, 0, 0.75, 0);
  } else if (s === "knight") {
    put(face(0, 0.01, 0.17), 0.26, 0.07, 0.06, 0, sec, 0.2, 0.15, 0, 0.6, 0);
    put(face(0, 0.01, 0.18), 0.18, 0.045, 0.06, 0, glw, 0.1, 0.98, 0, 0.2, 0);
  } else {
    for (const side of [-1, 1]) {
      put(face(side * 0.085, 0.01, 0.17), 0.058, 0.058, 0.058, s === "origami" ? 2 : 1, s === "lumen" ? glw : sec, 0.12, s === "lumen" ? 0.92 : 0.12, 0, 0.1, 0);
    }
    if (s === "lumen") {
      put(face(0, 0.1, 0), 0.39, 0.08, 0.39, 5, pri, 0.3, 0.24, 0, 0.15, shn);
      const flame = reduced ? 0 : Math.sin(t * 11) * 0.03;
      put(face(-0.01, 0.27 + flame + pulse * 0.04, -0.02), 0.13, 0.24, 0.13, 4, glw, 0.1, 1.0, 0, 0.1, 0);
    } else if (s === "kitsune") {
      for (const side of [-1, 1]) {
        put(face(side * 0.14, 0.25, -0.02), 0.12, 0.26, 0.1, 4, pri, 0.32, 0.26, 0, 0, shn);
        put(face(side * 0.15, 0.33, -0.01), 0.065, 0.1, 0.06, 4, acc, 0.25, 0.45, 0, 0, shn);
      }
    } else if (s === "origami") {
      put(face(0, 0.22, 0), 0.3, 0.18, 0.14, 4, sec, 0.28, 0.25, 0, 0.1, shn);
      put(face(0, 0.28, 0), 0.12, 0.16, 0.12, 2, acc, 0.2, 0.58, 0, 0.15, shn);
    }
  }

  // ---- 灵狐多段尾：软体链 ----
  const forces = clothForces(pose, 1);
  if (s === "kitsune") {
    const root = vadd(pose.pelvis, V(0, 0.02, -0.12));
    const pts = stepChain("tail", 5, root, vnorm(V(0, 0.35, -1)), 0.13, vadd(forces, V(0, 4, 0)), dt || 1 / 60, reduced);
    for (let i = 1; i < pts.length; i++) {
      const tip = i === pts.length - 1;
      const sz = 0.15 + i * 0.025;
      put(pts[i], sz, sz, sz * 1.1, 1, tip ? acc : pri, 0.35, tip ? 0.55 : 0.22, 0, 0, shn);
    }
  }
  let plume = null;
  if (s === "knight") {
    const root = face(0, 0.2, -0.06);
    plume = stepChain("plume", 4, root, vnorm(V(0, 0.25, -1)), 0.1, vadd(forces, V(0, 3, 0)), dt || 1 / 60, reduced);
    for (let i = 1; i < plume.length; i++) put(plume[i], 0.1 - i * 0.012, 0.12, 0.14, 2, i === plume.length - 1 ? acc : sec, 0.3, 0.3, 0, 0.3, shn);
  }

  // ---- EDSL 装饰 ----
  if (Array.isArray(look.decor)) {
    const speedK = clampN((pose.speed - 6) / 10, 0, 1.2);
    for (const dec of look.decor) {
      const dScale = dec.scale || 1;
      const dInt = dec.intensity || 1;
      const dCol = dec.color || glw;
      const dSub = mix3(dCol, pri, 0.35);
      const dEmit = clampN(0.28 + 0.55 * dInt, 0.15, 1.0);
      const h = dt || 1 / 60;
      if (dec.kind === "cape" || dec.kind === "scarf") {
        const isCape = dec.kind === "cape";
        const root = isCape
          ? vadd(pose.chest, V(0, 0.02, -0.14))
          : vadd(pose.neck, V(0, -0.02, -0.06));
        const n = isCape ? 5 : 5;
        const seg = (isCape ? 0.15 : 0.14) * dScale;
        const rest = vnorm(V(0, isCape ? -0.55 : -0.2, -1));
        const f = clothForces(pose, isCape ? 1 : 1.15);
        f.y += isCape ? 5.2 : 5.6;
        const pts = stepChain(dec.kind, n, root, rest, seg, f, h, reduced);
        if (!isCape) put(vadd(pose.neck, V(0, -0.03, 0)), 0.3, 0.12, 0.28, 5, dCol, 0.35, 0.28 * dInt, 0, 0.05, 0.55);
        for (let i = 1; i < n; i++) {
          const a = pts[i - 1];
          const b = pts[i];
          const frac = i / (n - 1);
          const col = i === 1 ? (isCape ? acc : dCol) : i === n - 1 ? dCol : dSub;
          const width = isCape ? (0.46 - frac * 0.08) * dScale : (0.15 - frac * 0.03) * dScale;
          const m = V(lerpN(a.x, b.x, 0.5), lerpN(a.y, b.y, 0.5), lerpN(a.z, b.z, 0.5));
          put(m, width, isCape ? 0.07 : 0.06, seg * 1.15, isCape ? 0 : 0, col, 0.34, i === n - 1 ? dEmit * 0.7 : 0.2 * dInt, 0, 0.1, 0.6);
        }
        if (!isCape) {
          const pts2 = stepChain("scarf2", n, vadd(root, V(0.06, 0, 0)), vnorm(V(0.1, -0.25, -1)), seg * 0.9, f, h, reduced);
          for (let i = 1; i < n; i++) {
            const m = V(lerpN(pts2[i - 1].x, pts2[i].x, 0.5), lerpN(pts2[i - 1].y, pts2[i].y, 0.5), lerpN(pts2[i - 1].z, pts2[i].z, 0.5));
            put(m, 0.11 * dScale, 0.055, seg, i % 2 ? dCol : acc, 0.3, 0.32 * dInt, 0, 0.05, 0.5);
          }
        }
      } else if (dec.kind === "halo") {
        const a = spinFollow("halo", reduced ? 0 : 1.4 + pose.speed * 0.04, h, reduced);
        const hover = reduced ? 0 : Math.sin(t * 2.2) * 0.015;
        const c = vadd(head, V(0, (0.33 + hover) * dScale, 0));
        put(c, 0.44 * dScale, 0.08 * dScale, 0.44 * dScale, 5, dCol, 0.1, dEmit, a, 0.35, 0);
        for (let k = 0; k < 3; k++) {
          const q = a * 1.6 + (k / 3) * Math.PI * 2;
          put(vadd(c, V(Math.sin(q) * 0.22 * dScale, 0.02, Math.cos(q) * 0.22 * dScale)), 0.06 * dScale, 0.06 * dScale, 0.06 * dScale, 2, acc, 0.08, 1, a, 0.2, 0);
        }
      } else if (dec.kind === "crown") {
        const c = vadd(head, V(0, 0.2, 0));
        put(c, 0.32 * dScale, 0.08 * dScale, 0.32 * dScale, 5, dCol, 0.18, 0.45 * dInt, 0, 0.78, 0);
        for (let k = 0; k < 5; k++) {
          const q = (k / 5) * Math.PI * 2;
          put(vadd(c, V(Math.cos(q) * 0.13 * dScale, 0.08 * dScale, Math.sin(q) * 0.13 * dScale)), 0.055 * dScale, (k === 0 ? 0.15 : 0.11) * dScale, 0.055 * dScale, 4, k === 0 ? acc : dCol, 0.14, dEmit, 0, 0.7, 0);
        }
      } else if (dec.kind === "horns") {
        for (const side of [-1, 1]) {
          put(vadd(head, V(side * 0.16 * dScale, 0.14 * dScale, -0.02)), 0.085 * dScale, 0.16 * dScale, 0.085 * dScale, 4, dCol, 0.22, 0.48 * dInt, 0, 0.35, 0.3);
          put(vadd(head, V(side * 0.23 * dScale, 0.26 * dScale, -0.08)), 0.06 * dScale, 0.17 * dScale, 0.06 * dScale, 4, acc, 0.15, dEmit, 0, 0.25, 0.2);
        }
      } else if (dec.kind === "wings") {
        // 下扑快而有力、上收慢并微折；滞空时加强拍频
        const rate = pose.air ? 11 : 6.2;
        phys.wingPhase += reduced ? 0 : rate * h;
        const ph = phys.wingPhase;
        const cyc = wrap01(ph / (Math.PI * 2));
        const down = cyc < 0.38;
        const stroke = down ? -Math.cos((cyc / 0.38) * Math.PI) : Math.cos(((cyc - 0.38) / 0.62) * Math.PI);
        const flap = reduced ? 0.1 : stroke * (pose.air ? 0.5 : 0.34) * dInt;
        const fold = down ? 0 : 0.35;
        for (const side of [-1, 1]) {
          const root = vadd(pose.chest, V(side * 0.1, 0.06, -0.14));
          for (let fI = 0; fI < 3; fI++) {
            const span = (0.2 + fI * 0.17) * dScale * (1 - fold * 0.25 * fI);
            const p = vadd(root, V(side * span, flap * (fI + 1) * 0.45 + fI * 0.05 * dScale - fold * fI * 0.04, -0.04 - fI * 0.06 - fold * 0.05));
            put(p, (0.1 + fI * 0.01) * dScale, (0.2 - fI * 0.03) * dScale, 0.07 * dScale, 2, fI === 2 ? acc : dCol, 0.12, clampN(dEmit - fI * 0.08, 0.2, 1), side * 0.3, 0.15, 0.5);
          }
        }
      } else if (dec.kind === "orbit") {
        const a = spinFollow("orbit", reduced ? 0 : 2.4 + 0.5 * dInt, h, reduced);
        for (let k = 0; k < 3; k++) {
          const q = a + (k / 3) * Math.PI * 2;
          const rad = 0.52 * dScale;
          const p = vadd(pose.chest, V(Math.cos(q) * rad, -0.02 + Math.sin(q * 2) * 0.12 * dScale, Math.sin(q) * rad * 0.7));
          put(p, 0.11 * dScale, 0.13 * dScale, 0.11 * dScale, 2, k === 0 ? acc : dCol, 0.08, dEmit, q, 0.2, 0);
        }
      } else if (dec.kind === "trail") {
        const nodes = reduced ? 2 : 4;
        const root = vadd(pose.pelvis, V(0, 0.05, -0.2));
        const pts = stepChain("trail", nodes + 1, root, V(0, 0.05, -1), (0.2 + speedK * 0.05) * dScale, vadd(clothForces(pose, 0.6), V(0, 5, 0)), h, reduced);
        for (let k = 1; k <= nodes; k++) {
          const fade = 1 - k / (nodes + 1);
          const sz = (0.13 * fade + 0.04) * dScale;
          put(pts[k], sz, sz * 1.2, sz, 2, k % 2 === 0 ? acc : dCol, 0.08, dEmit * fade, k * 0.5, 0.15, 0);
        }
      }
    }
  }
  pose.instances = count;
  return count;
}

function secHi(sec, acc) { return mix3(sec, acc, 0.25); }

export function heroPoseSnapshot() { return phys.lastPose; }
export function heroChainSnapshot(key) { const c = phys.chains.get(key); return c ? c.p.map((p) => V(p.x, p.y, p.z)) : null; }
export function resetHeroPhysics() { phys.t = null; resetPhys(); }

// ============================================================================
// Canvas2D Fallback：同一套 FK 姿态，侧面视角（屏幕右 = 前进方向）
// ============================================================================
export function drawHero2D(c, ctx) {
  const { cx, hy, pScale = 1, look } = ctx;
  if (!c || !look || pScale <= 0.05) return 0;
  const portalFall = ctx.portalPhase === "falling" || ctx.portalPhase === "warp";
  const pose = buildHeroPose({
    speed: ctx.speed == null ? 9 : ctx.speed,
    time: ctx.time,
    reduced: ctx.reduced,
    sliding: ctx.sliding,
    air: ctx.air || portalFall,
    vy: portalFall ? -7 : ctx.vy,
    leanLat: 0,
    posture: 0,
  });
  const U = 46 * pScale; // 像素 / 米
  const groundPx = hy + 0.62 * U * 0 ; // hy 为旧版身体中心；地面在其下方
  const gy = groundPx + 34 * pScale;
  const X = (p) => cx + p.z * U;
  const Y = (p) => gy - p.y * U;
  let ops = 0;
  const s = look.style || "lumen";
  const pri = cssRgb(look.primary);
  const sec = cssRgb(look.secondary);
  const acc = cssRgb(look.accent);
  const glw = cssRgb(look.glow);
  const limb = (a, b, wpx, col) => {
    c.strokeStyle = col;
    c.lineWidth = Math.max(1.5, wpx * pScale);
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(X(a), Y(a));
    c.lineTo(X(b), Y(b));
    c.stroke();
    ops++;
  };
  const dot = (p, r, col) => {
    c.fillStyle = col;
    c.beginPath();
    c.arc(X(p), Y(p), Math.max(1, r * pScale), 0, Math.PI * 2);
    c.fill();
    ops++;
  };
  c.save();
  const dt = pose.dt || 1 / 60;
  const forces = clothForces(pose, 1);
  // 背后装饰
  for (const dec of look.decor || []) {
    const dc = cssRgb(dec.color || look.glow, 0.88);
    const ds = dec.scale || 1;
    if (dec.kind === "cape" || dec.kind === "scarf") {
      const root = vadd(pose.chest, V(0, 0.02, -0.14));
      const pts = stepChain("2d-" + dec.kind, 5, root, vnorm(V(0, -0.4, -1)), 0.15 * ds, forces, dt, !!ctx.reduced);
      for (let i = 1; i < pts.length; i++) limb(pts[i - 1], pts[i], dec.kind === "cape" ? 12 - i : 5, dc);
    } else if (dec.kind === "trail") {
      const pts = stepChain("2d-trail", 4, vadd(pose.pelvis, V(0, 0.05, -0.2)), V(0, 0, -1), 0.2 * ds, vadd(forces, V(0, 5, 0)), dt, !!ctx.reduced);
      for (let i = 1; i < pts.length; i++) dot(pts[i], 5 - i, dc);
    } else if (dec.kind === "wings") {
      const flap = ctx.reduced ? 0 : Math.sin(phys.wingPhase) * 6;
      c.fillStyle = dc;
      c.beginPath();
      c.moveTo(X(pose.chest), Y(pose.chest));
      c.lineTo(X(pose.chest) - 30 * ds * pScale, Y(pose.chest) - 16 * pScale + flap);
      c.lineTo(X(pose.chest) - 22 * ds * pScale, Y(pose.chest) + 8 * pScale);
      c.closePath();
      c.fill();
      ops++;
    }
  }
  if (s === "kitsune") {
    const pts = stepChain("2d-tail", 5, vadd(pose.pelvis, V(0, 0.02, -0.12)), vnorm(V(0, 0.35, -1)), 0.13, vadd(forces, V(0, 4, 0)), dt, !!ctx.reduced);
    for (let i = 1; i < pts.length; i++) dot(pts[i], 5 + i, i === pts.length - 1 ? acc : pri);
  }
  // 远侧肢体先画
  const order = [1, 0];
  for (const i of order) {
    const leg = pose.legs[i];
    const col = i === 1 ? shadeCss(look.secondary, 0.8) : sec;
    limb(leg.hipJoint, leg.knee, 7, col);
    limb(leg.knee, leg.ankle, 6, col);
    limb(leg.heel, leg.toe, 5, i === 1 ? shadeCss(look.secondary, 0.8) : sec);
  }
  for (const i of [1]) {
    const arm = pose.arms[i];
    limb(arm.shoulder, arm.elbow, 6, shadeCss(look.primary, 0.8));
    limb(arm.elbow, arm.hand, 5, shadeCss(look.primary, 0.8));
  }
  // 躯干
  limb(pose.pelvis, pose.waist, s === "mecha" ? 15 : 14, pri);
  limb(pose.waist, pose.chest, s === "origami" ? 15 : 16, pri);
  limb(pose.chest, pose.neck, 6, pri);
  dot(pose.chest, 4, s === "mecha" || s === "lumen" ? glw : acc);
  for (const i of [0]) {
    const arm = pose.arms[i];
    limb(arm.shoulder, arm.elbow, 6, pri);
    limb(arm.elbow, arm.hand, 5, pri);
    dot(arm.hand, 3.5, acc);
  }
  // 头
  const head = pose.head;
  if (s === "origami") {
    c.fillStyle = cssRgb(look.primary);
    c.beginPath();
    c.moveTo(X(head), Y(head) - 13 * pScale);
    c.lineTo(X(head) + 12 * pScale, Y(head));
    c.lineTo(X(head), Y(head) + 12 * pScale);
    c.lineTo(X(head) - 12 * pScale, Y(head));
    c.closePath();
    c.fill();
    ops++;
  } else if (s === "mecha") {
    c.fillStyle = pri;
    c.fillRect(X(head) - 11 * pScale, Y(head) - 10 * pScale, 22 * pScale, 20 * pScale);
    c.fillStyle = glw;
    c.fillRect(X(head) + 1 * pScale, Y(head) - 3 * pScale, 11 * pScale, 4 * pScale);
    ops += 2;
  } else {
    dot(head, 11, s === "lumen" || s === "kitsune" ? acc : pri);
  }
  if (s === "kitsune") {
    c.fillStyle = pri;
    for (const off of [-4, 5]) {
      c.beginPath();
      c.moveTo(X(head) + off * pScale, Y(head) - 8 * pScale);
      c.lineTo(X(head) + (off - 2) * pScale, Y(head) - 22 * pScale);
      c.lineTo(X(head) + (off + 5) * pScale, Y(head) - 8 * pScale);
      c.closePath();
      c.fill();
      ops++;
    }
  } else if (s === "lumen") {
    c.fillStyle = glw;
    c.beginPath();
    c.moveTo(X(head), Y(head) - 24 * pScale);
    c.lineTo(X(head) + 4 * pScale, Y(head) - 11 * pScale);
    c.lineTo(X(head) - 4 * pScale, Y(head) - 11 * pScale);
    c.closePath();
    c.fill();
    ops++;
  } else if (s === "knight") {
    c.fillStyle = glw;
    c.fillRect(X(head) + 2 * pScale, Y(head) - 2 * pScale, 9 * pScale, 3 * pScale);
    ops++;
    const pts = stepChain("2d-plume", 4, vadd(head, V(0, 0.18, -0.06)), vnorm(V(0, 0.25, -1)), 0.1, vadd(forces, V(0, 3, 0)), dt, !!ctx.reduced);
    for (let i = 1; i < pts.length; i++) limb(pts[i - 1], pts[i], 5, i === pts.length - 1 ? acc : sec);
  }
  for (const dec of look.decor || []) {
    const dc = cssRgb(dec.color || look.glow);
    const ds = dec.scale || 1;
    if (dec.kind === "halo") {
      const a = spinFollow("halo2d", ctx.reduced ? 0 : 1.4, dt, !!ctx.reduced);
      void a;
      c.strokeStyle = dc;
      c.lineWidth = Math.max(1.5, 2.5 * ds * pScale);
      c.beginPath();
      c.ellipse(X(head), Y(head) - 19 * ds * pScale, 12 * ds * pScale, 3.6 * ds * pScale, 0, 0, Math.PI * 2);
      c.stroke();
      ops++;
    } else if (dec.kind === "crown") {
      c.fillStyle = dc;
      c.beginPath();
      c.moveTo(X(head) - 9 * ds * pScale, Y(head) - 10 * pScale);
      c.lineTo(X(head), Y(head) - 22 * ds * pScale);
      c.lineTo(X(head) + 9 * ds * pScale, Y(head) - 10 * pScale);
      c.closePath();
      c.fill();
      ops++;
    } else if (dec.kind === "horns") {
      limb(vadd(head, V(0, 0.14, 0)), vadd(head, V(0, 0.3 * ds, -0.1 * ds)), 4, dc);
    } else if (dec.kind === "orbit") {
      const a = spinFollow("orbit2d", ctx.reduced ? 0 : 2.4, dt, !!ctx.reduced);
      for (let k = 0; k < 3; k++) {
        const q = a + (k / 3) * Math.PI * 2;
        dot(vadd(pose.chest, V(0, Math.sin(q * 2) * 0.12, Math.sin(q) * 0.5 * ds)), 3.5 * ds, k === 0 ? acc : dc);
      }
    }
  }
  c.restore();
  return ops;
}

function shadeCss(col, k) { return cssRgb(shade(col, k)); }

