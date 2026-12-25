import assert from "node:assert/strict";
import fs from "node:fs";
import { palReactBoost, rivalAlertMetrics, rotateLocalOffset } from "../web/render.mjs";

// 1. Rival lock-on pulse accelerates as rival closes within 18m
const far = rivalAlertMetrics(28, 0.5, false);
const mid = rivalAlertMetrics(10, 0.5, false);
const close = rivalAlertMetrics(3, 0.5, false);
assert.equal(far.near, 0, "far rival has zero near factor");
assert.ok(mid.near > 0 && close.near > mid.near, "near factor grows monotonically");
assert.ok(close.strideAmp > far.strideAmp, "close rival increases gait amplitude");

// 2. Reduced motion stabilizes rival pulse & disables gait oscillation
const red = rivalAlertMetrics(3, 0.5, true);
assert.equal(red.strideAmp, 0, "reduced motion disables stride oscillation");
assert.ok(red.ringEmit > 0.3, "reduced motion keeps threat ring readable");

// 3. Heading rotation for reversed rival (face = psi + PI)
const rev = rotateLocalOffset(0, 0.3, Math.PI);
assert.ok(Math.abs(rev.x) < 1e-6 && Math.abs(rev.z + 0.3) < 1e-6, "PI yaw flips local forward +z to -z");

// 4. Pals pass-by & Fever micro-reaction
const pFar = palReactBoost(40, 10, false, 0.5, false);
const pNear = palReactBoost(11, 10, false, 0.5, false);
const pFever = palReactBoost(40, 10, true, 0.5, false);
const pRed = palReactBoost(11, 10, true, 0.5, true);
assert.equal(pFar.hopBoost, 0, "far pal stays calm");
assert.ok(pNear.lampBoost > 0, "nearby pal flashes headlights / reacts");
assert.ok(pFever.lampBoost > 0, "fever excites roadside pals");
assert.equal(pRed.hopBoost, 0, "reduced motion suppresses pal cheer hop");

// 5. Roadside vehicles must never hijack reward highlight slot kind=5
const renderSrc = fs.readFileSync(new URL("../web/render.mjs", import.meta.url), "utf8");
const carSecStart = renderSrc.indexOf("function drawCar(");
const carSecEnd = renderSrc.indexOf("function drawBunny(");
assert.ok(carSecStart > 0 && carSecEnd > carSecStart);
const carSec = renderSrc.slice(carSecStart, carSecEnd);
assert.ok(!carSec.includes(", 5);"), "roadside vehicles must not pass kind=5 reward highlight slot");

// 6. MESH_FS binds four-painter uPaint uniform for foreground entity harmony
assert.ok(renderSrc.includes("uniform vec3 uSoil; uniform float uTime; uniform vec4 uPaint;"), "MESH_FS must declare uPaint");
assert.ok(renderSrc.includes("if (locs.mpaint) gl.uniform4f(locs.mpaint, paintMix[0], paintMix[1], paintMix[2], paintMix[3]);"), "render pass must bind paintMix to MESH_FS uPaint");

console.log("check-npc ok");
