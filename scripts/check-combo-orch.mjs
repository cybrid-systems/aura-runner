#!/usr/bin/env node
// Live E2E verification for off-process core/work.aura multi-fiber obstacle combo
// evolution + std/orch director, ensuring core/main.aura ticks stay silky smooth.
import assert from "node:assert/strict";
import net from "node:net";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(new URL("..", import.meta.url).pathname);
const port = Number(process.env.AURA_RUNNER_PORT || 18799);
const outDir = path.join(root, "out");
fs.mkdirSync(outDir, { recursive: true });
const logPath = path.join(outDir, "combo-orch-e2e.log");
const logFd = fs.openSync(logPath, "w");

const env = { ...process.env, AURA_RUNNER_PORT: String(port), AURA_ARENA_MOVING_COMPACT: "0" };
delete env.AURA_SANDBOX;

const core = spawn("aura", ["--quiet", "--preset", "dev", "--grant", "network", "core/main.aura"], {
  cwd: root,
  env,
  stdio: ["ignore", logFd, logFd],
});

const worker = spawn("aura", ["--quiet", "--preset", "dev", "--grant", "network", "core/work.aura"], {
  cwd: root,
  env,
  stdio: ["pipe", "pipe", "pipe"],
});

async function waitBoot(timeoutMs = 30000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (core.exitCode !== null) throw new Error(`core exited early: ${core.exitCode}`);
    const txt = fs.readFileSync(logPath, "utf8");
    if (txt.includes("PORT ")) return;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("core boot timed out");
}

function connectTcp(p) {
  return new Promise((resolve, reject) => {
    const s = net.createConnection({ host: "127.0.0.1", port: p }, () => {
      // The bridge disables Nagle on its core socket. With Nagle on, a tick
      // written while an earlier small write is still unacked waits for the
      // core's delayed ACK, which added ~40 ms to the measured latency.
      s.setNoDelay(true);
      resolve(s);
    });
    s.on("error", reject);
  });
}

try {
  // Wait for both core/main.aura and off-process core/work.aura to boot
  let workerReadyResolve;
  const workerReadyP = new Promise((r) => { workerReadyResolve = r; });
  let wBuf = "";
  let sock = null;
  const sendToCore = (obj) => { if (sock && !sock.destroyed) sock.write(JSON.stringify(obj) + "\n"); };

  worker.stdout.on("data", (chunk) => {
    wBuf += chunk.toString("utf8");
    let nl;
    while ((nl = wBuf.indexOf("\n")) >= 0) {
      const line = wBuf.slice(0, nl).trim();
      wBuf = wBuf.slice(nl + 1);
      if (!line || !line.startsWith("{")) continue;
      try {
        const msg = JSON.parse(line);
        if (msg.op === "work-ready") workerReadyResolve();
        else if (msg.op === "work-reply") sendToCore(msg);
      } catch {}
    }
  });

  await Promise.all([waitBoot(), workerReadyP]);
  sock = await connectTcp(port);

  let buf = "";
  const ops = {};
  const chunkOrigins = {};
  const comboSnaps = [];
  let stateWaiters = [];

  sock.on("data", (chunk) => {
    buf += chunk.toString("utf8");
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      const op = msg.op || "?";
      ops[op] = (ops[op] || 0) + 1;
      if (op === "work-ask") {
        // Bridge work-ask directly to off-process core/work.aura (same as bridge/server.mjs)
        worker.stdin.write(JSON.stringify({ ...msg, op: "work" }) + "\n");
        continue;
      }
      if (op === "chunk") {
        const orig = msg.origin || "?";
        chunkOrigins[orig] = (chunkOrigins[orig] || 0) + 1;
      }
      if (msg.comboOrch && typeof msg.comboOrch === "object" && msg.comboOrch.runs > 0) {
        comboSnaps.push(msg.comboOrch);
      }
      if (op === "state" && stateWaiters.length) {
        const w = stateWaiters.shift();
        w(msg);
      }
    }
  });

  const nextState = (timeoutMs = 2000) =>
    new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("tick state timeout")), timeoutMs);
      stateWaiters.push((m) => { clearTimeout(t); resolve(m); });
    });

  // Notify core that off-process worker is ready (just like bridge/server.mjs)
  sendToCore({ op: "work-ready", ready: true });
  sendToCore({ op: "hello", seed: 77 });
  await new Promise((r) => setTimeout(r, 800));

  const latencies = [];
  const totalTicks = 280;
  for (let i = 0; i < totalTicks; i++) {
    const t0 = performance.now();
    const p = nextState(2000);
    sendToCore({ op: "tick", jump: 0, slide: 0, lane: 0 });
    await p;
    latencies.push(performance.now() - t0);
    await new Promise((r) => setTimeout(r, 30));
  }

  sendToCore({ op: "bye" });
  sock.end();

  latencies.sort((a, b) => a - b);
  const p50 = latencies[Math.floor(latencies.length * 0.50)];
  const p95 = latencies[Math.floor(latencies.length * 0.95)];
  const p99 = latencies[Math.floor(latencies.length * 0.99)];
  const mx = latencies[latencies.length - 1];

  console.log("ops:", JSON.stringify(ops));
  console.log("chunkOrigins:", JSON.stringify(chunkOrigins));
  console.log(`tick_ms: count=${latencies.length} p50=${p50.toFixed(2)} p95=${p95.toFixed(2)} p99=${p99.toFixed(2)} max=${mx.toFixed(2)}`);
  console.log("comboOrch snapshots seen:", comboSnaps.length);
  if (comboSnaps.length) {
    console.log("latest comboOrch:", JSON.stringify(comboSnaps[comboSnaps.length - 1]));
  }

  assert.equal(ops.err || 0, 0, "expected zero err ops");
  assert.ok((ops.state || 0) >= totalTicks, "expected state for every tick");
  assert.ok(comboSnaps.length > 0, "expected comboOrch to complete >= 1 evolution cycle");
  const last = comboSnaps[comboSnaps.length - 1];
  assert.equal(last.offload, true, "expected off-process worker offload active");
  assert.ok(last.runs >= 1, "expected comboOrch runs >= 1");
  assert.ok(last.explored >= 12, "expected 4-fiber exploration >= 12 candidates");
  assert.ok(last.passed >= 1, "expected >= 1 fair passing candidate");
  assert.ok(typeof last.winner === "string" && last.winner.length > 0, "expected named winner");
  assert.ok((chunkOrigins["combo-orch"] || 0) >= 1, "expected at least 1 evolved combo-orch chunk deployed live");
  assert.ok(p50 < 30, `expected smooth p50 tick latency < 30ms, got ${p50.toFixed(2)}ms`);
  assert.ok(p95 < 80, `expected smooth p95 tick latency < 80ms, got ${p95.toFixed(2)}ms`);
  assert.ok(mx < 140, `expected no >140ms freeze spikes, got ${mx.toFixed(2)}ms`);
  console.log("Live TCP off-process combo-orch E2E: OK");
} finally {
  core.kill("SIGTERM");
  worker.kill("SIGTERM");
  fs.closeSync(logFd);
}
