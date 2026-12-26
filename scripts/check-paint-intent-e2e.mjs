// End-to-end verification for:
// 1. Famous painting background switching (op: "paint" & voice wishes)
// 2. Responsive single & multi-intent voice/wish execution
// 3. Richer obstacle chunks (origin: "rich") with diverse looks
// 4. Higher base difficulty & dynamic difficulty escalation
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import "./core-env.mjs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PAINT_BG_STYLES, setPaintBg, paintBgNow } from "../web/render.mjs";

// 0. Frontend render.mjs painting API check
assert.deepEqual(PAINT_BG_STYLES, ["default", "vangogh", "picasso", "davinci", "raphael"]);
assert.equal(setPaintBg("vangogh"), "vangogh");
assert.equal(paintBgNow(), "vangogh");
assert.equal(setPaintBg("raphael"), "raphael");
assert.equal(setPaintBg("default"), "");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const aura = process.env.AURA_BIN || "aura";
const port = 19810 + Math.floor(Math.random() * 150);

function connect(p) {
  return new Promise((resolve, reject) => {
    const sock = net.connect({ host: "127.0.0.1", port: p }, () => resolve(sock));
    sock.on("error", reject);
  });
}

async function waitPort(p, ms = 25000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { return await connect(p); } catch {}
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error("core did not open port " + p);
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
      if (!line.trim()) continue;
      const msg = JSON.parse(line);
      const w = waiters.shift();
      if (w) w(msg);
      else sock._queue.push(msg);
    }
  });
  return {
    send(obj) { sock.write(JSON.stringify(obj) + "\n"); },
    next(ms = 15000) {
      if (sock._queue.length) return Promise.resolve(sock._queue.shift());
      return new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error("read timeout")), ms);
        waiters.push((m) => { clearTimeout(t); resolve(m); });
      });
    },
  };
}

async function readUntil(io, pred, limit = 80) {
  const got = [];
  for (let i = 0; i < limit; i++) {
    const msg = await io.next();
    got.push(msg);
    if (pred(msg, got)) return got;
  }
  throw new Error("no match: " + JSON.stringify(got.slice(-6)));
}

const env = { ...process.env, AURA_RUNNER_PORT: String(port), LUMEN_SKIP_DREAM: "1" };
delete env.LUMEN_DEEPSEEK_KEY;
delete env.LUMEN_MINIMAX_KEY;
delete env.LLM_API_KEY;
delete env.LUMEN_LLM;

const child = spawn(aura, ["--quiet", "--preset", "dev", "--grant", "network", "core/main.aura"], {
  cwd: root, env, stdio: ["ignore", "pipe", "pipe"],
});

try {
  const sock = await waitPort(port);
  const io = session(sock);
  io.send({ op: "hello", seed: 42, lang: "zh-CN" });
  const wMsgs = await readUntil(io, (m) => m.op === "welcome");
  const welcome = wMsgs.find((m) => m.op === "welcome");
  assert.equal(welcome.paintBg, "");
  assert.equal(welcome.diffTier, 1);

  // 1. Direct op: "paint" switching across all 4 masters + default
  for (const [style, expectMix] of [
    ["vangogh", [1, 0, 0, 0]],
    ["picasso", [0, 1, 0, 0]],
    ["davinci", [0, 0, 1, 0]],
    ["raphael", [0, 0, 0, 1]],
  ]) {
    io.send({ op: "paint", style });
    const got = await readUntil(io, (m) => m.op === "rules" && m.paintBg === style);
    const rules = got.find((m) => m.op === "rules" && m.paintBg === style);
    assert.deepEqual(rules.paint, expectMix, `paint mix for ${style}`);
    assert.ok(got.some((m) => m.op === "decision" && m.arm === "paint" && m.kind === "KEEP"), `KEEP note for ${style}`);
  }

  // 2. Compound multi-intent voice wish (painting + harder difficulty + laser obstacles)
  io.send({ op: "wish", text: "换成梵高星月夜，加大难度，多来点激光障碍", lang: "zh-CN", source: "voice" });
  const compGot = await readUntil(io, (m) => m.op === "rules" && m.paintBg === "vangogh" && m.obstacleBias === "laser");
  const compDec = compGot.find((m) => m.op === "decision" && m.arm === "wish" && m.kind === "KEEP");
  const compRules = compGot.find((m) => m.op === "rules" && m.obstacleBias === "laser");
  assert.ok(compDec && compDec.cue.includes("梵高") && compDec.cue.includes("难度") && compDec.cue.includes("激光"),
    "compound wish cue summarizes all 3 intents: " + JSON.stringify(compDec));
  assert.ok(compRules.diffTier >= 2, "difficulty increased to >= 2: " + compRules.diffTier);
  assert.ok(compRules.speed >= 9.2, "base+elevated speed >= 9.2: " + compRules.speed);

  // 3. Drive forward to spawn chunk 2+ and confirm rich obstacle chunk spawns
  let sawRichChunk = false;
  let maxSpeed = compRules.speed;
  for (let i = 0; i < 320 && !sawRichChunk; i++) {
    io.send({ op: "tick", jump: 0, slide: 0, lane: 0 });
    const batch = await readUntil(io, (m) => m.op === "state", 25);
    for (const m of batch) {
      if (m.op === "chunk" && m.origin === "rich") sawRichChunk = true;
      if (m.op === "rules" && typeof m.speed === "number") maxSpeed = Math.max(maxSpeed, m.speed);
    }
  }
  assert.ok(sawRichChunk, "expected at least one origin=rich obstacle chunk while running");
  assert.ok(maxSpeed >= 9.2, "expected brisk base/dynamic speed >= 9.2, got " + maxSpeed);

  sock.destroy();
  console.log(`paint-intent-e2e ok  4 masters + compound voice wish + rich chunk + speed=${maxSpeed.toFixed(2)}`);
} finally {
  child.kill("SIGTERM");
}
