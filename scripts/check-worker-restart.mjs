// Off-process worker restart gate (issue #148).
//
// The bridge now supervises core/work.aura: a worker that exits is
// restarted with backoff, the core is told work-ready false, and the
// heavy law/pals/dress work waits instead of running inline on the read
// loop. This gate starts the bridge alone, waits for the first
// work-ready, kills the worker, and requires a second ready plus a
// restart count in /work-status.
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const log = path.join(root, "out", "work.log");
fs.mkdirSync(path.dirname(log), { recursive: true });
const before = fs.existsSync(log) ? fs.statSync(log).size : 0;

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
async function waitFor(pred, limitMs, label) {
  const t0 = Date.now();
  while (Date.now() - t0 < limitMs) {
    if (await pred()) return true;
    await sleep(100);
  }
  throw new Error(`timeout waiting for ${label}`);
}
function tail() {
  try {
    return fs.readFileSync(log, "utf8").slice(before);
  } catch {
    return "";
  }
}
function childPids(ppid) {
  const out = [];
  try {
    for (const name of fs.readdirSync("/proc")) {
      if (!/^\d+$/.test(name)) continue;
      const stat = fs.readFileSync(`/proc/${name}/stat`, "utf8");
      const rest = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
      if (Number(rest[1]) === ppid) out.push(Number(name));
    }
  } catch { /* races are fine */ }
  return out;
}
async function status(port) {
  const res = await fetch(`http://127.0.0.1:${port}/work-status`);
  return res.json();
}

const webPort = await freePort();
const corePort = await freePort();
const bridge = spawn(process.execPath, ["bridge/server.mjs"], {
  cwd: root,
  env: {
    ...process.env,
    AURA_RUNNER_WEB: String(webPort),
    AURA_RUNNER_PORT: String(corePort),
    AURA_BIN: process.env.AURA_BIN || "aura",
    AURA_WORK: root,
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let out = "";
bridge.stdout.on("data", (c) => { out += c.toString(); });
bridge.stderr.on("data", (c) => { out += c.toString(); });

try {
  await waitFor(async () => /Lumen Run/.test(out), 15000, "bridge listen");
  await waitFor(() => /ready true/.test(tail()), 120000, "first work-ready");
  const first = (await status(webPort));
  const pids = childPids(bridge.pid).filter((pid) => {
    try {
      return fs.readFileSync(`/proc/${pid}/cmdline`, "utf8").includes("core/work.aura");
    } catch {
      return false;
    }
  });
  if (!pids.length) throw new Error("no work.aura child of the bridge");
  process.kill(pids[0], "SIGKILL");
  await waitFor(() => /worker exit/.test(tail()), 15000, "worker exit note");
  await waitFor(async () => {
    const s = await status(webPort);
    return s.ready && s.restarts >= 1;
  }, 120000, "worker ready after restart");
  const after = await status(webPort);
  if (!after.ready || after.restarts < 1) throw new Error(`bad status ${JSON.stringify(after)}`);
  console.log(`worker-restart ok: pid ${first.pid} killed, ready again after ${after.restarts} restart(s)`);
} finally {
  try { bridge.kill("SIGTERM"); } catch { /* gone */ }
  await sleep(300);
  try { bridge.kill("SIGKILL"); } catch { /* gone */ }
}
