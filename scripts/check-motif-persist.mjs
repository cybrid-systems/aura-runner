// E2E check for #204: persisted motifs reload from source, the library
// rebinds and produces origin=learned chunks, and persist-motifs carries
// valid Aura source that can be written atomically and reloaded.
import { spawn, spawnSync } from "node:child_process";
import "./core-env.mjs";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const aura = process.env.AURA_BIN || "aura";
const header = "; Auto-generated learned motifs persisted via to-source.\n(define motifs-learned-forms";
const motif = "(motif m1 (params (p1 10.4 9.6 11.2)) (body (seq (ground p1) (gate 0.84 0.85 ribbon) (ground p1) (hurdle 0.4 0.6 log) (ground 10.4))) (meta (born 0) (pain) (sources s1 s2) (gain 2.0) (reuse 0) (state candidate) (contexts)))";
const sourceText = `${header}\n  (list\n    "${motif.replace(/\\/g, "\\\\").replace(/"/g, "\\\"")}"))\n`;

function connect(p) {
  return new Promise((resolve, reject) => {
    const sock = net.connect({ host: "127.0.0.1", port: p }, () => resolve(sock));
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
      let msg = null;
      try { msg = JSON.parse(line); } catch { continue; }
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
        const t = setTimeout(() => reject(new Error("read timeout")), ms);
        waiters.push((m) => { clearTimeout(t); resolve(m); });
      });
    },
  };
}

async function readUntil(io, pred, limit = 80) {
  const got = [];
  for (let i = 0; i < limit; i++) {
    const m = await io.next();
    got.push(m);
    if (pred(m, got)) return got;
  }
  throw new Error("no match " + JSON.stringify(got.slice(-6)));
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const port = s.address().port;
      s.close(() => resolve(port));
    });
  });
}

async function bootCore(outFile, portNum, extraEnv = {}) {
  const env = {
    ...process.env,
    AURA_RUNNER_PORT: String(portNum),
    LUMEN_MOTIF_LEARN: "1",
    LUMEN_MOTIFS_FILE: outFile,
    LUMEN_SKIP_DREAM: "1",
    LUMEN_SKIP_ARM: "1",
    ...extraEnv,
  };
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
  const t0 = Date.now();
  const poll = () => {
    let filed = "";
    try { filed = fs.readFileSync(path.join(root, "out", "aura.port"), "utf8").trim(); } catch {}
    if (log.includes("PORT ") && log.includes("PORT " + portNum)) return Promise.resolve();
    if (filed === String(portNum)) return Promise.resolve();
    if (child.exitCode !== null) return Promise.reject(new Error("aura exited: " + log.slice(-1500)));
    if (Date.now() - t0 > 30000) return Promise.reject(new Error("aura timeout: " + log.slice(-1500)));
    return new Promise((r) => setTimeout(r, 40)).then(poll);
  };
  await poll();
  const sock = await connect(portNum);
  return { child, sock, io: session(sock) };
}

async function stopCore(core) {
  try { core.sock.destroy(); } catch {}
  try { core.child.kill("SIGTERM"); } catch {}
  await new Promise((r) => {
    if (core.child.exitCode !== null) r();
    else core.child.once("exit", r);
    setTimeout(r, 5000);
  });
}

const tmpDir = fs.mkdtempSync(path.join(root, "lib", "motif-persist-"));
const outFile = path.join(tmpDir, "motifs-learned.aura");

