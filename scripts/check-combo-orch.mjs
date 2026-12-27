#!/usr/bin/env node
// Live E2E verification for multi-fiber obstacle combo evolution + std/orch director.
// Boots core/main.aura with the sandbox on, drives real ticks over TCP, and verifies:
//   1. Zero err ops and smooth tick latency (non-blocking background orch:spawn agent)
//   2. Multi-fiber orch:parallel exploration triggers & produces fair winning combos
//   3. Evolved combo chunks deploy into the live track alongside rich obstacles.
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

const child = spawn("aura", ["--quiet", "--preset", "dev", "--grant", "network", "core/main.aura"], {
  cwd: root,
  env,
  stdio: ["ignore", logFd, logFd],
});

async function waitBoot(timeoutMs = 30000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (child.exitCode !== null) throw new Error(`core exited early: ${child.exitCode}`);
    const txt = fs.readFileSync(logPath, "utf8");
    if (txt.includes("PORT ")) return;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("core boot timed out");
}

function connectTcp(p) {
  return new Promise((resolve, reject) => {
    const s = net.createConnection({ host: "127.0.0.1", port: p }, () => resolve(s));
    s.on("error", reject);
  });
}

try {
  await waitBoot();
  const sock = await connectTcp(port);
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

  const send = (obj) => sock.write(JSON.stringify(obj) + "\n");
  const nextState = (timeoutMs = 1500) =>
    new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("tick state timeout")), timeoutMs);
      stateWaiters.push((m) => { clearTimeout(t); resolve(m); });
    });

  send({ op: "hello", seed: 77 });
  await new Promise((r) => setTimeout(r, 800));

  const latencies = [];
  const totalTicks = 280;
  for (let i = 0; i < totalTicks; i++) {
    const t0 = performance.now();
    const p = nextState(5000).catch((e) => { console.error("TIMEOUT AT TICK", i, "ops:", ops, "chunks:", chunkOrigins, "snaps:", comboSnaps.length); throw e; });
    send({ op: "tick", jump: 0, slide: 0, lane: 0 });
    await p;
    const dt = performance.now() - t0;
    if (dt > 50) console.log(`slow tick #${i}: ${dt.toFixed(1)}ms chunks=${JSON.stringify(chunkOrigins)} snaps=${comboSnaps.length}`);
    latencies.push(dt);
    await new Promise((r) => setTimeout(r, 30));
  }

  send({ op: "bye" });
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
  for (let k = 0; k < comboSnaps.length; k++) {
    console.log(`snap[${k}]:`, JSON.stringify(comboSnaps[k]));
  }

  assert.equal(ops.err || 0, 0, "expected zero err ops");
  assert.ok((ops.state || 0) >= totalTicks, "expected state for every tick");
  assert.ok(comboSnaps.length > 0, "expected comboOrch to complete at least 1 evolution cycle");
  const last = comboSnaps[comboSnaps.length - 1];
  assert.ok(last.runs >= 1, "expected comboOrch runs >= 1");
  assert.ok(last.explored >= 12, "expected 4-fiber exploration >= 12 candidates");
  assert.ok(last.passed >= 1, "expected >= 1 fair passing candidate");
  assert.ok(typeof last.winner === "string" && last.winner.length > 0, "expected named winner");
  assert.ok((chunkOrigins["combo-orch"] || 0) >= 1, "expected at least 1 evolved combo-orch chunk deployed live");
  assert.ok(p50 < 40, `expected smooth p50 tick latency < 40ms, got ${p50.toFixed(2)}ms`);
  assert.ok(mx < 400, `expected max tick latency < 400ms (no blocking stall), got ${mx.toFixed(2)}ms`);
  console.log("Live TCP combo-orch E2E: OK");
} finally {
  child.kill("SIGTERM");
  fs.closeSync(logFd);
}
