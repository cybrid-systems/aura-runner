// E2E check for #185: core emits persist-biomes on explicit save wish/op,
// bridge writes valid Aura source atomically without needing core write access,
// and Aura can directly load the generated file via require.
import { spawn, spawnSync } from "node:child_process";
import "./core-env.mjs";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const aura = process.env.AURA_BIN || "aura";
const port = 18785;

function connect(p) {
  return new Promise((resolve, reject) => {
    const sock = net.connect({ host: "127.0.0.1", port: p }, () => resolve(sock));
    sock.on("error", reject);
  });
}

function session(sock) {
  let buf = "";
  const waiters = [];
  sock._q = [];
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
      else sock._q.push(msg);
    }
  });
  return {
    send(obj) { sock.write(JSON.stringify(obj) + "\n"); },
    next(ms = 25000) {
      if (sock._q.length) return Promise.resolve(sock._q.shift());
      return new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error("read timeout")), ms);
        waiters.push((m) => { clearTimeout(t); resolve(m); });
      });
    },
  };
}

async function readUntil(io, pred, limit = 60) {
  const got = [];
  for (let i = 0; i < limit; i++) {
    const m = await io.next();
    got.push(m);
    if (pred(m, got)) return got;
  }
  throw new Error("no match " + JSON.stringify(got.slice(-5)));
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "aura-persist-"));
const outFile = path.join(tmpDir, "biomes-evolved.aura");

const env = { ...process.env, AURA_RUNNER_PORT: String(port), LUMEN_SKIP_DREAM: "1" };
delete env.LLM_API_KEY;
delete env.LUMEN_DEEPSEEK_KEY;
delete env.LUMEN_MINIMAX_KEY;

try { fs.unlinkSync(path.join(root, "out", "aura.port")); } catch {}
const child = spawn(aura, ["--quiet", "--preset", "dev", "--grant", "network", "core/main.aura"], {
  cwd: root,
  env,
  stdio: ["ignore", "pipe", "pipe"],
});

let log = "";
child.stdout.on("data", (c) => { log += c.toString(); });
child.stderr.on("data", (c) => { log += c.toString(); });

try {
  await new Promise((resolve, reject) => {
    const t0 = Date.now();
    const poll = () => {
      let filed = "";
      try { filed = fs.readFileSync(path.join(root, "out", "aura.port"), "utf8").trim(); } catch {}
      if (log.includes("PORT ") || filed === String(port)) resolve();
      else if (child.exitCode !== null) reject(new Error("aura exited: " + log));
      else if (Date.now() - t0 > 30000) reject(new Error("aura timeout: " + log));
      else setTimeout(poll, 40);
    };
    poll();
  });

  const sock = await connect(port);
  const io = session(sock);
  io.send({ op: "hello", seed: 42, lang: "zh" });
  await readUntil(io, (m) => m.op === "welcome");

  // Switch to an evolved/custom world via a direct biome form.
  const CANDY = "(biome candy-clouds (label Candy-Clouds) (sky 0.95 0.72 0.88 0.99 0.86 0.94) (fog 0.98 0.86 0.92 0.16) (body sun) (road 0.96 0.55 0.72) (curb 0.92 0.42 0.58) (ground 0.30 0.62 0.42) (surface cloud) (light 0.90) (mood 0.70) (particles sparkles 0.34) (props (arch 0.22 1.00) (ring 0.16 0.90) (mushroom 0.10 0.85)) (recipe mix))";
  io.send({ op: "wish", text: CANDY, source: "type", lang: "zh" });
  await readUntil(io, (m) => m.op === "rules" && m.biome === "candy-clouds");

  // Ask to remember/persist this world via voice wish
  io.send({ op: "wish", text: "记住这个世界", source: "voice", lang: "zh" });
  const msgs = await readUntil(io, (m) => m.op === "persist-biomes");
  const persistMsg = msgs.find((m) => m.op === "persist-biomes");
  if (!persistMsg || typeof persistMsg.source !== "string") {
    throw new Error("missing persist-biomes source");
  }
  if (!persistMsg.source.includes("candy-clouds")) {
    throw new Error("persisted source missing candy-clouds");
  }

  // Write the generated source to temp file and verify Aura can load it directly
  fs.writeFileSync(outFile, persistMsg.source, "utf8");
  const verify = spawnSync(
    aura,
    [
      "--quiet",
      "--preset",
      "dev",
      "-e",
      `(begin (load "${outFile.replace(/\\/g, "\\\\")}") (require "lib/edsl") (display (edsl-len (edsl-load-evolved biomes-evolved-forms))) (newline))`,
    ],
    { cwd: root, env: { ...process.env, AURA_SANDBOX: "off" }, encoding: "utf8" }
  );
  if (verify.status !== 0 || !(Number(verify.stdout.trim()) >= 1)) {
    throw new Error(`generated source failed reload: status=${verify.status} out=${verify.stdout} err=${verify.stderr}`);
  }

  // Also verify explicit save-biome op works cleanly
  io.send({ op: "save-biome" });
  const msgs2 = await readUntil(io, (m) => m.op === "persist-biomes");
  if (!msgs2.some((m) => m.op === "persist-biomes")) {
    throw new Error("save-biome op did not emit persist-biomes");
  }

  sock.destroy();
  console.log("biome persist e2e ok count=" + persistMsg.count);
} finally {
  try { child.kill("SIGTERM"); } catch {}
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
}
