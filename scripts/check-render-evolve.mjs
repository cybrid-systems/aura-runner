// Regression tests for #186: full-field sceneryIdent transition sensitivity,
// smooth linear-light palette transition, and deterministic intra-level mileage drift.
import {
  WORLD_BLEND_S,
  acceptSpec,
  dressMileage,
  dressPalette,
  palette,
  sceneryIdent,
  transitionPalette,
} from "../web/render.mjs";
import { DISTS, READ_DE, READ_DEUTAN, READ_SKY, markView, pairDeutan, sat } from "../web/read.mjs";

const baseRaw = {
  id: "evo-186",
  label: "Evo 186",
  sky: [0.42, 0.64, 0.90],
  horizon: [0.84, 0.88, 0.94],
  fog: [0.72, 0.80, 0.90],
  fogAmt: 0.18,
  body: "sun",
  road: [0.90, 0.76, 0.50],
  curb: [0.46, 0.34, 0.24],
  ground: [0.36, 0.62, 0.36],
  surface: "grass",
  light: 0.82,
  mood: 0.55,
  particles: "fireflies",
  particleAmt: 0.18,
  props: [{ kind: "tree", density: 0.24, scale: 1.0 }],
  recipe: "mix",
};

const baseSpec = acceptSpec(baseRaw);
if (!baseSpec) throw new Error("baseSpec rejected");
const id0 = sceneryIdent({ spec: baseSpec, biome: baseSpec.id }, false);

// 1. Every visual field mutation must change sceneryIdent so 4.5s transition triggers.
const mutations = [
  ["sky", { sky: [0.58, 0.52, 0.84] }],
  ["horizon", { horizon: [0.94, 0.72, 0.64] }],
  ["fog", { fog: [0.80, 0.68, 0.62] }],
  ["fogAmt", { fogAmt: 0.26 }],
  ["body", { body: "moon" }],
  ["road", { road: [0.74, 0.64, 0.44] }],
  ["curb", { curb: [0.62, 0.48, 0.32] }],
  ["ground", { ground: [0.24, 0.50, 0.48] }],
  ["surface", { surface: "stone" }],
  ["light", { light: 0.68 }],
  ["mood", { mood: 0.82 }],
  ["particles", { particles: "snow" }],
  ["particleAmt", { particleAmt: 0.32 }],
  ["props", { props: [{ kind: "crystal", density: 0.22, scale: 1.05 }] }],
];

for (const [name, patch] of mutations) {
  const mutated = acceptSpec({ ...baseRaw, ...patch });
  if (!mutated) throw new Error("mutated spec rejected: " + name);
  const idM = sceneryIdent({ spec: mutated, biome: mutated.id }, false);
  if (idM === id0) throw new Error("sceneryIdent missed change in: " + name);
}

// 2. Smooth 4.5s linear-light transition between base and mutated palettes.
if (WORLD_BLEND_S !== 4.5) throw new Error("WORLD_BLEND_S changed: " + WORLD_BLEND_S);
const targetSpec = acceptSpec({
  ...baseRaw,
  id: "evo-186-b",
  sky: [0.22, 0.26, 0.56],
  ground: [0.22, 0.42, 0.52],
  road: [0.76, 0.62, 0.48],
});
const p0 = dressPalette(palette(0, null), baseSpec.id, "day", baseSpec);
const p1 = dressPalette(palette(0, null), targetSpec.id, "day", targetSpec);
const pMid = transitionPalette(p0, p1, 0.5);
const pStart = transitionPalette(p0, p1, 0);
const pEnd = transitionPalette(p0, p1, 1);
if (Math.abs(pStart.sky0[0] - p0.sky0[0]) > 1e-6) throw new Error("transition t=0 mismatch");
if (Math.abs(pEnd.sky0[0] - p1.sky0[0]) > 1e-6) throw new Error("transition t=1 mismatch");
if (!(pMid.sky0[0] > Math.min(p0.sky0[0], p1.sky0[0]) && pMid.sky0[0] < Math.max(p0.sky0[0], p1.sky0[0]))) {
  throw new Error("transition t=0.5 not between endpoints");
}

// 3. Pure deterministic intra-level mileage drift for evolved worlds.
const m0 = dressMileage(42, 3, 0.0, baseSpec.id, baseSpec);
const m5 = dressMileage(42, 3, 0.5, baseSpec.id, baseSpec);
const m1 = dressMileage(42, 3, 1.0, baseSpec.id, baseSpec);
const m1Again = dressMileage(42, 3, 1.0, baseSpec.id, baseSpec);
if (JSON.stringify(m1) !== JSON.stringify(m1Again)) throw new Error("dressMileage not deterministic");

const diff01 = Math.abs(m1.sky0[0] - m0.sky0[0]) + Math.abs(m1.sky0[1] - m0.sky0[1]) + Math.abs(m1.sky0[2] - m0.sky0[2]);
const diff05 = Math.abs(m5.sky0[0] - m0.sky0[0]) + Math.abs(m5.sky0[1] - m0.sky0[1]) + Math.abs(m5.sky0[2] - m0.sky0[2]);
if (!(diff01 > 0.03 && diff05 > 0.01 && diff05 < diff01)) {
  throw new Error(`mileage drift not smooth/visible: diff05=${diff05} diff01=${diff01}`);
}

// 4. Readability & sky saturation remain intact across mileage drift.
for (const prog of [0, 0.5, 1.0]) {
  const pal = dressMileage(42, 3, prog, baseSpec.id, baseSpec);
  if (sat(pal.sky0) > READ_SKY) throw new Error("sky saturation exceeded READ_SKY at prog=" + prog);
  for (const d of DISTS) {
    for (const mark of ["hurdle", "gate", "pot", "coin"]) {
      const row = markView(mark, pal.path, pal.fog, pal.fogAmt, d);
      if (row.deRoad < READ_DE || row.deFog < READ_DE) {
        throw new Error(`contrast regression at prog=${prog} d=${d} mark=${mark}`);
      }
    }
    const pair = pairDeutan(pal.path, pal.fog, pal.fogAmt, d);
    if (pair.gap < READ_DEUTAN) {
      throw new Error(`deutan regression at prog=${prog} d=${d}`);
    }
  }
}

console.log("render evolve ok mutations=" + mutations.length + " drift=" + diff01.toFixed(3));
