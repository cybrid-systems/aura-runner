// A client that says nothing for 15s must keep the same socket and the
// same run. tcp-accept's 10s SO_RCVTIMEO used to look like EOF, the core
// closed, and the next hello ran reset-run!.
import { spawn } from "node:child_process";
import "./core-env.mjs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const AURA_START_MS = Number(process.env.AURA_START_MS || 30000);
const QUIET_MS = Number(process.env.IDLE_QUIET_MS || 15000);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const aura = process.env.AURA_BIN || "aura";
const port = Number(process.env.IDLE_PORT || 18774);

function cleanEnv(env) {
  delete env.LUMEN_DEEPSEEK_KEY;
  delete env.LUMEN_MINIMAX_KEY;
  delete env.LUMEN_LLM;
  return env;
}

function connect(p) {
  return new Promise((resolve, reject) => {
    const s = net.connect({ host: "127.0.0.1", port: p }, () => resolve(s));
    s.on("error", reject);
  });
}

function session(sock) {
  let buf = "";
  const waiters = [];
  sock._queue = [];
  const fail = (err) => {
    while (waiters.length) waiters.shift().reject(err);
  };
  sock.on("data", (c) => {
    buf += c.toString("utf8");
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      const w = waiters.shift();
      if (w) w.resolve(msg);
      else sock._queue.push(msg);
    }
  });
  sock.on("error", (err) => fail(err));
  sock.on("close", () => fail(new Error("socket closed")));
  return {
    send(obj) { sock.write(JSON.stringify(obj) + "\n"); },
    next(ms = 90000) {
      if (sock._queue.length) return Promise.resolve(sock._queue.shift());
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("read timeout")), ms);
        waiters.push({
          resolve(msg) { clearTimeout(timer); resolve(msg); },
          reject(err) { clearTimeout(timer); reject(err); },
        });
      });
    },
  };
}

async function readUntil(io, pred, limit = 40) {
  const got = [];
  for (let i = 0; i < limit; i++) {
    const m = await io.next();
    got.push(m);
    if (pred(m, got)) return got;
  }
  throw new Error("no match " + JSON.stringify(got.slice(-6).map((m) => m.op)));
}

function startAura() {
  const child = spawn(aura, ["--quiet", "--preset", "dev", "--grant", "network", "core/main.aura"], {
    cwd: root,
    env: cleanEnv({
      ...process.env,
      AURA_RUNNER_PORT: String(port),
      LLM_API_KEY: "",
      LUMEN_SKIP_DREAM: "1",
      LUMEN_SKIP_ARM: "1",
    }),
    stdio: ["ignore", "pipe", "pipe"],
  });
  let text = "";
  child.stdout.on("data", (c) => { text += c.toString(); });
  child.stderr.on("data", (c) => { text += c.toString(); });
  const ready = new Promise((resolve, reject) => {
    const t0 = Date.now();
    const tick = () => {
      if (text.includes("PORT ")) resolve(text);
      else if (child.exitCode !== null) reject(new Error("aura exited\n" + text));
      else if (Date.now() - t0 > AURA_START_MS) reject(new Error("aura timeout\n" + text));
      else setTimeout(tick, 40);
    };
    tick();
  });
  return { child, ready, log: () => text };
}

const core = startAura();
let sock;
try {
  await core.ready;
  sock = await connect(port);
  let closed = false;
  sock.on("close", () => { closed = true; });
  const io = session(sock);
  io.send({ op: "hello", seed: 42 });
  const hello = await readUntil(io, (m) => m.op === "state");
  const opened = hello.find((m) => m.op === "state");
  if (!opened) throw new Error("no opening state");
  const t0 = Date.now();
  let state = opened;
  while (Date.now() - t0 < 800) {
    io.send({ op: "tick", jump: 0, slide: 0, lane: 0, dt: 50 });
    const batch = await readUntil(io, (m) => m.op === "state", 20);
    state = batch.find((m) => m.op === "state") || state;
  }
  if (!(state.x > 1)) throw new Error("did not move before the quiet stretch " + state.x);
  const mark = { x: state.x, score: state.score, level: state.level, seed: state.seed };
  await new Promise((r) => setTimeout(r, QUIET_MS));
  if (closed) throw new Error("socket closed during " + QUIET_MS + "ms of silence");
  io.send({ op: "tick", jump: 0, slide: 0, lane: 0, dt: 50 });
  const after = await readUntil(io, (m) => m.op === "state", 20);
  if (after.some((m) => m.op === "welcome")) throw new Error("quiet stretch restarted the run");
  const next = after.find((m) => m.op === "state");
  if (!next) throw new Error("no state after the quiet stretch");
  if (next.seed !== mark.seed) throw new Error("seed changed " + mark.seed + " -> " + next.seed);
  if (next.level !== mark.level) throw new Error("level reset " + mark.level + " -> " + next.level);
  if (!(next.x >= mark.x)) throw new Error("x rewound " + mark.x + " -> " + next.x);
  if (next.score < mark.score) throw new Error("score rewound " + mark.score + " -> " + next.score);
  sock.destroy();
  sock = null;
  const again = await connect(port);
  try {
    const io2 = session(again);
    io2.send({ op: "resync" });
    const kept = await readUntil(io2, (m) => m.op === "state", 40);
    const resumed = kept.find((m) => m.op === "state");
    if (!resumed) throw new Error("resync produced no state");
    if (resumed.seed !== mark.seed) throw new Error("resync changed seed");
    if (!(resumed.x >= mark.x)) throw new Error("resync rewound x " + mark.x + " -> " + resumed.x);
    console.log(`quiet ${QUIET_MS}ms kept x ${mark.x} -> ${next.x} score ${mark.score} level ${mark.level}`);
  } finally {
    again.destroy();
  }
} finally {
  if (sock) sock.destroy();
  await new Promise((resolve) => {
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    core.child.once("exit", finish);
    if (core.child.exitCode !== null || core.child.signalCode !== null) finish();
    else core.child.kill("SIGTERM");
  });
}
