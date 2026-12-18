// 踩坑掉落、动画过渡状态机与异世界往返校验
import { DT, makePlayer, pressJump, rulesOf, step } from "../web/sim.mjs";
import { dressPalette, palette } from "../web/render.mjs";
import {
  OTHERWORLDS,
  cancelPortal,
  createPortalState,
  isOtherworld,
  portalBanner,
  portalMessage,
  portalVisual,
  startPortal,
  stepPortal,
} from "../web/portal.mjs";

let failed = 0;
function check(name, ok) {
  if (!ok) {
    failed += 1;
    console.error("FAIL", name);
  } else {
    console.log("ok", name);
  }
}

function runGap(gapW, speed, jumpAt = -1) {
  const pieces = [
    [1, 0, 6, 0.45, 0],
    [2, 6, gapW, 1.2, -1.2],
    [1, 6 + gapW, 20, 0.45, 0],
  ];
  const rules = rulesOf(32, 11.2, speed, 0.55, 0.12, 0.08);
  const p = makePlayer(5);
  let oops = 0;
  for (let i = 0; i < 90; i++) {
    if (i === jumpAt) pressJump(p, 0.12);
    const ev = step(p, pieces, rules, DT);
    if (ev === "oops") oops += 1;
  }
  return { oops, x: p[0], y: p[1] };
}

// 1. 窄坑与高速坑不跳均触发 oops；起跳则安全越过
check("sim-narrow-pit-8mps", runGap(0.95, 8).oops === 1);
check("sim-fast-pit-14mps", runGap(1.5, 14).oops === 1);
check("sim-jump-clears-pit", runGap(0.95, 8, 5).oops === 0);

// 2. 传送过渡状态机全流程（falling -> warp -> emerge -> idle）
const st = createPortalState();
check("portal-init-idle", st.phase === "idle" && !portalVisual(st).active);

const started = startPortal(st, { currentBiome: "garden", reduced: false, pitX: 6.4, pitLx: 0, pitFloor: 0 });
check("portal-start-ok", started === true && st.phase === "falling" && st.target.id === "crystal-abyss");
check("portal-no-double-trigger", startPortal(st, { currentBiome: "garden", reduced: false }) === false);

let sawFall = false;
let sawWarp = false;
let sawEmerge = false;
let sawUnfreezeDuringEmerge = false;
let switchCount = 0;
let doneCount = 0;
for (let i = 0; i < 120; i++) {
  const res = stepPortal(st, 16.6667);
  const vis = portalVisual(st);
  if (res.switched) switchCount += 1;
  if (res.done) doneCount += 1;
  if (vis.phase === "falling" && vis.heroYOffset < -0.5 && vis.heroScale < 0.9 && vis.heroSpin > 0 && vis.usePitPose && vis.freezeSim) {
    sawFall = true;
  }
  if (vis.phase === "warp" && vis.iris === 0 && vis.veil > 0.8 && vis.freezeSim) {
    sawWarp = true;
  }
  if (vis.phase === "emerge" && vis.heroYOffset > 0 && vis.iris > 0 && !vis.usePitPose) {
    sawEmerge = true;
    if (!vis.freezeSim) sawUnfreezeDuringEmerge = true;
  }
  if (res.done) break;
}
check("portal-saw-fall", sawFall);
check("portal-saw-warp", sawWarp);
check("portal-saw-emerge", sawEmerge);
check("portal-unfreezes-before-end", sawUnfreezeDuringEmerge);
check("portal-switch-once", switchCount === 1);
check("portal-done-once", doneCount === 1 && st.phase === "idle");

// 3. 异世界再次踩坑可返回主世界，形成无死胡同闭环
const back = startPortal(st, { currentBiome: "crystal-abyss", reduced: false, pitX: 20, pitLx: 0, pitFloor: 0 });
check("portal-return-main", back && !st.target.enteringOtherworld && !isOtherworld(st.target.id));
check("portal-banner-zh", portalBanner(st.target, "zh").includes("重返主世界"));
const msg = portalMessage(st.target, "zh");
check("portal-ws-msg", msg && msg.op === "portal" && msg.biome === st.target.id);

// 4. Restart 可随时取消过渡
cancelPortal(st);
check("portal-cancel-clean", st.phase === "idle" && !portalVisual(st).active);

// 5. 减弱动效模式：无旋转、无震动、450ms 内完成
startPortal(st, { currentBiome: "city", reduced: true, pitX: 10, pitLx: 0, pitFloor: 0 });
check("portal-next-otherworld-rotates", st.target.id === "ember-hollow");
let reducedSpin = 0;
let reducedShake = 0;
let reducedDone = false;
for (let i = 0; i < 40; i++) {
  const res = stepPortal(st, 16.6667);
  const vis = portalVisual(st);
  reducedSpin = Math.max(reducedSpin, Math.abs(vis.heroSpin));
  reducedShake = Math.max(reducedShake, Math.abs(vis.camShake));
  if (res.done) { reducedDone = true; break; }
}
check("portal-reduced-mode", reducedDone && reducedSpin === 0 && reducedShake === 0);

// 6. 所有 4 个异世界均能生成合法渲染调色板
const base = palette(0, null);
for (const ow of OTHERWORLDS) {
  const pal = dressPalette(base, ow.id, ow.mood, ow.spec);
  check("otherworld-pal-" + ow.id, pal.biome === ow.id && pal.custom === 1 && Array.isArray(pal.props) && pal.props.length >= 3);
}

if (failed > 0) process.exit(1);
console.log("portal gate ok");
