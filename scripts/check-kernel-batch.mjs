// Batch autopilot gate. One road snapshot + N candidate rule tables go
// into the shared kernel; the kernel returns pass/x/score/event/steps.
// Aura still generates candidates and decides KEEP/ROLLBACK.
//
// Budget (issue #118): one candidate <= 5 ms, 32 candidates <= 50 ms on
// a quiet machine. This host is shared, so the script prints the load
// and the measured numbers; it fails only the budget, not the load.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "out", "kernel");
fs.mkdirSync(out, { recursive: true });
const aura = process.env.AURA_BIN || "aura";
const so = path.join(out, "liblumen_kernel.so");
if (!fs.existsSync(so)) {
  console.log("SKIP kernel-batch: out/kernel/liblumen_kernel.so missing");
  process.exit(0);
}
const file = path.join(out, "batch-gate.aura");
fs.writeFileSync(file, `(require "lib/phys" all:)
(require "lib/kernel" all:)
(define road (list (piece 1.0 0.0 120.0 0.45 0.0 -1.0)
                   (piece 2.0 20.0 1.2 1.2 -1.2 -1.0)
                   (piece 3.0 35.0 0.7 0.55 0.0 1.0)
                   (piece 4.0 50.0 0.7 0.34 0.66 -1.0)
                   (piece 7.0 65.0 1.1 1.65 0.0 0.0)
                   (piece 8.0 80.0 0.72 0.5 0.7 1.0 0.0 0.0 2.2)
                   (piece 9.0 95.0 0.64 0.64 1.85 2.0 0.0 3.6 2.8 1.05)
                   (piece 10.0 110.0 0.72 0.95 0.0 0.0 0.0 2.2 0.0 0.2)))
(define (rs i) (rules-of (+ 30.0 (* 0.1 i)) (+ 10.0 (* 0.03 i)) 8.0 0.48 0.12 0.12))
(define list32 (let loop ((i 0) (a '())) (if (>= i 32) (reverse a) (loop (+ i 1) (cons (rs i) a)))))
(define p (make-player 0.4))
(define policy (list 0.2 0.8 0.3 1.2 4.0 0.1))
(define (one)
  (let ((t0 (monotonic-ms)))
    (let ((r (kernel-batch p road (list (rs 3)) policy 1 600 PHYS-DT)))
      (list (- (monotonic-ms) t0) (length r) r))))
(define (batch)
  (let ((t0 (monotonic-ms)))
    (let ((r (kernel-batch p road list32 policy 32 600 PHYS-DT)))
      (list (- (monotonic-ms) t0) (length r) r))))
(define a (one))(define b (batch))(define c (one))(define d (batch))
(display "one ")(display (min (car a) (car c)))(newline)
(display "batch ")(display (min (car b) (car d)))(newline)
(display "rows ")(display (car (cdr a)))(display " ")(display (car (cdr b)))(newline)
(display "pass ")(display (car (car (car (cdr (cdr a))))))(newline)
`);
const r = spawnSync(aura, ["--quiet", "--preset", "dev", "--grant", "ffi", file], {
  cwd: root, encoding: "utf8", timeout: 120000,
  env: { ...process.env, LUMEN_KERNEL: "1", AURA_BIN: aura },
});
if (r.status !== 0) {
  console.error(`FAIL kernel-batch: Aura failed\n${r.stdout}\n${r.stderr}`);
  process.exit(1);
}
const kv = {};
for (const line of r.stdout.trim().split(/\n/)) {
  const m = /^(\S+) (.+)$/.exec(line.trim());
  if (m) kv[m[1]] = m[2];
}
const one = Number(kv.one);
const batch = Number(kv.batch);
if (Number(kv.rows.split(" ")[0]) !== 1 || Number(kv.rows.split(" ")[1]) !== 32) {
  console.error(`FAIL kernel-batch: rows ${kv.rows}`);
  process.exit(1);
}
if (!(one <= 5)) {
  console.error(`FAIL kernel-batch: one candidate ${one} ms > 5 ms (load1 ${os.loadavg()[0].toFixed(2)})`);
  process.exit(1);
}
if (!(batch <= 50)) {
  console.error(`FAIL kernel-batch: 32 candidates ${batch} ms > 50 ms (load1 ${os.loadavg()[0].toFixed(2)})`);
  process.exit(1);
}
console.log(`kernel-batch ok: 1 candidate ${one} ms, 32 candidates ${batch} ms, 600 steps, load1 ${os.loadavg()[0].toFixed(2)}`);
