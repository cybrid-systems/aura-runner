// Readability of danger and reward, plus the old pink-garden fog cap.
//
// The numbers below are authored swatches. They are not a framebuffer
// sample and not a device playtest. The fog mix is the mesh curve
// (1 - exp(-dist * 0.0055)), capped by min(fog amount, 0.38), then
// multiplied by (1 - 0.82 * emit). The distances are 6 m, 18 m, and
// 36 m. Aura stores those three uncapped bases as 0.032461, 0.094257,
// and 0.179630.
//
// A cell fails when the CIE76 ΔE of a fogged mark against the fogged
// road, or against the fog colour, is under 10. WCAG relative luminance
// and the shortest HSL hue arc (0..0.5) are printed with the matrix.
// They are not the fail line. A shared hue with a large lightness gap
// still reads. A hue-only red/green split fails the deuteranopia floor.
// A copied swatch has ΔE 0. Grey (saturation under 0.08) reports a hue
// gap of half a turn so luminance carries that split; that half turn
// must not let an OR of luma and hue pass a grey mark on a grey road.
//
// Deuteranopia is the Machado 2009 severity-1 matrix on linear sRGB.
// Each fogged danger has to stay 0.08 relative luminance away from the
// fogged coin. Kind 5 is the reward disc and kind 8 is the gate bar, so
// the split is not red versus green alone.
//
// Sky saturation is HSV (max-min)/max of the zenith, capped at 0.82.
// Far props move smoothstep(18 m, 36 m) * 0.55 of the way toward luma
// 0.2126/0.7152/0.0722. The 0.72 saturation cap applies at 36 m. At
// 18 m the pull is 0, so a raw roof is not failed there.
//
// Measured on the built-in worlds when this floor was set: ΔE 13.9
// (city hurdle at 36 m), deuteranopia 0.107 (space/day gate at 36 m),
// sky 0.71 (Xi'an), far props 0.58 (Beijing wall). grade.mjs
// DELTA_E_MIN 35 is the player-versus-track contract, not this floor.
import { readFileSync } from "node:fs";
import {
  CITY_STYLES,
  NAMED_CITIES,
  acceptSpec,
  dressMileage,
  dressPalette,
  fogStrength,
  mixRgb,
  obstacleFog,
  palette,
  transitionPalette,
} from "../web/render.mjs";
import {
  DISTS,
  MARKS,
  READ_DE,
  READ_DEUTAN,
  READ_FAR,
  READ_SKY,
  farChroma,
  fogMix,
  markView,
  pairDeutan,
  sat,
} from "../web/read.mjs";

const BIOMES = ["garden", "city", "space", "coast"];
const MOODS = ["day", "night", "sunset", "neon"];
const AURA_BASE = { 6: 0.032461, 18: 0.094257, 36: 0.179630 };

const pink = {
  sky: [0.95, 0.45, 0.55],
  ground: [0.35, 0.72, 0.32],
  flower: "tulip",
  light: 0.9,
  fog: 0.95,
};
const pal = palette(0, pink);
const dist = 36;
const fogT = fogStrength(dist, pink.fog);
const gateFog = obstacleFog(dist, pink.fog, 0.78);
const potFog = obstacleFog(dist, pink.fog, 0.48);
const gate = mixRgb(pal.gate, pal.fog, gateFog);
const pot = mixRgb(pal.pot, pal.fog, potFog);
const old = Math.min(1, 1 - Math.exp(-dist * 0.028) + 0.35 * Math.max(0, Math.min(1, (dist - 28) / 30)));

if (!(fogT <= 0.38)) throw new Error("fog cap failed " + fogT);
if (!(gateFog < 0.2)) throw new Error("gate still lost in fog " + gateFog);
if (!(potFog < 0.25)) throw new Error("pot still lost in fog " + potFog);
if (!(gate[0] - gate[2] > 0.35)) throw new Error("gate no longer reads orange " + gate);
if (!(pot[0] - pot[2] > 0.28)) throw new Error("pot no longer reads warm " + pot);
if (!(old > 0.7 && fogT < old * 0.55)) throw new Error("haze was not reduced");
if (!(pal.fogAmt === 0.95)) throw new Error("scene fog was rewritten before the cap");

