// End-to-end & UI verification for Aura v0.3.16 std/evo-lifecycle features:
// - debug-drawer lifecycle ledger (tiers, decay score, world memory, events)
// - player-visible lifecycle cues (consolidate, sweep, recall, core-rule guard, cone budget)
// - live Aura server TCP protocol (motifs lifecycle payload, life-guard-check, motif-pin consolidation)
import { spawn } from "node:child_process";
import "./core-env.mjs";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  installMotifHud,
  lifecycleCueText,
  motifCueText,
  motifTierLabel,
} from "../web/motifhud.mjs";

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

class FakeClassList {
  constructor(el) { this.el = el; }
  _set() { return new Set(String(this.el.className || "").split(/\s+/).filter(Boolean)); }
  _write(set) { this.el.className = [...set].join(" "); }
  add(...names) { const s = this._set(); for (const n of names) s.add(n); this._write(s); }
  remove(...names) { const s = this._set(); for (const n of names) s.delete(n); this._write(s); }
  contains(name) { return this._set().has(name); }
}

class FakeEl {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.dataset = {};
    this.className = "";
    this.hidden = false;
    this.textContent = "";
    this.attrs = {};
    this.listeners = {};
    this.classList = new FakeClassList(this);
    this.offsetWidth = 0;
  }
  appendChild(child) { this.children.push(child); child.parent = this; return child; }
  replaceChildren(...kids) { this.children = [...kids]; }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  querySelectorAll(sel) {
    const out = [];
    const cls = sel.replace(/^\./, "");
    const visit = (el) => {
      if (String(el.className || "").split(/\s+/).includes(cls)) out.push(el);
      for (const c of el.children || []) visit(c);
    };
    visit(this);
    return out;
  }
}

function fakeDoc() {
  const els = {
    evo: new FakeEl("p"),
    "motif-ledger": new FakeEl("div"),
    "lifecycle-ledger": new FakeEl("div"),
  };
  els.evo.hidden = true;
  return {
    els,
    createElement: (tag) => new FakeEl(tag),
    getElementById: (id) => els[id] || null,
  };
}

// 1. Pure UI tests for lifecycle labels, cues, and drawer ledger
assert(motifTierLabel("fast", "zh") === "临时", "tier fast zh");
assert(motifTierLabel("consolidating", "zh") === "巩固中", "tier consolidating zh");
assert(motifTierLabel("stable", "zh") === "稳定招牌", "tier stable zh");
assert(motifCueText("m1", 5, "zh", "stable") === "招牌句型 · m1 · 复用 5", "stable chunk cue zh");
assert(lifecycleCueText({ kind: "consolidate", name: "m1", world: "garden" }, "zh").includes("招牌定型"), "consolidate cue zh");
assert(lifecycleCueText({ kind: "sweep", name: "m2", world: "garden" }, "zh").includes("句型淡出"), "sweep cue zh");
assert(lifecycleCueText({ kind: "recall", world: "garden", count: 2 }, "zh").includes("记忆回响"), "recall cue zh");
assert(lifecycleCueText({ kind: "refuse-contract", name: "rule-gravity" }, "zh").includes("核心规则受护"), "contract cue zh");
assert(lifecycleCueText({ kind: "refuse-budget", name: "motifs-form", "cone-size": 9, budget: 4 }, "zh").includes("9/4"), "budget cue zh");

const doc = fakeDoc();
const hud = installMotifHud({
  doc,
  lang: "zh",
  params: new URLSearchParams(""),
  now: () => 0,
  setTimer: () => 1,
  clearTimer: () => {},
  send: () => {},
});

