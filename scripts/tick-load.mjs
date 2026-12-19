// Server-side tick load, no rendering (issue #145).
//
// Starts the Aura core and the Node bridge on temporary ports with the
// same arguments ./run.sh uses (ffi grant, LUMEN_KERNEL default), opens
// one WebSocket to the bridge, and sends deterministic input ticks at a
// fixed rate (20/30/60 Hz). There is no browser and no rAF, so the state
// arrival interval is the server's authority cadence alone. The core
// runs with LUMEN_IDLE_TRACE=all and every slice is summarised by phase.
//
//   node scripts/tick-load.mjs --hz 20 --seconds 120
//   node scripts/tick-load.mjs --hz 60 --seconds 30 --kernel 0
//   node scripts/tick-load.mjs --hz 20 --seconds 120 --out out/tick-load.json
//   node scripts/tick-load.mjs --hz 20 --seconds 600 --restart-every 2000
//
// The report carries the CPU model, cores, load1 start/end, Aura pin and
// the git commit. A start or end load1 above --max-load (default 2) is
// recorded as a contamination, not a conclusion.
import { spawn } from "node:child_process";
import "./core-env.mjs";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
function arg(name, fallback) {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback;
}
const hz = Math.max(1, Number(arg("hz", 20)));
const seconds = Math.max(1, Number(arg("seconds", 120)));
const warmup = Math.max(0, Number(arg("warmup", 2)));
const seed = Math.trunc(Number(arg("seed", 42))) || 42;
const maxLoad = Number(arg("max-load", 2));
const kernelWanted = arg("kernel", "auto");
const evolver = Number(arg("evolver", 1)) !== 0;
const killWorkerAt = Number(arg("kill-worker-at", 0));
// Restart the run every N ticks. A real page restarts after a death (or
// from the R key); the steady no-death run alone does not see the reset
// path, the welcome/chunk replay or the kernel cache being re-packed.
const restartEvery = Math.max(0, Math.trunc(Number(arg("restart-every", 0))));
const quiet = args.includes("--quiet");
const outFile = path.resolve(root, arg("out", "out/tick-load.json"));
const auraBin = process.env.AURA_BIN || "aura";

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[i];
}
function summarize(values) {
  if (!values.length) return { n: 0, p50: 0, p95: 0, p99: 0, max: 0, mean: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  let total = 0;
  for (const v of values) total += v;
  return {
    n: values.length,
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
    max: sorted[sorted.length - 1],
    mean: total / values.length,
  };
}
function roundStats(s) {
  const out = {};
  for (const [k, v] of Object.entries(s)) out[k] = typeof v === "number" ? Math.round(v * 1000) / 1000 : v;
  return out;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}
function waitPort(port, child, limitMs) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const tick = () => {
      const sock = net.connect({ host: "127.0.0.1", port });
      sock.once("connect", () => {
        sock.destroy();
        resolve();
      });
      sock.once("error", () => {
        sock.destroy();
        if (child.exitCode !== null) reject(new Error("bridge exited"));
        else if (Date.now() - t0 > limitMs) reject(new Error("bridge port timeout"));
        else setTimeout(tick, 100);
      });
    };
    tick();
  });
}
function waitLine(getter, needle, child, limitMs) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const tick = () => {
      if (getter().includes(needle)) {
        resolve();
        return;
      }
      if (child.exitCode !== null) {
        reject(new Error(`core exited before ${needle}\n${getter().slice(-3000)}`));
        return;
      }
      if (Date.now() - t0 > limitMs) {
        reject(new Error(`timeout waiting for ${needle}\n${getter().slice(-3000)}`));
        return;
      }
      setTimeout(tick, 50);
    };
    tick();
  });
}
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function childPids(ppid) {
  const out = [];
  try {
    for (const name of fs.readdirSync("/proc")) {
      if (!/^\d+$/.test(name)) continue;
      const stat = fs.readFileSync(`/proc/${name}/stat`, "utf8");
      const rest = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
      if (Number(rest[1]) === ppid) out.push(Number(name));
    }
  } catch { /* races are fine */ }
  return out;
}
function cpuTicks(pid) {
  try {
    const text = fs.readFileSync(`/proc/${pid}/stat`, "utf8");
    const rest = text.slice(text.lastIndexOf(")") + 2).split(/\s+/);
    return (Number(rest[11]) || 0) + (Number(rest[12]) || 0);
  } catch {
    return 0;
  }
}
function rssKb(pid) {
  try {
    const m = /VmRSS:\s+(\d+) kB/.exec(fs.readFileSync(`/proc/${pid}/status`, "utf8"));
    return m ? Number(m[1]) : 0;
  } catch {
    return 0;
  }
}
function cpuModel() {
  try {
    const m = /model name\s*:\s*(.+)/i.exec(fs.readFileSync("/proc/cpuinfo", "utf8"))
      || /Hardware\s*:\s*(.+)/i.exec(fs.readFileSync("/proc/cpuinfo", "utf8"));
    return m ? m[1].trim() : os.cpus()[0]?.model || "";
  } catch {
    return "";
  }
}
function pin() {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(root, "baseline", "aura-baseline.json"), "utf8"));
    return { commit_sha: j.aura?.commit_sha || null, nightly_tag: j.aura?.nightly_tag || null };
  } catch {
    return null;
  }
}
function gitCommit() {
  try {
    const head = fs.readFileSync(path.join(root, ".git", "HEAD"), "utf8").trim();
    if (head.startsWith("ref: ")) {
      return fs.readFileSync(path.join(root, ".git", head.slice(5)), "utf8").trim();
    }
    return head;
  } catch {
    return null;
  }
}

