// 自由许愿回归：无 LLM 时，语音/文本许愿要落到对应维度，并给出可见反馈。
// 覆盖「多一点陷阱」「圣诞节风格」以及未写死的自由愿望。
import { spawn } from "node:child_process";
import "./core-env.mjs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const aura = process.env.AURA_BIN || "aura";

function assert(cond, msg) {
  if (!cond) throw new Error("check-free-wish failed: " + msg);
}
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
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("core did not open port " + port);
}

const port = 19800 + Math.floor(Math.random() * 300);
const env = { ...process.env, AURA_RUNNER_PORT: String(port) };
delete env.LUMEN_DEEPSEEK_KEY;
delete env.LUMEN_MINIMAX_KEY;
delete env.LLM_API_KEY;

const child = spawn(aura, ["--quiet", "--preset", "dev", "--grant", "network", "core/main.aura"], {
  cwd: root, env, stdio: ["ignore", "pipe", "pipe"],
});
const msgs = [];
try {
  const sock = await waitPort(port);
  let buf = "";
  sock.on("data", (c) => {
    buf += c.toString("utf8");
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (!line) continue;
      try { msgs.push(JSON.parse(line)); } catch {}
    }
  });
  const send = (o) => sock.write(JSON.stringify(o) + "\n");
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  send({ op: "hello", seed: 42, evolver: true });
  await sleep(2500);
  const tick = setInterval(() => send({ op: "tick", dt: 16, jump: 1 }), 16);

  async function wish(text) {
    const start = msgs.length;
    send({ op: "wish", text, lang: /[\u4e00-\u9fff]/.test(text) ? "zh-CN" : "en", source: "voice" });
    await sleep(4500);
    return msgs.slice(start);
  }
  const decisions = (xs) => xs.filter((m) => m.op === "decision");
  const rules = (xs) => xs.filter((m) => m.op === "rules");
  const lastRules = (xs) => rules(xs).at(-1) || {};
  const cues = (xs) => decisions(xs).map((m) => String(m.cue || "")).join(" | ");
  const hashed = (id) => /^w\d+$/.test(String(id || ""));

  let xs = await wish("多一点陷阱");
  assert(cues(xs).includes("陷阱多了一点"), "traps cue, got " + cues(xs));
  assert(!hashed(lastRules(xs).biome), "traps must not become a hashed world");

  xs = await wish("圣诞节风格");
  assert(lastRules(xs).biome === "christmas", "christmas biome, got " + lastRules(xs).biome);
  assert(cues(xs).includes("圣诞"), "christmas cue, got " + cues(xs));

  xs = await wish("把金币变成双倍");
  assert(lastRules(xs).loot === "gem", "double coins loot, got " + lastRules(xs).loot);
  assert(cues(xs).includes("双倍"), "double coins cue, got " + cues(xs));

  xs = await wish("下暴雪的赛博朋克夜景");
  const cyber = lastRules(xs);
  assert(!hashed(cyber.biome), "cyber snow should not be a hashed id, got " + cyber.biome);
  const spec = cyber.spec && typeof cyber.spec === "object" ? cyber.spec : {};
  assert(spec.particles === "snow" || cyber.biome === "cyber-rain", "cyber snow particles, got " + spec.particles + " biome " + cyber.biome);
  assert(cues(xs).includes("下暴雪的赛博朋克夜景"), "cyber cue names the wish, got " + cues(xs));

  xs = await wish("给我戴个红色披风跳得更高");
  const hero = lastRules(xs).heroEdsl || {};
  const cape = (hero.decor || []).find((d) => d.kind === "cape");
  assert(cape, "red cape decor missing");
  assert(cape.color && cape.color[0] > 0.7 && cape.color[1] < 0.4, "cape should be red, got " + JSON.stringify(cape.color));
  assert(xs.some((m) => m.op === "laws" && (m.active || []).some((a) => String(a.id || "").startsWith("spring"))), "higher jump law missing");

  xs = await wish("万圣节风格");
  assert(lastRules(xs).biome === "halloween", "halloween biome, got " + lastRules(xs).biome);

  xs = await wish("make it snow");
  const snow = lastRules(xs);
  const snowSpec = snow.spec && typeof snow.spec === "object" ? snow.spec : {};
  assert(snowSpec.particles === "snow", "make it snow particles, got " + snowSpec.particles);

  xs = await wish("跑得快一点");
  assert(cues(xs).includes("更快"), "speed cue, got " + cues(xs));
  assert(Number(lastRules(xs).speed) > 10, "speed should rise, got " + lastRules(xs).speed);

  xs = await wish("重力小一点");
  assert(xs.some((m) => m.op === "laws" && (m.active || []).some((a) => String(a.id || "").startsWith("feather"))), "lower gravity law missing");

  xs = await wish("给我一顶金色王冠");
  const crown = ((lastRules(xs).heroEdsl || {}).decor || []).find((d) => d.kind === "crown");
  assert(crown, "gold crown missing");

  clearInterval(tick);
  sock.destroy();
  console.log("free-wish offline ok");
} finally {
  child.kill("SIGTERM");
}
