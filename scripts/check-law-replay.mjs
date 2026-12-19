// Same seed + same laws + same tick trace => same rules and same run.
import { spawn } from "node:child_process";
import "./core-env.mjs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const aura = process.env.AURA_BIN || "aura";

function once(port) {
  return new Promise((resolve, reject) => {
    const child = spawn(aura, ["--quiet", "--preset", "dev", "--grant", "network", "core/main.aura"], {
      cwd: root,
      env: { ...process.env, AURA_RUNNER_PORT: String(port), AURA_RUNNER_BIND: "127.0.0.1", LUMEN_TICK_MS: "1000", LUMEN_SKIP_DREAM: "1", LUMEN_SKIP_ARM: "1", LLM_API_KEY: "" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let log = "";
    child.stdout.on("data", (c) => { log += c; });
    child.stderr.on("data", (c) => { log += c; });
    const t0 = Date.now();
    const wait = () => {
      if (log.includes("PORT ")) return resolve(connect());
      if (child.exitCode !== null) return reject(new Error("aura exited\n" + log.slice(-1500)));
      if (Date.now() - t0 > 60000) return reject(new Error("aura timeout"));
      setTimeout(wait, 25);
    };
    async function connect() {
      const sock = net.connect({ host: "127.0.0.1", port });
      sock.setNoDelay(true);
      await new Promise((r, j) => { sock.once("connect", r); sock.once("error", j); });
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
          if (w) w(m); else queue.push(m);
        }
      });
      const next = (ms = 30000) => queue.length ? Promise.resolve(queue.shift()) : new Promise((r, j) => {
        const t = setTimeout(() => j(new Error("read timeout")), ms);
        waiters.push((m) => { clearTimeout(t); r(m); });
      });
      try {
        sock.write(JSON.stringify({ op: "hello", seed: 42, evolver: 1, laws: "magnet.1.1,feather.1.1" }) + "\n");
        let state = null;
        let rules = null;
        let active = null;
        for (let sent = 0; sent < 14;) {
          const m = await next();
          if (m.op === "rules") rules = m;
          if (m.op === "laws") active = m.active;
          if (m.op !== "state") continue;
          state = m;
          sent++;
          if (sent >= 14) break;
          await new Promise((r) => setTimeout(r, 55));
          sock.write(JSON.stringify({ op: "tick", dt: 50, jump: sent % 7 === 0 ? 1 : 0, slide: 0, lane: 0, skill: 0, combo: 0, near: 0, overtakes: 0, level: m.level || 1, hearts: 3 }) + "\n");
        }
        return { rules, active, state: { x: state.x, score: state.score, level: state.level, g: state.g, magnet: state.magnet } };
      } finally {
        sock.destroy();
        child.kill("SIGTERM");
      }
    }
    wait();
  });
}

const a = await once(18840);
const b = await once(18841);
const pick = (r) => ({ g: r.state.g, magnet: r.state.magnet, jump: r.rules?.jump, slide: r.rules?.slide });
if (JSON.stringify(pick(a)) !== JSON.stringify(pick(b))) throw new Error("rules differ " + JSON.stringify(pick(a)) + " " + JSON.stringify(pick(b)));
if (JSON.stringify(a.state) !== JSON.stringify(b.state)) throw new Error("state differs " + JSON.stringify(a.state) + " " + JSON.stringify(b.state));
if (!Array.isArray(a.active) || !a.active.some((x) => x.id === "magnet.1.1")) throw new Error("laws= did not install magnet: " + JSON.stringify(a.active));
console.log(`law replay ok g ${a.state.g} magnet ${a.state.magnet} x ${a.state.x.toFixed(2)}`);