hud.setLifecycle({
  schema: 1,
  world: "garden",
  counts: { total: 3, fast: 1, consolidating: 1, stable: 1 },
  recalled: ["m1"],
  surprise: 0.62,
  threshold: 0.45,
  budget: 4,
  events: [
    { kind: "consolidate", name: "m1", world: "garden" },
    { kind: "recall", world: "garden", count: 1 },
    { kind: "refuse-budget", name: "motifs-form", "cone-size": 9, budget: 4 },
  ],
});
hud.setItems([
  { name: "m1", state: "pinned", tier: "stable", score: 2.5, gain: 3.1, reuse: 5, world: "garden", source: "(motif m1)", pains: [], sources: [] },
]);

const pills = doc.els["lifecycle-ledger"].querySelectorAll(".life-pill");
assert(pills.length === 3, "3 tier pills rendered");
const evs = doc.els["lifecycle-ledger"].querySelectorAll(".life-ev");
assert(evs.length === 3, "3 lifecycle events rendered");
const tierBadges = doc.els["motif-ledger"].querySelectorAll(".motif-tier");
assert(tierBadges.length === 1 && tierBadges[0].dataset.tier === "stable", "motif row shows stable tier badge");
const cueShown = hud.showLifecycleCue({ kind: "recall", world: "garden", count: 1 });
assert(cueShown && cueShown.includes("记忆回响") && doc.els.evo.hidden === false, "lifecycle cue shown on #evo");
console.log("UI lifecycle ledger & cues: OK");

// 2. Live Aura core/main.aura TCP E2E test
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const aura = process.env.AURA_BIN || "aura";
const port = await new Promise((resolve, reject) => {
  const srv = net.createServer();
  srv.listen(0, "127.0.0.1", () => { const p = srv.address().port; srv.close(() => resolve(p)); });
  srv.on("error", reject);
});
const tmpDir = fs.mkdtempSync(path.join(root, "lib", "life-e2e-"));
const outFile = path.join(tmpDir, "motifs-learned.aura");
const motif = "(motif m1 (params (p1 10.4 9.6 11.2)) (body (seq (ground p1) (gate 0.84 0.85 ribbon) (ground p1) (hurdle 0.4 0.6 log) (ground 10.4))) (meta (born 0) (pain) (sources s1 s2) (gain 2.0) (reuse 0) (state candidate) (contexts)))";
fs.writeFileSync(
  outFile,
  `; Auto-generated learned motifs persisted via to-source.\n(define motifs-learned-forms\n  (list\n    "${motif.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"))
`,
  "utf8"
);

function session(sock) {
  let buf = "";
  const waiters = [];
  const q = [];
  sock.on("data", (c) => {
    buf += c.toString("utf8");
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (!line) continue;
      let m = null;
      try { m = JSON.parse(line); } catch { continue; }
      const w = waiters.shift();
      if (w) w(m); else q.push(m);
    }
  });
  return {
    send(obj) { sock.write(JSON.stringify(obj) + "\n"); },
    next(ms = 20000) {
      if (q.length) return Promise.resolve(q.shift());
      return new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error("read timeout")), ms);
        waiters.push((m) => { clearTimeout(t); resolve(m); });
      });
    },
  };
}

const env = {
  ...process.env,
  AURA_RUNNER_PORT: String(port),
  LUMEN_MOTIF_LEARN: "1",
  LUMEN_MOTIFS_FILE: outFile,
  LUMEN_SKIP_DREAM: "1",
  LUMEN_SKIP_ARM: "1",
};
delete env.LLM_API_KEY;
delete env.LUMEN_DEEPSEEK_KEY;

const child = spawn(aura, ["--quiet", "--preset", "dev", "--grant", "network", "core/main.aura"], {
  cwd: root, env, stdio: ["ignore", "pipe", "pipe"],
});
let log = "";
child.stdout.on("data", (c) => { log += c.toString(); });
child.stderr.on("data", (c) => { log += c.toString(); });

