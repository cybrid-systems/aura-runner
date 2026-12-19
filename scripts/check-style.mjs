// The style observer must be deterministic and invisible unless asked.
// Two identical tick traces seal the same buckets; ?evolver=0 sends no
// style message; ?daily=1 seals the neutral bucket. The core runs with
// LUMEN_TICK_MS=1000, so a 240-tick trace crosses several levels in a
// few seconds.
import { spawn } from "node:child_process";
import "./core-env.mjs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const aura = process.env.AURA_BIN || "aura";
const basePort = Number(process.env.STYLE_PORT || 18810);
const TICKS = Number(process.env.STYLE_TICKS || 96);
const START_MS = Number(process.env.AURA_START_MS || 60000);

function start(port) {
  const child = spawn(aura, ["--quiet", "--preset", "dev", "--grant", "network", "core/main.aura"], {
    cwd: root,
    env: {
      ...process.env,
      AURA_RUNNER_PORT: String(port),
      AURA_RUNNER_BIND: "127.0.0.1",
      LUMEN_TICK_MS: "1000",
      LLM_API_KEY: "",
      LUMEN_SKIP_DREAM: "1",
      LUMEN_SKIP_ARM: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let text = "";
  child.stdout.on("data", (c) => { text += c.toString(); });
  child.stderr.on("data", (c) => { text += c.toString(); });
  return { child, log: () => text };
}

function waitPort(core, port) {
  const t0 = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      if (core.log().includes("PORT ")) resolve();
      else if (core.child.exitCode !== null) reject(new Error("aura exited\n" + core.log().slice(-2000)));
      else if (Date.now() - t0 > START_MS) reject(new Error("aura timeout\n" + core.log().slice(-2000)));
      else setTimeout(tick, 30);
    };
    tick();
  });
}

function reader(sock) {
  let buf = "";
  const queue = [];
  const waiters = [];
  sock.on("data", (c) => {
    buf += c.toString("utf8");
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { continue; }
      const w = waiters.shift();
      if (w) w(msg);
      else queue.push(msg);
    }
  });
  return () => {
    if (queue.length) return Promise.resolve(queue.shift());
    return new Promise((resolve) => waiters.push(resolve));
  };
}

async function session(port, flags) {
  const core = start(port);
  let sock;
  try {
    await waitPort(core, port);
    sock = net.connect({ host: "127.0.0.1", port }, () => {});
    sock.setNoDelay(true);
    await new Promise((resolve, reject) => {
      sock.once("connect", resolve);
      sock.once("error", reject);
    });
    const next = reader(sock);
    const styles = [];
    let states = 0;
    let sent = 0;
    sock.write(JSON.stringify({ op: "hello", seed: 42, ...flags }) + "\n");
    while (states < TICKS) {
      const msg = await next();
      if (msg.op === "style") styles.push(msg.bucket);
      if (msg.op === "err") throw new Error("tick err " + JSON.stringify(msg));
      if (msg.op !== "state") continue;
      states++;
      if (sent >= TICKS - 1) continue;
      sock.write(JSON.stringify({
        op: "tick",
        dt: 50,
        x: 0,
        jump: sent % 9 === 0 ? 1 : 0,
        slide: sent % 17 === 0 ? 1 : 0,
        lane: sent % 11 === 0 ? 1 : 0,
        skill: 0, combo: 0, near: 0, overtakes: 0,
        level: msg.level || 1, hearts: 3,
      }) + "\n");
      sent++;
    }
    return { styles, states, log: core.log() };
  } finally {
    try { sock?.destroy(); } catch { /* closed */ }
    core.child.kill("SIGTERM");
    await new Promise((resolve) => {
      if (core.child.exitCode !== null) resolve();
      else core.child.once("exit", resolve);
    });
  }
}

const a = await session(basePort, { evolver: 1, bench: 1, wave: 0 });
const b = await session(basePort + 1, { evolver: 1, bench: 1, wave: 0 });
const off = await session(basePort + 2, { evolver: 0, bench: 1, wave: 0 });
const daily = await session(basePort + 3, { evolver: 1, daily: 1, bench: 1, wave: 0 });

if (a.states < TICKS) throw new Error("run a only got " + a.states + " states");
if (JSON.stringify(a.styles) !== JSON.stringify(b.styles)) {
  throw new Error("style buckets differ\n" + a.styles.join(",") + "\n" + b.styles.join(","));
}
if (off.styles.length) throw new Error("?evolver=0 sent style");
if (!a.styles.some((s) => s !== "h1s1w1d1g1t1")) throw new Error("no sealed bucket");
if (daily.styles.some((s) => s !== "h1s1w1d1g1t1")) {
  throw new Error("?daily=1 was not neutral: " + daily.styles.join(","));
}
console.log(`style ok buckets ${a.styles.length} last ${a.styles[a.styles.length - 1]} states ${a.states}`);
