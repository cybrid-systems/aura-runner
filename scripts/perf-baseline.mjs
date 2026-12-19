// Reproducible 90 s Lumen Run profile: Aura core + bridge on temporary
// ports, headless Chrome on the page, fixed seed, a voice world change
// every 30 s, the evolver on (the page default). Default output:
// out/perf-baseline.json. No npm dependency; it drives Chrome over CDP.
//
//   node scripts/perf-baseline.mjs
//   node scripts/perf-baseline.mjs --runs 3 --seconds 90 --out out/base.json
//
// The core writes structured IDLE lines (LUMEN_IDLE_TRACE=1) and the
// page exposes window.__lumenPerf(). A run whose start or end load1 is
// above --max-load (default 2) is marked contaminated; it is not a
// conclusion.
import { spawn, spawnSync } from "node:child_process";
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
const seconds = Number(arg("seconds", 90));
const runs = Math.max(1, Number(arg("runs", 1)));
const maxLoad = Number(arg("max-load", 2));
const delayMs = Math.max(0, Number(arg("delay-ms", 0)));
const outFile = path.resolve(root, arg("out", "out/perf-baseline.json"));
const keepLogs = args.includes("--keep-logs");
// --live runs the page in real time with the always-on clock, no virtual
// 60 Hz driver: the tick timer is independent of rAF (#150/#152).
const live = args.includes("--live");
// --robot presses real keys through CDP for the live run. A page with no
// input sits on the over card after the first obstacle, so a long run that
// still has to exercise level changes and restarts needs a player.
const robot = args.includes("--robot");
const robotSeed = Math.trunc(Number(arg("robot-seed", 42))) || 42;
const chromeBin = process.env.CHROME_BIN || findChrome();

function findChrome() {
  const candidates = [];
  const cache = path.join(os.homedir(), ".cache", "ms-playwright");
  try {
    for (const name of fs.readdirSync(cache)) {
      if (!name.startsWith("chromium")) continue;
      const dir = path.join(cache, name);
      for (const sub of fs.readdirSync(dir)) {
        const full = path.join(dir, sub, "chrome");
        if (fs.existsSync(full)) candidates.push(full);
        const shell = path.join(dir, sub, "chrome-headless-shell");
        if (fs.existsSync(shell)) candidates.push(shell);
        const nested = path.join(dir, sub, "chrome-linux-arm64", "chrome");
        if (fs.existsSync(nested)) candidates.push(nested);
      }
    }
  } catch { /* no playwright cache */ }
  for (const p of ["/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable"]) {
    if (fs.existsSync(p)) candidates.push(p);
  }
  return candidates[0] || "";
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

function waitLine(getter, needle, child, limitMs) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const tick = () => {
      if (getter().includes(needle)) {
        resolve();
        return;
      }
      if (child.exitCode !== null) {
        reject(new Error(`process exited before ${needle}\n${getter().slice(-3000)}`));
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
    const text = fs.readFileSync(`/proc/${pid}/status`, "utf8");
    const m = /VmRSS:\s+(\d+) kB/.exec(text);
    return m ? Number(m[1]) : 0;
  } catch {
    return 0;
  }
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

function cpuModel() {
  try {
    const text = fs.readFileSync("/proc/cpuinfo", "utf8");
    const m = /model name\s*:\s*(.+)/i.exec(text) || /Hardware\s*:\s*(.+)/i.exec(text);
    return m ? m[1].trim() : os.cpus()[0]?.model || "";
  } catch {
    return "";
  }
}

class Cdp {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.onopen = resolve;
      this.ws.onerror = reject;
    });
    this.ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    };
  }
  async send(method, params = {}, sessionId) {
    await this.ready;
    const id = ++this.id;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(payload));
    });
  }
  close() {
    try { this.ws.close(); } catch { /* already closed */ }
  }
}

async function evalIn(cdp, session, expression) {
  const result = await cdp.send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  }, session);
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text || "evaluate failed");
  }
  return result.result ? result.result.value : undefined;
}