try {
  const t0 = Date.now();
  await new Promise((resolve, reject) => {
    const tick = () => {
      if (log.includes("PORT " + port)) resolve();
      else if (child.exitCode !== null) reject(new Error("aura exited: " + log.slice(-1200)));
      else if (Date.now() - t0 > 30000) reject(new Error("aura timeout: " + log.slice(-1200)));
      else setTimeout(tick, 40);
    };
    tick();
  });

  const sock = await new Promise((resolve, reject) => {
    const s = net.connect({ host: "127.0.0.1", port }, () => resolve(s));
    s.on("error", reject);
  });

  try {
    const io = session(sock);
    io.send({ op: "hello", seed: 42, evolver: 1 });
    io.send({ op: "motifs" });

    let m0 = null;
    let learned = null;
    let ticks = 0;
    for (let i = 0; i < 110; i++) {
      const m = await io.next(15000);
      if (m.op === "motifs" && m.lifecycle) m0 = m;
      if (m.op === "chunk" && m.origin === "learned") learned = m;
      if (m0 && learned) break;
      if (m.op === "state" && ticks < 70) {
        ticks += 1;
        io.send({ op: "tick", dt: 50, jump: 0, slide: 0, lane: 0 });
      }
    }
    assert(m0 && m0.lifecycle && m0.lifecycle.schema === 1, "initial motifs carries lifecycle schema v1");
    assert(Array.isArray(m0.items) && m0.items.some((r) => r.name === "m1" && typeof r.tier === "string"), "m1 enriched with tier");
    assert(learned && typeof learned["motif-tier"] === "string", "learned chunk carries motif-tier");

    const waitOp = async (pred, label) => {
      for (let i = 0; i < 40; i++) {
        const m = await io.next(10000);
        if (pred(m)) return m;
      }
      throw new Error("Never received " + label);
    };

    // Guard check 1: protected core rule refused via std/contract
    io.send({ op: "life-guard-check", target: "rule-gravity", body: "(lambda () 99)", surprise: 0.95 });
    const g1 = await waitOp((m) => m.op === "life-guard-result" && m.target === "rule-gravity", "core guard result");
    assert(g1.ok === false && g1.reason === "contract", "core rule refused: " + JSON.stringify(g1));

    // Guard check 2: cone budget exceeded refused
    io.send({ op: "life-guard-check", target: "motifs-form", body: "(lambda () 1)", surprise: 0.95, "cone-size": 9, budget: 4 });
    const g2 = await waitOp((m) => m.op === "life-guard-result" && m.reason === "rebind-budget-exceeded", "budget guard result");
    assert(g2.ok === false, "over-budget refused");

    // Guard check 3: low surprise refused
    io.send({ op: "life-guard-check", target: "motifs-form", body: "(lambda () 1)", surprise: 0.1 });
    const g3 = await waitOp((m) => m.op === "life-guard-result" && m.reason === "low-surprise", "low-surprise result");
    assert(g3.ok === false, "low surprise refused");

    // Pin consolidates m1 to stable & emits consolidate cue + updates world memory
    io.send({ op: "motif-pin", name: "m1" });
    let sawConsolidateCue = false;
    let m1 = null;
    for (let i = 0; i < 30; i++) {
      const m = await io.next(10000);
      if (m.op === "lifecycle-cue" && m.cue && m.cue.kind === "consolidate") sawConsolidateCue = true;
      if (m.op === "motifs" && m.lifecycle && m.lifecycle.counts && m.lifecycle.counts.stable >= 1) m1 = m;
      if (sawConsolidateCue && m1) break;
    }
    assert(sawConsolidateCue, "consolidate cue emitted on pin");
    assert(m1 && m1.items.some((x) => x.name === "m1" && x.tier === "stable"), "m1 promoted to stable");
    assert(m1.lifecycle["world-memories"] && m1.lifecycle["world-memories"].garden >= 1, "garden world memory recorded");

    console.log("Live TCP evo-lifecycle E2E: OK");
  } finally {
    try { sock.destroy(); } catch {}
  }
} finally {
  try { child.kill("SIGTERM"); } catch {}
  await new Promise((r) => {
    if (child.exitCode !== null) r();
    else child.once("exit", r);
    setTimeout(r, 4000);
  });
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
