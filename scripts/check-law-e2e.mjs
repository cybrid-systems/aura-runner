// A real WS round trip: offer -> pick -> KEEP -> active law -> rev up.
// A second run forces the gate to ROLLBACK and checks the run keeps
// ticking with no active law. The core runs at LUMEN_TICK_MS=1000 and
// LUMEN_LAW_EVERY=1 so the first level is enough.
import { spawn } from "node:child_process";
import "./core-env.mjs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const aura = process.env.AURA_BIN || "aura";
const START_MS = Number(process.env.AURA_START_MS || 60000);
const TICKS = Number(process.env.LAW_TICKS || 26);

function session(port, extra) {
  const child = spawn(aura, ["--quiet", "--preset", "dev", "--grant", "network", "core/main.aura"], {
    cwd: root,
    env: {
      ...process.env,
      AURA_RUNNER_PORT: String(port),
      AURA_RUNNER_BIND: "127.0.0.1",
      LUMEN_TICK_MS: "1000",
      LUMEN_LAW_EVERY: "1",
      LUMEN_SKIP_DREAM: "1",
      LUMEN_SKIP_ARM: "1",
      LLM_API_KEY: "",
      ...extra,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  child.stdout.on("data", (c) => { log += c.toString(); });
  child.stderr.on("data", (c) => { log += c.toString(); });
  return { child, log: () => log };
}

function waitPort(core, port) {
  const t0 = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      if (core.log().includes("PORT ")) resolve();
      else if (core.child.exitCode !== null) reject(new Error("aura exited\n" + core.log().slice(-2000)));
      else if (Date.now() - t0 > START_MS) reject(new Error("aura timeout\n" + core.log().slice(-2000)));
      else setTimeout(tick, 30);
    };
    tick();
  });
}

function reader(sock) {
  let buf = "";
  const queue = [];
  const waiters = [];
  sock.on("data", (c) => {
    buf += c.toString();
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (!line) continue;
      let m;
      try { m = JSON.parse(line); } catch { continue; }
      const w = waiters.shift();
      if (w) w(m);
      else queue.push(m);
    }
  });
  return (ms = 60000) => {
    if (queue.length) return Promise.resolve(queue.shift());
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("read timeout")), ms);
      waiters.push((m) => { clearTimeout(timer); resolve(m); });
    });
  };
}

async function run(port, extra) {
  const core = session(port, extra);
  let sock;
  try {
    await waitPort(core, port);
    console.error("law e2e boot", port);
    sock = net.connect({ host: "127.0.0.1", port }, () => {});
    sock.setNoDelay(true);
    await new Promise((resolve, reject) => {
      sock.once("connect", resolve);
      sock.once("error", reject);
    });
    const next = reader(sock);
    sock.write(JSON.stringify({ op: "hello", seed: 42, evolver: 1, bench: 1, wave: 0 }) + "\n");
    let offer = null;
    let decision = null;
    let active = null;
    let rev = 0;
    let states = 0;
    let sent = 0;
    while (sent < TICKS) {
      if (sent % 20 === 0) console.error("law e2e", port, "sent", sent);
      const m = await next();
      if (m.op === "offer") {
        offer = m;
        sock.write(JSON.stringify({ op: "laws", action: "pick", idx: 1 }) + "\n");
      } else if (m.op === "laws" && Array.isArray(m.active)) {
        active = m.active;
      } else if (m.op === "rules" && typeof m.rev === "number") {
        rev = m.rev;
      } else if (m.op === "decision" && m.arm === "laws") {
        decision = m;
      } else if (m.op === "err") {
        throw new Error("core err " + JSON.stringify(m));
      }
      if (m.op !== "state") continue;
      states++;
      sent++;
      if (sent >= TICKS) break;
      await new Promise((r) => setTimeout(r, 60));
      sock.write(JSON.stringify({
        op: "tick", dt: 50, x: 0, jump: 0, slide: 0, lane: 0,
        skill: 0, combo: 0, near: 0, overtakes: 0, level: m.level || 1, hearts: 3,
      }) + "\n");
    }
    return { offer, decision, active, rev, states, log: core.log() };
  } catch (e) {
    console.error("LAWLOG", core.log().slice(-4000));
    throw e;
  } finally {
    try { sock?.destroy(); } catch { /* closed */ }
    core.child.kill("SIGTERM");
    await new Promise((resolve) => {
      if (core.child.exitCode !== null) resolve();
      else core.child.once("exit", resolve);
    });
  }
}

const keep = await run(18820, {});
if (!keep.offer || !Array.isArray(keep.offer.cards) || keep.offer.cards.length !== 3) {
  throw new Error("no three-card offer\n" + keep.log.slice(-2000));
}
if (!keep.decision || keep.decision.kind !== "KEEP") {
  throw new Error("no laws KEEP: " + JSON.stringify(keep.decision) + "\n" + keep.log.slice(-2000));
}
if (!Array.isArray(keep.active) || keep.active.length < 1) {
  throw new Error("no active law after KEEP: " + JSON.stringify(keep.active));
}
if (!(keep.rev > 0)) throw new Error("rules rev did not move");

const roll = await run(18821, { LUMEN_LAW_FORCE_ROLLBACK: "1" });
if (!roll.offer) throw new Error("rollback run had no offer");
if (!roll.decision || roll.decision.kind !== "ROLLBACK") {
  throw new Error("forced rollback did not roll back: " + JSON.stringify(roll.decision) + "\n" + roll.log.slice(-2000));
}
if (Array.isArray(roll.active) && roll.active.length) throw new Error("rollback kept an active law");
if (roll.states < 10) throw new Error("tick did not continue after rollback");

console.log(`law e2e ok keep ${keep.active.map((x) => x.id).join(",")} rev ${keep.rev} states ${keep.states}; rollback states ${roll.states}`);