async function launchChrome(url) {
  if (!chromeBin) throw new Error("no Chrome found; set CHROME_BIN");
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "lumen-perf-chrome-"));
  const chrome = spawn(chromeBin, [
    "--headless=new",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--disable-background-timer-throttling",
    "--disable-backgrounding-occluded-windows",
    "--disable-renderer-backgrounding",
    "--autoplay-policy=no-user-gesture-required",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--window-size=1280,720",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"] });
  let err = "";
  const wsUrl = await new Promise((resolve, reject) => {
    const t0 = Date.now();
    chrome.stderr.on("data", (chunk) => {
      err += chunk.toString();
      const m = /DevTools listening on (ws:\/\/\S+)/.exec(err);
      if (m) resolve(m[1]);
    });
    chrome.once("exit", (code) => reject(new Error(`chrome exited ${code}\n${err}`)));
    const tick = () => {
      const m = /DevTools listening on (ws:\/\/\S+)/.exec(err);
      if (m) return;
      if (Date.now() - t0 > 20000) reject(new Error(`chrome devtools timeout\n${err}`));
      else setTimeout(tick, 100);
    };
    tick();
  });
  const cdp = new Cdp(wsUrl);
  const target = await cdp.send("Target.createTarget", { url: "about:blank" });
  const attached = await cdp.send("Target.attachToTarget", { targetId: target.targetId, flatten: true });
  const session = attached.sessionId;
  await cdp.send("Page.enable", {}, session);
  await cdp.send("Runtime.enable", {}, session);
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 1280, height: 720, deviceScaleFactor: 1, mobile: false,
  }, session);
  await cdp.send("Page.navigate", { url }, session);
  return {
    cdp,
    session,
    profile,
    async stop() {
      cdp.close();
      chrome.kill("SIGTERM");
      await new Promise((resolve) => {
        const t = setTimeout(resolve, 3000);
        chrome.once("exit", () => { clearTimeout(t); resolve(); });
      });
      if (chrome.exitCode === null) chrome.kill("SIGKILL");
      try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
    },
  };
}

function parseIdle(lines) {
  const all = lines.join("\n");
  const out = [];
  for (const m of all.matchAll(/IDLE phase=(\S+) ms=([\d.]+) kind=(\S+) tick=(\d+) state=(-?[\d.]+)/g)) {
    out.push({ phase: m[1], ms: Math.floor(Number(m[2])), kind: m[3], tick: Number(m[4]), stateAge: Math.floor(Number(m[5])) });
  }
  // Older cores printed "IDLE phase ms".
  if (!out.length) {
    for (const m of all.matchAll(/^IDLE (\S+) (\d+)$/gm)) {
      out.push({ phase: m[1], ms: Number(m[2]), kind: "idle", tick: 0, stateAge: -1 });
    }
  }
  return out;
}

function idleTop(idle, kind) {
  const by = new Map();
  for (const row of idle) {
    if (kind && row.kind !== kind) continue;
    const cur = by.get(row.phase) || { phase: row.phase, n: 0, max: 0, total: 0, over16: 0 };
    cur.n += 1;
    cur.total += row.ms;
    if (row.ms > cur.max) cur.max = row.ms;
    if (row.ms > 16) cur.over16 += 1;
    by.set(row.phase, cur);
  }
  return [...by.values()]
    .map((row) => ({ ...row, mean: row.total / row.n }))
    .sort((a, b) => b.max - a.max);
}

