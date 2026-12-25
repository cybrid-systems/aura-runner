// Hero base styles, refined 3D/2D rendering, and EDSL decoration gate.
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  DEFAULT_HERO_FORM,
  HERO_DECOR_IDS,
  HERO_STYLE_IDS,
  acceptHeroSpec,
  drawHero2D,
  drawHero3D,
  formatHeroEdsl,
  heroDecorLabel,
  heroStyleLabel,
  parseHeroEdsl,
  resolveHeroLook,
} from "../web/hero.mjs";
import { OTHERWORLDS } from "../web/portal.mjs";
import { acceptSpec, dressPalette, dressedMotionTransform, palette, rotateLocalOffset } from "../web/render.mjs";

let checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}

function makeSpot() {
  return (ds, dlat) => ({ x: dlat, z: ds });
}

function makeMock2D() {
  const ops = [];
  let depth = 0;
  return {
    ops,
    get depth() { return depth; },
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    save() { depth++; ops.push("save"); },
    restore() { depth--; ops.push("restore"); },
    translate() { ops.push("translate"); },
    beginPath() { ops.push("beginPath"); },
    closePath() { ops.push("closePath"); },
    moveTo() { ops.push("moveTo"); },
    lineTo() { ops.push("lineTo"); },
    arc() { ops.push("arc"); },
    ellipse() { ops.push("ellipse"); },
    fill() { ops.push("fill"); },
    stroke() { ops.push("stroke"); },
    fillRect() { ops.push("fillRect"); },
  };
}

// 1. Base styles metadata & i18n
ok(HERO_STYLE_IDS.length === 5, "5 base hero styles");
ok(HERO_DECOR_IDS.length === 8, "8 EDSL decoration kinds");
for (const id of HERO_STYLE_IDS) {
  const zh = heroStyleLabel(id, "zh");
  const en = heroStyleLabel(id, "en");
  ok(zh && en && zh !== en, "style i18n " + id);
}
for (const id of HERO_DECOR_IDS) {
  const zh = heroDecorLabel(id, "zh");
  const en = heroDecorLabel(id, "en");
  ok(zh && en && zh !== en, "decor i18n " + id);
}

// 2. Render all 5 base styles in 3D & 2D; verify valid geometry, finite numbers, distinct silhouettes
const sigs3D = new Set();
const palGarden = dressPalette(palette(0, null), "garden", "day");
for (const style of HERO_STYLE_IDS) {
  const look = resolveHeroLook({ baseStyle: style, pal: palGarden });
  const parts = [];
  const push = (x, y, z, sx, sy, sz, shape, rgb, rough, emit, yaw, metal, sheen) => {
    ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z), style + " finite pos");
    ok(sx > 0 && sy > 0 && sz > 0, style + " positive size");
    ok(shape >= 0 && shape <= 5, style + " valid shape " + shape);
    ok(Array.isArray(rgb) && rgb.length === 3 && rgb.every((v) => v >= 0 && v <= 1), style + " valid rgb");
    parts.push({ shape, sx, sy, sz, metal });
  };
  const count = drawHero3D(push, {
    spot: makeSpot(),
    py: 0,
    floorY: 0,
    pScale: 1,
    sliding: false,
    air: false,
    squash: 1,
    widen: 1,
    leanLat: 0.05,
    posture: 0.02,
    swing: 0.5,
    stride: 0.6,
    pulse: 0.2,
    speed: 10,
    time: 1.2,
    reduced: false,
    look,
    spin: 0,
  });
  ok(count >= 40 && count <= 110, style + " refined 3D part count=" + count);
  sigs3D.add(parts.map((p) => p.shape).join(","));

  const ctx2d = makeMock2D();
  const ops2d = drawHero2D(ctx2d, { cx: 200, hy: 220, pScale: 1, sliding: false, time: 1.2, reduced: false, look });
  ok(ops2d >= 6, style + " 2D draw ops=" + ops2d);
  ok(ctx2d.depth === 0, style + " 2D save/restore balanced");
}
ok(sigs3D.size >= 4, "distinct 3D geometry signatures across styles (" + sigs3D.size + ")");

