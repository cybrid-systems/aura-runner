#!/usr/bin/env node
// Multi-fiber + offload exploration performance & 18Hz tick stability gate (#195).
// Verifies:
//   1. Live core/main.aura 18Hz tick RTT (p50/p99/max), zero dropped ticks, RSS ceiling.
//   2. Off-process core/work.aura "explore" (4-beat director + style) & "bundle" offload latency.
//   3. Multi-fiber lib/explore worker pool throughput, strict backpressure, and offload:* verify.
import { spawn, spawnSync } from "node:child_process";
import "./core-env.mjs";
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
if (core.p99 > 120) failures.push("core p99 " + core.p99.toFixed(1) + "ms");
if (core.rssMiB > 1024) failures.push("core rss " + core.rssMiB.toFixed(1) + "MiB");
if (!work.exploreOk) failures.push("work explore failed");
if (!work.bundleOk) failures.push("work bundle failed");
if (!(fiber.completed >= 4)) failures.push("fiber completed " + fiber.completed);
if (!(fiber.blocked === 0)) failures.push("backpressure leaked " + fiber.blocked);

// ---- Real bridge session (#197): the page path must issue explore/bundle,
// ship pool candidates, keep evolver=0 / daily=1 isolated, and fall back to
// low CPU after the WebSocket disconnects (#198).
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LIVE_PORT = Number(process.env.EXPLORE_LIVE_PORT || 18941);
const LIVE_WEB = LIVE_PORT + 1;

function auraCorePids() {
  const out = [];
  for (const p of fs.readdirSync("/proc")) {
    if (!/^[0-9]+$/.test(p)) continue;
    try {
      const a = fs.readFileSync("/proc/" + p + "/cmdline", "utf8").split(String.fromCharCode(0));
      if (!(a.some((x) => x.endsWith("/libexec/aura") || x.endsWith("/build/aura")) && a.includes("core/main.aura") && a[0] !== "timeout")) continue;
      const env = fs.readFileSync("/proc/" + p + "/environ", "utf8");
      if (env.includes("AURA_RUNNER_PORT=" + LIVE_PORT + String.fromCharCode(0))) out.push(Number(p));
    } catch {}
  }
  return out;
}
function cpuTicks(pid) {
  try {
    const s = fs.readFileSync("/proc/" + pid + "/stat", "utf8");
    const f = s.slice(s.lastIndexOf(")") + 2).split(" ");
    return Number(f[11]) + Number(f[12]);
  } catch { return 0; }
}
async function cpuSeries(pid, secs) {
  const vals = [];
  let prev = cpuTicks(pid);
  for (let i = 0; i < secs; i++) {
    await sleep(1000);
    const c = cpuTicks(pid);
    vals.push(c - prev);
    prev = c;
  }
  return vals;
}
const readOut = (f) => { try { return fs.readFileSync(path.join(ROOT, "out", f), "utf8"); } catch { return ""; } };
function killAll(procs) {
  for (const p of procs) { try { p.kill("SIGTERM"); } catch {} }
  for (const pid of auraCorePids()) { try { process.kill(pid, "SIGKILL"); } catch {} }
  for (const p of procs) { try { p.kill("SIGKILL"); } catch {} }
}