async function oneRun(index, opts) {
  const kernelOn = fs.existsSync(path.join(root, "out", "kernel", "liblumen_kernel.so"));
  const grant = kernelOn ? "network,ffi" : "network";
  const corePort = await freePort();
  const webPort = await freePort();
  const logPath = path.join(root, "out", `perf-core-${index + 1}.log`);
  const evoPath = path.join(root, "out", `perf-evo-${index + 1}.jsonl`);
  fs.mkdirSync(path.dirname(logPath), { recursive: true });
  const env = {
    ...process.env,
    AURA_RUNNER_PORT: String(corePort),
    AURA_RUNNER_WEB: String(webPort),
    AURA_BIN: process.env.AURA_BIN || "aura",
    AURA_WORK: root,
    AURA_EVO_LOG: evoPath,
    AURA_BENCH_SEND_DELAY_MS: String(delayMs),
    LUMEN_IDLE_TRACE: "all",
    LLM_API_KEY: "",
    LLM_BASE_URL: "",
    LUMEN_LLM_OFF: "1",
    LUMEN_KERNEL: process.env.LUMEN_KERNEL ?? (kernelOn ? "1" : "0"),
    LUMEN_TRIAL_KERNEL: process.env.LUMEN_TRIAL_KERNEL ?? (kernelOn ? "1" : "0"),
  };
  delete env.LUMEN_SKIP_EVOLVER;
  const loadStart = os.loadavg();
  const core = spawn(env.AURA_BIN, ["--quiet", "--preset", "dev", "--grant", grant, "core/main.aura"], {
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
  let chrome = null;
  const result = {
    index: index + 1,
    seconds,
    startedAt: new Date().toISOString(),
    loadStart,
    cpu: cpuModel(),
    ports: { core: corePort, web: webPort },
    kernel: { on: env.LUMEN_KERNEL === "1", grant },
  };
  try {
    await waitLine(() => coreOut, "PORT ", core, 90000);
    await waitPort(webPort, bridge, 20000);
    const url = live
      ? `http://127.0.0.1:${webPort}/?seed=42&evolver=1&hz=${process.env.LUMEN_TICK_HZ || 20}`
      : `http://127.0.0.1:${webPort}/?seed=42&perf=1&evolver=1`;
    chrome = await launchChrome(url);
    const readyExpr = "!!(window.__lumenPerf && window.__lumen && document.getElementById('boot') && document.getElementById('boot').hidden)";
    const readyBy = Date.now() + 30000;
    while (Date.now() < readyBy) {
      if (await evalIn(chrome.cdp, chrome.session, readyExpr)) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    if (!(await evalIn(chrome.cdp, chrome.session, readyExpr))) {
      throw new Error("page never became ready (boot card still up)");
    }
    await evalIn(chrome.cdp, chrome.session, "window.__lumenPerfReset && window.__lumenPerfReset()");
    const cpuStart = cpuTicks(core.pid);
    let drive = null;
    let perf;
    if (live) {
      if (robot) await robotKeys(chrome.cdp, chrome.session, seconds);
      else await new Promise((r) => setTimeout(r, seconds * 1000));
      perf = await evalIn(chrome.cdp, chrome.session, "window.__lumenClock()");
    } else {
      const third = seconds / 3;
      drive = await evalIn(
        chrome.cdp,
        chrome.session,
        `window.__lumenDriveRun(${seconds}, [[${third},"去火山","zh"],[${third * 2},"下一个城市","zh"]])`,
      );
      perf = await evalIn(chrome.cdp, chrome.session, "window.__lumenPerf()");
    }
    const cpuEnd = cpuTicks(core.pid);
    const wallMs = Math.max(1, perf.spanMs || seconds * 1000);
    const coreCpuPct = wallMs > 0 ? ((cpuEnd - cpuStart) / 100) / (wallMs / 1000) * 100 : 0;
    const quality = await evalIn(chrome.cdp, chrome.session, "window.__lumenQuality && window.__lumenQuality()");
    const shader = await evalIn(chrome.cdp, chrome.session, "window.__lumenShader || null");
    const scene = await evalIn(chrome.cdp, chrome.session, "window.__lumenSceneInfo && window.__lumenSceneInfo()");
    const page = await evalIn(chrome.cdp, chrome.session, "({shown: window.__lumenShown || null, err: window.__lumenErr || ''})");
    const loadEnd = os.loadavg();
    const idle = parseIdle(coreOut.split("\n"));
    const workerPids = childPids(bridge.pid);
    result.loadEnd = loadEnd;
    result.contaminated = Math.max(loadStart[0], loadEnd[0]) > maxLoad;
    result.maxLoad = maxLoad;
    result.frame = perf.frames || perf.frame;
    result.frameWork = perf.stages && (perf.stages.frame || perf.stages.work);
    result.drive = drive;
    result.stages = perf.stages || {};
    result.longtasks = perf.longtasks;
    result.heap = perf.heap
      || (live && await evalIn(chrome.cdp, chrome.session,
        "(() => { const m = performance.memory; return m ? { used: m.usedJSHeapSize, total: m.totalJSHeapSize } : null; })()"))
      || null;
    result.states = {
      count: perfsStates(perf),
      hz: seconds > 0 ? perfsStates(perf) / seconds : 0,
      spanMs: perf.spanMs || seconds * 1000,
      gaps: perf.stateGaps,
    };
    result.bytes = perf.bytes;
    result.frameWorkMs = perf.frameWorkMs;
    result.road = perf.road;
    result.proto = perf.proto;
    result.alloc = perf.alloc;
    result.shader = shader;
    result.scene = scene;
    result.delayMs = delayMs;
    result.quality = quality;
    result.page = page;
    const idleRows = idle.filter((row) => row.kind !== "tick");
    result.idle = {
      total: idle.length,
      over16: idleRows.filter((row) => row.ms > 16).length,
      max: idleRows.reduce((m, row) => Math.max(m, row.ms), 0),
      maxAll: idle.reduce((m, row) => Math.max(m, row.ms), 0),
      top: idleTop(idleRows).slice(0, 8),
      tickTop: idleTop(idle, "tick").slice(0, 8),
    };
    // The page run needs the same thirds and pump counters as tick-load:
    // #169 is a last-third regression that the whole-run mean hides.
    const pumpRows = idle.filter((row) => row.kind === "tick" && row.phase === "pump");
    const pumpMs = pumpRows.map((row) => row.ms);
    result.pump = summarize(pumpMs);
    result.pumpPerStep = summarize(pumpMs.map((ms) => ms / 3));
    const maxTick = pumpRows.reduce((m, row) => Math.max(m, row.tick), 0);
    result.segments = [0, 1, 2].map((k) => {
      const lo = Math.floor((maxTick * k) / 3);
      const hi = k === 2 ? Infinity : Math.floor((maxTick * (k + 1)) / 3);
      const rows = pumpRows.filter((row) => row.tick >= lo && row.tick < hi);
      const stateThird = (perf.stateThirds || [])[k];
      const tickThird = (perf.tickThirds || [])[k];
      return {
        index: k + 1,
        ticks: rows.length,
        pump: summarize(rows.map((row) => row.ms)),
        pumpPerStep: summarize(rows.map((row) => row.ms / 3)),
        // The page's tick timer can stay at 20 Hz while the server answers
        // at 12 Hz; the third's state rate is its state gap mean, not the
        // tick send rate.
        stateHz: stateThird && stateThird.mean > 0 ? 1000 / stateThird.mean : 0,
        tickHz: tickThird && tickThird.mean > 0 ? 1000 / tickThird.mean : 0,
        gaps: stateThird || null,
      };
    });
    const first = result.segments[0];
    const last = result.segments[2];
    result.drift = {
      pumpP50Ratio: first.pump.p50 > 0 ? last.pump.p50 / first.pump.p50 : 0,
      stateHzRatio: first.stateHz > 0 ? last.stateHz / first.stateHz : 0,
      gapP99Ratio: first.gaps && first.gaps.p99 > 0 ? last.gaps.p99 / first.gaps.p99 : 0,
    };
    result.tickThirds = perf.tickThirds || null;
    result.stateThirds = perf.stateThirds || null;
    result.kernelTrace = [];
    for (const m of coreOut.matchAll(/^KTRACE step=(\d+) (?:ms=(\d+) )?ns=(\d+) nm=(\d+) n=(\d+) packs=(\d+) snap=(\d+) rows=(\d+) fall=(\d+)(?: head=(\d+) used=(\d+) cap=(\d+) movers=(\d+) slabs=(\d+) gaps=(\d+))? why=(\S*)/gm)) {
      result.kernelTrace.push({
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
    result.coreCpuPct = coreCpuPct;
    result.rssKb = {
      core: rssKb(core.pid),
      bridge: rssKb(bridge.pid),
      worker: workerPids.reduce((sum, pid) => sum + rssKb(pid), 0),
    };
    fs.writeFileSync(logPath, coreOut);
    if (keepLogs) result.logs = { core: path.relative(root, logPath), evo: path.relative(root, evoPath) };
    return result;
  } finally {
    if (chrome) await chrome.stop();
    try { core.kill("SIGTERM"); } catch { /* gone */ }
    try { bridge.kill("SIGTERM"); } catch { /* gone */ }
    await new Promise((r) => setTimeout(r, 300));
    try { core.kill("SIGKILL"); } catch { /* gone */ }
    try { bridge.kill("SIGKILL"); } catch { /* gone */ }
    if (!keepLogs) {
      try { fs.rmSync(logPath, { force: true }); } catch { /* ignore */ }
    }
  }
}

function perfsStates(perf) {
  const n = typeof perf.states === "number" ? perf.states : perf.states && perf.states.count;
  return Number(n) || 0;
}

const KEY_ROBOT = [
  { code: "KeyW", key: "w", vk: 87, weight: 30, hold: 60 },
  { code: "KeyS", key: "s", vk: 83, weight: 10, hold: 110 },
  { code: "KeyA", key: "a", vk: 65, weight: 10, hold: 0 },
  { code: "KeyD", key: "d", vk: 68, weight: 10, hold: 0 },
];
function robotRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function pickRobotKey(rand) {
  const total = KEY_ROBOT.reduce((sum, k) => sum + k.weight, 0);
  let at = rand() * total;
  for (const k of KEY_ROBOT) {
    at -= k.weight;
    if (at < 0) return k;
  }
  return KEY_ROBOT[0];
}
async function robotKeys(cdp, session, seconds) {
  const rand = robotRng(robotSeed);
  const end = Date.now() + seconds * 1000;
  const press = (type, k) => cdp.send("Input.dispatchKeyEvent", {
    type,
    code: k.code,
    key: k.key,
    windowsVirtualKeyCode: k.vk,
    nativeVirtualKeyCode: k.vk,
  }, session);
  const space = { code: "Space", key: " ", vk: 32, hold: 0 };
  let overAt = 0;
  while (Date.now() < end) {
    const k = pickRobotKey(rand);
    await press("keyDown", k);
    if (k.hold > 0) await new Promise((r) => setTimeout(r, k.hold));
    await press("keyUp", k);
    // The over card takes Space/Enter after its guard. Check it about
    // once a second instead of pressing R, which would restart a live
    // run and keep the robot from ever reaching the later levels.
    if (Date.now() - overAt > 1000) {
      overAt = Date.now();
      const over = await cdp.send("Runtime.evaluate", {
        expression: 'document.documentElement.dataset.over === "1"',
        returnByValue: true,
      }, session).then((r) => r && r.result && r.result.value === true).catch(() => false);
      if (over) {
        await press("keyDown", space);
        await press("keyUp", space);
      }
    }
    // 3 to 9 presses a second, like a loose random player.
    await new Promise((r) => setTimeout(r, 90 + rand() * 240));
  }
}
function summarize(values) {
  if (!values.length) return { n: 0, p50: 0, p95: 0, p99: 0, max: 0, mean: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q) => sorted[Math.min(sorted.length - 1, Math.floor(q * (sorted.length - 1)))];
  let total = 0;
  for (const v of values) total += v;
  return {
    n: values.length,
    p50: at(0.5), p95: at(0.95), p99: at(0.99), max: sorted[sorted.length - 1],
    mean: total / values.length,
  };
}
function pctDeviation(a, b) {
  const mid = (a + b) / 2;
  return mid > 0 ? Math.abs(a - b) / mid * 100 : 0;
}

function runPhysicsBench(kernelOn, grant) {
  const aura = process.env.AURA_BIN || "aura";
  const env = { ...process.env, AURA_BIN: aura };
  if (kernelOn) {
    env.LUMEN_KERNEL = env.LUMEN_KERNEL || "1";
    env.LUMEN_TRIAL_KERNEL = env.LUMEN_TRIAL_KERNEL || "1";
  }
  const r = spawnSync(aura, [
    "--quiet", "--preset", "dev", "--grant", grant, "perf/bench-live-step.aura",
  ], { cwd: root, encoding: "utf8", timeout: 180000, env });
  if (r.status !== 0) {
    return { error: `exit ${r.status}`, stderr: (r.stderr || "").slice(-1000) };
  }
  const kv = {};
  for (const line of (r.stdout || "").trim().split(/\n/)) {
    const m = /^(\S+) (\S+)$/.exec(line.trim());
    if (m) kv[m[1]] = m[2];
  }
  const steps = Number(kv.steps) || 0;
  const ms = Number(kv.ms) || 0;
  return {
    steps,
    pieces: Number(kv.pieces) || 0,
    ms,
    msPerStep: steps > 0 ? ms / steps : 0,
    kernel: kv.kernel === "#t",
    packs: Number(kv.packs) || 0,
  };
}

async function main() {
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error("--seconds must be positive");
  const started = new Date().toISOString();
  // The real ./run.sh default: build the deterministic kernel when a
  // compiler is available, then grant ffi and turn it on.
  if (process.env.LUMEN_BUILD_KERNEL !== "0") {
    spawnSync("bash", [path.join(root, "scripts", "build-kernel.sh")], {
      cwd: root, encoding: "utf8", timeout: 120000,
    });
  }
  const kernelOn = fs.existsSync(path.join(root, "out", "kernel", "liblumen_kernel.so"));
  const grant = kernelOn ? "network,ffi" : "network";
  const physics = runPhysicsBench(kernelOn, grant);
  process.stderr.write(`physics bench: ${physics.error ? physics.error : `${physics.msPerStep.toFixed(2)} ms/step, ${physics.pieces} pieces, ${physics.steps} steps, kernel ${physics.kernel ? "on" : "off"}, packs ${physics.packs}`}\n`);
  const list = [];
  for (let i = 0; i < runs; i++) {
    process.stderr.write(`perf run ${i + 1}/${runs} (${seconds}s, load ${os.loadavg()[0].toFixed(2)})\n`);
    list.push(await oneRun(i, { seconds }));
  }
  // The headless page drives a virtual 60 Hz clock, so the frame
  // interval is always 16.67 ms. The work percentile is the number
  // that moves with the game.
  const p95 = list.map((run) => run.frameWork && run.frameWork.p95 || 0);
  const maxDeviation = p95.length > 1
    ? Math.max(...p95.map((v) => pctDeviation(v, p95[0])))
    : 0;
  const out = {
    tool: "scripts/perf-baseline.mjs",
    started,
    seconds,
    runs: list,
    kernel: { available: kernelOn, grant },
    physics,
    aggregate: {
      n: list.length,
      p95,
      p95RelativeDeviationPct: maxDeviation,
      contaminated: list.some((run) => run.contaminated),
    },
  };
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(out, null, 2) + "\n");
  for (const run of list) {
    const f = run.frame || {};
    process.stderr.write(
      `run ${run.index}: ` +
      `work p50 ${((run.frameWork && run.frameWork.p50) || 0).toFixed(1)}  p95 ${((run.frameWork && run.frameWork.p95) || 0).toFixed(1)}  p99 ${((run.frameWork && run.frameWork.p99) || 0).toFixed(1)}  max ${((run.frameWork && run.frameWork.max) || 0).toFixed(1)} ms  ` +
      `fps@work ${(1000 / (((run.frameWork && run.frameWork.p50) || 16.7) || 16.7)).toFixed(1)}  ` +
      `states ${run.states.count}/${run.seconds}s (${run.states.hz.toFixed(1)} Hz)  ` +
      `state gap p95 ${((run.states.gaps && run.states.gaps.p95) || 0).toFixed(1)} p99 ${((run.states.gaps && run.states.gaps.p99) || 0).toFixed(1)}  ` +
      `idle max ${run.idle.max} ms  cpu ${(run.coreCpuPct || 0).toFixed(1)}%  down ${((run.bytes && run.bytes.perState) || 0).toFixed(0)} B/tick  ` +
      `road ${((run.road && run.road.limitedFrames) || 0)} limited/${((run.road && run.road.stoppedFrames) || 0)} stopped  ` +
      `load ${run.loadStart[0].toFixed(2)}→${run.loadEnd[0].toFixed(2)}${run.contaminated ? "  CONTAMINATED" : ""}\n`,
    );
  }
  process.stderr.write(`wrote ${path.relative(root, outFile)}\n`);
}

main().catch((err) => {
  process.stderr.write(String(err && err.stack || err) + "\n");
  process.exit(1);
});