if (MARKS.coin.kind !== 5 || MARKS.gate.kind !== 8 || MARKS.coin.kind === MARKS.gate.kind) {
  throw new Error("reward disc and gate bar no longer differ");
}
if (!(READ_DE === 10 && READ_DEUTAN === 0.08 && READ_SKY === 0.82 && READ_FAR === 0.72)) {
  throw new Error("readability floors moved");
}
for (const d of DISTS) {
  const base = 1 - Math.exp(-d * 0.0055);
  if (Math.abs(base - AURA_BASE[d]) > 1e-4) throw new Error("fog base drifted " + d + " " + base);
  if (Math.abs(fogMix(d, 1, 0) - Math.min(0.38, base)) > 1e-9) throw new Error("fog mix left the mesh curve");
}
for (const name of Object.keys(MARKS)) {
  const emit = MARKS[name].emit;
  if (Math.abs(obstacleFog(36, 0.95, emit) - fogMix(36, 0.95, emit)) > 1e-9) {
    throw new Error("obstacle fog left the readability mix " + name);
  }
}

function readFail(road, fog, fogAmt, d) {
  let luma = 1;
  let hue = 1;
  for (const name of ["hurdle", "gate", "pot", "coin"]) {
    const row = markView(name, road, fog, fogAmt, d);
    luma = Math.min(luma, row.lumaRoad, row.lumaFog);
    hue = Math.min(hue, row.hueRoad, row.hueFog);
    if (row.deRoad < READ_DE) return { why: `${name} deRoad ${row.deRoad.toFixed(2)}`, de: row.deRoad, luma, hue, deutan: 1 };
    if (row.deFog < READ_DE) return { why: `${name} deFog ${row.deFog.toFixed(2)}`, de: row.deFog, luma, hue, deutan: 1 };
  }
  const pair = pairDeutan(road, fog, fogAmt, d);
  if (pair.gap < READ_DEUTAN) {
    return { why: `${pair.which} deutan ${pair.gap.toFixed(3)}`, de: READ_DE, luma, hue, deutan: pair.gap };
  }
  let de = 99;
  for (const name of ["hurdle", "gate", "pot", "coin"]) {
    const row = markView(name, road, fog, fogAmt, d);
    de = Math.min(de, row.deRoad, row.deFog);
  }
  return { why: "", de, luma, hue, deutan: pair.gap };
}

function skyFail(rgb) {
  const s = sat(rgb);
  return s <= READ_SKY ? "" : `sat ${s.toFixed(3)}`;
}

function farFail(rgb) {
  const s = sat(farChroma(rgb, 36));
  return s <= READ_FAR ? "" : `sat ${s.toFixed(3)}`;
}

const text = readFileSync(new URL("../lib/edsl.aura", import.meta.url), "utf8");
const worlds = [];
const formRe = /\(biome ([a-z][a-z0-9-]*) \(label [^)]+\) \(sky ([0-9.]+) ([0-9.]+) ([0-9.]+) ([0-9.]+) ([0-9.]+) ([0-9.]+)\) \(fog ([0-9.]+) ([0-9.]+) ([0-9.]+) ([0-9.]+)\) \(body [a-z]+\) \(road ([0-9.]+) ([0-9.]+) ([0-9.]+)\) \(curb [0-9.]+ [0-9.]+ [0-9.]+\) \(ground ([0-9.]+) ([0-9.]+) ([0-9.]+)\)/g;
let found;
while ((found = formRe.exec(text))) {
  worlds.push({
    id: found[1],
    sky: [found[2], found[3], found[4]].map(Number),
    fog: [found[8], found[9], found[10]].map(Number),
    amt: Number(found[11]),
    road: [found[12], found[13], found[14]].map(Number),
    ground: [found[15], found[16], found[17]].map(Number),
  });
}
const want = ["garden", "city", "space", "coast", "lava-canyon", "aurora-ice", "candy-clouds",
  "coral-reef", "cyber-rain", "sand-dunes", ...NAMED_CITIES,
  "visit-china", "visit-high", "visit-lake", "visit-canal", "visit-stone", "visit-us", "visit-asia", "visit-palm"];
