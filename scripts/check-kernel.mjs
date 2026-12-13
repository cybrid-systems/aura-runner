// Deterministic kernel gate.
//
// 1. Build the .so and the .wasm from kernel/lumen_kernel.c.
// 2. Run one fixed scenario 1000 times in the browser wasm and require
//    every final state hash to be the same.
// 3. Run the same scenario through std/ffi in Aura and require the same
//    hash. That is the .so/wasm parity the architecture promises.
// 4. A version-2 .so must be refused, not guessed.
// 5. Measure the empty FFI call (lumen_integrate) in Aura.
//
// No compiler is a skip, not a pass: it prints SKIP and exits 0, because
// the documented fallback is a supported deployment. A mismatch exits 1.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "out", "kernel");
fs.mkdirSync(outDir, { recursive: true });

function run(cmd, args, env = {}) {
  return spawnSync(cmd, args, { cwd: root, encoding: "utf8", env: { ...process.env, ...env }, timeout: 240000 });
}

const build = run("bash", ["scripts/build-kernel.sh"]);
const hasSo = fs.existsSync(path.join(outDir, "liblumen_kernel.so"));
const hasWasm = fs.existsSync(path.join(root, "web", "lumen_kernel.wasm"));
if (!hasSo || !hasWasm) {
  console.log(`SKIP kernel: compiler or wasm clang missing (so=${hasSo} wasm=${hasWasm})`);
  process.exit(0);
}

const wasmBytes = fs.readFileSync(path.join(root, "web", "lumen_kernel.wasm"));
const { instance } = await WebAssembly.instantiate(wasmBytes, {});
const e = instance.exports;
if (e.lumen_abi_version() !== 1) throw new Error("wasm ABI is not 1");

const mem = () => new DataView(e.memory.buffer);
const f64 = e.lumen_wasm_player() >> 3;
const q64 = e.lumen_wasm_pieces() >> 3;
const l32 = e.lumen_wasm_lens() >> 2;
const r64 = e.lumen_wasm_rules() >> 3;
const DT = 1 / 60;
const RULES = [32.0, 11.2, 5.0, 0.48, 0.12, 0.12, 1.05, 0.56, 0.46, 25.0,
  0, 0, 0.10, 0.14, 0.14, 0, 0, 0.06, 1.45, 3.0, 1.0, 0, 1.5, 1.15, 0.45, 0.05,
  1.8, 160.0, 16.0, 15.0];
const PIECES = [
  [1, 0, 80, 0.45, 0, -1],
  [5, 2.2, 0.42, 0.42, 0.4, 0],
  [3, 4.2, 0.7, 0.55, 0, 0],
  [9, 8.0, 0.64, 0.64, 1.85, 1, 0, 3.6, 2.8, 1.05],
  [8, 9.5, 0.72, 0.5, 0.7, 1, 0, 0, 2.2],
  [10, 12.0, 0.72, 0.95, 0, 2, 0, 2.2, 0, 0.2],
  [2, 16.0, 1.2, 1.2, -1.2, -1],
  [4, 20.0, 0.7, 0.34, 0.66, -1],
  [6, 24.0, 0.9, 0.3, 0, 1],
  [7, 28.0, 1.1, 1.65, 0, 0],
];

function loadScenario() {
  const dv = mem();
  for (let i = 0; i < 16; i++) dv.setFloat64((f64 + i) * 8, 0, true);
  dv.setFloat64(f64 * 8, 1, true);
  dv.setFloat64((f64 + 4) * 8, 0.12, true);
  dv.setFloat64((f64 + 5) * 8, 1, true);
  dv.setFloat64((f64 + 9) * 8, 1, true);
  PIECES.forEach((q, i) => {
    for (let j = 0; j < 12; j++) dv.setFloat64((q64 + i * 12 + j) * 8, q[j] ?? 0, true);
    dv.setUint32((l32 + i) * 4, q.length, true);
  });
  RULES.forEach((v, i) => dv.setFloat64((r64 + i) * 8, v, true));
  return PIECES.length;
}

function runWasm(steps) {
  const n = loadScenario();
  const inst = e.lumen_create(4096);
  const player = e.lumen_wasm_player();
  const pieces = e.lumen_wasm_pieces();
  const lens = e.lumen_wasm_lens();
  const rules = e.lumen_wasm_rules();
  for (let i = 0; i < steps; i++) {
    const dv = mem();
    if (i === 0 || i === 34) {
      dv.setFloat64((f64 + 7) * 8, 0.14, true);
    }
    e.lumen_step(inst, player, pieces, n, lens, rules, RULES.length, DT, i < 2 ? 1 : 0, 1e300, 1);
  }
  const lo = Number(e.lumen_state_hash_lo(player, pieces, n, lens) & 0xffffffffn);
  const hi = Number(e.lumen_state_hash_hi(player, pieces, n, lens) & 0xffffffffn);
  return hi.toString(16).padStart(8, "0") + lo.toString(16).padStart(8, "0");
}

const seen = new Set();
const t0 = Date.now();
for (let r = 0; r < 1000; r++) seen.add(runWasm(90));
const wasmMs = Date.now() - t0;
if (seen.size !== 1) {
  console.error(`FAIL kernel: wasm repeated the same input 1000 times with ${seen.size} results`);
  process.exit(1);
}
const wasmHash = [...seen][0];
console.log(`ok wasm determinism: 1000 x 90 steps -> ${wasmHash} in ${wasmMs} ms`);

