#!/usr/bin/env node
// Multi-fiber + offload exploration performance & 18Hz tick stability gate (#195).
// Verifies:
//   1. Live core/main.aura 18Hz tick RTT (p50/p99/max), zero dropped ticks, RSS ceiling.
//   2. Off-process core/work.aura "explore" (4-beat director + style) & "bundle" offload latency.
//   3. Multi-fiber lib/explore worker pool throughput, strict backpressure, and offload:* verify.
import { spawn, spawnSync } from "node:child_process";
import net from "node:net";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BIN = process.env.AURA_BIN || "aura";
const PORT = Number(process.env.EXPLORE_PERF_PORT || 18824);

function pct(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p));
  return sorted[idx];
}

function readRssMiB(pid) {
  // If pid is a bwrap wrapper, find its aura descendant so RSS reflects the real Aura core.
  const oneRss = (id) => {
    try {
      const txt = fs.readFileSync(`/proc/${id}/status`, "utf8");
      const m = txt.match(/VmRSS:\s+(\d+)\s+kB/);
      return m ? Number(m[1]) / 1024 : 0;
    } catch {
      return 0;
    }
  };
  let best = oneRss(pid);
  try {
    const kids = fs.readFileSync(`/proc/${pid}/task/${pid}/children`, "utf8").trim().split(/\s+/).filter(Boolean);
    for (const k of kids) {
      const r = readRssMiB(Number(k));
      if (r > best) best = r;
    }
  } catch {}
  return best;
}

async function runCoreTickBench() {
  const proc = spawn(BIN, ["--quiet", "--preset", "dev", "--grant", "network", "core/main.aura"], {
    cwd: ROOT,
    env: { ...process.env, AURA_RUNNER_PORT: String(PORT) },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let bootOut = "";
  const booted = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), 30000);
    const onData = (buf) => {
      bootOut += buf.toString("utf8");
      if (bootOut.includes(`PORT ${PORT}`)) {
        clearTimeout(timer);
        resolve(true);
      }
    };
    proc.stdout.on("data", onData);
    proc.stderr.on("data", onData);
    proc.on("exit", () => {
      clearTimeout(timer);
      resolve(false);
    });
  });

  if (!booted) {
    proc.kill("SIGKILL");
    throw new Error("core/main.aura failed to boot: " + bootOut.slice(0, 400));
  }

  const sock = net.createConnection({ host: "127.0.0.1", port: PORT });
  await new Promise((res, rej) => {
    sock.once("connect", res);
    sock.once("error", rej);
  });

  let buf = "";
  let states = 0;
  let errs = 0;
  let pendingResolve = null;
  let tickSentAt = 0;
  const rtts = [];

  sock.on("data", (chunk) => {
    buf += chunk.toString("utf8");
    let nl;
    while ((nl = buf.indexOf("\n")) !== -1) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        continue;
      }
      if (msg.op === "err") errs++;
      if (msg.op === "state") {
        states++;
        if (pendingResolve) {
          rtts.push(performance.now() - tickSentAt);
          const fn = pendingResolve;
          pendingResolve = null;
          fn();
        }
      }
    }
  });

  const send = (obj) => sock.write(JSON.stringify(obj) + "\n");

  // Hello with evolver=1
  send({ op: "hello", seed: 42, evolver: 1 });
  await new Promise((r) => setTimeout(r, 250));

  const N = 90; // 5 seconds at 18Hz
  const PERIOD_MS = 1000 / 18;
  const tStart = performance.now();
  for (let i = 0; i < N; i++) {
    const target = tStart + i * PERIOD_MS;
    const wait = target - performance.now();
    if (wait > 1) await new Promise((r) => setTimeout(r, wait));
    tickSentAt = performance.now();
    const gotState = new Promise((resolve) => {
      pendingResolve = resolve;
      setTimeout(() => {
        if (pendingResolve === resolve) {
          pendingResolve = null;
          resolve();
        }
      }, 500);
    });
    send({ op: "tick", jump: i % 15 === 0 ? 1 : 0, slide: i % 23 === 0 ? 1 : 0, lane: 0 });
    await gotState;
  }

  const rssMiB = readRssMiB(proc.pid);
  try { send({ op: "bye" }); } catch {}
  sock.destroy();
  proc.kill("SIGTERM");
  await new Promise((r) => setTimeout(r, 150));
  try { proc.kill("SIGKILL"); } catch {}

  rtts.sort((a, b) => a - b);
  return {
    ticks: N,
    states,
    errs,
    p50: pct(rtts, 0.5),
    p95: pct(rtts, 0.95),
    p99: pct(rtts, 0.99),
    max: rtts.length ? rtts[rtts.length - 1] : 0,
    rssMiB,
  };
}