const have = new Set(worlds.map((row) => row.id));
for (const id of want) {
  if (!have.has(id)) throw new Error("contrast matrix missed " + id);
}

let minDe = 99;
let minDeutan = 99;
let minLuma = 99;
let minHue = 99;
let maxSky = 0;
let maxFar = 0;
function note(row) {
  if (!row) return;
  minDe = Math.min(minDe, row.de);
  minDeutan = Math.min(minDeutan, row.deutan);
  minLuma = Math.min(minLuma, row.luma);
  minHue = Math.min(minHue, row.hue);
}

let cells = 0;
for (const biome of BIOMES) {
  for (const mood of MOODS) {
    const dressed = dressPalette(palette(0, null), biome, mood);
    const zenith = skyFail(dressed.sky0);
    if (zenith) throw new Error(`contrast ${biome}/${mood}/sky ${zenith}`);
    maxSky = Math.max(maxSky, sat(dressed.sky0));
    for (const city of NAMED_CITIES) {
      const style = CITY_STYLES[city];
      if (!style) throw new Error("missing city palette " + city);
      for (const d of DISTS) {
        cells += 1;
        const row = readFail(dressed.path, dressed.fog, dressed.fogAmt, d);
        note(row);
        if (row.why) throw new Error(`contrast ${biome}/${mood}/${city}/${d} ${row.why}`);
        if (d === 36) {
          for (const part of ["wall", "roof", "trim"]) {
            if (!style[part]) continue;
            const why = farFail(style[part]);
            maxFar = Math.max(maxFar, sat(farChroma(style[part], 36)));
            if (why) throw new Error(`contrast ${biome}/${mood}/${city}/36 ${part} ${why}`);
          }
        }
      }
    }
    for (const part of ["grass", "hill", "hill2"]) {
      const why = farFail(dressed[part]);
      maxFar = Math.max(maxFar, sat(farChroma(dressed[part], 36)));
      if (why) throw new Error(`contrast ${biome}/${mood}/${part}/36 ${why}`);
    }
  }
}
if (cells !== BIOMES.length * MOODS.length * NAMED_CITIES.length * DISTS.length) {
  throw new Error("matrix cells " + cells);
}

for (const [id, style] of Object.entries(CITY_STYLES)) {
  if (NAMED_CITIES.includes(id)) continue;
  for (const part of ["wall", "roof", "trim"]) {
    if (!style[part]) continue;
    const why = farFail(style[part]);
    maxFar = Math.max(maxFar, sat(farChroma(style[part], 36)));
    if (why) throw new Error(`contrast ${id}/36 ${part} ${why}`);
  }
}

for (const world of worlds) {
  const zenith = skyFail(world.sky);
  maxSky = Math.max(maxSky, sat(world.sky));
  if (zenith) throw new Error(`contrast ${world.id}/sky ${zenith}`);
  for (const d of DISTS) {
    const row = readFail(world.road, world.fog, world.amt, d);
    note(row);
    if (row.why) throw new Error(`contrast ${world.id}/${d} ${row.why}`);
  }
  const ground = farFail(world.ground);
  maxFar = Math.max(maxFar, sat(farChroma(world.ground, 36)));
  if (ground) throw new Error(`contrast ${world.id}/ground/36 ${ground}`);
}

// A fog painted as the coin is ΔE 0. The road stays off the old
// near-obstacle epsilon, so only the new floor rejects it.
const coinFog = [1, 0.84, 0.32];
const fairRoad = [0.35, 0.32, 0.28];
const coinRow = readFail(fairRoad, coinFog, 0.22, 6);
if (!coinRow.why) throw new Error("coin-coloured fog still reads");
const garden = worlds.find((row) => row.id === "garden");
const clear = readFail(garden.road, garden.fog, garden.amt, 36);
if (clear.why) throw new Error("garden failed " + clear.why);

const MARK_KEYS = ["hurdle", "hurdleTop", "gate", "coin", "pot", "potRim"];
function marksMoved(a, b) {
  for (const k of MARK_KEYS) {
    const av = a[k];
    const bv = b[k];
    if (!av || !bv || av.length !== bv.length || av.some((n, i) => n !== bv[i])) return k;
  }
  return "";
}

