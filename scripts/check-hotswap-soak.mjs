// Long soak: continuous voice wishes through a local mock LLM plus the
// default evolver, while a 20 Hz tick keeps the run live. Samples core
// and bridge RSS and records every rules-revision change. The browser is
// not in this loop; frame work and shader counts are the M4a profile's
// job. This node records state gaps around each hot swap and the memory
// curve over the whole run.
//
//   node scripts/check-hotswap-soak.mjs --minutes 30
//   node scripts/check-hotswap-soak.mjs --minutes 120 --tick-ms 50
import { spawn } from "node:child_process";
import "./core-env.mjs";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback;
};
const minutes = Math.max(1, Number(arg("minutes", 30)));
const tickMs = Math.max(10, Number(arg("tick-ms", 50)));
const voiceEvery = Math.max(10, Number(arg("voice-seconds", 60)));
const aura = process.env.AURA_BIN || "aura";
const outDir = path.join(root, "out");
fs.mkdirSync(outDir, { recursive: true });
const label = `${minutes}m-${Date.now()}`;
const logPath = path.join(outDir, `soak-${label}.log`);
const logFd = fs.openSync(logPath, "w");

const MOTIF = "(seq (ground 6) (block 0 1) (hurdle 0.4 0.7) (ground 5) (gate 0.72 0.8) (ground 5) (gap 1.1) (ground 5))";
const SCENE = "(garden (sky 0.95 0.45 0.55) (ground 0.35 0.72 0.32) (flower tulip 0.85) (light 0.9))";
const PAL = "(pal bird lark 0.95 0.86 0.35 float)";
const VOICES = ["下一个城市", "把天空换成郁金香", "去火山", "夜晚", "去太空", "雨夜"];
const SAYS = ["A paper plane drifts down the left lane.", "Tulips are opening across the grass.", "A little bird wants to float along."];

function startMock() {
  const hits = { total: 0 };
  const server = http.createServer((req, res) => {
    if (req.method !== "POST") { res.writeHead(404); res.end(); return; }
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const body = Buffer.concat(chunks).toString("utf8");
      const scene = body.includes("(flower KIND") || body.includes("Suggest a different bright garden");
      const pals = body.includes("friendly companion") || body.includes("Add one new gentle friend");
      const content = scene ? `${SAYS[1]} ${SCENE}` : pals ? `${SAYS[2]} ${PAL}` : `${SAYS[0]} ${MOTIF}`;
      hits.total += 1;
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ id: "mock", choices: [{ finish_reason: "stop", message: { role: "assistant", content } }] }));
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => {
    const addr = server.address();
    resolve({ server, hits, base: `http://127.0.0.1:${addr.port}/v1` });
  }));
}

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
function rssKb(pid) {
  try {
    const m = /VmRSS:\s+(\d+) kB/.exec(fs.readFileSync(`/proc/${pid}/status`, "utf8"));
    return m ? Number(m[1]) : 0;
  } catch { return 0; }
}
function connect(port) {
  return new Promise((resolve, reject) => {
    const s = net.connect({ host: "127.0.0.1", port }, () => resolve(s));
    s.on("error", reject);
  });
}
function waitPort(port, child, ms) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const tick = () => {
      const s = net.connect({ host: "127.0.0.1", port });
      s.once("connect", () => { s.destroy(); resolve(); });
      s.once("error", () => {
        s.destroy();
        if (child.exitCode !== null) reject(new Error("core exited"));
        else if (Date.now() - t0 > ms) reject(new Error("core port timeout"));
        else setTimeout(tick, 100);
      });
    };
    tick();
  });
}
function pct(values, q) {
  if (!values.length) return 0;
  const s = values.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1)))];
}

const mock = await startMock();
const corePort = await freePort();
const webPort = await freePort();
const env = {
  ...process.env,
  AURA_RUNNER_PORT: String(corePort),
  AURA_RUNNER_WEB: String(webPort),
  AURA_RUNNER_BIND: "127.0.0.1",
  AURA_EVO_LOG: path.join(outDir, `soak-${label}-evo.jsonl`),
  LLM_API_KEY: "mock-key",
  LLM_BASE_URL: mock.base,
  LLM_MODEL: "mock-garden",
  LLM_TIMEOUT: "30",
  LUMEN_KERNEL: process.env.LUMEN_KERNEL || "1",
  LUMEN_TRIAL_KERNEL: process.env.LUMEN_TRIAL_KERNEL || "1",
};
delete env.LUMEN_DEEPSEEK_KEY;
delete env.LUMEN_MINIMAX_KEY;
delete env.LUMEN_LLM;

