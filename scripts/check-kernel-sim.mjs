// Differential gate: web/sim.mjs JavaScript twin vs the kernel wasm.
// Random roads (ground, gap, hurdle, gate, coin, flyer, popper, rival)
// and a fixed input schedule. Every player slot and every piece field
// must match bit for bit on every step. A mismatch prints the scene and
// exits 1; a missing wasm is a failure here, not a skip, because this
// gate exists to protect the shared-kernel claim.
import fs from "node:fs";
import { createKernelFromInstance } from "../web/kernel.mjs";
import { DT, makePlayer, pressJump, pressLane, pressSlide, rulesOf, step, useKernel } from "../web/sim.mjs";

const built = new URL("../out/kernel/lumen_kernel.wasm", import.meta.url);
const fallback = new URL("../web/lumen_kernel.wasm", import.meta.url);
const wasm = fs.readFileSync(fs.existsSync(built) ? built : fallback);
const { instance } = await WebAssembly.instantiate(wasm, {});
const kernel = createKernelFromInstance(instance);
if (!kernel) {
  console.error("FAIL kernel-sim: wasm ABI or instantiation refused");
  process.exit(1);
}
const rules = rulesOf(32, 11.2, 5, 0.48, 0.12, 0.12);
const bits = (x) => {
  const b = new ArrayBuffer(8);
  new DataView(b).setFloat64(0, x, true);
  return new DataView(b).getBigUint64(0, true);
};
let seed = 12345;
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
function scene() {
  const ps = [[1, 0, 200, 0.45, 0, -1]];
  let x = 6;
  for (let i = 0; i < 12; i++) {
    const r = rnd();
    const lane = Math.floor(rnd() * 3);
    if (r < 0.25) ps.push([5, x, 0.42, 0.42, 0.4, lane]);
    else if (r < 0.4) ps.push([3, x, 0.7, 0.55, 0, lane]);
    else if (r < 0.5) ps.push([4, x, 0.7, 0.34, 0.66, -1]);
    else if (r < 0.6) ps.push([2, x, 1.2, 1.2, -1.2, -1]);
    else if (r < 0.7) ps.push([8, x, 0.72, 0.5, 0.7, lane, 0, 0, 2.2]);
    else if (r < 0.8) ps.push([9, x, 0.64, 0.64, 1.85, lane, 0, 3.6, 2.8, 1.05]);
    else if (r < 0.9) ps.push([10, x, 0.72, 0.95, 0, lane, 0, 2.2, 0, 0.2]);
    else ps.push([7, x, 1.1, 1.65, 0, lane]);
    x += 4 + rnd() * 6;
  }
  return ps;
}
let compared = 0;
for (let sc = 0; sc < 200; sc++) {
  const base = scene();
  const aP = makePlayer(1);
  const bP = makePlayer(1);
  const a = base.map((q) => q.slice());
  const b = base.map((q) => q.slice());
  useKernel(null);
  const states = [];
  for (let i = 0; i < 300; i++) {
    const act = i % 17 === 0 ? 0 : i % 23 === 0 ? 1 : i % 31 === 0 ? 2 : -1;
    if (act === 0) pressJump(aP);
    else if (act === 1) pressSlide(aP);
    else if (act === 2) pressLane(aP, i % 2 ? 1 : -1);
    step(aP, a, rules, DT, 1e9, i < 2);
    states.push({ p: Array.from(aP), q: a.map((q) => q.slice()) });
    if (aP[5] <= 0) break;
  }
  useKernel(kernel);
  for (let i = 0; i < states.length; i++) {
    const act = i % 17 === 0 ? 0 : i % 23 === 0 ? 1 : i % 31 === 0 ? 2 : -1;
    if (act === 0) pressJump(bP);
    else if (act === 1) pressSlide(bP);
    else if (act === 2) pressLane(bP, i % 2 ? 1 : -1);
    step(bP, b, rules, DT, 1e9, i < 2);
    const want = states[i];
    for (let j = 0; j < 16; j++) {
      if (bits(bP[j]) !== bits(want.p[j])) {
        console.error(`FAIL kernel-sim: scene ${sc} step ${i} player ${j} ${bP[j]} != ${want.p[j]}\n${JSON.stringify(base)}`);
        process.exit(1);
      }
    }
    for (let j = 0; j < b.length; j++) {
      const len = Math.max(b[j].length, want.q[j].length);
      for (let z = 0; z < len; z++) {
        const A = b[j][z] ?? 0;
        const B = want.q[j][z] ?? 0;
        if (bits(A) !== bits(B)) {
          console.error(`FAIL kernel-sim: scene ${sc} step ${i} piece ${j}.${z} ${A} != ${B}\n${JSON.stringify(base)}`);
          process.exit(1);
        }
      }
    }
    compared++;
    if (bP[5] <= 0) break;
  }
}
console.log(`kernel-sim ok: 200 scenes, ${compared} steps, bitwise equal`);