function checkTransition(label, from, to) {
  const ends = marksMoved(from, to);
  if (ends) throw new Error(`transition endpoints differ on ${label} ${ends}`);
  for (const u of [0.25, 0.5, 0.75]) {
    const mixed = transitionPalette(from, to, u);
    const moved = marksMoved(from, mixed);
    if (moved) throw new Error(`transition ${label} @${u} recolored ${moved}`);
    const zenith = skyFail(mixed.sky0);
    if (zenith) throw new Error(`transition ${label} @${u} sky ${zenith}`);
    maxSky = Math.max(maxSky, sat(mixed.sky0));
    for (const part of ["grass", "hill", "hill2"]) {
      if (!mixed[part]) continue;
      const why = farFail(mixed[part]);
      maxFar = Math.max(maxFar, sat(farChroma(mixed[part], 36)));
      if (why) throw new Error(`transition ${label} @${u} ${part} ${why}`);
    }
    for (const d of DISTS) {
      const row = readFail(mixed.path, mixed.fog, mixed.fogAmt, d);
      note(row);
      if (row.why) throw new Error(`transition ${label} @${u}/${d} ${row.why}`);
    }
  }
}

const bare = palette(0, null);
checkTransition("garden-city", dressPalette(bare, "garden", "day"), dressPalette(bare, "city", "day"));
checkTransition("garden-mood", dressPalette(bare, "garden", "day"), dressPalette(bare, "garden", "night"));
for (const p of [0.25, 0.5, 0.75]) {
  const mixed = dressMileage(42, 1, p, "garden");
  const zenith = skyFail(mixed.sky0);
  if (zenith) throw new Error(`mileage @${p} sky ${zenith}`);
  maxSky = Math.max(maxSky, sat(mixed.sky0));
  for (const d of DISTS) {
    const row = readFail(mixed.path, mixed.fog, mixed.fogAmt, d);
    note(row);
    if (row.why) throw new Error(`mileage @${p}/${d} ${row.why}`);
  }
}
const desert = acceptSpec({
  id: "sand-gate", label: "sand", recipe: "mix",
  sky: [0.86, 0.72, 0.46], horizon: [0.96, 0.78, 0.52], fog: [0.9, 0.78, 0.58], fogAmt: 0.16,
  body: "sun", road: [0.84, 0.68, 0.4], curb: [0.62, 0.46, 0.28], ground: [0.72, 0.58, 0.32],
  surface: "sand", light: 0.84, mood: 0.6, particles: "dust", particleAmt: 0.2,
  props: [{ kind: "cactus", density: 0.2, scale: 1 }],
});
const rainy = acceptSpec({
  id: "rain-tokyo", label: "rain", recipe: "mix",
  sky: [0.46, 0.52, 0.62], horizon: [0.62, 0.66, 0.74], fog: [0.55, 0.6, 0.68], fogAmt: 0.2,
  body: "moon", road: [0.42, 0.4, 0.4], curb: [0.28, 0.26, 0.28], ground: [0.22, 0.28, 0.26],
  surface: "stone", light: 0.7, mood: 0.35, particles: "rain", particleAmt: 0.28,
  props: [{ kind: "tower", density: 0.2, scale: 1 }],
});
if (!desert || !rainy) throw new Error("transition specs were rejected");
checkTransition("voice", dressPalette(bare, "garden", "day", desert), dressPalette(bare, "city", "night", rainy));

console.log(
  `matrix biomes=${BIOMES.length} moods=${MOODS.length} cities=${NAMED_CITIES.length} dists=${DISTS.length}`,
);
console.log(
  `measured de=${minDe.toFixed(2)} deutan=${minDeutan.toFixed(3)} sky=${maxSky.toFixed(3)} far=${maxFar.toFixed(3)} luma=${minLuma.toFixed(4)} hue=${minHue.toFixed(4)}`,
);
console.log(
  `contrast ok fog ${fogT.toFixed(3)} gateFog ${gateFog.toFixed(3)} ` +
  `gate ${gate.map((n) => n.toFixed(2)).join(",")} pot ${pot.map((n) => n.toFixed(2)).join(",")}`,
);
