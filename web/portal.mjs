// 踩坑掉入后的异世界传送与过渡动画状态机。
// 纯数据与纯函数设计，方便 60fps 渲染与自动化单测。

export const MAIN_WORLDS = ["garden", "city", "space", "coast"];

export const OTHERWORLDS = [
  {
    id: "crystal-abyss",
    zh: "水晶地心",
    tuneId: "ow-crystal",
    physics: { gravity: 24.0, jump: 12.6, friction: 1.0, timeWave: 0.0, pulseBeats: 0 },
    otherworld: { goal: 5, reward: "magnet", rewardS: 10.0 },
    en: "Crystal Abyss",
    mood: "night",
    accent: [0.48, 0.86, 1.0],
    spec: {
      id: "crystal-abyss",
      label: "Crystal-Abyss",
      recipe: "mix",
      sky: [0.14, 0.12, 0.30],
      horizon: [0.30, 0.20, 0.50],
      fog: [0.18, 0.16, 0.36],
      fogAmt: 0.18,
      body: "stars",
      road: [0.28, 0.36, 0.56],
      curb: [0.56, 0.86, 0.96],
      ground: [0.16, 0.14, 0.30],
      surface: "stone",
      light: 0.86,
      mood: 0.32,
      particles: "stardust",
      particleAmt: 0.34,
      props: [
        { kind: "crystal", density: 0.34, scale: 1.15 },
        { kind: "ring", density: 0.16, scale: 0.95 },
        { kind: "rock", density: 0.12, scale: 0.90 },
      ],
      hero: {
        style: "keep",
        glow: [0.48, 0.88, 1.0],
        decor: [
          { kind: "orbit", scale: 1.05, intensity: 1.0, color: [0.50, 0.90, 1.0] },
          { kind: "halo", scale: 1.0, intensity: 0.9, color: [0.72, 0.94, 1.0] },
        ],
      },
    },
  },
  {
    id: "ember-hollow",
    zh: "熔岩秘境",
    tuneId: "ow-ember",
    physics: { gravity: 32.0, jump: 11.4, friction: 1.0, timeWave: 0.0, pulseBeats: 4 },
    otherworld: { goal: 5, reward: "shield", rewardS: 10.0 },
    en: "Ember Hollow",
    mood: "sunset",
    accent: [1.0, 0.52, 0.22],
    spec: {
      id: "ember-hollow",
      label: "Ember-Hollow",
      recipe: "mix",
      sky: [0.32, 0.14, 0.16],
      horizon: [0.74, 0.32, 0.20],
      fog: [0.44, 0.20, 0.18],
      fogAmt: 0.18,
      body: "moon",
      road: [0.56, 0.30, 0.22],
      curb: [0.94, 0.58, 0.26],
      ground: [0.22, 0.14, 0.14],
      surface: "lava",
      light: 0.84,
      mood: 0.78,
      particles: "embers",
      particleAmt: 0.38,
      props: [
        { kind: "rock", density: 0.28, scale: 1.10 },
        { kind: "arch", density: 0.18, scale: 1.00 },
        { kind: "crystal", density: 0.14, scale: 0.95 },
      ],
      hero: {
        style: "keep",
        accent: [1.0, 0.52, 0.22],
        glow: [1.0, 0.64, 0.24],
        decor: [
          { kind: "horns", scale: 1.05, intensity: 0.95, color: [1.0, 0.46, 0.20] },
          { kind: "cape", scale: 1.05, intensity: 0.95, color: [0.96, 0.36, 0.18] },
        ],
      },
    },
  },
  {
    id: "mirror-sea",
    zh: "镜海幻境",
    tuneId: "ow-mirror",
    physics: { gravity: 30.0, jump: 11.2, friction: 0.35, timeWave: 0.0, pulseBeats: 0 },
    otherworld: { goal: 5, reward: "boost", rewardS: 10.0 },
    en: "Mirror Sea",
    mood: "neon",
    accent: [0.36, 0.94, 0.88],
    spec: {
      id: "mirror-sea",
      label: "Mirror-Sea",
      recipe: "mix",
      sky: [0.14, 0.26, 0.42],
      horizon: [0.38, 0.74, 0.78],
      fog: [0.26, 0.54, 0.66],
      fogAmt: 0.16,
      body: "aurora",
      road: [0.32, 0.56, 0.68],
      curb: [0.72, 0.94, 0.90],
      ground: [0.16, 0.32, 0.44],
      surface: "ice",
      light: 0.86,
      mood: 0.42,
      particles: "sparkles",
      particleAmt: 0.32,
      props: [
        { kind: "coral", density: 0.28, scale: 1.05 },
        { kind: "ring", density: 0.18, scale: 0.95 },
        { kind: "crystal", density: 0.14, scale: 0.90 },
      ],
      hero: {
        style: "keep",
        accent: [0.36, 0.94, 0.88],
        glow: [0.56, 0.98, 0.94],
        decor: [
          { kind: "wings", scale: 1.05, intensity: 0.95, color: [0.46, 0.96, 0.92] },
          { kind: "trail", scale: 1.0, intensity: 0.9, color: [0.52, 0.96, 1.0] },
        ],
      },
    },
  },
  {
    id: "star-sanctum",
    zh: "星渊神殿",
    tuneId: "ow-sanctum",
    physics: { gravity: 28.0, jump: 11.6, friction: 1.0, timeWave: 0.10, pulseBeats: 0 },
    otherworld: { goal: 5, reward: "starlight", rewardS: 10.0 },
    en: "Star Sanctum",
    mood: "night",
    accent: [0.88, 0.72, 1.0],
    spec: {
      id: "star-sanctum",
      label: "Star-Sanctum",
      recipe: "mix",
      sky: [0.14, 0.16, 0.32],
      horizon: [0.40, 0.26, 0.56],
      fog: [0.22, 0.20, 0.40],
      fogAmt: 0.16,
      body: "aurora",
      road: [0.36, 0.32, 0.54],
      curb: [0.92, 0.76, 0.44],
      ground: [0.18, 0.18, 0.30],
      surface: "stone",
      light: 0.88,
      mood: 0.48,
      particles: "fireflies",
      particleAmt: 0.32,
      props: [
        { kind: "arch", density: 0.24, scale: 1.10 },
        { kind: "ring", density: 0.20, scale: 1.00 },
        { kind: "tower", density: 0.12, scale: 1.00 },
      ],
      hero: {
        style: "keep",
        accent: [0.94, 0.78, 0.42],
        glow: [0.88, 0.72, 1.0],
        decor: [
          { kind: "crown", scale: 1.05, intensity: 1.0, color: [0.98, 0.82, 0.42] },
          { kind: "wings", scale: 1.1, intensity: 1.0, color: [0.88, 0.72, 1.0] },
          { kind: "orbit", scale: 1.0, intensity: 0.85, color: [0.96, 0.84, 1.0] },
        ],
      },
    },
  },
];

