// Distant scenery and camera language.
// Far-scenery weights ride on the palette, so a world blend crossfades the
// silhouette. Fever pulls the eye back; a finished level swings it sideways
// and returns. Reduced motion keeps the base camera. None of this moves
// the runner or changes the physics.
import { readFileSync } from "node:fs";
import {
  CITY_STYLES,
  CLEAR_CAM_S,
  FEVER_CAM_BACK,
  cameraLanguage,
  dressPalette,
  farWeights,
  palette,
  transitionPalette,
} from "../web/render.mjs";

let failed = 0;
function check(name, ok) {
  if (!ok) {
    failed += 1;
    console.error("fail", name);
  } else {
    console.log("ok", name);
  }
}

const base = palette(0, null);
const garden = dressPalette(base, "garden", "day", null);
const city = dressPalette(base, "city", "day", null);
const space = dressPalette(base, "space", "night", null);
const paris = { biome: "paris", custom: 1, stars: 0, props: [] };
check("garden far hills", garden.far && garden.far[0] === 1 && garden.far[1] === 0 && garden.far[2] === 0);
check("city far skyline", city.far && city.far[1] === 1);
check("paris far skyline", farWeights(paris)[1] === 1 && !!CITY_STYLES.paris);
check("space far isles", space.far && space.far[2] === 1);
check("weights sum to one", [garden, city, space].every((p) => Math.abs(p.far[0] + p.far[1] + p.far[2] - 1) < 1e-9));
check("farWeights matches dressed", farWeights(garden)[0] === garden.far[0]);

const mid = transitionPalette(garden, city, 0.5);
check("blend keeps far", Array.isArray(mid.far) && mid.far.length === 3);
check("blend crossfades hills to skyline", mid.far[0] > 0.2 && mid.far[0] < 0.8 && mid.far[1] > 0.2 && mid.far[1] < 0.8);
const end = transitionPalette(garden, city, 1);
check("blend end is the city skyline", end.far[1] === 1 && end.far[0] === 0);

const src = readFileSync(new URL("../web/render.mjs", import.meta.url), "utf8");
const sky = src.slice(src.indexOf("const SKY_FS"), src.indexOf("const MESH_VS"));
check("sky stands the far layers on the ground edge", sky.includes("float hz = 0.318;") && sky.includes("uniform vec3 uFar;"));
check("sky no longer hides ridges under the road", !sky.includes("float h1 = 0.16 + 0.03 * sin"));
check("day clouds are stronger than the old wash", sky.includes("cloudAmt") && !sky.includes("puff * band * 0.04"));

let st = null;
let step = cameraLanguage(st, { fever: false, level: 1, dt: 1 / 60, reduced: false });
st = step.state;
check("base camera has no offset", step.back === 0 && step.side === 0 && step.fov === 0);
for (let i = 0; i < 90; i++) {
  step = cameraLanguage(st, { fever: true, level: 1, dt: 1 / 60, reduced: false });
  st = step.state;
}
check("fever pulls the eye back", step.back > FEVER_CAM_BACK * 0.95 && step.lift > 0 && step.fov > 0);
check("fever does not swing sideways", Math.abs(step.side) < 1e-9);

step = cameraLanguage(st, { fever: true, level: 2, dt: 1 / 60, reduced: false });
st = step.state;
let peak = Math.abs(step.side);
for (let i = 0; i < Math.ceil(CLEAR_CAM_S * 60) + 2; i++) {
  step = cameraLanguage(st, { fever: true, level: 2, dt: 1 / 60, reduced: false });
  st = step.state;
  peak = Math.max(peak, Math.abs(step.side));
}
check("level clear swings the camera", peak > 0.3);
check("level clear returns to centre", Math.abs(step.side) < 1e-9);

const firstSide = (() => {
  let s = cameraLanguage(null, { fever: false, level: 1, dt: 1 / 60, reduced: false }).state;
  const a = cameraLanguage(s, { fever: false, level: 2, dt: 1 / 60, reduced: false });
  s = a.state;
  const b = cameraLanguage(s, { fever: false, level: 3, dt: 1 / 60, reduced: false });
  return [a.state.clearSide, b.state.clearSide];
})();
check("successive clears alternate sides", firstSide[0] === -firstSide[1]);

let red = cameraLanguage(null, { fever: true, level: 1, dt: 1 / 60, reduced: true });
red = cameraLanguage(red.state, { fever: true, level: 2, dt: 1 / 60, reduced: true });
check("reduced motion keeps the base camera", red.back === 0 && red.side === 0 && red.fov === 0 && red.lift === 0);

if (failed) {
  console.error("check-vista failed", failed);
  process.exit(1);
}
console.log("check-vista ok");
