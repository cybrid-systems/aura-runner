// #210: a known place word ("去北京") installs the local preset before the
// LLM router; a 20 s route timeout releases the proxy wait so the biome
// worker is free again; a queued wish gets its own timeout and a visible
// ROLLBACK; a portal world change is marked apart from a wish.
import { spawn } from "node:child_process";
import "./core-env.mjs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const aura = process.env.AURA_BIN || "aura";

function assert(cond, msg) {
  if (!cond) throw new Error("check-wish-place failed: " + msg);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function connect(port) {
  return new Promise((resolve, reject) => {
    const sock = net.connect({ host: "127.0.0.1", port }, () => resolve(sock));
    sock.on("error", reject);
  });
}
async function waitPort(port, ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { return await connect(port); } catch {}
    await sleep(150);
  }
  throw new Error("core did not open port " + port);
}

// Line-delimited JSON inbox that keeps every message.
function inbox(sock) {
  let buf = "";
  const all = [];
  sock.on("data", (c) => {
    buf += c.toString("utf8");
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (!line) continue;
      try { const m = JSON.parse(line); m._t = Date.now(); all.push(m); } catch { /* ignore */ }
    }
  });
  return {
    all,
    send(obj) { sock.write(JSON.stringify(obj) + "\n"); },
    async until(pred, ms, from = 0) {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        for (let i = from; i < all.length; i++) if (pred(all[i])) return all[i];
        await sleep(20);
      }
      return null;
    },
  };
}

// Mock model. Router asks hang until released when hangRouter is set.
function startMock() {
  const st = { router: 0, other: 0, hangRouter: false, held: [] };
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const body = Buffer.concat(chunks).toString("utf8");
      const router = body.includes("You are the wish router");
      if (router) st.router += 1; else st.other += 1;
      const answer = () => {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({
          id: "mock",
          choices: [{ finish_reason: "stop", message: { role: "assistant", content: "A little harder. (road difficulty harder)" } }],
        }));
      };
      if (router && st.hangRouter) st.held.push(answer);
      else answer();
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve({ server, st, base: `http://127.0.0.1:${server.address().port}/v1` }));
  });
}

