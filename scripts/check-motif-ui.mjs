// #207: learned chunk optional fields, runtime cue timing/cooldown, and the
// debug-drawer motif ledger (source, gain, reuse, provenance, pin/ban ops).
import { spawn } from "node:child_process";
import "./core-env.mjs";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  MOTIF_CUE_COOLDOWN_MS,
  MOTIF_CUE_HOLD_MS,
  installMotifHud,
  motifCueEnabled,
  motifCueText,
  motifStateLabel,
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
  click() { for (const fn of this.listeners.click || []) fn({ target: this }); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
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
  };
  els.evo.hidden = true;
  const listeners = [];
  const doc = {
    els,
    createElement: (tag) => new FakeEl(tag),
    getElementById: (id) => els[id] || null,
    addEventListener: (type, fn) => listeners.push([type, fn]),
  };
  return doc;
}

// ---- Pure HUD / ledger tests ----
assert(motifCueText("m1", 4, "zh") === "新句型 · m1 · 复用 4", "zh cue text");
assert(motifCueText("m1", 4, "en") === "New motif · m1 · reused 4", "en cue text");
assert(motifCueEnabled(new URLSearchParams("")) === true, "cue default on");
assert(motifCueEnabled(new URLSearchParams("motifhint=0")) === false, "motifhint=0 disables cue");
assert(motifStateLabel("pinned", "zh") === "已钉住", "state label zh");

const doc = fakeDoc();
let nowMs = 0;
let timers = [];
let nextTimer = 1;
const sent = [];
let shownHold = 0;
const hud = installMotifHud({
  doc,
  lang: "zh",
  params: new URLSearchParams(""),
  now: () => nowMs,
  setTimer: (fn, ms) => { const id = nextTimer++; timers.push({ id, fn, ms, live: true }); return id; },
  clearTimer: (id) => { for (const t of timers) if (t.id === id) t.live = false; },
  send: (obj) => sent.push(obj),
  reduced: () => false,
  onShow: (ms) => { shownHold = ms; },
});

// Chunk messages: learned carries motif; offline does not register.
assert(hud.noteChunk({ id: 1, origin: "learned", x0: 50, motif: "m1", "motif-reuse": 4 }) === true, "learned chunk noted");
assert(hud.noteChunk({ id: 2, origin: "offline", x0: 90 }) === false, "offline chunk ignored");
assert(hud.maybeCue(10) === null, "cue waits until x0");
const cue1 = hud.maybeCue(51);
assert(cue1 === "新句型 · m1 · 复用 4", "cue at learned chunk x0: " + cue1);
assert(doc.els.evo.hidden === false && doc.els.evo.textContent === cue1, "evo text shown");
assert(doc.els.evo.classList.contains("motif-cue"), "motif cue class");
assert(shownHold === MOTIF_CUE_HOLD_MS, "cue hold callback");
const cueTimer = timers.find((t) => t.live && t.ms === MOTIF_CUE_HOLD_MS);
assert(!!cueTimer, "cue timer scheduled");
cueTimer.fn();
assert(doc.els.evo.hidden === true, "cue hides after hold");

// Same motif inside cooldown does not repeat; a different motif does.
nowMs = 1000;
assert(hud.noteChunk({ id: 3, origin: "learned", x0: 100, motif: "m1", "motif-reuse": 4 }) === true, "second learned noted");
assert(hud.maybeCue(101) === null, "same motif cooldown");
assert(hud.noteChunk({ id: 4, origin: "learned", x0: 120, motif: "m2", "motif-reuse": 2 }) === true, "other motif noted");
const cue2 = hud.maybeCue(121);
assert(cue2 === "新句型 · m2 · 复用 2", "other motif cues: " + cue2);
nowMs = 1000 + MOTIF_CUE_COOLDOWN_MS + 1;
assert(hud.noteChunk({ id: 5, origin: "learned", x0: 200, motif: "m1", "motif-reuse": 5 }) === true, "third learned noted");
const cue3 = hud.maybeCue(201);
assert(cue3 === "新句型 · m1 · 复用 5", "cooldown expiry re-cues: " + cue3);

// Disabled cue query still records active motif but never shows #evo.
const docOff = fakeDoc();
const hudOff = installMotifHud({
  doc: docOff, lang: "en", params: new URLSearchParams("motifhint=0"),
  now: () => 0, setTimer: () => 0, clearTimer: () => {}, send: () => {},
});
hudOff.noteChunk({ id: 9, origin: "learned", x0: 0, motif: "m9", "motif-reuse": 1 });
assert(hudOff.maybeCue(1) === null && docOff.els.evo.hidden, "motifhint=0 suppresses cue");

