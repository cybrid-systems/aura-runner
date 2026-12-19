// 第 3 批门禁：4 个异世界差异化物理法则、返回目标与临时增益、世界专属配乐（含 live core WS 验证）
import { spawn } from "node:child_process";
import "./core-env.mjs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  OTHERWORLDS,
  createOtherworldRun, createReturnBuff, noteOtherworldCollect,
  otherworldObjectiveBanner, otherworldPhysicsAt, returnBuffLabel, tickReturnBuff,
} from "../web/portal.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const aura = process.env.AURA_BIN || "aura";

function assert(cond, msg) {
  if (!cond) throw new Error("check-otherworld failed: " + msg);
}

// 1. 4 个异世界差异化物理法则
assert(OTHERWORLDS.length === 4, "four otherworlds");
const crystal = otherworldPhysicsAt("crystal-abyss", 1.0, 96);
assert(crystal.active && crystal.gravity < 26 && crystal.jump > 12 && crystal.floatingCrystals, "crystal-abyss low-g high-jump");

const mirror = otherworldPhysicsAt("mirror-sea", 1.0, 96);
assert(mirror.active && mirror.friction < 0.5 && mirror.iceGlide, "mirror-sea low friction ice glide");

// 熔岩秘境 4 拍周期喷发预警与触发
let sawWarn = false;
let sawPulse = false;
for (let i = 0; i < 60; i++) {
  const e = otherworldPhysicsAt("ember-hollow", i * 0.08, 96);
  if (e.pulseWarn > 0.1 && !e.pulseActive) sawWarn = true;
  if (e.pulseActive) sawPulse = true;
}
assert(sawWarn && sawPulse, "ember-hollow 4-beat warn & pulse cycle");

// 星辰圣殿节拍呼吸式时间流速起伏（±10%）
let minTs = 2, maxTs = 0;
for (let i = 0; i < 60; i++) {
  const s = otherworldPhysicsAt("star-sanctum", i * 0.1, 96);
  if (s.timeScale < minTs) minTs = s.timeScale;
  if (s.timeScale > maxTs) maxTs = s.timeScale;
}
assert(minTs < 0.94 && maxTs > 1.06 && minTs >= 0.85 && maxTs <= 1.15, "star-sanctum breathing timeScale bounded");
assert(!otherworldPhysicsAt("garden", 1.0, 96).active, "main world has no otherworld override");

// 2. 异世界返回目标与临时增益
const run = createOtherworldRun("crystal-abyss");
assert(run.goal === 5 && run.reward === "magnet", "crystal objective");
for (let i = 0; i < 4; i++) {
  const r = noteOtherworldCollect(run, 1);
  assert(!r.completedNow && r.collected === i + 1, "progress " + (i + 1));
}
const done = noteOtherworldCollect(run, 1);
assert(done.completedNow && run.completed, "5th star completes objective");
assert(otherworldObjectiveBanner("crystal-abyss", 5, 5, "zh").includes("返回主世界"), "completion banner zh");

for (const kind of ["magnet", "shield", "boost", "starlight"]) {
  const b = createReturnBuff(kind, 10);
  assert(b.active && b.kind === kind && returnBuffLabel(b, "zh").length > 0, "buff " + kind);
  tickReturnBuff(b, 0.25);
  assert(b.active && b.left < 10, "buff ticks down");
  for (let k = 0; k < 45; k++) tickReturnBuff(b, 0.25);
  assert(!b.active && b.left === 0, "buff expires cleanly");
}

// 3. Live core WS on-portal：进异世界切换物理法则 + 世界专属配乐，回主世界恢复
function connect(port) {
  return new Promise((resolve, reject) => {
    const sock = net.connect({ host: "127.0.0.1", port }, () => resolve(sock));
    sock.on("error", reject);
  });
}
function session(sock) {
  let buf = "";
  const waiters = [];
  sock._queue = [];
  sock.on("data", (c) => {
    buf += c.toString("utf8");
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      const w = waiters.shift();
      if (w) w(msg);
      else sock._queue.push(msg);
    }
  });
  return {
    send(obj) { sock.write(JSON.stringify(obj) + "\n"); },
    next(ms = 25000) {
      if (sock._queue.length) return Promise.resolve(sock._queue.shift());
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("read timeout")), ms);
        waiters.push((msg) => { clearTimeout(timer); resolve(msg); });
      });
    },
  };
}
async function readUntil(io, pred, limit = 40) {
  const got = [];
  for (let i = 0; i < limit; i++) {
    const msg = await io.next();
    got.push(msg);
    if (pred(msg, got)) return got;
  }
  throw new Error("no match: " + JSON.stringify(got.slice(-6)));
}
async function waitPort(port, ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { return await connect(port); } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("core did not open port " + port);
}

const port = 19600 + Math.floor(Math.random() * 300);
const env = { ...process.env, AURA_RUNNER_PORT: String(port) };
delete env.LUMEN_DEEPSEEK_KEY;
delete env.LUMEN_MINIMAX_KEY;
delete env.LLM_API_KEY;

const child = spawn(aura, ["--quiet", "--preset", "dev", "--grant", "network", "core/main.aura"], {
  cwd: root, env, stdio: ["ignore", "pipe", "pipe"],
});

try {
  const sock = await waitPort(port);
  const io = session(sock);
  io.send({ op: "hello", seed: 42 });
  await readUntil(io, (m) => m.op === "welcome");

  // 进入水晶地心：重力降至 24、跳跃升至 12.6，且切入专属配乐 ow-crystal
  io.send({ op: "portal", biome: "crystal-abyss", otherworld: true, lang: "zh-CN" });
  const rEnter = await readUntil(io, (m) => m.op === "rules" && m.biome === "crystal-abyss" && m.tune?.id === "ow-crystal");
  const ruleEnter = rEnter.find((m) => m.op === "rules" && m.biome === "crystal-abyss");
  assert(Math.abs(ruleEnter.g - 24.0) < 0.1 && Math.abs(ruleEnter.jump - 12.6) < 0.1, "core applied crystal-abyss physics");

  // 返回阳光花园：恢复主世界基线物理与 garden-day 配乐
  io.send({ op: "portal", biome: "garden", otherworld: false, lang: "zh-CN" });
  const rBack = await readUntil(io, (m) => m.op === "rules" && m.biome === "garden" && m.tune?.id === "garden-day");
  const ruleBack = rBack.find((m) => m.op === "rules" && m.biome === "garden");
  assert(Math.abs(ruleBack.g - 32.0) < 0.5, "core restored main world gravity");

  sock.destroy();
  console.log("otherworld gate ok  4 physics + objective/buff + live WS crystal-abyss/garden tune & physics");
} finally {
  child.kill("SIGTERM");
}
