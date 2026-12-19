// Intent-router regression: free speech goes through the model router,
// which returns structured intents; core applies them without built-in
// keyword handlers. Covers objects (sun/moon/plane), pacing, music,
// venue/mood, goal, companions, coins, and removal of drawn objects.
import { spawn } from "node:child_process";
import "./core-env.mjs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const aura = process.env.AURA_BIN || "aura";
const port = 19800 + Math.floor(Math.random() * 300);

function assert(cond, msg) {
  if (!cond) throw new Error("check-free-wish failed: " + msg);
}

function thingFor(body) {
  const zh = body.includes("太阳") ? "sun" : body.includes("月亮") ? "moon" : body.includes("飞机") ? "plane" : "toy";
  return `A ${zh} appears. (thing decor 1.2 (anim spin 0.1 1.0) (name ${zh}) (part sphere 0 0.5 0 0.8 0.8 0.8 1.0 0.9 0.4 0.3))`;
}

function routerReply(body) {
  if (body.includes("(thing ROLE")) return thingFor(body);
  if (!body.includes("You are the wish router")) {
    return "A bright shape. (seq (ground 6) (ground 6))";
  }
  if (body.includes("画个太阳") || body.includes("画个月亮") || body.includes("画个飞机")) {
    return "A bright toy appears. (thing draw)";
  }
  if (body.includes("去掉太阳")) return "The sun goes back. (thing drop sun)";
  if (body.includes("跑快")) return "Faster now. (road speed faster)";
  if (body.includes("难一点")) return "A little harder. (road difficulty harder)";
  if (body.includes("下一首")) return "Next song. (music next)";
  if (body.includes("换场景")) return "A new place. (venue next)";
  if (body.includes("夜晚")) return "Night light. (mood night)";
  if (body.includes("终点近一点")) return "The finish is closer. (goal closer)";
  if (body.includes("朋友都送回家")) return "Friends go home. (pals clear)";
  if (body.includes("金币变双倍")) return "Coins are worth double. (road coins double)";
  return "That wish stays with the garden.";
}

function startMock() {
  const hits = { router: 0, thing: 0, other: 0 };
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const body = Buffer.concat(chunks).toString("utf8");
      if (body.includes("You are the wish router")) hits.router += 1;
      else if (body.includes("(thing ROLE")) hits.thing += 1;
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

function session(sock) {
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
      const msg = JSON.parse(line);
      const w = waiters.shift();
      if (w) w(msg); else queue.push(msg);
    }
  });
  return {
    send(obj) { sock.write(JSON.stringify(obj) + "\n"); },
    next(ms = 15000) {
      if (queue.length) return Promise.resolve(queue.shift());
      return new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error("socket quiet")), ms);
        waiters.push((m) => { clearTimeout(t); resolve(m); });
      });
    },
  };
}

async function readUntil(io, pred, limit = 1500) {
  const got = [];
  for (let i = 0; i < limit; i++) {
    const m = await io.next();
    got.push(m);
    if (pred(m, got)) return got;
  }
  throw new Error("no match; last " + JSON.stringify(got.slice(-4).map((m) => m.op + ":" + (m.arm || ""))));
}

const mock = await startMock();
const env = {
  ...process.env,
  AURA_RUNNER_PORT: String(port),
  LLM_API_KEY: "mock-key",
  LLM_BASE_URL: mock.base,
  LLM_MODEL: "mock-intent",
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
let sock;
let tick = null;
try {
  await new Promise((resolve, reject) => {
    const t0 = Date.now();
    let text = "";
    child.stdout.on("data", (c) => {
      text += c.toString();
      if (text.includes("PORT ")) resolve();
      else if (Date.now() - t0 > 30000) reject(new Error("aura timeout"));
    });
    child.stderr.on("data", (c) => { text += c.toString(); });
    child.on("exit", (code) => reject(new Error("aura exited " + code + "\n" + text.slice(-1000))));
  });
  sock = await new Promise((resolve, reject) => {
    const s = net.connect({ host: "127.0.0.1", port }, () => resolve(s));
    s.on("error", reject);
  });
  const io = session(sock);
  io.send({ op: "hello", seed: 42 });
  await readUntil(io, (m) => m.op === "state", 40);
  let tickX = 1;
  tick = setInterval(() => {
    tickX += 0.4;
    io.send({ op: "tick", jump: 0, slide: 0, lane: 0, dt: 50, x: tickX });
  }, 50);

  const wish = async (text, pred) => {
    io.send({ op: "wish", text, lang: "zh-CN", source: "voice" });
    return readUntil(io, pred);
  };

  let batch = await wish("画个太阳", (m) => m.op === "thing" && m.phase === "live" && m.live && m.live.name === "sun");
  assert(batch.some((m) => m.op === "thing" && m.phase === "live" && m.live && m.live.name === "sun"), "sun object not live");
  assert(batch.every((m) => !(m.op === "rules" && Array.isArray(m.props) && m.props.includes("sun"))), "built-in sun sky prop should not be added");

  batch = await wish("去掉太阳", (m) => m.op === "chunk" && (!m.thing || m.thing.name !== "sun"));
  assert(batch.some((m) => m.op === "decision" && m.arm === "voice" && m.kind === "KEEP"), "drop sun cue missing");
  assert(batch.some((m) => m.op === "chunk" && (!m.thing || m.thing.name !== "sun")), "sun object stayed on the road");

  batch = await wish("跑快一点", (m) => m.op === "rules" && Number(m.speed) > 8);
  assert(batch.some((m) => m.op === "rules" && Number(m.speed) > 8), "speed intent did not raise speed");

  batch = await wish("难一点", (m) => m.op === "decision" && m.arm === "voice" && m.kind === "KEEP");
  assert(batch.some((m) => m.op === "decision" && m.cue), "difficulty intent cue missing");

  batch = await wish("下一首", (m) => m.op === "decision" && m.arm === "music" && m.kind === "KEEP");
  assert(batch.some((m) => m.op === "decision" && m.arm === "music"), "music intent missing");

  batch = await wish("换场景", (m) => m.op === "rules" && m.biome === "city");
  assert(batch.some((m) => m.op === "rules" && m.biome === "city"), "venue intent did not switch to city");

  batch = await wish("夜晚", (m) => m.op === "decision" && m.arm === "voice" && m.mark === "night");
  assert(batch.some((m) => m.op === "decision" && m.mark === "night"), "mood intent missing");

  batch = await wish("终点近一点", (m) => m.op === "decision" && m.arm === "voice" && m.kind === "KEEP");
  assert(batch.some((m) => m.op === "decision" && m.arm === "voice"), "goal intent missing");

  batch = await wish("把朋友都送回家", (m) => m.op === "rules" && (!m.pals || m.pals.length === 0));
  assert(batch.some((m) => m.op === "rules" && (!m.pals || m.pals.length === 0)), "pals clear failed");

  batch = await wish("把金币变双倍", (m) => m.op === "rules" && m.loot === "gem");
  assert(batch.some((m) => m.op === "rules" && m.loot === "gem"), "coin intent failed");

  assert(mock.hits.router >= 10, "router hits " + JSON.stringify(mock.hits));
  assert(mock.hits.thing >= 1, "thing model was not asked " + JSON.stringify(mock.hits));
  console.log("free-wish intent ok", JSON.stringify(mock.hits));
} finally {
  clearInterval(tick);
  if (sock) sock.destroy();
  child.kill("SIGTERM");
  mock.server.close();
}
