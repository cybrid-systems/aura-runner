// 第 2 批端到端门禁：统一 Hero EDSL 链路 + 一句话实时改角色 / 物理法则 / 配乐
import { spawn } from "node:child_process";
import "./core-env.mjs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const aura = process.env.AURA_BIN || "aura";

function assert(cond, msg) {
  if (!cond) throw new Error("check-wish-edsl failed: " + msg);
}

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

const port = 19400 + Math.floor(Math.random() * 400);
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
  io.send({ op: "hello", seed: 42, evolver: true });
  await readUntil(io, (m) => m.op === "welcome");

  // 1. op: "hero" 合法 EDSL 通过 core 门禁并下发 heroEdsl
  io.send({ op: "hero", text: "(hero mecha (decor (wings 1.05 0.95 0.46 0.96 0.92)))" });
  const r1 = await readUntil(io, (m) => m.op === "rules" && m.heroEdsl && m.heroEdsl.style === "mecha");
  assert(r1.some((m) => m.op === "rules" && m.heroEdsl?.style === "mecha"), "hero op KEEP");

  // 2. op: "hero" 非法 EDSL 被 core 拒绝 ROLLBACK
  io.send({ op: "hero", text: "(hero laser-bot)" });
  const r2 = await readUntil(io, (m) => m.op === "decision" && m.arm === "hero" && m.kind === "ROLLBACK");
  assert(r2.some((m) => m.op === "decision" && m.kind === "ROLLBACK"), "bad hero ROLLBACK");

  // 3. 一句话中文改角色：变成戴王冠的骑士
  io.send({ op: "wish", text: "变成戴王冠的骑士", lang: "zh-CN", source: "type" });
  const r3 = await readUntil(io, (m) => m.op === "rules" && m.heroEdsl && m.heroEdsl.style === "knight");
  const rule3 = r3.find((m) => m.op === "rules" && m.heroEdsl?.style === "knight");
  assert(rule3.heroEdsl.decor.some((d) => d.kind === "crown"), "knight has crown decor");

  // 4. 一句话改物理法则：重力轻一点 + 让我能二段跳
  io.send({ op: "wish", text: "重力轻一点", lang: "zh-CN", source: "voice" });
  const r4 = await readUntil(io, (m) => m.op === "laws" && Array.isArray(m.active) && m.active.some((a) => String(a.id || "").startsWith("feather.2")));
  assert(r4.some((m) => m.op === "laws"), "feather.2 law active");

  io.send({ op: "wish", text: "让我能二段跳", lang: "zh-CN", source: "type" });
  const r5 = await readUntil(io, (m) => m.op === "laws" && Array.isArray(m.active) && m.active.some((a) => String(a.id || "").startsWith("double.1")));
  assert(r5.some((m) => m.op === "laws"), "double.1 law active");

  // 5. 一句话改配乐：来点紧张的音乐（通过 music-gate 并下发 tune 供下一小节切换）
  io.send({ op: "wish", text: "来点紧张的音乐", lang: "zh-CN", source: "type" });
  const r6 = await readUntil(io, (m) => m.op === "decision" && m.arm === "tune" && m.kind === "KEEP" && m.tune?.id === "wish-tense");
  assert(r6.some((m) => m.tune?.id === "wish-tense"), "wish-tense tune KEEP");

  sock.destroy();
  console.log("wish-edsl e2e ok  hero(KEEP/ROLLBACK) + law(feather.2/double.1) + tune(wish-tense)");
} finally {
  child.kill("SIGTERM");
}