const core = spawn(aura, ["--quiet", "--preset", "dev", "--grant", "network,ffi", "core/main.aura"], {
  cwd: root, env, stdio: ["ignore", "pipe", "pipe"],
});
const bridge = spawn(process.execPath, ["bridge/server.mjs"], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
let coreLog = "";
for (const c of [core, bridge]) {
  c.stdout.on("data", (b) => { coreLog += b.toString(); fs.writeSync(logFd, b); });
  c.stderr.on("data", (b) => { coreLog += b.toString(); fs.writeSync(logFd, b); });
}
const killAll = () => {
  for (const c of [core, bridge]) { try { c.kill("SIGTERM"); } catch { /* gone */ } }
  try { mock.server.close(); } catch { /* gone */ }
};
process.on("exit", killAll);

const startLoad = os.loadavg();
await waitPort(corePort, core, 120000);
const sock = await connect(corePort);
sock.setNoDelay(true);
let buf = "";
const stateTimes = [];
const rulesAt = [];
let states = 0;
let rulesRev = -1;
let swaps = 0;
let maxGap = 0;
const swapGaps = [];
sock.on("data", (c) => {
  buf += c.toString("utf8");
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i);
    buf = buf.slice(i + 1);
    if (!line) continue;
    let m;
    try { m = JSON.parse(line); } catch { continue; }
    if (m.op === "state") {
      const t = performance.now();
      if (stateTimes.length) {
        const gap = t - stateTimes[stateTimes.length - 1];
        if (gap > maxGap) maxGap = gap;
      }
      stateTimes.push(t);
      states += 1;
    } else if (m.op === "rules" && Number.isFinite(m.rev)) {
      if (m.rev !== rulesRev) {
        rulesRev = m.rev;
        swaps += 1;
        rulesAt.push(performance.now());
      }
    }
  }
});
sock.write(JSON.stringify({ op: "hello", seed: 42, evolver: 1 }) + "\n");

const samples = [];
const sample = () => samples.push({
  t: Math.round(performance.now()),
  core: rssKb(core.pid),
  bridge: rssKb(bridge.pid),
});
sample();
const sampler = setInterval(sample, 10000);
const deadline = Date.now() + minutes * 60000;
let voiceI = 0;
let lastVoice = 0;
const ticker = setInterval(() => {
  if (Date.now() >= deadline) return;
  sock.write(JSON.stringify({ op: "tick", dt: tickMs, jump: 0, slide: 0, lane: 0, skill: 0, combo: 0, near: 0, overtakes: 0, hearts: 3 }) + "\n");
  if (Date.now() - lastVoice >= voiceEvery * 1000) {
    lastVoice = Date.now();
    const text = VOICES[voiceI % VOICES.length];
    voiceI += 1;
    sock.write(JSON.stringify({ op: "wish", text, lang: "zh", source: "type" }) + "\n");
  }
}, tickMs);

await new Promise((resolve) => setTimeout(resolve, minutes * 60000));
clearInterval(ticker);
clearInterval(sampler);
sample();
sock.destroy();
killAll();
await new Promise((r) => setTimeout(r, 500));

// State gaps over the run; hot-swap windows are the gaps from 1 s before
// to 1 s after each rules revision change.
const gaps = [];
for (let i = 1; i < stateTimes.length; i++) gaps.push(stateTimes[i] - stateTimes[i - 1]);
for (const at of rulesAt) {
  let worst = 0;
  for (let i = 1; i < stateTimes.length; i++) {
    const t = stateTimes[i];
    if (t < at - 1000 || t > at + 1000) continue;
    if (gaps[i - 1] > worst) worst = gaps[i - 1];
  }
  swapGaps.push(worst);
}
const endLoad = os.loadavg();
const sw = swapGaps.slice().sort((a, b) => a - b);
const result = {
  schema: 1,
  label,
  minutes,
  tickMs,
  commit: (await new Promise((resolve) => {
    const p = spawn("git", ["rev-parse", "HEAD"], { cwd: root });
    let s = "";
    p.stdout.on("data", (b) => { s += b.toString(); });
    p.on("close", () => resolve(s.trim()));
  })),
  loadStart: startLoad,
  loadEnd: endLoad,
  states,
  stateHz: states / (minutes * 60),
  stateGap: { p50: pct(gaps, 0.5), p95: pct(gaps, 0.95), p99: pct(gaps, 0.99), max: maxGap },
  swaps,
  swapGap: { p50: pct(sw, 0.5), p95: pct(sw, 0.95), p99: pct(sw, 0.99), max: sw.length ? sw[sw.length - 1] : 0 },
  mockHits: mock.hits.total,
  voices: voiceI,
  rssKb: {
    coreStart: samples[0].core,
    coreEnd: samples[samples.length - 1].core,
    coreGrowth: samples[samples.length - 1].core - samples[0].core,
    bridgeStart: samples[0].bridge,
    bridgeEnd: samples[samples.length - 1].bridge,
    bridgeGrowth: samples[samples.length - 1].bridge - samples[0].bridge,
  },
  samples,
  coreExited: core.exitCode !== null && core.exitCode !== 0,
  log: path.relative(root, logPath),
};
const jsonPath = path.join(outDir, `soak-${label}.json`);
fs.writeFileSync(jsonPath, JSON.stringify(result, null, 2) + "\n");
console.log(`soak ${label}: ${states} states (${result.stateHz.toFixed(1)} Hz), ${swaps} swaps, ` +
  `gap p95 ${result.stateGap.p95.toFixed(1)} p99 ${result.stateGap.p99.toFixed(1)} max ${maxGap.toFixed(1)} ms, ` +
  `swap gap max ${result.swapGap.max.toFixed(1)} ms, core RSS ${result.rssKb.coreStart}->${result.rssKb.coreEnd} kB, ` +
  `load ${startLoad[0].toFixed(2)}->${endLoad[0].toFixed(2)}`);
console.log(`json ${jsonPath}`);
if (core.exitCode !== null && core.exitCode !== 0) process.exit(1);