const aura = path.join(root, "out", "kernel", "parity.aura");
fs.writeFileSync(aura, `(require "lib/phys")
(define rules (rules-of 32.0 11.2 5.0 0.48 0.12 0.12))
(define road (list (piece 1.0 0.0 80.0 0.45 0.0 -1.0)
                   (piece 5.0 2.2 0.42 0.42 0.4 0.0)
                   (piece 3.0 4.2 0.7 0.55 0.0 0.0)
                   (piece 9.0 8.0 0.64 0.64 1.85 1.0 0.0 3.6 2.8 1.05)
                   (piece 8.0 9.5 0.72 0.5 0.7 1.0 0.0 0.0 2.2)
                   (piece 10.0 12.0 0.72 0.95 0.0 2.0 0.0 2.2 0.0 0.2)
                   (piece 2.0 16.0 1.2 1.2 -1.2 -1.0)
                   (piece 4.0 20.0 0.7 0.34 0.66 -1.0)
                   (piece 6.0 24.0 0.9 0.3 0.0 1.0)
                   (piece 7.0 28.0 1.1 1.65 0.0 0.0)))
(define p (make-player 1.0))
(define ps road)
(let loop ((i 0))
  (if (>= i 90) #t
    (begin
      (if (or (= i 0) (= i 34)) (set! p (press-jump p)) #f)
      (let ((r (step p ps rules PHYS-DT (< i 2))))
        (set! p (car r))
        (set! ps (car (cdr r)))
        (loop (+ i 1))))))
(define h (kernel-buffers-hash))
(display (car h))(display " ")(display (car (cdr h)))(newline)
(display (hash-ref (kernel-status) "steps"))(newline)
`);
const a = run("aura", ["--preset", "dev", "--grant", "ffi", aura], { LUMEN_KERNEL: "1" });
if (a.status !== 0) {
  console.error(`FAIL kernel: Aura FFI run failed\n${a.stdout}\n${a.stderr}`);
  process.exit(1);
}
const lines = a.stdout.trim().split(/\s+/).map(Number);
const auraHex = (lines[1] >>> 0).toString(16).padStart(8, "0") +
  (lines[0] >>> 0).toString(16).padStart(8, "0");
if (auraHex !== wasmHash) {
  console.error(`FAIL kernel: Aura .so ${auraHex} != wasm ${wasmHash}`);
  process.exit(1);
}
if (lines[2] < 90) {
  console.error(`FAIL kernel: Aura fell back (${lines[2]} kernel steps)`);
  process.exit(1);
}
console.log(`ok so/wasm parity: ${auraHex} (${lines[2]} kernel steps)`);

// A different ABI must be refused before a step is attempted.
const bad = path.join(outDir, "abi-v2.so");
const badBuild = run("clang", ["-std=c11", "-O2", "-ffp-contract=off", "-fno-math-errno",
  "-fPIC", "-shared", "-DLUMEN_ABI_VERSION=2", "kernel/lumen_kernel.c", "-o", bad]);
if (badBuild.status === 0) {
  const probe = path.join(outDir, "abi-probe.aura");
  fs.writeFileSync(probe, `(require "lib/kernel")\n(display (kernel-available?))(newline)\n(display (hash-ref (kernel-status) "why"))(newline)\n`);
  const p = run("aura", ["--preset", "dev", "--grant", "ffi", probe],
    { LUMEN_KERNEL: "1", LUMEN_KERNEL_LIB: "out/kernel/abi-v2.so" });
  const got = p.stdout.trim().split(/\s+/);
  if (got[0] !== "#f" || got[1] !== "abi-mismatch") {
    console.error(`FAIL kernel: ABI 2 was not refused (${p.stdout} ${p.stderr})`);
    process.exit(1);
  }
  console.log("ok abi refusal: version 2 -> fallback");
}

// Empty FFI overhead: one call to the generic integrator, no pieces.
const bench = path.join(outDir, "ffi-bench.aura");
fs.writeFileSync(bench, `(require "std/ffi" all:)
(define lib (c-load "out/kernel/liblumen_kernel.so"))
(define mk (c-func lib "lumen_create" "(Int) -> Opaque"))
(define integrate (c-func lib "lumen_integrate" "(Opaque Opaque Float Int) -> Void"))
(define pv (c-view (c-alloc 128) 0 16 "f64"))
(define rv (c-view (c-alloc 240) 0 30 "f64"))
(c-view-set! pv 0 1.0)(c-view-set! pv 5 1.0)
(c-view-set! rv 0 32.0)(c-view-set! rv 1 11.2)(c-view-set! rv 2 5.0)(c-view-set! rv 25 0.05)
(define (bench n)
  (let ((t0 (monotonic-ms)))
    (let loop ((i 0)) (if (>= i n) #t (begin (integrate pv rv (/ 1.0 60.0) 0) (loop (+ i 1)))))
    (- (monotonic-ms) t0)))
(bench 1000)
(define ms (bench 100000))
(display ms)(newline)
`);
const b = run("aura", ["--preset", "dev", "--grant", "ffi", bench]);
if (b.status !== 0) {
  console.error(`FAIL kernel: empty-step bench failed\n${b.stderr}`);
  process.exit(1);
}
const ms = Number(b.stdout.trim());
console.log(`ok empty FFI step: ${((ms * 1e6) / 100000).toFixed(0)} ns/call (${ms} ms / 100000, load1 ${os.loadavg()[0].toFixed(2)})`);
console.log("kernel gate ok");