// mulberry32: the same tick stream on every run.
function rng(seedValue) {
  let a = seedValue >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function parseIdle(lines) {
  const all = lines.join("\n");
  const out = [];
  for (const m of all.matchAll(/IDLE phase=(\S+) ms=([\d.]+) kind=(\S+) tick=(\d+) state=(-?[\d.]+)/g)) {
    out.push({
      phase: m[1],
      ms: Number(m[2]),
      kind: m[3],
      tick: Number(m[4]),
      stateAge: Number(m[5]),
    });
  }
  return out;
}
function phaseTable(idle, kind) {
  const by = new Map();
  for (const row of idle) {
    if (kind && row.kind !== kind) continue;
    const cur = by.get(row.phase) || { phase: row.phase, values: [] };
    cur.values.push(row.ms);
    by.set(row.phase, cur);
  }
  return [...by.values()]
    .map((row) => ({ phase: row.phase, ...roundStats(summarize(row.values)) }))
    .sort((a, b) => b.p99 - a.p99);
}

async function oneRun() {
  const corePort = await freePort();
  const webPort = await freePort();
  const hasKernel = fs.existsSync(path.join(root, "out", "kernel", "liblumen_kernel.so"));
  const kernelOn = kernelWanted === "0" ? false : kernelWanted === "1" ? true : hasKernel;
  const grant = kernelOn ? "network,ffi" : "network";
  const logPath = path.join(root, "out", "tick-load-core.log");
  fs.mkdirSync(path.dirname(logPath), { recursive: true });
  const env = {
    ...process.env,
    AURA_RUNNER_PORT: String(corePort),
    AURA_RUNNER_WEB: String(webPort),
    AURA_BIN: auraBin,
    AURA_WORK: root,
    LUMEN_IDLE_TRACE: "all",
    LUMEN_KERNEL: kernelOn ? "1" : "0",
    LUMEN_TRIAL_KERNEL: kernelOn ? "1" : "0",
    LLM_API_KEY: "",
    LLM_BASE_URL: "",
    LUMEN_LLM_OFF: "1",
  };
  delete env.LUMEN_SKIP_EVOLVER;
  if (!evolver) env.LUMEN_SKIP_EVOLVER = "1";
  const loadStart = os.loadavg();
  const core = spawn(auraBin, ["--quiet", "--preset", "dev", "--grant", grant, "core/main.aura"], {
    cwd: root,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let coreOut = "";
  core.stdout.on("data", (c) => { coreOut += c.toString(); });
  core.stderr.on("data", (c) => { coreOut += c.toString(); });
  const bridge = spawn(process.execPath, ["bridge/server.mjs"], {
    cwd: root,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let bridgeOut = "";
  bridge.stdout.on("data", (c) => { bridgeOut += c.toString(); });
  bridge.stderr.on("data", (c) => { bridgeOut += c.toString(); });

  const workLog = path.join(root, "out", "work.log");
  let workStart = 0;
  try { workStart = fs.statSync(workLog).size; } catch { /* absent */ }
  const result = {
    hz,
    seconds,
    warmup,
    seed,
    evolver,
    kernel: { on: kernelOn, grant, available: hasKernel },
    ports: { core: corePort, web: webPort },
    loadStart,
    cpu: cpuModel(),
  };
  let ws = null;
  try {
    await waitLine(() => coreOut, "PORT ", core, 240000);
    await waitPort(webPort, bridge, 30000);
    const linkedAt = Date.now();
    ws = new WebSocket(`ws://127.0.0.1:${webPort}/ws`);
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = (ev) => reject(new Error(`websocket error ${ev?.message || ""}`));
    });

    let welcomedAt = 0;
    let windowStart = 0;
    const stateAt = [];
    const stateBytes = [];
    const service = [];
    const serviceExact = [];
    const sends = [];
    let states = 0;
    let bytes = 0;
    let ticks = 0;
    let lastX = 0;
    let workerKilledAt = 0;
    let stop = false;
    const chunkPieces = [];
    const chunkMovers = [];

    ws.onmessage = (ev) => {
      if (typeof ev.data !== "string") return;
      const text = ev.data;
      let msg;
      try { msg = JSON.parse(text); } catch { return; }
      if (!msg || msg.op === "welcome") {
        if (msg && msg.op === "welcome") welcomedAt = performance.now();
        return;
      }
      if (msg.op === "chunk") {
        const pieces = Array.isArray(msg.pieces) ? msg.pieces : [];
        chunkPieces.push(pieces.length);
        chunkMovers.push(pieces.filter((q) => Array.isArray(q)
          && (q[0] === 8 || q[0] === 9 || q[0] === 10)).length);
        return;
      }
      if (msg.op === "state") {
        const now = performance.now();
        if (typeof msg.x === "number") lastX = msg.x;
        if (!windowStart) return;
        states += 1;
        bytes += Buffer.byteLength(text);
        stateAt.push(now);
        stateBytes.push(Buffer.byteLength(text));
        if (sends.length) {
          const sent = sends.shift();
          const dt = now - sent;
          if (windowStart && sent >= windowStart) {
            service.push(dt);
            if (sends.length === 0) serviceExact.push(dt);
          }
        }
      }
    };

    // The page's hello carries the seed and the compact state request.
    const hello = {
      op: "hello",
      seed,
      compact: 1,
      evolver: evolver ? 1 : 0,
      daily: 0,
      venue: "garden",
      resume: false,
    };
    ws.send(JSON.stringify(hello));
    const helloBy = Date.now() + 120000;
    while (!welcomedAt && Date.now() < helloBy) await sleep(20);
    if (!welcomedAt) throw new Error("no welcome after hello");
    if (warmup > 0) await sleep(warmup * 1000);

    const rand = rng(seed);
    const period = 1000 / hz;
    windowStart = performance.now();
    const endAt = windowStart + seconds * 1000;
    const cpuStart = cpuTicks(core.pid);
    const bridgeCpuStart = cpuTicks(bridge.pid);
    const rssStart = rssKb(core.pid);
    let next = windowStart;
    while (!stop) {
      const now = performance.now();
      if (killWorkerAt > 0 && !workerKilledAt
          && now - windowStart >= killWorkerAt * 1000) {
        const pids = childPids(bridge.pid).filter((pid) => {
          try {
            return fs.readFileSync(`/proc/${pid}/cmdline`, "utf8").includes("core/work.aura");
          } catch { return false; }
        });
        if (pids.length) {
          try { process.kill(pids[0], "SIGKILL"); } catch { /* gone */ }
          workerKilledAt = now - windowStart;
        }
      }
      if (now >= next) {
        // Keep an absolute schedule; a late loop does not drift the rate.
        const jump = rand() < 0.05 ? 1 : 0;
        const slide = rand() < 0.05 ? 1 : 0;
        const r = rand();
        const lane = r < 0.06 ? -1 : r > 0.94 ? 1 : 0;
        const tick = {
          op: "tick",
          jump,
          slide,
          lane,
          skill: 0,
          combo: 0,
          near: 0,
          overtakes: 0,
          level: 0,
          hearts: 3,
          dt: Math.round(period),
          x: Math.round(lastX * 10) / 10,
          held: 0,
          assist: 1,
          varjump: 0,
          wave: 0,
          wait: 0,
        };
        ws.send(JSON.stringify(tick));
        sends.push(now);
        ticks += 1;
        if (restartEvery > 0 && ticks % restartEvery === 0) {
          ws.send(JSON.stringify({
            op: "restart", seed, evolver: evolver ? 1 : 0, daily: 0,
          }));
          lastX = 0;
        }
        next += period;
        if (next < now) next = now + period;
      }
      if (performance.now() >= endAt) stop = true;
      else await sleep(Math.max(0, Math.min(5, next - performance.now())));
    }
    // Let the tail states land.
    const drainBy = Date.now() + 2000;
    while (sends.length && Date.now() < drainBy) await sleep(10);
    const cpuEnd = cpuTicks(core.pid);
    const bridgeCpuEnd = cpuTicks(bridge.pid);
    const spanMs = performance.now() - windowStart;
    const loadEnd = os.loadavg();

    const gaps = [];
    for (let i = 1; i < stateAt.length; i++) gaps.push(stateAt[i] - stateAt[i - 1]);
    const idle = parseIdle(coreOut.split("\n"));
    const kernelTrace = [];
    for (const m of coreOut.matchAll(/^KTRACE step=(\d+) (?:ms=(\d+) )?ns=(\d+) nm=(\d+) n=(\d+) packs=(\d+) snap=(\d+) rows=(\d+) fall=(\d+)(?: head=(\d+) used=(\d+) cap=(\d+) movers=(\d+) slabs=(\d+) gaps=(\d+))? why=(\S*)/gm)) {
      kernelTrace.push({
        step: Number(m[1]), ms: m[2] === undefined ? null : Number(m[2]),
        statics: Number(m[3]), movers: Number(m[4]), pieces: Number(m[5]),
        packs: Number(m[6]), snapshots: Number(m[7]), moverRows: Number(m[8]),
        fallbacks: Number(m[9]), head: m[10] === undefined ? null : Number(m[10]),
        used: m[11] === undefined ? null : Number(m[11]),
        cap: m[12] === undefined ? null : Number(m[12]),
        moverCount: m[13] === undefined ? null : Number(m[13]),
        slabs: m[14] === undefined ? null : Number(m[14]),
        gaps: m[15] === undefined ? null : Number(m[15]), why: m[16],
      });
    }
    result.kernelTrace = kernelTrace;
    const tickIdle = idle.filter((row) => row.kind === "tick");
    const idleOnly = idle.filter((row) => row.kind === "idle");
    // Slice windows cover the whole process, not only the measured run;
    // keep them as a reference and note it in the report.
    result.linkMs = Date.now() - linkedAt;
    result.spanMs = spanMs;
    result.ticks = ticks;
    result.restartEvery = restartEvery;
    result.states = states;
    result.stateHz = spanMs > 0 ? states / (spanMs / 1000) : 0;
    result.stateGaps = roundStats(summarize(gaps));
    result.stateP50ErrorMs = gaps.length ? result.stateGaps.p50 - period : 0;
    result.service = roundStats(summarize(service));
    result.serviceExact = roundStats(summarize(serviceExact));
    result.bytesPerState = states ? bytes / states : 0;
    result.stateBytes = roundStats(summarize(stateBytes));
    result.coreCpuPct = spanMs > 0 ? ((cpuEnd - cpuStart) / 100) / (spanMs / 1000) * 100 : 0;
    result.bridgeCpuPct = spanMs > 0 ? ((bridgeCpuEnd - bridgeCpuStart) / 100) / (spanMs / 1000) * 100 : 0;
    const rssEnd = rssKb(core.pid);
    result.rssKb = {
      start: rssStart,
      end: rssEnd,
      growth: rssEnd - rssStart,
      bridge: rssKb(bridge.pid),
    };
    result.loadEnd = loadEnd;
    result.contaminated = Math.max(loadStart[0], loadEnd[0]) > maxLoad;
    result.maxLoad = maxLoad;
    result.idle = {
      slices: idle.length,
      tick: roundStats(summarize(tickIdle.map((row) => row.ms))),
      idle: roundStats(summarize(idleOnly.map((row) => row.ms))),
      over8: idle.filter((row) => row.ms > 8).length,
      phasesTick: phaseTable(idle, "tick"),
      phasesIdle: phaseTable(idle, "idle"),
    };
    let workText = "";
    try {
      const text = fs.readFileSync(workLog, "utf8");
      workText = workStart > 0 ? text.slice(workStart) : text;
    } catch { /* absent */ }
    result.workerKilledAtMs = workerKilledAt;
    try {
      const res = await fetch(`http://127.0.0.1:${webPort}/work-status`);
      result.workerStatus = await res.json();
    } catch { /* bridge gone */ }
    result.worker = {
      ready: /ready true/.test(workText),
      exits: (workText.match(/worker exit/g) || []).length,
      errors: (workText.match(/worker error/g) || []).length,
    };
    result.chunks = {
      messages: chunkPieces.length,
      pieces: roundStats(summarize(chunkPieces)),
      movers: roundStats(summarize(chunkMovers)),
    };
    // The pump slice is one tick's whole step loop (three 1/60 s steps).
    const pump = tickIdle.filter((row) => row.phase === "pump");
    result.pump = roundStats(summarize(pump.map((row) => row.ms)));
    result.pumpPerStep = roundStats(summarize(pump.map((row) => row.ms / 3)));
    // Split the measured window into thirds. A cost that grows with the
    // number of pieces (or a cache that stops hitting) shows up as a
    // later third that is slower than the first.
    const span = Math.max(1, spanMs);
    result.segments = [0, 1, 2].map((seg) => {
      const t0 = windowStart + (span * seg) / 3;
      const t1 = seg === 2 ? Infinity : windowStart + (span * (seg + 1)) / 3;
      const segGaps = [];
      for (let i = 1; i < stateAt.length; i++) {
        if (stateAt[i] >= t0 && stateAt[i] < t1) segGaps.push(stateAt[i] - stateAt[i - 1]);
      }
      const segStates = stateAt.filter((t) => t >= t0 && t < t1).length;
      // IDLE tick numbers do not share the wall clock; use the pump rows
      // recorded while this segment ran by their position in the list.
      const pumpAll = pump.map((row) => row.ms);
      const lo = Math.floor((pumpAll.length * seg) / 3);
      const hi = seg === 2 ? pumpAll.length : Math.floor((pumpAll.length * (seg + 1)) / 3);
      const segPump = pumpAll.slice(lo, hi);
      return {
        index: seg + 1,
        states: segStates,
        stateHz: (span / 3) > 0 ? segStates / (span / 3000) : 0,
        gaps: roundStats(summarize(segGaps)),
        pump: roundStats(summarize(segPump)),
        pumpPerStep: roundStats(summarize(segPump.map((ms) => ms / 3))),
        pumpSlices: segPump.length,
      };
    });
    const first = result.segments[0];
    const last = result.segments[2];
    result.drift = {
      pumpP50Ratio: first.pump.p50 > 0 ? last.pump.p50 / first.pump.p50 : 0,
      stateHzRatio: first.stateHz > 0 ? last.stateHz / first.stateHz : 0,
      gapP99Ratio: first.gaps.p99 > 0 ? last.gaps.p99 / first.gaps.p99 : 0,
    };
    fs.writeFileSync(logPath, coreOut);
    result.log = path.relative(root, logPath);
    return result;
  } finally {
    if (ws) {
      try { ws.close(); } catch { /* gone */ }
    }
    try { core.kill("SIGTERM"); } catch { /* gone */ }
    try { bridge.kill("SIGTERM"); } catch { /* gone */ }
    await sleep(300);
    try { core.kill("SIGKILL"); } catch { /* gone */ }
    try { bridge.kill("SIGKILL"); } catch { /* gone */ }
  }
}

async function main() {
  if (!Number.isFinite(hz) || hz <= 0 || hz > 240) throw new Error("--hz must be 1..240");
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error("--seconds must be positive");
  if (process.env.LUMEN_BUILD_KERNEL !== "0") {
    const { spawnSync } = await import("node:child_process");
    spawnSync("bash", [path.join(root, "scripts", "build-kernel.sh")], {
      cwd: root, encoding: "utf8", timeout: 120000,
    });
  }
  const started = new Date().toISOString();
  const run = await oneRun();
  const report = {
    schema: 1,
    tool: "scripts/tick-load.mjs",
    started,
    hz,
    seconds,
    warmup,
    seed,
    commit: gitCommit(),
    pin: pin(),
    // The pin field is baseline/aura-baseline.json; AURA_BIN can point at a
    // different build (a before/after pin comparison), so record it too.
    binary: auraBin,
    machine: {
      cpu: cpuModel(),
      cores: os.cpus().length,
      platform: os.platform(),
      release: os.release(),
      loadStart: run.loadStart,
      loadEnd: run.loadEnd,
      maxLoad,
    },
    runs: [run],
    contaminated: run.contaminated,
  };
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(report, null, 2) + "\n");
  if (!quiet) {
    const g = run.stateGaps;
    const s = run.service;
    const p = run.pump;
    process.stderr.write(
      `tick-load ${hz} Hz ${seconds}s kernel ${run.kernel.on ? "on" : "off"}: ` +
      `state ${run.stateHz.toFixed(2)} Hz gap p50 ${g.p50.toFixed(1)} p95 ${g.p95.toFixed(1)} ` +
      `p99 ${g.p99.toFixed(1)} max ${g.max.toFixed(1)} ms  ` +
      `service p50 ${s.p50.toFixed(1)} p99 ${s.p99.toFixed(1)} max ${s.max.toFixed(1)} ms  ` +
      `pump p50 ${p.p50.toFixed(2)} p99 ${p.p99.toFixed(2)} max ${p.max.toFixed(2)} ms ` +
      `(${run.pumpPerStep.p50.toFixed(2)} ms/step)  ` +
      `core cpu ${run.coreCpuPct.toFixed(1)}%  ${run.bytesPerState.toFixed(0)} B/state  ` +
      `states ${run.states}/${run.ticks} ticks  ` +
      `load ${run.loadStart[0].toFixed(2)}->${run.loadEnd[0].toFixed(2)}` +
      `${run.contaminated ? "  CONTAMINATED" : ""}\n`,
    );
    process.stderr.write(`wrote ${path.relative(root, outFile)}\n`);
  }
}

main().catch((err) => {
  process.stderr.write(String(err && err.stack || err) + "\n");
  process.exit(1);
});