const MAIN_TITLES = {
  garden: { zh: "阳光花园", en: "Garden", mood: "day", accent: [0.55, 0.92, 0.58] },
  city: { zh: "活力城市", en: "City", mood: "day", accent: [0.98, 0.74, 0.36] },
  space: { zh: "星际赛道", en: "Space", mood: "night", accent: [0.58, 0.78, 1.0] },
  coast: { zh: "碧海海岸", en: "Coast", mood: "day", accent: [0.46, 0.88, 0.96] },
};

const OTHERWORLD_BY_ID = new Map(OTHERWORLDS.map((w) => [w.id, w]));

export function isOtherworld(biomeId) {
  return OTHERWORLD_BY_ID.has(String(biomeId || ""));
}

export function otherworldById(biomeId) {
  return OTHERWORLD_BY_ID.get(String(biomeId || "")) || null;
}

// 阶段时长（毫秒）：普通模式 1350ms，减弱动效模式 450ms
function phaseTiming(reduced) {
  return reduced
    ? { fallMs: 180, warpMs: 90, emergeMs: 180 }
    : { fallMs: 480, warpMs: 240, emergeMs: 630 };
}

export function createPortalState() {
  return {
    phase: "idle", // "idle" | "falling" | "warp" | "emerge"
    elapsedMs: 0,
    reduced: false,
    switched: false,
    otherworldIdx: 0,
    mainIdx: 1,
    pitX: 0,
    pitLx: 0,
    pitFloor: 0,
    target: null,
    enteringOtherworld: true,
    transitions: 0,
    returnWorld: null,
  };
}

