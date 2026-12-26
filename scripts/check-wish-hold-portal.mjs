// Regression check: wished world holds across portal detours, releases on explicit
// "离开这个世界" / "换一个", and exposes biomePin/wishPin in rules.
import { spawn } from "node:child_process";
import "./core-env.mjs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createPortalState,
  portalBanner,
  startPortal,
  stepPortal,
} from "../web/portal.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const aura = process.env.AURA_BIN || "aura";

function assert(cond, msg) {
  if (!cond) throw new Error("check-wish-hold-portal failed: " + msg);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 1. Frontend portal state machine preserves wished returnWorld
{
  const st = createPortalState();
  const ok1 = startPortal(st, {
    currentBiome: "beijing",
    returnWorld: { id: "beijing", zh: "北京", en: "Beijing", mood: "day", spec: { id: "beijing", label: "Beijing" } },
    reduced: true,
    pitX: 10,
    pitLx: 0,
    pitFloor: 0,
  });
  assert(ok1 && st.target.id === "crystal-abyss" && st.target.enteringOtherworld, "enter otherworld from beijing");
  for (let i = 0; i < 40; i++) {
    if (stepPortal(st, 20).done) break;
  }
  const ok2 = startPortal(st, { currentBiome: "crystal-abyss", reduced: true, pitX: 20, pitLx: 0, pitFloor: 0 });
  assert(ok2 && !st.target.enteringOtherworld && st.target.returnedWish === true, "return to wished world flag");
  assert(st.target.id === "beijing", "return destination is beijing, got " + st.target.id);
  assert(portalBanner(st.target, "zh").includes("回到许愿世界"), "zh banner mentions 回到许愿世界");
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
    await sleep(150);
  }
  throw new Error("core did not open port " + port);
}
function session(sock) {
  let buf = "";
  const all = [];
  sock.on("data", (c) => {
    buf += c.toString("utf8");
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (!line) continue;
      try { all.push(JSON.parse(line)); } catch {}
    }
  });
  return {
    all,
    send(obj) { sock.write(JSON.stringify(obj) + "\n"); },
    async until(pred, ms = 15000, from = 0) {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        for (let i = from; i < all.length; i++) if (pred(all[i])) return all[i];
        await sleep(20);
      }
      throw new Error("timeout waiting for match; tail=" + JSON.stringify(all.slice(-6)));
    },
  };
}

const port = 19720 + Math.floor(Math.random() * 200);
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
  await io.until((m) => m.op === "welcome");

  // 2. Wish "去北京" -> biome=beijing, wishPin=true
  let mark = io.all.length;
  io.send({ op: "wish", text: "去北京", source: "voice", lang: "zh-CN" });
  const rBj = await io.until((m) => m.op === "rules" && m.biome === "beijing", 15000, mark);
  assert(rBj.wishPin === true && rBj.biomePin === true, "wishPin/biomePin set on 去北京");

  // 3. Portal into otherworld saves wished world and logs it
  mark = io.all.length;
  io.send({ op: "portal", biome: "crystal-abyss", otherworld: true, lang: "zh-CN" });
  const rOw = await io.until((m) => m.op === "rules" && m.biome === "crystal-abyss", 15000, mark);
  assert(Math.abs(rOw.g - 24.0) < 0.1, "otherworld gravity applied");
  const dOw = io.all.slice(mark).find((m) => m.op === "decision" && m.arm === "biome" && m.kind === "KEEP");
  assert(dOw && String(dOw.cue || "").includes("暂存"), "portal enter notes saved wish: " + JSON.stringify(dOw));

  // 4. Portal return restores beijing + wishPin=true + baseline gravity
  mark = io.all.length;
  io.send({ op: "portal", biome: "garden", otherworld: false, lang: "zh-CN" });
  const rBack = await io.until((m) => m.op === "rules" && m.biome === "beijing", 15000, mark);
  assert(rBack.wishPin === true && rBack.biomePin === true, "beijing wishPin restored after portal return");
  assert(Math.abs(rBack.g - 32.0) < 0.5, "baseline gravity restored");
  const dBack = io.all.slice(mark).find((m) => m.op === "decision" && m.arm === "biome" && m.kind === "KEEP");
  assert(dBack && String(dBack.cue || "").includes("回到许愿世界"), "portal return logs 回到许愿世界: " + JSON.stringify(dBack));

  // 5. Explicit "离开这个世界" releases wishPin/biomePin
  mark = io.all.length;
  io.send({ op: "wish", text: "离开这个世界", source: "voice", lang: "zh-CN" });
  const rUnlock = await io.until((m) => m.op === "rules" && m.wishPin === false && m.biomePin === false, 15000, mark);
  assert(rUnlock.wishPin === false && rUnlock.biomePin === false, "wishPin/biomePin cleared on 离开这个世界");
  const dUnlock = io.all.slice(mark).find((m) => m.op === "decision" && m.arm === "biome" && m.kind === "KEEP");
  assert(dUnlock && String(dUnlock.cue || "").includes("解除世界锁定"), "unlock decision logged");

  sock.destroy();
  console.log("wish-hold-portal ok: portal save/restore beijing, wishPin flags, explicit unlock");
} finally {
  child.kill("SIGTERM");
}