async function liveSession(mode, playS) {
  fs.mkdirSync(path.join(ROOT, "out"), { recursive: true });
  for (const f of ["explore.log", "work.log"]) { try { fs.unlinkSync(path.join(ROOT, "out", f)); } catch {} }
  const coreProc = spawn(BIN, ["--quiet", "--preset", "dev", "--grant", "network", "core/main.aura"], {
    cwd: ROOT, env: { ...process.env, AURA_RUNNER_PORT: String(LIVE_PORT) }, stdio: ["ignore", "pipe", "pipe"],
  });
  let boot = "";
  coreProc.stdout.on("data", (d) => (boot += d));
  coreProc.stderr.on("data", (d) => (boot += d));
  const t0 = Date.now();
  while (!boot.includes("PORT ") && Date.now() - t0 < 40000 && coreProc.exitCode === null) await sleep(100);
  if (!boot.includes("PORT ")) { killAll([coreProc]); throw new Error("live core boot failed: " + boot.slice(-300)); }
  const bridge = spawn(process.execPath, ["bridge/server.mjs"], {
    cwd: ROOT, env: { ...process.env, AURA_RUNNER_PORT: String(LIVE_PORT), AURA_RUNNER_WEB: String(LIVE_WEB) }, stdio: ["ignore", "pipe", "pipe"],
  });
  let ws = null;
  for (let i = 0; i < 100 && !ws; i++) {
    try {
      const w = new WebSocket("ws://127.0.0.1:" + LIVE_WEB + "/ws");
      await new Promise((res, rej) => { w.onopen = res; w.onerror = rej; });
      ws = w;
    } catch { await sleep(100); }
  }
  if (!ws) { killAll([bridge, coreProc]); throw new Error("bridge websocket unavailable"); }
  let states = 0;
  ws.onmessage = (e) => { try { if (JSON.parse(String(e.data)).op === "state") states++; } catch {} };
  const hello = { op: "hello", seed: 42, evolver: mode === "off" ? 0 : 1 };
  if (mode === "daily") hello.daily = 1;
  ws.send(JSON.stringify(hello));
  await sleep(300);
  const pid = auraCorePids()[0];
  let i = 0;
  const ticker = setInterval(() => {
    try { ws.send(JSON.stringify({ op: "tick", jump: i % 15 === 0 ? 1 : 0, slide: 0, lane: 0 })); } catch {}
    i++;
  }, 56);
  await sleep(Math.max(1000, playS * 1000 - 4000));
  if (mode === "evolver") {
    try { ws.send(JSON.stringify({ op: "wish", text: "another world", source: "voice", lang: "en" })); } catch {}
  }
  await sleep(2500);
  if (mode === "evolver") {
    try { ws.send(JSON.stringify({ op: "wish", text: "another world", source: "voice", lang: "en" })); } catch {}
  }
  await sleep(1500);
  clearInterval(ticker);
  try { ws.close(); } catch {}
  const post = pid ? await cpuSeries(pid, 6) : [];
  const elog = readOut("explore.log").trim();
  const replies = readOut("work.log").split(String.fromCharCode(10)).filter((l) => /reply kind=(explore|bundle)/.test(l));
  killAll([bridge, coreProc]);
  await sleep(300);
  const num = (k) => { const m = elog.match(new RegExp(k + "=([0-9]+)")); return m ? Number(m[1]) : -1; };
  return {
    mode, states, post, elog,
    exploreReplies: replies.filter((l) => l.includes("kind=explore")).length,
    bundleReplies: replies.filter((l) => l.includes("kind=bundle")).length,
    replies,
    exploreAsks: num("explore_asks"), exploreDone: num("explore_done"),
    bundleAsks: num("bundle_asks"), bundleDone: num("bundle_done"),
    fiberReady: num("fiber_ready"), ready: num("ready"), taken: num("taken"),
    poolUsed: num("pool_used"), workers: num("workers"), poolRunning: num("pool_running"),
  };
}

