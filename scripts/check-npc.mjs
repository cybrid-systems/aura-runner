import assert from "node:assert/strict";
import { rivalAlertMetrics, rotateLocalOffset } from "../web/render.mjs";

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

console.log("check-npc ok");