// 双向世界切换：主世界踩坑 -> 轮换进入 4 个异世界；异世界踩坑 -> 若有暂存的许愿世界则优先回到许愿世界，否则返回主世界下一场景。
export function pickPortalDestination(state, currentBiome) {
  const cur = String(currentBiome || "garden");
  if (isOtherworld(cur)) {
    if (state.returnWorld && state.returnWorld.id) {
      const saved = state.returnWorld;
      state.returnWorld = null;
      const info = MAIN_TITLES[saved.id] || null;
      return {
        enteringOtherworld: false,
        returnedWish: true,
        id: saved.id,
        zh: saved.zh || (info ? info.zh : saved.id),
        en: saved.en || (info ? info.en : saved.id),
        mood: saved.mood || (info ? info.mood : "day"),
        accent: Array.isArray(saved.accent) ? saved.accent.slice() : (info ? info.accent.slice() : [0.55, 0.92, 0.58]),
        spec: saved.spec || null,
      };
    }
    const id = MAIN_WORLDS[state.mainIdx % MAIN_WORLDS.length];
    state.mainIdx = (state.mainIdx + 1) % MAIN_WORLDS.length;
    const info = MAIN_TITLES[id] || MAIN_TITLES.garden;
    return {
      enteringOtherworld: false,
      id,
      zh: info.zh,
      en: info.en,
      mood: info.mood,
      accent: info.accent.slice(),
      spec: null,
    };
  }
  const dest = OTHERWORLDS[state.otherworldIdx % OTHERWORLDS.length];
  state.otherworldIdx = (state.otherworldIdx + 1) % OTHERWORLDS.length;
  const curMainIdx = MAIN_WORLDS.indexOf(cur);
  if (curMainIdx >= 0) state.mainIdx = (curMainIdx + 1) % MAIN_WORLDS.length;
  return {
    enteringOtherworld: true,
    id: dest.id,
    zh: dest.zh,
    en: dest.en,
    mood: dest.mood,
    accent: dest.accent.slice(),
    spec: dest.spec,
  };
}

export function portalBanner(target, lang) {
  if (!target) return "";
  const zh = lang === "zh";
  if (target.enteringOtherworld) {
    return zh ? ("坠入异世界 · " + target.zh) : ("Entered Otherworld · " + target.en);
  }
  if (target.returnedWish) {
    return zh ? ("回到许愿世界 · " + target.zh) : ("Returned to Wished World · " + target.en);
  }
  return zh ? ("重返主世界 · " + target.zh) : ("Returned to Main World · " + target.en);
}

export function portalMessage(target, lang) {
  if (!target) return null;
  return {
    op: "portal",
    biome: target.id,
    otherworld: !!target.enteringOtherworld,
    lang: lang === "zh" ? "zh-CN" : "en",
  };
}

// 触发掉入坑洞传送动画；若已在过渡中则忽略重复触发。
export function startPortal(state, opts) {
  if (!state || state.phase !== "idle") return false;
  const o = opts || {};
  if (!isOtherworld(o.currentBiome) && o.returnWorld && o.returnWorld.id) {
    state.returnWorld = {
      id: String(o.returnWorld.id),
      zh: o.returnWorld.zh || String(o.returnWorld.id),
      en: o.returnWorld.en || String(o.returnWorld.id),
      mood: o.returnWorld.mood || "day",
      accent: Array.isArray(o.returnWorld.accent) ? o.returnWorld.accent.slice() : [0.55, 0.92, 0.58],
      spec: o.returnWorld.spec || null,
    };
  }
  const dest = pickPortalDestination(state, o.currentBiome);
  state.phase = "falling";
  state.elapsedMs = 0;
  state.reduced = !!o.reduced;
  state.switched = false;
  state.pitX = Number.isFinite(o.pitX) ? o.pitX : 0;
  state.pitLx = Number.isFinite(o.pitLx) ? o.pitLx : 0;
  state.pitFloor = Number.isFinite(o.pitFloor) ? o.pitFloor : 0;
  state.target = dest;
  state.enteringOtherworld = dest.enteringOtherworld;
  state.transitions += 1;
  return true;
}

export function cancelPortal(state) {
  if (!state) return;
  state.phase = "idle";
  state.elapsedMs = 0;
  state.switched = false;
  state.target = null;
}