// In-flight llm-proxy + queued concurrent llm-worker disconnect regression (#199).
// Ticks past motif-next (2500ms) and pals-next (5000ms) with llm-proxy ready and no
// llm-reply, then drops the socket and asserts post-disconnect CPU falls back to idle
// and a subsequent client can still reconnect cleanly.
async function liveLlmDisconnectSession() {
  const coreProc = spawn(BIN, ["--quiet", "--preset", "dev", "--grant", "network", "core/main.aura"], {
    cwd: ROOT,
    env: { ...process.env, AURA_RUNNER_PORT: String(LIVE_PORT), LLM_API_KEY: "dummy-disconnect-check" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let boot = "";
  coreProc.stdout.on("data", (d) => (boot += d));
  coreProc.stderr.on("data", (d) => (boot += d));
  const t0 = Date.now();
  while (!boot.includes("PORT ") && Date.now() - t0 < 40000 && coreProc.exitCode === null) await sleep(100);
  if (!boot.includes("PORT ")) { killAll([coreProc]); throw new Error("llm-disconnect core boot failed: " + boot.slice(-300)); }

  const sock = net.createConnection({ host: "127.0.0.1", port: LIVE_PORT });
  await new Promise((res, rej) => { sock.once("connect", res); sock.once("error", rej); });
  let states = 0;
  let llmAsks = 0;
  let buf = "";
  sock.on("data", (chunk) => {
    buf += chunk.toString("utf8");
    let idx;
    while ((idx = buf.indexOf(String.fromCharCode(10))) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      try {
        const m = JSON.parse(line);
        if (m.op === "state") states++;
        if (m.op === "llm-ask") llmAsks++;
      } catch {}
    }
  });
  const send = (s, obj) => s.write(JSON.stringify(obj) + String.fromCharCode(10));
  send(sock, { op: "llm-proxy", ready: true });
  send(sock, { op: "hello", seed: 42, evolver: 1 });
  await sleep(200);
  const pid = auraCorePids()[0] || coreProc.pid;
  for (let i = 0; i < 140; i++) {
    send(sock, { op: "tick", jump: i % 15 === 0 ? 1 : 0, slide: 0, lane: 0 });
    await sleep(56);
  }
  sock.destroy();
  const post = await cpuSeries(pid, 6);

  // Verify a second client can reconnect cleanly after cancelling in-flight waiters.
  let reconnectStates = 0;
  const sock2 = net.createConnection({ host: "127.0.0.1", port: LIVE_PORT });
  await new Promise((res, rej) => { sock2.once("connect", res); sock2.once("error", rej); });
  let buf2 = "";
  sock2.on("data", (chunk) => {
    buf2 += chunk.toString("utf8");
    let idx;
    while ((idx = buf2.indexOf(String.fromCharCode(10))) >= 0) {
      const line = buf2.slice(0, idx).trim();
      buf2 = buf2.slice(idx + 1);
      if (!line) continue;
      try { if (JSON.parse(line).op === "state") reconnectStates++; } catch {}
    }
  });
  send(sock2, { op: "hello", seed: 43, evolver: 0 });
  await sleep(150);
  for (let i = 0; i < 5; i++) {
    send(sock2, { op: "tick", jump: 0, slide: 0, lane: 0 });
    await sleep(50);
  }
  send(sock2, { op: "bye" });
  await sleep(100);
  sock2.destroy();
  killAll([coreProc]);
  await sleep(300);
  return { states, llmAsks, post, reconnectStates };
}

const live = [];
if (process.env.EXPLORE_SKIP_LIVE !== "1") {
  live.push(await liveSession("evolver", 8));
  live.push(await liveSession("off", 4));
  live.push(await liveSession("daily", 4));
  live.push(await liveSession("evolver", 9));
}
for (const s of live) {
  console.log(
    "live-" + s.mode + " states=" + s.states + " explore_replies=" + s.exploreReplies + " bundle_replies=" + s.bundleReplies +
    " explore_asks=" + s.exploreAsks + " explore_done=" + s.exploreDone + " bundle_asks=" + s.bundleAsks + " bundle_done=" + s.bundleDone +
    " workers=" + s.workers + " fiber_ready=" + s.fiberReady + " ready=" + s.ready + " taken=" + s.taken + " pool_used=" + s.poolUsed +
    " post_disconnect_cpu%=" + JSON.stringify(s.post)
  );
  if (s.replies.length) console.log("  " + s.replies.join(" | "));
  if (s.elog) console.log("  " + s.elog.split(String.fromCharCode(10)).join(" / "));
}
for (const s of live) {
  if (s.states < 20) failures.push("live-" + s.mode + " states " + s.states);
  if (s.mode === "evolver") {
    if (s.exploreReplies < 1 || s.exploreDone < 1) failures.push("live evolver: no completed explore reply");
    if (s.bundleReplies < 1 || s.bundleDone < 1) failures.push("live evolver: no completed bundle reply");
    if (s.workers !== 2 || s.poolRunning !== 1) failures.push("live evolver: pool not running with 2 workers");
    if (s.fiberReady < 1) failures.push("live evolver: fiber pool shipped no candidate");
    if (s.poolUsed < 1) failures.push("live evolver: pool candidate not consumed");
  } else {
    const total = s.exploreAsks + s.bundleAsks + s.fiberReady + s.poolUsed + s.exploreReplies + s.bundleReplies;
    if (total !== 0) failures.push("live-" + s.mode + " isolation broken: " + s.elog);
  }
  // After disconnect the core must be idle: the last 3 s (past a 3 s settle) below 25% CPU.
  const tail = s.post.slice(-3);
  if (!tail.length || tail.some((v) => v > 25)) failures.push("live-" + s.mode + " post-disconnect cpu " + JSON.stringify(s.post));
}

if (process.env.EXPLORE_SKIP_LIVE !== "1") {
  const llmDisc = await liveLlmDisconnectSession();
  console.log(
    "live-llm-disconnect states=" + llmDisc.states +
    " llm_asks=" + llmDisc.llmAsks +
    " reconnect_states=" + llmDisc.reconnectStates +
    " post_disconnect_cpu%=" + JSON.stringify(llmDisc.post)
  );
  if (llmDisc.states < 100) failures.push("live-llm-disconnect states " + llmDisc.states);
  if (llmDisc.llmAsks < 1) failures.push("live-llm-disconnect no llm-ask triggered");
  if (llmDisc.reconnectStates < 3) failures.push("live-llm-disconnect reconnect states " + llmDisc.reconnectStates);
  const tail = llmDisc.post.slice(-3);
  if (!tail.length || tail.some((v) => v > 15)) {
    failures.push("live-llm-disconnect post-disconnect cpu " + JSON.stringify(llmDisc.post));
  }
}

if (failures.length) {
  console.error("FAIL explore-perf: " + failures.join("; "));
  process.exit(1);
}
console.log("ok explore-perf");
