// 第 2 批端到端门禁：统一 Hero EDSL 链路 + 一句话实时改角色 / 物理法则 / 配乐
import { spawn } from "node:child_process";
import "./core-env.mjs";
import http from "node:http";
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

const TENSE = "(tune wish-tense (key D minor) (tempo 118) (chords vi IV I V) (motif 0 2 3 5 7 5 3 2) (tone triangle 920 0.01 0.18) (pad sine 540 0.03 0.28) (kick 1 0 0 0 1 0 1 0) (snare 0 0 1 0 0 0 1 0) (hat 1 0 1 0 1 0 1 0) (swing 0.04) (layers 4) (gain 0.14))";

function routerReply(body) {
  if (!body.includes("You are the wish router")) {
    return "A bright shape. (seq (ground 6) (ground 6))";
  }
  if (body.includes("变成戴王冠的骑士")) {
    return "A knight with a crown. (hero knight (decor (crown 1.05 1.00 0.98 0.82 0.42)))";
  }
  if (body.includes("重力轻一点")) return "Gravity gets lighter. (law feather.2)";
  if (body.includes("让我能二段跳")) return "Double jump on. (law double.1)";
  if (body.includes("来点紧张的音乐")) return "A tense tune is queued. " + TENSE;
  if (body.includes("跑快一点")) return "Faster now. (road speed faster)";
  if (body.includes("难一点")) return "A little harder. (road difficulty harder)";
  if (body.includes("下一首")) return "Next song. (music next)";
  if (body.includes("换场景")) return "A new place. (venue next)";
  if (body.includes("夜晚")) return "Night light. (mood night)";
  if (body.includes("终点远一点")) return "The finish moves out. (goal farther)";
  return "That wish stays with the garden.";
}

function startMock() {
  const hits = { router: 0, other: 0 };
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const body = Buffer.concat(chunks).toString("utf8");
      if (body.includes("You are the wish router")) hits.router += 1;
      else hits.other += 1;
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({
        id: "mock",
        choices: [{ finish_reason: "stop", message: { role: "assistant", content: routerReply(body) } }],
      }));
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, hits, base: `http://127.0.0.1:${addr.port}/v1` });
    });
  });
}

const mock = await startMock();
const port = 19400 + Math.floor(Math.random() * 400);
const env = {
  ...process.env,
  AURA_RUNNER_PORT: String(port),
  LLM_API_KEY: "mock-key",
  LLM_BASE_URL: mock.base,
  LLM_MODEL: "mock-router",
  LLM_TIMEOUT: "20",
  LUMEN_MOTIF_GAP_MS: "600000",
  LUMEN_PALS_GAP_MS: "600000",
  LUMEN_SKIP_DREAM: "1",
};
delete env.LUMEN_DEEPSEEK_KEY;
delete env.LUMEN_MINIMAX_KEY;
delete env.LUMEN_LLM;

const child = spawn(aura, ["--quiet", "--preset", "dev", "--grant", "network", "core/main.aura"], {
  cwd: root, env, stdio: ["ignore", "pipe", "pipe"],
});

let tick = null;
try {
  const sock = await waitPort(port);
  const io = session(sock);
  io.send({ op: "hello", seed: 42, evolver: true });
  await readUntil(io, (m) => m.op === "welcome");
  tick = setInterval(() => io.send({ op: "tick", jump: 0, slide: 0, lane: 0 }), 16);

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

  // 6. 模型意图路由：速度、难度、下一首、场景、夜晚、终点
  io.send({ op: "wish", text: "跑快一点", lang: "zh-CN", source: "voice" });
  const r7 = await readUntil(io, (m) => m.op === "rules" && Number(m.speed) > 8);
  assert(r7.some((m) => m.op === "rules" && Number(m.speed) > 8), "router speed faster");

  io.send({ op: "wish", text: "难一点", lang: "zh-CN", source: "voice" });
  const r8 = await readUntil(io, (m) => m.op === "decision" && m.kind === "KEEP" && m.arm === "voice");
  assert(r8.some((m) => m.op === "decision" && m.cue), "router difficulty cue");

  io.send({ op: "wish", text: "下一首", lang: "zh-CN", source: "voice" });
  const r9 = await readUntil(io, (m) => m.op === "decision" && m.kind === "KEEP" && m.arm === "music");
  assert(r9.some((m) => m.op === "decision"), "router music next");

  io.send({ op: "wish", text: "换场景", lang: "zh-CN", source: "voice" });
  const r10 = await readUntil(io, (m) => m.op === "rules" && m.biome === "city");
  assert(r10.some((m) => m.op === "rules" && m.biome === "city"), "router venue next");

  io.send({ op: "wish", text: "夜晚", lang: "zh-CN", source: "voice" });
  const r11 = await readUntil(io, (m) => m.op === "decision" && m.kind === "KEEP" && m.arm === "voice" && m.mark === "night");
  assert(r11.some((m) => m.mark === "night"), "router mood night");

  io.send({ op: "wish", text: "终点远一点", lang: "zh-CN", source: "voice" });
  const r12 = await readUntil(io, (m) => m.op === "decision" && m.kind === "KEEP" && m.arm === "voice");
  assert(r12.some((m) => m.op === "decision"), "router goal farther");
  assert(mock.hits.router >= 6, "router prompts hit " + JSON.stringify(mock.hits));

  sock.destroy();
  console.log("wish-edsl e2e ok  hero(KEEP/ROLLBACK) + law(feather.2/double.1) + tune(wish-tense) + router intents");
} finally {
  clearInterval(tick);
  child.kill("SIGTERM");
  mock.server.close();
}