const mock = await startMock();
const port = 19900 + Math.floor(Math.random() * 90);
const env = {
  ...process.env,
  AURA_RUNNER_PORT: String(port),
  LLM_API_KEY: "mock-key",
  LLM_BASE_URL: mock.base,
  LLM_MODEL: "mock-router",
  LLM_TIMEOUT: "120",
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
let coreErr = "";
child.stderr.on("data", (c) => { coreErr += c.toString("utf8"); });

let tick = null;
let io = null;
let sock = null;
try {
  sock = await waitPort(port);
  io = inbox(sock);
  // Stand in for the bridge: answer proxied chat POSTs from the mock model,
  // except router asks while hangRouter is set.
  let answered = 0;
  const pump = setInterval(async () => {
    for (let i = answered; i < io.all.length; i++) {
      const m = io.all[i];
      if (m.op !== "llm-ask") continue;
      answered = i + 1;
      const router = JSON.stringify(m.messages || []).includes("You are the wish router");
      if (router) mock.st.router += 1;
      if (router && mock.st.hangRouter) { mock.st.held.push(m.id); continue; }
      io.send({ op: "llm-reply", id: m.id, ok: true, content: "A little harder. (road difficulty harder)", error: "" });
    }
    if (answered > io.all.length) answered = io.all.length;
  }, 10);
  io.stopPump = () => clearInterval(pump);
  // The page bridge tells the core it proxies chat POSTs.
  io.send({ op: "llm-proxy", ready: true });
  io.send({ op: "hello", seed: 42, evolver: process.env.EVO !== "0" });
  assert(await io.until((m) => m.op === "welcome", 30000), "welcome");
  let n = 0;
  tick = setInterval(() => io.send({ op: "tick", jump: 0, slide: 0, lane: 0, n: n++ }), 16);

  const isBeijing = (m) => m.op === "rules" && (m.biome === "beijing" || m.venue === "beijing" || m.edsl?.id === "beijing" || JSON.stringify(m).includes("beijing"));

  // 1. Known place word goes local even while the router would hang.
  mock.st.hangRouter = true;
  let from = io.all.length;
  let routerBefore = mock.st.router;
  io.send({ op: "wish", text: "去北京", lang: "zh-CN", source: "voice" });
  const bj = await io.until(isBeijing, 8000, from);
  assert(bj, "去北京 did not install beijing locally: " + JSON.stringify(io.all.slice(from).filter((m) => m.op === "decision")));
  const bjKeep = io.all.slice(from).find((m) => m.op === "decision" && m.kind === "KEEP" && m.arm === "biome");
  assert(bjKeep && bjKeep.mark === "wish", "local place KEEP should be marked wish: " + JSON.stringify(bjKeep));
  assert(mock.st.router === routerBefore, "去北京 reached the LLM router");

  // 2. A free sentence goes to the router, which hangs. After 20 s it rolls back.
  from = io.all.length;
  const t0 = Date.now();
  io.send({ op: "wish", text: "给我讲个故事吧", lang: "zh-CN", source: "voice" });
  assert(await io.until((m) => m.op === "llm-ask", 8000, from), "router ask was not proxied");
  // 3. While it hangs, a second free sentence is queued.
  await sleep(1500);
  const secondAt = io.all.length;
  io.send({ op: "wish", text: "再讲一个故事吧", lang: "zh-CN", source: "voice" });
  const rb = await io.until((m) => m.op === "decision" && m.kind === "ROLLBACK" && m.why === "timeout", 26000, from);
  assert(rb, "first route did not time out");
  const dt = Date.now() - t0;
  assert(dt >= 19000 && dt < 26000, "route timeout at " + dt + " ms");

  // 4. The queued wish times out on its own and records ROLLBACK timeout.
  const isTimeout = (m) => m.op === "decision" && m.kind === "ROLLBACK" && m.why === "timeout";
  const tEnd = Date.now() + 26000;
  while (Date.now() < tEnd && io.all.slice(from).filter(isTimeout).length < 2) await sleep(50);
  const allTimeouts = io.all.slice(from).filter(isTimeout);
  assert(allTimeouts.length >= 2, "queued wish left no timeout record: " + JSON.stringify(io.all.slice(from).filter((m) => m.op === "decision")));

  // 5. Proxy wait was released: a new model wish is asked promptly.
  mock.st.hangRouter = false;
  for (const id of mock.st.held.splice(0)) io.send({ op: "llm-reply", id, ok: true, content: "Still here. (road difficulty harder)", error: "" });
  await sleep(500);
  from = io.all.length;
  routerBefore = mock.st.router;
  io.send({ op: "wish", text: "难一点", lang: "zh-CN", source: "voice" });
  const kept = await io.until((m) => m.op === "decision" && m.kind === "KEEP", 10000, from);
  assert(kept, "router wish after timeout was not answered: " + JSON.stringify(io.all.slice(from).filter((m) => m.op === "decision" || m.op === "llm-ask")));
  assert(mock.st.router > routerBefore, "router was not asked after the timeout");

  // 6. Portal change is marked portal.
  from = io.all.length;
  io.send({ op: "portal", biome: "crystal-abyss", lang: "zh-CN" });
  const pk = await io.until((m) => m.op === "decision" && m.kind === "KEEP" && m.arm === "biome", 8000, from);
  assert(pk && pk.mark === "portal", "portal KEEP mark: " + JSON.stringify(pk || io.all.slice(from).filter((m) => m.op === "decision")));

  console.log("wish-place ok: local 去北京, route timeout " + dt + " ms, queued timeout recorded, router free after timeout, portal mark");
} catch (e) {
  console.error(coreErr.slice(-2000));
  throw e;
} finally {
  clearInterval(tick);
  if (io && io.stopPump) io.stopPump();
  if (sock) sock.destroy();
  child.kill("SIGTERM");
  mock.server.close();
  for (const id of mock.st.held.splice(0)) io.send({ op: "llm-reply", id, ok: true, content: "Still here. (road difficulty harder)", error: "" });
}
