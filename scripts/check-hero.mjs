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
import { acceptSpec, dressPalette, palette } from "../web/render.mjs";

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
  ok(count >= 12 && count <= 30, style + " refined 3D part count=" + count);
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
  ok(n >= 24 && n <= 65, "stacked 4-decor " + pose.name + " budget ok (" + n + ")");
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

console.log("check-hero ok (" + checks + "/" + checks + " checks passed)");
