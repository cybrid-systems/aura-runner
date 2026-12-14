// Live kernel gate (#169): a magnet or a variable-hop rule must not send
// the steady tick to the Aura fallback. The C kernel runs both as generic
// numeric mechanics. The parity half alone cannot see the regression
// because Aura against Aura agrees; the gate counts kernel steps too.
//
//   node scripts/check-live-kernel.mjs
//
// The kernel is built with scripts/build-kernel.sh unless
// LUMEN_BUILD_KERNEL=0. This is a kernel gate, so a missing .so is a
// failure, not a skip.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const so = path.join(root, "out", "kernel", "liblumen_kernel.so");
const aura = process.env.AURA_BIN || "aura";

if (process.env.LUMEN_BUILD_KERNEL !== "0") {
  const build = spawnSync("bash", [path.join(root, "scripts", "build-kernel.sh")], {
    cwd: root, encoding: "utf8", timeout: 120000,
  });
  if (build.status !== 0) {
    console.error(`FAIL live-kernel: build-kernel exited ${build.status}\n${build.stderr}`);
    process.exit(1);
  }
}
if (!fs.existsSync(so)) {
  console.error("FAIL live-kernel: out/kernel/liblumen_kernel.so missing");
  process.exit(1);
}

const run = spawnSync(aura, [
  "--quiet", "--preset", "dev", "--grant", "network,ffi",
  path.join(root, "scripts", "check-live-kernel.aura"),
], {
  cwd: root,
  encoding: "utf8",
  timeout: 240000,
  env: { ...process.env, AURA_BIN: aura, LUMEN_KERNEL: "1", LUMEN_TRIAL_KERNEL: "1" },
});
const out = `${run.stdout || ""}${run.stderr || ""}`;
if (run.status !== 0 || !/live-kernel ok/.test(out)) {
  console.error(`FAIL live-kernel: aura exited ${run.status}\n${out}`);
  process.exit(1);
}
console.log(out.trim().split("\n").pop());