try {
  // 1. Fresh empty library boots, emits valid source, no learned chunk.
  fs.writeFileSync(outFile, `${header} (list))\n`, "utf8");
  const c0 = await bootCore(outFile, await freePort());
  try {
    c0.io.send({ op: "hello", seed: 42, evolver: 1 });
    const msgs = [];
    for (let i = 0; i < 80; i++) {
      const m = await c0.io.next(25000);
      msgs.push(m);
      if (m.op === "persist-motifs") break;
      if (m.op === "state") {
        c0.io.send({ op: "tick", dt: 50, jump: 0, slide: 0, lane: 0 });
        await new Promise((r) => setTimeout(r, 15));
      }
    }
    const p0 = msgs.find((m) => m.op === "persist-motifs");
    if (!p0 || !p0.source.startsWith("; Auto-generated learned motifs")
        || !p0.source.includes("(define motifs-learned-forms")) {
      throw new Error("invalid empty persist-motifs source");
    }
    const chunks = msgs.filter((m) => m.op === "chunk");
    if (chunks.some((c) => c.origin === "learned")) throw new Error("learned chunk without library");
  } finally {
    await stopCore(c0);
  }

  // 2. Persisted motif reloads, reports in motifs op, persists, and lays a learned chunk.
  fs.writeFileSync(outFile, sourceText, "utf8");
  const c1 = await bootCore(outFile, await freePort());
  try {
    c1.io.send({ op: "hello", seed: 42, evolver: 1 });
    c1.io.send({ op: "motifs" });
    let learned = null;
    let items = null;
    let persisted = null;
    for (let i = 0; i < 160; i++) {
      const m = await c1.io.next(25000);
      if (m.op === "chunk" && m.origin === "learned" && !learned) learned = m;
      if (m.op === "motifs") items = m.items || [];
      if (m.op === "persist-motifs") persisted = m;
      if (learned && items && persisted) break;
      if (m.op === "state") {
        c1.io.send({ op: "tick", dt: 50, jump: 0, slide: 0, lane: 0 });
        await new Promise((r) => setTimeout(r, 15));
      }
    }
    if (!persisted || persisted.count < 1 || !persisted.source.includes("(motif m1")) {
      throw new Error("missing/empty persist-motifs after reload: " + JSON.stringify(persisted && persisted.count));
    }
    if (!items || !items.some((r) => r.name === "m1" && r.source.includes("(motif m1"))) {
      throw new Error("motifs op did not list m1: " + JSON.stringify(items));
    }
    if (!learned || learned.origin !== "learned") {
      throw new Error("no origin=learned chunk: " + JSON.stringify(learned && learned.origin));
    }
    fs.writeFileSync(outFile, persisted.source, "utf8");

    // 2b. Human veto: pin and ban update state and persist.
    c1.io.send({ op: "motif-pin", name: "m1" });
    let pinnedMsg = null;
    for (let i = 0; i < 30; i++) {
      const m = await c1.io.next(15000);
      if (m.op === "motifs" && (m.items || []).some((r) => r.name === "m1" && r.state === "pinned")) {
        pinnedMsg = m;
        break;
      }
    }
    if (!pinnedMsg) throw new Error("motif-pin did not update state");
    c1.io.send({ op: "motif-ban", name: "m1" });
    let bannedPersist = null;
    let bannedItems = null;
    for (let i = 0; i < 40; i++) {
      const m = await c1.io.next(15000);
      if (m.op === "motifs" && (m.items || []).some((r) => r.name === "m1" && r.state === "banned")) {
        bannedItems = m.items;
      }
      if (m.op === "persist-motifs" && typeof m.source === "string" && m.source.includes("(state banned)")) {
        bannedPersist = m;
      }
      if (bannedItems && bannedPersist) break;
    }
    if (!bannedItems || !bannedPersist) throw new Error("motif-ban did not persist state banned");
    fs.writeFileSync(outFile, bannedPersist.source, "utf8");
  } finally {
    await stopCore(c1);
  }

  // 2c. Banned state survives restart and stops learned generation; unban restores.
  const c2 = await bootCore(outFile, await freePort());
  try {
    c2.io.send({ op: "hello", seed: 42, evolver: 1 });
    c2.io.send({ op: "motifs" });
    let items2 = null;
    let sawLearned = false;
    for (let i = 0; i < 40; i++) {
      const m = await c2.io.next(15000);
      if (m.op === "chunk" && m.origin === "learned") sawLearned = true;
      if (m.op === "motifs") items2 = m.items || [];
      if (items2) break;
    }
    if (!items2 || !items2.some((r) => r.name === "m1" && r.state === "banned")) {
      throw new Error("banned state lost after restart: " + JSON.stringify(items2));
    }
    if (sawLearned) throw new Error("banned motif still generated a learned chunk");
    c2.io.send({ op: "motif-unban", name: "m1" });
    let afterUnban = null;
    for (let i = 0; i < 30; i++) {
      const m = await c2.io.next(15000);
      if (m.op === "motifs" && (m.items || []).some((r) => r.name === "m1" && r.state === "candidate")) {
        afterUnban = m.items;
        break;
      }
    }
    if (!afterUnban) throw new Error("motif-unban did not restore candidate");
  } finally {
    await stopCore(c2);
  }

  // 3. The written file reloads cleanly through Aura and lib/motif-mine.
  const verify = spawnSync(
    aura,
    [
      "--quiet",
      "--preset",
      "dev",
      "-e",
      `(begin (load "${outFile.replace(/\\/g, "\\\\")}") (require "lib/motif-mine") (display (length (motif-valid-learned motifs-learned-forms))) (newline))`,
    ],
    { cwd: root, env: { ...process.env, AURA_SANDBOX: "off" }, encoding: "utf8" }
  );
  if (verify.status !== 0 || !(Number(verify.stdout.trim()) >= 1)) {
    throw new Error(`reloaded persisted motif failed: status=${verify.status} out=${verify.stdout} err=${verify.stderr}`);
  }
  console.log("motif persist e2e ok count=" + 1);
} finally {
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
}