// 3. All 8 decorations individually & stacked (4 at once), plus animation over time
for (const kind of HERO_DECOR_IDS) {
  const look = resolveHeroLook({
    baseStyle: "lumen",
    customHero: { style: "keep", decor: [{ kind, scale: 1.1, intensity: 1.0, color: [0.4, 0.9, 1.0] }] },
    pal: palGarden,
  });
  const snapAt = (t, reduced = false) => {
    const pts = [];
    drawHero3D((x, y, z) => pts.push([x, y, z]), {
      spot: makeSpot(), py: 0, floorY: 0, pScale: 1, sliding: false, air: false,
      squash: 1, widen: 1, leanLat: 0, posture: 0, swing: Math.sin(t * 9), stride: Math.cos(t * 9),
      pulse: 0, speed: 12, time: t, reduced, look, spin: 0,
    });
    return pts;
  };
  const a = snapAt(0.1, false);
  const b = snapAt(0.55, false);
  const baseOnly = [];
  drawHero3D((x, y, z) => baseOnly.push([x, y, z]), {
    spot: makeSpot(), py: 0, floorY: 0, pScale: 1, sliding: false, air: false,
    squash: 1, widen: 1, leanLat: 0, posture: 0, swing: 0, stride: 0,
    pulse: 0, speed: 12, time: 0.1, reduced: false, look: resolveHeroLook({ baseStyle: "lumen", pal: palGarden }), spin: 0,
  });
  ok(a.length > baseOnly.length, "decor " + kind + " adds 3D parts (" + a.length + " > " + baseOnly.length + ")");
  const moved = a.some((p, i) => b[i] && Math.hypot(p[0] - b[i][0], p[1] - b[i][1], p[2] - b[i][2]) > 0.005);
  ok(moved, "decor " + kind + " animates over time");

  const ctx2d = makeMock2D();
  const ops2d = drawHero2D(ctx2d, { cx: 200, hy: 220, pScale: 1, sliding: false, time: 0.5, reduced: false, look });
  ok(ops2d >= 7 && ctx2d.depth === 0, "decor " + kind + " renders in 2D");
}

// 4. Stacked 4 decorations + sliding + jumping + portal scaling compatibility
const stackedLook = resolveHeroLook({
  baseStyle: "knight",
  customHero: {
    style: "knight",
    decor: [
      { kind: "cape", scale: 1.0, intensity: 0.9 },
      { kind: "wings", scale: 1.1, intensity: 1.0 },
      { kind: "halo", scale: 1.0, intensity: 0.95 },
      { kind: "orbit", scale: 1.0, intensity: 0.9 },
    ],
  },
  pal: palGarden,
});
for (const pose of [
  { name: "run", sliding: false, air: false, pScale: 1 },
  { name: "jump", sliding: false, air: true, pScale: 1 },
  { name: "slide", sliding: true, air: false, pScale: 1 },
  { name: "portal-fall", sliding: false, air: false, pScale: 0.28 },
]) {
  let n = 0;
  drawHero3D(() => { n++; }, {
    spot: makeSpot(), py: pose.air ? 1.2 : 0, floorY: 0, pScale: pose.pScale,
    sliding: pose.sliding, air: pose.air, squash: 1, widen: 1, leanLat: 0.1,
    posture: 0, swing: 0.4, stride: 0.5, pulse: 0, speed: 11, time: 2.0, reduced: false,
    look: stackedLook, spin: pose.pScale < 1 ? 3.1 : 0,
  });
  ok(n >= 50 && n <= 170, "stacked 4-decor " + pose.name + " budget ok (" + n + ")");
}

// 5. EDSL parsing, formatting round-trip, and rejection
const defParsed = parseHeroEdsl(DEFAULT_HERO_FORM);
ok(defParsed.ok && defParsed.spec.style === "lumen" && defParsed.spec.decor.length === 2, "DEFAULT_HERO_FORM parses");
const rt = parseHeroEdsl(formatHeroEdsl(defParsed.spec));
ok(rt.ok && rt.form === defParsed.form, "formatHeroEdsl round-trip stable");