// 推进过渡状态机，返回本帧是否到达切换中点（switched）及是否刚结束（done）。
export function stepPortal(state, dtMs) {
  if (!state || state.phase === "idle") {
    return { active: false, phase: "idle", switched: false, done: false, target: null };
  }
  const dt = Math.max(0, Math.min(100, Number(dtMs) || 0));
  const t = phaseTiming(state.reduced);
  const fallEnd = t.fallMs;
  const warpMid = t.fallMs + t.warpMs * 0.5;
  const warpEnd = t.fallMs + t.warpMs;
  const total = warpEnd + t.emergeMs;

  state.elapsedMs += dt;
  let switchedNow = false;

  if (!state.switched && state.elapsedMs >= warpMid) {
    state.switched = true;
    switchedNow = true;
  }

  if (state.elapsedMs >= total) {
    const target = state.target;
    state.phase = "idle";
    state.elapsedMs = 0;
    state.switched = false;
    return { active: false, phase: "idle", switched: switchedNow, done: true, target };
  }

  if (state.elapsedMs < fallEnd) state.phase = "falling";
  else if (state.elapsedMs < warpEnd) state.phase = "warp";
  else state.phase = "emerge";

  return {
    active: true,
    phase: state.phase,
    switched: switchedNow,
    done: false,
    target: state.target,
  };
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// 计算当前帧的渲染视觉参数（角色坠落/缩小/旋转、镜头下俯/缩放/震动、虹膜漩涡）。
export function portalVisual(state) {
  if (!state || state.phase === "idle") {
    return {
      active: false,
      phase: "idle",
      freezeSim: false,
      usePitPose: false,
      pitX: 0,
      pitLx: 0,
      pitFloor: 0,
      heroYOffset: 0,
      heroScale: 1,
      heroSpin: 0,
      camPitch: 0,
      camFovDelta: 0,
      camShake: 0,
      iris: 1,
      veil: 0,
      beam: 0,
      accent: [0.48, 0.86, 1.0],
    };
  }
  const t = phaseTiming(state.reduced);
  const fallEnd = t.fallMs;
  const warpEnd = fallEnd + t.warpMs;
  const accent = (state.target && state.target.accent) || [0.48, 0.86, 1.0];

  if (state.phase === "falling") {
    const u = clamp01(state.elapsedMs / Math.max(1, t.fallMs));
    const easeIn = u * u;
    const iris = 1 - easeIn;
    return {
      active: true,
      phase: "falling",
      freezeSim: true,
      usePitPose: true,
      pitX: state.pitX,
      pitLx: state.pitLx,
      pitFloor: state.pitFloor,
      heroYOffset: -3.8 * easeIn,
      heroScale: Math.max(0.16, 1 - 0.84 * easeIn),
      heroSpin: state.reduced ? 0 : u * Math.PI * 3.5,
      camPitch: state.reduced ? 0 : -0.34 * easeIn,
      camFovDelta: state.reduced ? 0 : -0.14 * u,
      camShake: state.reduced ? 0 : Math.max(0, 1 - u * 2.2) * 0.45,
      iris,
      veil: 0.92 * easeIn,
      beam: 0,
      accent,
    };
  }

  if (state.phase === "warp") {
    return {
      active: true,
      phase: "warp",
      freezeSim: true,
      usePitPose: !state.switched,
      pitX: state.pitX,
      pitLx: state.pitLx,
      pitFloor: state.pitFloor,
      heroYOffset: -4.2,
      heroScale: 0.01,
      heroSpin: 0,
      camPitch: 0,
      camFovDelta: state.reduced ? 0 : -0.12,
      camShake: 0,
      iris: 0,
      veil: 0.94,
      beam: 0.8,
      accent,
    };
  }

  // emerge: 新世界展开、角色从传送光柱中轻盈降落并平滑恢复操控
  const u = clamp01((state.elapsedMs - warpEnd) / Math.max(1, t.emergeMs));
  const inv = 1 - u;
  const easeOut = 1 - inv * inv * inv;
  const drop = inv * inv;
  return {
    active: true,
    phase: "emerge",
    freezeSim: u < 0.72,
    usePitPose: false,
    pitX: state.pitX,
    pitLx: state.pitLx,
    pitFloor: state.pitFloor,
    heroYOffset: state.reduced ? 0.6 * drop : 2.4 * drop,
    heroScale: 0.35 + 0.65 * easeOut,
    heroSpin: 0,
    camPitch: state.reduced ? 0 : 0.14 * drop,
    camFovDelta: state.reduced ? 0 : 0.08 * drop,
    camShake: state.reduced ? 0 : (u > 0.65 && u < 0.85 ? (0.85 - u) * 1.1 : 0),
    iris: easeOut,
    veil: 0.92 * (1 - easeOut),
    beam: Math.max(0, 1 - u * 1.35),
    accent,
  };
}

// ---- 异世界差异化物理法则、返回目标与临时增益 ----
export function createOtherworldRun(biomeId) {
  const ow = otherworldById(biomeId);
  if (!ow) return null;
  const meta = ow.otherworld || { goal: 5, reward: "magnet", rewardS: 10.0 };
  return {
    biomeId: ow.id,
    goal: Math.max(3, Math.min(12, Math.round(meta.goal || 5))),
    collected: 0,
    completed: false,
    reward: meta.reward || "magnet",
    rewardS: Math.max(4, Math.min(20, Number(meta.rewardS) || 10)),
  };
}

export function noteOtherworldCollect(run, count = 1) {
  if (!run || run.completed) {
    return { completedNow: false, collected: run ? run.collected : 0, goal: run ? run.goal : 0 };
  }
  const add = Math.max(1, Math.round(Number(count) || 1));
  run.collected = Math.min(run.goal, run.collected + add);
  const completedNow = run.collected >= run.goal;
  if (completedNow) run.completed = true;
  return { completedNow, collected: run.collected, goal: run.goal };
}

export function otherworldPhysicsAt(biomeId, timeSec, bpm = 96) {
  const ow = otherworldById(biomeId);
  if (!ow || !ow.physics) {
    return {
      active: false,
      gravity: null,
      jump: null,
      friction: 1.0,
      timeScale: 1.0,
      pulseWarn: 0,
      pulseActive: false,
      floatingCrystals: false,
      iceGlide: false,
      starWave: false,
    };
  }
  const p = ow.physics;
  const t = Number.isFinite(timeSec) ? Math.max(0, timeSec) : 0;
  const beatHz = Math.max(60, Math.min(160, Number(bpm) || 96)) / 60;
  const beat = t * beatHz;

  let pulseWarn = 0;
  let pulseActive = false;
  if (p.pulseBeats >= 2) {
    const cyc = beat % p.pulseBeats;
    if (cyc >= p.pulseBeats - 0.5) {
      pulseActive = true;
      pulseWarn = 1;
    } else if (cyc >= p.pulseBeats - 1.5) {
      pulseWarn = (cyc - (p.pulseBeats - 1.5));
    }
  }

  let timeScale = 1.0;
  if (p.timeWave > 0) {
    const amp = Math.min(0.15, p.timeWave);
    timeScale = 1.0 + amp * Math.sin(beat * Math.PI * 0.5);
  }

  return {
    active: true,
    gravity: p.gravity,
    jump: p.jump,
    friction: p.friction,
    timeScale,
    pulseWarn,
    pulseActive,
    floatingCrystals: ow.id === "crystal-abyss",
    iceGlide: p.friction < 0.6,
    starWave: p.timeWave > 0,
  };
}

export function createReturnBuff(reward, durationS = 10) {
  const kind = (reward === "shield" || reward === "boost" || reward === "starlight") ? reward : "magnet";
  const dur = Math.max(4, Math.min(20, Number(durationS) || 10));
  return { active: true, kind, total: dur, left: dur };
}

export function tickReturnBuff(buff, dtSec) {
  if (!buff || !buff.active) return { active: false, kind: "", left: 0, ratio: 0 };
  const dt = Math.max(0, Math.min(0.25, Number(dtSec) || 0));
  buff.left = Math.max(0, buff.left - dt);
  if (buff.left <= 0) buff.active = false;
  return {
    active: buff.active,
    kind: buff.kind,
    left: buff.left,
    ratio: buff.total > 0 ? buff.left / buff.total : 0,
  };
}

export function returnBuffLabel(buff, lang) {
  if (!buff || !buff.active) return "";
  const zh = lang === "zh";
  const sec = Math.ceil(buff.left) + "s";
  if (buff.kind === "shield") return zh ? ("熔火护盾 · " + sec) : ("Ember Shield · " + sec);
  if (buff.kind === "boost") return zh ? ("极光加速 · " + sec) : ("Aurora Boost · " + sec);
  if (buff.kind === "starlight") return zh ? ("星辉磁力 · " + sec) : ("Starlight Aura · " + sec);
  return zh ? ("星晶磁铁 · " + sec) : ("Crystal Magnet · " + sec);
}

export function otherworldObjectiveBanner(biomeId, collected, goal, lang) {
  const ow = otherworldById(biomeId);
  if (!ow) return "";
  const zh = lang === "zh";
  const g = goal || (ow.otherworld ? ow.otherworld.goal : 5);
  const c = Math.max(0, Math.min(g, collected | 0));
  if (c >= g) {
    return zh ? (ow.zh + " · 异界星集齐，返回主世界！") : (ow.en + " · Stars gathered, returning!");
  }
  return zh ? (ow.zh + " · 收集异界星 " + c + "/" + g) : (ow.en + " · Otherworld Stars " + c + "/" + g);
}
