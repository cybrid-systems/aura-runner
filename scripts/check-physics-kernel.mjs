// Server physics gate: the same workload (4 courses, 2400 fixed steps,
// 60 pieces each) through lib/phys.aura and through the shared kernel
// over std/ffi. The trace must be byte-identical, and the kernel run must
// be faster. A missing kernel is a skip, because the documented fallback
// is a supported deployment; a wrong trace or a slower kernel is a fail.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "out", "kernel");
fs.mkdirSync(out, { recursive: true });
const aura = process.env.AURA_BIN || "aura";
const so = path.join(out, "liblumen_kernel.so");
if (!fs.existsSync(so)) {
  console.log("SKIP physics-kernel: out/kernel/liblumen_kernel.so missing");
  process.exit(0);
}

function bench(mode) {
  const file = path.join(out, "wbench.aura");
  const trace = path.join(out, `wbench-${mode}.txt`);
  fs.writeFileSync(file, `(require "lib/phys")
(require "../../perf/workload")
(define t0 (monotonic-ms))
(define s (bench-kernel (perf-courses 4)))
(display (- (monotonic-ms) t0))(newline)
(write-file "${trace.replace(/\\/g, "/")}" s)
`);
  const r = spawnSync(aura, ["--quiet", "--preset", "dev", "--grant", "ffi", file], {
    cwd: root, encoding: "utf8", timeout: 240000,
    env: { ...process.env, LUMEN_KERNEL: String(mode), AURA_BIN: aura },
  });
  if (r.status !== 0) {
    console.error(`FAIL physics-kernel: mode ${mode} exited ${r.status}\n${r.stderr}`);
    process.exit(1);
  }
  return { ms: Number(r.stdout.trim().split(/\s+/)[0]), trace };
}

const js = bench(0);
const kern = bench(1);
const a = fs.readFileSync(js.trace);
const b = fs.readFileSync(kern.trace);
if (!a.equals(b)) {
  console.error(`FAIL physics-kernel: trace differs (${a.length} vs ${b.length} bytes)`);
  process.exit(1);
}
if (!(kern.ms <= js.ms * 0.6)) {
  console.error(`FAIL physics-kernel: ${kern.ms} ms not under 60% of ${js.ms} ms`);
  process.exit(1);
}
console.log(`physics-kernel ok: ${js.ms} ms Aura -> ${kern.ms} ms kernel (${(js.ms / kern.ms).toFixed(2)}x), identical ${a.length}-byte trace`);
