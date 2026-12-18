// 第 1 批手感与音画微细节门禁：
// - 帧级声画同步（按键缓冲不提前发声）
// - FK 支撑脚落地相位触发 + 滑铲起身回弹
// - 轻/中/重三档落地分级与单调性
// - 地面材质程序化声学特征与车道/擦边立体声声像
// - 下坡滑铲惯性加成
import { readFileSync } from "node:fs";
import {
  NEAR_SLOW_S, NEAR_SLOW_SCALE, SURFACE_AUDIO,
  classifyLanding, downhillSlideBonus, lanePan, nearPan, surfaceProfile,
} from "../web/cue.mjs";
import { buildHeroPose, detectFootStrike, resetHeroPhysics } from "../web/hero.mjs";

function assert(cond, msg) {
  if (!cond) throw new Error("check-feel-polish failed: " + msg);
}

// 1. 轻/中/重三档落地分级
const light = classifyLanding(3.8);
const med = classifyLanding(8.4);
const heavy = classifyLanding(13.5);
assert(light.tier === "light" && med.tier === "medium" && heavy.tier === "heavy", "landing tiers");
assert(light.intensity < med.intensity && med.intensity < heavy.intensity, "intensity monotonic");
assert(light.camDip < med.camDip && med.camDip < heavy.camDip, "camDip monotonic");
assert(light.dust < med.dust && med.dust < heavy.dust, "dust count monotonic");
assert(light.audioGain < med.audioGain && med.audioGain < heavy.audioGain, "audioGain monotonic");
assert(light.pitchMul > med.pitchMul && med.pitchMul > heavy.pitchMul, "heavy land deeper pitch");

// 2. 地面材质声学特征区分
const ice = surfaceProfile("ice");
const sand = surfaceProfile("sand");
const lava = surfaceProfile("lava");
const wood = surfaceProfile("wood");
const grass = surfaceProfile("grass");
assert(ice.filter === "highpass" && ice.freq > 2000, "ice bright highpass");
assert(sand.filter === "lowpass" && sand.freq < 700, "sand dull lowpass");
assert(lava.filter === "lowpass" && lava.freq < sand.freq && lava.bodyFreq < sand.bodyFreq, "lava deeper than sand");
assert(wood.filter === "bandpass" && wood.Q >= 4, "wood resonant hollow");
assert(grass.freq > sand.freq && grass.freq < ice.freq, "grass mid band");
assert(surfaceProfile("unknown-xyz") === SURFACE_AUDIO.stone, "fallback to stone");

// 3. 车道与擦边立体声声像
assert(lanePan(0, true) < -0.3 && lanePan(1, true) === 0 && lanePan(2, true) > 0.3, "lane pan L/C/R");
const nLeft = nearPan(1, -1);
const nRight = nearPan(1, 1);
assert(nLeft.startPan < 0 && nLeft.endPan === 0, "nearPan from left sweeps to center");
assert(nRight.startPan > 0 && nRight.endPan === 0, "nearPan from right sweeps to center");
assert(Math.abs(nearPan(0, -1).startPan) <= 0.85 && Math.abs(nearPan(2, 1).startPan) <= 0.85, "pan clamped");

// 4. 擦边微慢动作与下坡滑铲惯性
assert(NEAR_SLOW_S > 0.03 && NEAR_SLOW_S <= 0.08, "near slow duration 2-4 frames");
assert(NEAR_SLOW_SCALE > 0.3 && NEAR_SLOW_SCALE < 0.85, "near slow scale");
assert(downhillSlideBonus(0) === 0 && downhillSlideBonus(0.05) === 0, "flat/uphill no bonus");
assert(downhillSlideBonus(-0.08) > 0 && downhillSlideBonus(-0.16) > downhillSlideBonus(-0.08), "downhill slide bonus monotonic");
assert(downhillSlideBonus(-1.0) <= 0.35, "downhill slide bonus bounded");

// 5. FK 支撑脚落地相位触发 + 三档落地缓冲 + 滑铲起身前倾回弹
assert(detectFootStrike(6.1, 6.4)?.foot === "L", "left foot strike across 2pi");
assert(detectFootStrike(3.0, 3.3)?.foot === "R", "right foot strike across pi");
assert(detectFootStrike(1.0, 1.2) === null, "no strike mid-phase");

resetHeroPhysics();
let leftStrikes = 0;
let rightStrikes = 0;
for (let i = 0; i < 120; i++) {
  const pose = buildHeroPose({ speed: 10, time: i / 60, air: false, sliding: false, vy: 0 });
  if (pose.footStrike?.foot === "L") leftStrikes++;
  if (pose.footStrike?.foot === "R") rightStrikes++;
}
assert(leftStrikes >= 3 && rightStrikes >= 3, "FK gait emits regular L/R foot strikes (" + leftStrikes + "/" + rightStrikes + ")");
assert(Math.abs(leftStrikes - rightStrikes) <= 1, "L/R strikes balanced");

// 三档落地驱动 Hero 弹簧压缩
resetHeroPhysics();
const pLight = buildHeroPose({ speed: 9, time: 0.1, air: false, sliding: false, vy: 0, landImpact: light.intensity });
resetHeroPhysics();
const pHeavy = buildHeroPose({ speed: 9, time: 0.1, air: false, sliding: false, vy: 0, landImpact: heavy.intensity });
assert(pHeavy.compression > pLight.compression + 0.3, "heavy landing compresses deeper than light");

// 滑铲结束产生前倾回弹
resetHeroPhysics();
buildHeroPose({ speed: 10, time: 0.1, air: false, sliding: true, vy: 0 });
const pRebound = buildHeroPose({ speed: 10, time: 0.116, air: false, sliding: false, vy: 0 });
assert(pRebound.slideRebound > 0.5, "slide recovery triggers rebound");

// 6. 帧级声画同步源码校验：原始按键缓冲处不得提前调 audio.jump / audio.slide
const mainSrc = readFileSync(new URL("../web/main.mjs", import.meta.url), "utf8");
assert(!/if \(inp\.jump\)[^\n]*audio\.jump\(/.test(mainSrc), "no premature audio.jump on raw input");
assert(!/if \(inp\.slide\)[^\n]*audio\.slide\(/.test(mainSrc), "no premature audio.slide on raw input");
assert(/if \(before <= 0 && player\[2\] > 0\)[\s\S]{0,200}audio\.jump\(/.test(mainSrc), "audio.jump fired on actual takeoff frame");
assert(/if \(!wasSlide && player\[3\] > 0\)[\s\S]{0,240}audio\.slide\(/.test(mainSrc), "audio.slide fired on actual slide frame");

console.log("feel-polish ok  L/R strikes=" + leftStrikes + "/" + rightStrikes + "  tiers=light/medium/heavy  surfaces=9");
