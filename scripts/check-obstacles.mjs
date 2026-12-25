import assert from "node:assert/strict";
import {
  obstacleTelegraph,
  hurdleShadowOffsets,
  hurdleTopLineY,
  gateClearanceMetrics,
} from "../web/render.mjs";

// 1. Approach telegraph curve
assert.equal(obstacleTelegraph(20, false), 0, "far obstacle has zero telegraph");
assert.equal(obstacleTelegraph(-2, false), 0, "passed obstacle has zero telegraph");
const t10 = obstacleTelegraph(10, false);
const t6 = obstacleTelegraph(6, false);
const t4 = obstacleTelegraph(4, false);
assert.ok(t10 > 0 && t6 > t10 && t4 >= t6, "telegraph rises smoothly as obstacle approaches");
assert.ok(t4 <= 0.4, "telegraph stays bounded and non-blinding");
assert.ok(obstacleTelegraph(4, true) < t4, "reduced motion caps telegraph intensity");

// 2. Wide vs single-lane hurdle continuous contact shadows
const wideSh = hurdleShadowOffsets(true, 0);
assert.equal(wideSh.length, 3, "wide hurdle lays 3 contact shadows across lanes");
assert.ok(wideSh[0] < 0 && wideSh[1] === 0 && wideSh[2] > 0);
assert.deepEqual(hurdleShadowOffsets(false, -1.6), [-1.6]);

// 3. Hurdle top jump-cue aligns 1:1 with collision top hh
for (const hh of [0.45, 0.72, 1.05, 1.4]) {
  const cue = hurdleTopLineY(hh);
  const top = cue.y + cue.thick * 0.5;
  assert.ok(Math.abs(top - hh) < 1e-6, `hurdle top ${top} must match collision height ${hh}`);
  assert.ok(cue.thick > 0 && cue.thick <= 0.09);
}

// 4. Gate lower clearance warning edge aligns 1:1 with physical slide-under height
for (const bottom of [0.75, 0.92, 1.15]) {
  const m = gateClearanceMetrics(bottom, 1);
  const lowerEdge = m.trimY - m.trimH * 0.5;
  assert.ok(Math.abs(lowerEdge - bottom) < 1e-6, `gate lower edge ${lowerEdge} must match bottom ${bottom}`);
  assert.ok(m.baseH > 0.1 && m.laneW > 3.5);
}

console.log("check-obstacles ok");