ok(!parseHeroEdsl("(hero unknown-style)").ok, "reject unknown style");
ok(!parseHeroEdsl("(hero lumen (decor (unknown 1.0 0.9)))").ok, "reject unknown decor");
ok(!parseHeroEdsl("(hero lumen (decor (halo 1.0 0.9) (halo 1.0 0.9)))").ok, "reject duplicate decor");
ok(!parseHeroEdsl("(hero lumen (decor (cape 1.0 0.9) (scarf 1.0 0.9) (halo 1.0 0.9) (crown 1.0 0.9) (wings 1.0 0.9)))").ok, "reject >4 decor");
ok(!parseHeroEdsl("(hero lumen (primary 0.01 0.01 0.01))").ok, "reject too-dark primary");
ok(acceptHeroSpec({ style: "kitsune", decor: [{ kind: "scarf", scale: 1.0, intensity: 0.9 }] }) !== null, "acceptHeroSpec valid");
ok(acceptHeroSpec({ style: "invalid" }) === null, "acceptHeroSpec invalid");

// 6. Otherworld specs & acceptSpec backward compatibility
ok(OTHERWORLDS.length === 4, "4 otherworlds");
for (const ow of OTHERWORLDS) {
  const sp = acceptSpec(ow.spec);
  ok(sp && sp.hero && sp.hero.style === "keep" && sp.hero.decor.length >= 2, "otherworld " + ow.id + " spec.hero valid");
  const merged = resolveHeroLook({ baseStyle: "mecha", worldHero: sp.hero, pal: dressPalette(palette(0, null), ow.id, ow.mood, sp) });
  ok(merged.style === "mecha" && merged.decor.length >= 2, "otherworld " + ow.id + " keeps player style + applies decor");
}
const legacySpec = acceptSpec({
  id: "legacy-meadow",
  label: "Legacy",
  recipe: "mix",
  sky: [0.3, 0.6, 0.95],
  horizon: [0.8, 0.9, 0.98],
  fog: [0.7, 0.85, 0.95],
  fogAmt: 0.14,
  body: "sun",
  road: [0.45, 0.42, 0.36],
  curb: [0.8, 0.72, 0.56],
  ground: [0.3, 0.62, 0.28],
  surface: "grass",
  light: 0.9,
  mood: 0.5,
  particles: "fireflies",
  particleAmt: 0.15,
  props: [{ kind: "tree", density: 0.2, scale: 1.0 }],
});
ok(legacySpec && !legacySpec.hero, "legacy spec without hero stays backward compatible");

// 7. HTML/CSS UI wiring check
const html = fs.readFileSync("web/index.html", "utf8");
const css = fs.readFileSync("web/style.css", "utf8");
ok(html.includes('id="hero-pick"') && html.includes('id="hero-btn"') && html.includes('id="hero-menu"'), "index.html has hero picker");
ok(html.includes('id="hero-form"') && html.includes('id="hero-edit"') && html.includes('id="hero-apply"'), "index.html has Hero EDSL editor");
ok(css.includes("#hero-pick") && css.includes("#hero-btn") && css.includes("#hero-menu"), "style.css styles hero picker");


