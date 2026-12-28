// Issue #222: A garbled core line (invalid JSON, embedded newline, or missing
// op) must be logged as structured JSON to stderr and discarded without
// dropping the page connection, while releasing any in-flight tick so the
// game loop keeps advancing instead of freezing.
import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

const corePort = await freePort();
const webPort = await freePort();
let ticks = 0;
let badSent = 0;
const coreSockets = new Set();
const core = net.createServer((sock) => {
  coreSockets.add(sock);
  let buf = "";
  sock.on("data", (chunk) => {
    buf += chunk.toString("utf8");
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (!line.trim()) continue;
      let msg = null;
      try { msg = JSON.parse(line); } catch { msg = null; }
      if (!msg) continue;
      if (msg.op === "hello" || msg.op === "resync") {
        sock.write(JSON.stringify({ op: "welcome", seed: 1, replay: "LUMEN-1" }) + "\n");
        sock.write(JSON.stringify({ op: "state", x: 0 }) + "\n");
      } else if (msg.op === "tick") {
        ticks += 1;
        if (ticks === 2) {
          badSent += 1;
          sock.write('{"op":"state","x":2,"rng":{0:285959716}}\n');
        } else if (ticks === 4) {
          badSent += 1;
          sock.write(JSON.stringify({ op: "", x: 4 }) + "\n");
        } else {
          sock.write(JSON.stringify({ op: "state", x: ticks }) + "\n");
        }
      }
    }
  });
  sock.on("close", () => coreSockets.delete(sock));
  sock.on("error", () => {});
});
await new Promise((r) => core.listen(corePort, "127.0.0.1", r));

const bridge = spawn(process.execPath, ["bridge/server.mjs"], {
  cwd: root,
  env: {
    ...process.env,
    AURA_RUNNER_PORT: String(corePort),
    AURA_RUNNER_WEB: String(webPort),
    AURA_BIN: "/bin/true",
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let blog = "";
let berr = "";
bridge.stdout.on("data", (c) => { blog += c.toString(); });
bridge.stderr.on("data", (c) => { berr += c.toString(); blog += c.toString(); });

function open() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${webPort}/ws`);
    const queue = [];
    const waiters = [];
    ws.onmessage = (ev) => {
      let msg = null;
      try { msg = JSON.parse(ev.data); } catch { msg = null; }
      if (!msg) return;
      const at = waiters.findIndex((w) => w.pred(msg));
      if (at >= 0) waiters.splice(at, 1)[0].resolve(msg);
      else queue.push(msg);
    };
    ws.onopen = () => resolve({
      ws,
      send(obj) { ws.send(JSON.stringify(obj)); },
      next(pred, ms = 2000) {
        const at = queue.findIndex(pred);
        if (at >= 0) return Promise.resolve(queue.splice(at, 1)[0]);
        return new Promise((res, rej) => {
          const timer = setTimeout(() => rej(new Error("no matching message")), ms);
          waiters.push({
            pred,
            resolve(msg) { clearTimeout(timer); res(msg); },
          });
        });
      },
    });
    ws.onerror = () => reject(new Error("websocket error"));
  });
}

let failed = false;
let a = null;
try {
  for (let i = 0; i < 100 && !blog.includes("Lumen Run"); i++) await sleep(50);
  if (!blog.includes("Lumen Run")) throw new Error("bridge did not start: " + blog);

  a = await open();
  let closed = false;
  a.ws.onclose = () => { closed = true; };

  a.send({ op: "hello", seed: 1 });
  if ((await a.next((m) => m.op === "state")).x !== 0) throw new Error("opening state");

  a.send({ op: "tick", dt: 50 });
  if ((await a.next((m) => m.op === "state")).x !== 1) throw new Error("first tick state");

  // Tick 2 triggers invalid JSON line from core; connection must stay open
  // and tick 3 must advance normally without freezing.
  a.send({ op: "tick", dt: 50 });
  await sleep(150);
  if (closed || a.ws.readyState !== 1) throw new Error("page was dropped on invalid JSON line");
  if (badSent !== 1) throw new Error("garbled line was never sent");

  a.send({ op: "tick", dt: 50 });
  if ((await a.next((m) => m.op === "state")).x !== 3) throw new Error("tick 3 failed after invalid JSON");

  // Tick 4 triggers missing-op line; connection must stay open and tick 5 succeeds.
  a.send({ op: "tick", dt: 50 });
  await sleep(150);
  if (closed || a.ws.readyState !== 1) throw new Error("page was dropped on missing-op line");
  if (badSent !== 2) throw new Error("op-less line was never sent");

  a.send({ op: "tick", dt: 50 });
  if ((await a.next((m) => m.op === "state")).x !== 5) throw new Error("tick 5 failed after missing-op line");

  const logEntries = berr
    .split("\n")
    .map((l) => { try { return JSON.parse(l); } catch { return null; } })
    .filter((o) => o && o.event === "bridge-bad-core-line");
  if (logEntries.length !== 2) {
    throw new Error("expected 2 structured bridge-bad-core-line logs, got " + logEntries.length + ": " + berr);
  }
  if (logEntries[0].reason !== "invalid-json" || logEntries[1].reason !== "missing-op") {
    throw new Error("unexpected log reasons: " + JSON.stringify(logEntries));
  }

  console.log("bridge corrupt-line resilient drop ok");
} catch (err) {
  failed = true;
  console.error("FAIL " + err.message);
} finally {
  try { a && a.ws.close(); } catch { /* closed */ }
  for (const sock of coreSockets) {
    try { sock.destroy(); } catch { /* closed */ }
  }
  bridge.kill("SIGTERM");
  await new Promise((r) => core.close(r));
  await sleep(100);
  if (bridge.exitCode === null) bridge.kill("SIGKILL");
}
if (failed) process.exit(1);
