import assert from "node:assert/strict";
import fs from "node:fs";
import { burstViewScale, passedBlockScale, palReactBoost } from "../web/render.mjs";

const src = fs.readFileSync(new URL("../web/render.mjs", import.meta.url), "utf8");

// drawPals must receive fever. #213 read st.fever inside drawPals, where st
// is not a parameter, so any frame with a pal threw ReferenceError before
// the mesh pass and left only sky and ground.
const palsStart = src.indexOf("function drawPals(");
const palsEnd = src.indexOf("\n  function ", palsStart + 1);
assert.ok(palsStart > 0 && palsEnd > palsStart, "drawPals is present");
const palsSig = src.slice(palsStart, src.indexOf("{", palsStart));
const palsBody = src.slice(palsStart, palsEnd);
assert.match(palsSig, /function drawPals\(list, pz, t, reduced, fever\)/, "drawPals takes fever");
assert.match(palsBody, /palReactBoost\(z, pz, !!fever, t, reduced\)/, "drawPals uses the fever argument");
assert.equal(palsBody.includes("st.fever"), false, "drawPals must not read st.fever");
assert.match(src, /drawPals\(st\.pals, drawS, st\.time \|\| 0, reduced, !!st\.fever\)/, "frame passes st.fever into drawPals");

const calm = palReactBoost(40, 10, false, 0.5, false);
const hot = palReactBoost(40, 10, true, 0.5, false);
assert.equal(calm.lampBoost, 0, "far pal stays calm without fever");
assert.ok(hot.lampBoost > 0, "fever still excites a far pal");

// Block: full size while still ahead of the hero, then shrink as the
// camera gap closes, and gone before the near plane.
assert.equal(passedBlockScale(40, 20, 24), 1, "block well ahead of the hero stays full size");
assert.equal(passedBlockScale(20.8, 20, 5.3), 1, "block still clearly ahead of the hero stays full size");
assert.equal(passedBlockScale(10, 20, 8), 1, "passed block still far from the camera stays full size");
assert.equal(passedBlockScale(20, 20, 1.0), 0, "block at the hero is dropped before the near plane");
assert.equal(passedBlockScale(16, 20, 0.4), 0, "block behind the camera is not drawn");
const overlap = passedBlockScale(20, 20.1, 4.7);
assert.ok(overlap > 0 && overlap < 0.7, "block overlapping the hero is already shrunk, got " + overlap);
let prev = 1;
for (let ahead = 6.2; ahead >= 1.15; ahead -= 0.25) {
  const s = passedBlockScale(18, 22, ahead);
  assert.ok(s <= prev + 1e-9, "passed block shrinks monotonically toward the camera");
  assert.ok(s >= 0 && s <= 1);
  prev = s;
}
assert.ok(src.includes("passedBlockScale(zc, pz, cameraAheadOf("), "drawBlock applies the passed-block scale");
assert.ok(src.includes("sc *= passScale"), "drawBlock scales the column");

// Popper burst: stays visible ahead, shrinks near the hero, and is gone
// once it has passed and closed on the camera.
assert.equal(burstViewScale(40, 20, 14), 1, "distant burst keeps its full size");
assert.equal(burstViewScale(18, 20, 0.3), 0, "burst inside the near plane is dropped");
const atHero = burstViewScale(20, 20, 4.5);
assert.ok(atHero > 0.15 && atHero < 0.55, "burst beside the hero is small enough not to cover it, got " + atHero);
const passedNear = burstViewScale(16, 20, 1.6);
assert.ok(passedNear < atHero, "burst that has passed the hero shrinks further near the camera");
assert.ok(passedNear >= 0);
assert.ok(src.includes("burstViewScale(q[1] + q[2] * 0.5, pz, cameraAheadOf("), "drawPopper applies the burst view scale");
assert.ok(src.includes("pm.ringScale * view"), "burst shockwave uses the same view scale");

console.log("check-render-occlusion ok");