// ---------------------------------------------------------------------------
// 8. 人体工学 FK 骨骼与物理规律门禁
// ---------------------------------------------------------------------------
import { buildHeroPose, heroChainSnapshot, resetHeroPhysics, HERO_RIG_LIMITS } from "../web/hero.mjs";
{
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const look = resolveHeroLook({ baseStyle: "lumen", customHero: { style: "keep", decor: [{ kind: "cape", scale: 1, intensity: 1 }, { kind: "scarf", scale: 1, intensity: 1 }] } });
  const draw = (o) => { let n = 0; const parts = []; drawHero3D((...a) => { n++; parts.push(a); }, { spot: (ds, dl) => ({ x: dl, z: ds }), py: 0.08, look, speed: 10, ...o }); return { n, parts }; };
  const run = (frames, o, dt = 1 / 60, t0 = 0) => { let p = null; let t = t0; for (let i = 0; i < frames; i++) { t += dt; p = buildHeroPose({ time: t, speed: 10, ...o }); draw({ time: t, ...o }); } return { p, t }; };

  // 8.1 关节连续性与 ROM：多种姿态、多帧
  const scenarios = [
    { name: "run", o: {} },
    { name: "fast", o: { speed: 16 } },
    { name: "bank", o: { leanLat: -0.22 } },
    { name: "air-rise", o: { air: true, vy: 5 } },
    { name: "air-fall", o: { air: true, vy: -6 } },
    { name: "slide", o: { sliding: true } },
    { name: "uphill", o: { posture: 0.12 } },
  ];
  for (const sc of scenarios) {
    resetHeroPhysics();
    let worst = 0;
    let t = 0;
    for (let i = 0; i < 48; i++) {
      t += 1 / 60;
      const p = buildHeroPose({ time: t, speed: 10, ...sc.o });
      const gaps = [
        dist(p.pelvis, p.waist), dist(p.waist, p.chest), dist(p.chest, p.neck), dist(p.neck, p.head),
      ];
      ok(Math.abs(gaps[0] - 0.13) < 1e-6 && Math.abs(gaps[1] - 0.13) < 1e-6, sc.name + " spine segment lengths fixed");
      for (const l of p.legs) {
        const hip = l.hipJoint;
        ok(Math.abs(dist(hip, l.knee) - 0.25) < 1e-6, sc.name + " thigh length");
        ok(Math.abs(dist(l.knee, l.ankle) - 0.25) < 1e-6, sc.name + " shin length");
        ok(dist(p.pelvis, hip) < 0.14, sc.name + " hip attached to pelvis");
        ok(dist(l.ankle, l.heel) < 0.12 && dist(l.ankle, l.toe) < 0.18, sc.name + " foot attached to ankle");
        // 膝只向后屈曲：大腿→小腿的矢状面叉积 <= 0
        const tz = l.knee.z - hip.z, ty = l.knee.y - hip.y;
        const sz = l.ankle.z - l.knee.z, sy = l.ankle.y - l.knee.y;
        const cross = tz * sy - ty * sz;
        ok(cross <= 1e-6, sc.name + " knee bends backward only (cross=" + cross.toFixed(4) + ")");
        ok(l.kneeFlex >= -1e-9 && l.kneeFlex <= HERO_RIG_LIMITS.kneeMax + 1e-9, sc.name + " knee within ROM");
        for (const q of [hip, l.knee, l.ankle, l.heel, l.toe]) ok(Number.isFinite(q.x + q.y + q.z), sc.name + " finite leg");
      }
      for (const a of p.arms) {
        ok(Math.abs(dist(a.shoulder, a.elbow) - 0.19) < 1e-6, sc.name + " upper arm length");
        ok(Math.abs(dist(a.elbow, a.hand) - 0.18) < 1e-6, sc.name + " forearm length");
        ok(dist(p.chest, a.shoulder) < 0.3, sc.name + " shoulder attached to chest");
        const uz = a.elbow.z - a.shoulder.z, uy = a.elbow.y - a.shoulder.y;
        const fz = a.hand.z - a.elbow.z, fy = a.hand.y - a.elbow.y;
        const cross = uz * fy - uy * fz;
        ok(cross >= -1e-6, sc.name + " elbow bends forward only (cross=" + cross.toFixed(4) + ")");
        ok(a.elbowFlex >= -1e-9 && a.elbowFlex <= HERO_RIG_LIMITS.elbowMax + 1e-9, sc.name + " elbow within ROM");
      }
      void worst;
    }
  }

  // 8.2 跑步支撑脚接地：不穿入路面、不悬空
  resetHeroPhysics();
  {
    let t = 0;
    let stanceSeen = 0;
    let flightFrames = 0;
    const pelvisYs = [];
    for (let i = 0; i < 120; i++) {
      t += 1 / 60;
      const p = buildHeroPose({ time: t, speed: 10 });
      const stance = p.legs.filter((l) => l.stance);
      if (stance.length) {
        stanceSeen++;
        const sole = Math.min(...stance.map((l) => l.soleY));
        ok(Math.abs(sole) < 1e-6, "stance sole on road (sole=" + sole + ")");
      } else flightFrames++;
      for (const l of p.legs) ok(l.soleY >= -1e-6, "no foot penetrates road");
      pelvisYs.push(p.pelvis.y);
    }
    ok(stanceSeen > 60, "stance phases observed");
    ok(flightFrames > 0, "running has flight phases");
    const range = Math.max(...pelvisYs) - Math.min(...pelvisYs);
    ok(range > 0.02 && range < 0.14, "pelvis bob in running range " + range.toFixed(3));
  }

  // 8.3 落地缓冲：落地瞬间屈膝，随后弹性恢复
  resetHeroPhysics();
  {
    let r0 = run(30, {});
    let t = r0.t;
    for (let i = 0; i < 18; i++) { t += 1 / 60; buildHeroPose({ time: t, speed: 10, air: true, vy: 5 - i * 0.6 }); }
    t += 1 / 60;
    const landed = buildHeroPose({ time: t, speed: 10 });
    ok(landed.land > 0.3, "landing compression starts " + landed.land.toFixed(3));
    const kneeLand = Math.max(...landed.legs.map((l) => l.kneeFlex));
    let later = landed;
    for (let i = 0; i < 40; i++) { t += 1 / 60; later = buildHeroPose({ time: t, speed: 10 }); }
    ok(later.land < 0.05, "landing compression recovers " + later.land.toFixed(3));
    ok(kneeLand > Math.max(...later.legs.map((l) => l.kneeFlex)) || landed.pelvis.y < later.pelvis.y + 0.2, "landing flexes knees");
    ok(Math.abs(landed.lowestSole) < 1e-6, "landing keeps feet grounded");
  }

  // 8.4 换道头部前庭稳定补偿
  resetHeroPhysics();
  {
    const { p } = run(20, { leanLat: -0.22 });
    ok(Math.abs(p.bank) > 0.2, "lane change banks body");
    ok(Math.abs(p.headRoll) < Math.abs(p.bank) * 0.5, "head stays more level than torso");
    const q = run(20, { leanLat: 0.22 }, 1 / 60, 1).p;
    ok(Math.sign(q.bank) === -Math.sign(p.bank), "bank follows lane change direction");
  }

  // 8.5 披风/围巾：高速前进向后飘，下坠气流向上翻卷
  for (const kind of ["cape", "scarf"]) {
    resetHeroPhysics();
    let t = 0;
    for (let i = 0; i < 150; i++) { t += 1 / 60; draw({ time: t, speed: 14 }); }
    let pts = heroChainSnapshot(kind);
    const root = pts[0];
    const tip = pts[pts.length - 1];
    ok(tip.z < root.z - 0.3, kind + " streams backward at speed (dz=" + (tip.z - root.z).toFixed(3) + ")");
    const runTipY = tip.y - root.y;
    for (let i = 0; i < 45; i++) { t += 1 / 60; draw({ time: t, speed: 6, air: true, vy: -8 }); }
    pts = heroChainSnapshot(kind);
    const fallTipY = pts[pts.length - 1].y - pts[0].y;
    ok(fallTipY > runTipY + 0.15, kind + " lifts upward while falling (" + runTipY.toFixed(3) + " -> " + fallTipY.toFixed(3) + ")");
    for (let i = 1; i < pts.length; i++) ok(dist(pts[i], pts[i - 1]) < 0.3, kind + " chain stays connected");
  }

  // 8.6 跨刷新率一致：30fps 与 120fps 同样时长后落地恢复接近
  {
    const settle = (dt) => {
      resetHeroPhysics();
      let t = 0;
      for (let i = 0; i < Math.round(0.5 / dt); i++) { t += dt; buildHeroPose({ time: t, speed: 10 }); }
      for (let i = 0; i < Math.round(0.3 / dt); i++) { t += dt; buildHeroPose({ time: t, speed: 10, air: true, vy: -6 }); }
      for (let i = 0; i < Math.round(0.15 / dt); i++) { t += dt; buildHeroPose({ time: t, speed: 10 }); }
      return buildHeroPose({ time: t, speed: 10 }).land;
    };
    const a = settle(1 / 30);
    const b = settle(1 / 120);
    ok(Math.abs(a - b) < 0.12, "landing recovery consistent across refresh rates " + a.toFixed(3) + " vs " + b.toFixed(3));
  }

  // 8.7 实例预算与 Canvas2D 同步
  resetHeroPhysics();
  {
    let maxN = 0;
    let t = 0;
    for (const style of HERO_STYLE_IDS) {
      const lk = resolveHeroLook({ baseStyle: style, customHero: { style, decor: [{ kind: "cape", scale: 1, intensity: 1 }, { kind: "wings", scale: 1, intensity: 1 }, { kind: "orbit", scale: 1, intensity: 1 }, { kind: "halo", scale: 1, intensity: 1 }] } });
      for (let i = 0; i < 30; i++) {
        t += 1 / 60;
        let n = 0;
        drawHero3D(() => { n++; }, { spot: (ds, dl) => ({ x: dl, z: ds }), py: 0.08, look: lk, speed: 12, time: t });
        maxN = Math.max(maxN, n);
        const c2 = makeMock2D();
        const ops = drawHero2D(c2, { cx: 200, hy: 220, pScale: 1, time: t, speed: 12, look: lk });
        ok(ops >= 10 && c2.depth === 0, style + " 2D rig draws balanced");
      }
    }
    ok(maxN < 200, "hero instances within budget " + maxN);
    console.log("hero max instances", maxN);
  }
}