async function runWorkOffloadBench() {
  const proc = spawn(BIN, ["--quiet", "core/work.aura"], {
    cwd: ROOT,
    stdio: ["pipe", "pipe", "pipe"],
  });

  let buf = "";
  const waiters = [];
  const nextLine = () =>
    new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("work.aura reply timeout")), 25000);
      waiters.push((msg) => {
        clearTimeout(t);
        resolve(msg);
      });
    });

  proc.stdout.on("data", (chunk) => {
    buf += chunk.toString("utf8");
    let nl;
    while ((nl = buf.indexOf("\n")) !== -1) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { continue; }
      const fn = waiters.shift();
      if (fn) fn(msg);
    }
  });

  // Wait for work-ready
  const ready = await nextLine();
  if (ready.op !== "work-ready") {
    proc.kill("SIGKILL");
    throw new Error("Unexpected work ready: " + JSON.stringify(ready));
  }

  // Extract 4 preset forms via quick aura eval
  const presetsRes = spawnSync(
    BIN,
    [
      "--quiet",
      "-e",
      '(require "lib/edsl") (require "std/json") (display (json-encode (list (edsl-preset "paris") (edsl-preset "lava-canyon") (edsl-preset "aurora-ice") (edsl-preset "cyber-rain"))))',
    ],
    { cwd: ROOT, encoding: "utf8" }
  );
  const jsonLine = presetsRes.stdout.trim().split("\n").pop();
  const forms = JSON.parse(jsonLine);

  const t0 = performance.now();
  const pExplore = nextLine();
  proc.stdin.write(
    JSON.stringify({ op: "work-ask", kind: "explore", id: "e1", forms, count: 4, seed: 17, level: 2 }) + "\n"
  );
  const exploreReply = await pExplore;
  const exploreMs = performance.now() - t0;

  const t1 = performance.now();
  const pBundle = nextLine();
  proc.stdin.write(
    JSON.stringify({ op: "work-ask", kind: "bundle", id: "b1", mode: "cross", a: forms[0], b: forms[2], seed: 29 }) + "\n"
  );
  const bundleReply = await pBundle;
  const bundleMs = performance.now() - t1;

  proc.stdin.end();
  proc.kill("SIGTERM");
  await new Promise((r) => setTimeout(r, 100));
  try { proc.kill("SIGKILL"); } catch {}

  return {
    exploreOk: Boolean(exploreReply.ok) && Array.isArray(exploreReply.rows) && exploreReply.rows.length >= 2,
    exploreRows: Array.isArray(exploreReply.rows) ? exploreReply.rows.length : 0,
    exploreMs,
    bundleOk: Boolean(bundleReply.ok) && Boolean(bundleReply.bundle && bundleReply.bundle.ok),
    bundleMs,
  };
}

function runMultiFiberStress() {
  const code = `
    (require "lib/edsl")
    (require "lib/archive")
    (require "lib/explore")
    (require "lib/bundle")
    (require "lib/director")
    (require "std/json")
    (define parents (list (edsl-preset "paris") (edsl-preset "lava-canyon")
                          (edsl-preset "candy-clouds") (edsl-preset "aurora-ice")
                          (edsl-preset "cyber-rain")))
    (define t0 (monotonic-ms))
    (explore-start! 2 6)
    (define s1 (explore-pump! parents 1 6))
    (define s-blocked (explore-pump! parents 77 4))
    (let loop ((i 0))
      (explore-step!)
      (if (and (< i 120) (> (hash-ref (explore-stats) "in-flight" 0) 0))
        (loop (+ i 1))
        #t))
    (define taken1 (list (explore-take!) (explore-take!) (explore-take!)))
    (define s2 (explore-pump! parents 31 6))
    (let loop2 ((i 0))
      (explore-step!)
      (if (and (< i 120) (> (hash-ref (explore-stats) "in-flight" 0) 0))
        (loop2 (+ i 1))
        #t))
    (define ov (explore-offload-verify 1000))
    (define st (explore-stats))
    (explore-stop!)
    (define elapsed (- (monotonic-ms) t0))
    (display (json-encode
      (hash "s1" s1 "blocked" s-blocked "s2" s2
            "completed" (hash-ref st "completed" 0)
            "ready" (hash-ref st "ready" 0)
            "offload_mode" (hash-ref ov "mode" "local")
            "elapsed_ms" elapsed)))
    (newline)
  `;
  const r = spawnSync(BIN, ["--quiet", "-e", code], { cwd: ROOT, encoding: "utf8", timeout: 25000 });
  if (r.status !== 0) {
    throw new Error("Multi-fiber stress failed: " + (r.stderr || r.stdout));
  }
  const line = r.stdout.trim().split("\n").pop();
  return JSON.parse(line);
}

const [core, work, fiber] = [
  await runCoreTickBench(),
  await runWorkOffloadBench(),
  runMultiFiberStress(),
];

console.log(
  `core-18hz ticks=${core.ticks} states=${core.states} err=${core.errs} ` +
  `rtt_ms(p50=${core.p50.toFixed(2)} p95=${core.p95.toFixed(2)} p99=${core.p99.toFixed(2)} max=${core.max.toFixed(2)}) ` +
  `rss=${core.rssMiB.toFixed(1)}MiB`
);
console.log(
  `work-offload explore_ok=${work.exploreOk} rows=${work.exploreRows} (${work.exploreMs.toFixed(1)}ms) ` +
  `bundle_ok=${work.bundleOk} (${work.bundleMs.toFixed(1)}ms)`
);
const throughput = fiber.elapsed_ms > 0 ? (fiber.completed * 1000) / fiber.elapsed_ms : 0;
console.log(
  `multi-fiber s1=${fiber.s1} blocked=${fiber.blocked} s2=${fiber.s2} completed=${fiber.completed} ` +
  `elapsed=${fiber.elapsed_ms.toFixed(1)}ms throughput=${throughput.toFixed(1)}cand/s offload=${fiber.offload_mode}`
);

const failures = [];
if (core.errs > 0) failures.push(`core errs=${core.errs}`);
if (core.states < core.ticks) failures.push(`dropped states ${core.states}/${core.ticks}`);