// Ledger renders source, gain, reuse and provenance; buttons send pin/ban.
hud.setItems([
  { name: "m1", state: "kept", gain: 3.5, reuse: 4, pains: ["p1"], sources: ["s1", "s2"],
    source: "(motif m1 (params (p1 9.0 8.0 10.0)) (body (seq (ground p1))) (meta (state kept)))" },
  { name: "m2", state: "banned", gain: -1, reuse: 0, pains: [], sources: ["s0"],
    source: "(motif m2 ...)" },
]);
hud.setActive("m2");
const ledger = doc.els["motif-ledger"];
const rows = ledger.children.filter((el) => el.className.includes("motif-row"));
assert(rows.length === 2, "ledger rows");
const rowM1 = rows.find((r) => r.dataset.name === "m1");
const rowM2 = rows.find((r) => r.dataset.name === "m2");
assert(rowM1 && rowM2, "ledger names");
assert(rowM1.querySelectorAll(".motif-src")[0].textContent.includes("(motif m1"), "source rendered");
assert(rowM1.querySelectorAll(".motif-meta")[0].textContent.includes("gain 3.50"), "gain rendered");
assert(rowM1.querySelectorAll(".motif-meta")[0].textContent.includes("reuse 4"), "reuse rendered");
assert(rowM1.querySelectorAll(".motif-prov")[0].textContent.includes("p1"), "pains rendered");
assert(rowM1.querySelectorAll(".motif-prov")[0].textContent.includes("s1, s2"), "sources rendered");
assert(rowM2.className.includes("active") && rowM2.dataset.active === "1", "active motif highlighted");
assert(!rowM1.className.includes("active"), "other row not highlighted");
rowM1.querySelectorAll(".motif-pin")[0].click();
rowM1.querySelectorAll(".motif-ban")[0].click();
assert(sent.some((o) => o.op === "motif-pin" && o.name === "m1"), "pin op sent");
assert(sent.some((o) => o.op === "motif-ban" && o.name === "m1"), "ban op sent");

// State update arrives via motifs message -> ledger updates label.
hud.setItems([{ name: "m1", state: "banned", gain: 3.5, reuse: 4, pains: [], sources: [], source: "(motif m1)" }]);
const rowAfter = doc.els["motif-ledger"].children.find((r) => r.dataset && r.dataset.name === "m1");
assert(rowAfter.dataset.state === "banned", "ledger state updated");

// ---- Core chunk-msg e2e: learned has motif/motif-reuse, offline does not ----
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const aura = process.env.AURA_BIN || "aura";
const port = 18790;
const tmpDir = fs.mkdtempSync(path.join(root, "lib", "motif-ui-"));
const outFile = path.join(tmpDir, "motifs-learned.aura");
const motif = "(motif m1 (params (p1 10.4 9.6 11.2)) (body (seq (ground p1) (gate 0.84 0.85 ribbon) (ground p1) (hurdle 0.4 0.6 log) (ground 10.4))) (meta (born 0) (pain) (sources s1 s2) (gain 2.0) (reuse 0) (state candidate) (contexts)))";
fs.writeFileSync(outFile, `; Auto-generated learned motifs persisted via to-source.\n(define motifs-learned-forms\n  (list\n    "${motif.replace(/\\/g, "\\\\").replace(/"/g, "\\\"")}"))\n`, "utf8");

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

async function coreChunkCheck() {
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
    let learned = null;
    let offline = null;
    let items = null;
    let ticks = 0;
    for (let i = 0; i < 90; i++) {
      const m = await io.next(20000);
      if (m.op === "chunk" && m.origin === "learned") learned = m;
      if (m.op === "chunk" && m.origin === "offline") offline = m;
      if (m.op === "motifs") items = m.items || [];
      if (learned && offline && items) break;
      if (m.op === "state" && ticks < 60) {
        ticks += 1;
        io.send({ op: "tick", dt: 50, jump: 0, slide: 0, lane: 0 });
      }
    }
    assert(learned, "no learned chunk");
    assert(typeof learned.motif === "string" && learned.motif.length > 0, "learned chunk missing motif: " + JSON.stringify(learned && Object.keys(learned)));
    assert(Number.isFinite(Number(learned["motif-reuse"])), "learned chunk missing motif-reuse");
    assert(offline, "no offline chunk");
    assert(!("motif" in offline) && !("motif-reuse" in offline), "offline chunk carried motif fields");
    assert(Array.isArray(items) && items.some((r) => r.name === "m1"), "motifs op missing m1");
  } finally {
    try { sock.destroy(); } catch {}
    try { child.kill("SIGTERM"); } catch {}
    await new Promise((r) => {
      if (child.exitCode !== null) r();
      else child.once("exit", r);
      setTimeout(r, 4000);
    });
  }
}

try {
  await coreChunkCheck();
  console.log("motif ui ok cueHold=" + MOTIF_CUE_HOLD_MS + " cooldown=" + MOTIF_CUE_COOLDOWN_MS);
} finally {
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
}