// 9. Wave 2A action states: double-jump tuck, near-miss bank, hurt stagger, fever sprint
resetHeroPhysics();
{
  const pRun = buildHeroPose({ time: 0.4, speed: 10, noStep: true });
  const pFever = buildHeroPose({ time: 0.4, speed: 10, fever: 1, noStep: true });
  ok(pFever.leanFwd > pRun.leanFwd, "fever sprint increases forward lean");
  const pHurt = buildHeroPose({ time: 0.4, speed: 10, hurtFlash: 0.8, noStep: true });
  ok(pHurt.leanFwd < pRun.leanFwd, "hurt stagger tilts torso slightly back");
  ok(pHurt.lowestSole >= -1e-6, "hurt stagger keeps feet grounded");
  const pNear = buildHeroPose({ time: 0.4, speed: 10, nearFlash: 1, nearSide: 1, noStep: true });
  ok(pNear.bank > pRun.bank, "near-miss evade banks away from hazard");
  const pJ1 = buildHeroPose({ time: 0.4, speed: 10, air: true, vy: 5, jumpCount: 1, noStep: true });
  const pJ2 = buildHeroPose({ time: 0.4, speed: 10, air: true, vy: 5, jumpCount: 2, noStep: true });
  ok(pJ2.tuck === 1 && pJ1.tuck === 0, "double jump engages tuck pose");
  ok(pJ2.legs[1].kneeFlex > pJ1.legs[1].kneeFlex, "double jump tucks trailing knee higher");
  for (const l of pJ2.legs) ok(l.kneeFlex <= HERO_RIG_LIMITS.kneeMax + 1e-9, "tuck knee stays within ROM");
}


// 10. Wave 2B dressed hero motion & local curve rotation
{
  const rot0 = rotateLocalOffset(0.3, 0.5, 0);
  ok(Math.abs(rot0.x - 0.3) < 1e-6 && Math.abs(rot0.z - 0.5) < 1e-6, "zero yaw preserves local offset");
  const rot90 = rotateLocalOffset(0, 1, Math.PI / 2);
  ok(Math.abs(rot90.x - 1) < 1e-6 && Math.abs(rot90.z) < 1e-6, "90deg yaw rotates forward local z to +x");
  const dRun = dressedMotionTransform({ time: 0.15, speed: 10, air: false, sliding: false });
  const dAir = dressedMotionTransform({ time: 0.15, speed: 10, air: true, sliding: false });
  const dSlide = dressedMotionTransform({ time: 0.15, speed: 10, air: false, sliding: true });
  ok(dAir.sy > 1.05, "dressed air stretches vertically");
  ok(dSlide.sy < 0.7 && dSlide.sz > 1.1, "dressed slide crouches low and elongates");
  ok(dRun.bobY >= 0 && dRun.bobY <= 0.1, "dressed run bobs within bounds");
}

console.log("check-hero ok (" + checks + "/" + checks + " checks passed)");
