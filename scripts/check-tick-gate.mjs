// Server-side tick gate (issues #145 and #158).
//
// Runs scripts/tick-load.mjs (no browser) at 20 Hz for 600 s and decides
// from the server's own numbers: state arrival interval, per-tick pump
// cost, the live physics step, core CPU, and whether the last third of
// the run is slower than the first. A run whose start or end load1 is
// above --max-load is INVALID (reported, not a failed conclusion), like
// the frame gate.
//
//   node scripts/check-tick-gate.mjs
//   node scripts/check-tick-gate.mjs --seconds 120 --max-load 2
//
// The thresholds live in baseline/tick-load.json. They were taken from
// the 4f66ec4 run and multiplied by 1.2 (issue #145); #158 tightens the
// long-run drift checks.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
function arg(name, fallback) {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback;
}
// 600 s is 12000 ticks, twice the run where #169 saw the pump grow. The
// first third (0-4000 ticks) is the window the old 300 s gate covered;
// the last third now decides a cost that only appears after it.
const seconds = Number(arg("seconds", 600));
const maxLoad = Number(arg("max-load", 2));
const outFile = path.resolve(root, arg("out", "out/tick-gate.json"));
const profile = path.join(root, "out", "tick-gate-profile.json");
fs.mkdirSync(path.dirname(outFile), { recursive: true });

const commit = (() => {
  try {
    const head = fs.readFileSync(path.join(root, ".git", "HEAD"), "utf8").trim();
    if (head.startsWith("ref: ")) {
      return fs.readFileSync(path.join(root, ".git", head.slice(5)), "utf8").trim();
    }
    return head;
  } catch {
    return null;
  }
})();
let pin = null;
try {
  const j = JSON.parse(fs.readFileSync(path.join(root, "baseline", "aura-baseline.json"), "utf8"));
  pin = { commit_sha: j.aura?.commit_sha || null };
} catch { /* report absence */ }
const cpu = (() => {
  try {
    const m = /model name\s*:\s*(.+)/i.exec(fs.readFileSync("/proc/cpuinfo", "utf8"));
    return m ? m[1].trim() : os.cpus()[0]?.model || "unknown";
  } catch {
    return os.cpus()[0]?.model || "unknown";
  }
})();

const run = spawnSync(process.execPath, [
  path.join(root, "scripts", "tick-load.mjs"),
  "--hz", "20",
  "--seconds", String(seconds),
  "--max-load", String(maxLoad),
  "--quiet",
  "--out", profile,
], { cwd: root, encoding: "utf8", timeout: (seconds + 180) * 1000 });

let report = null;
try {
  report = JSON.parse(fs.readFileSync(profile, "utf8"));
} catch { /* the report below records the missing run */ }
const one = report?.runs?.[0];
let baseline = null;
try {
  baseline = JSON.parse(fs.readFileSync(path.join(root, "baseline", "tick-load.json"), "utf8"));
} catch { /* checks below fail on absence */ }
const gaps = one?.stateGaps || {};
const pump = one?.pump || {};
const step = one?.pumpPerStep || {};
const segs = one?.segments || [];
const first = segs[0];
const last = segs[2];
const enough = !!(first && last && first.pumpSlices >= 10 && last.pumpSlices >= 10);
const stateRatio = one ? (one.ticks > 0 ? one.states / one.ticks : 0) : 0;
const checks = baseline ? {
  stateHz: one?.stateHz >= baseline.stateHzMin,
  gapP99: gaps.p99 <= baseline.gapP99Max,
  gapMax: gaps.max <= baseline.gapMaxMax,
  pumpP99: pump.p99 <= baseline.pumpP99Max,
  stepP95: step.p95 <= baseline.stepP95Max,
  coreCpu: one?.coreCpuPct <= baseline.coreCpuPctMax,
  stateRatio: stateRatio >= baseline.stateRatioMin,
  workerReady: one?.worker?.ready === true && (one?.worker?.exits || 0) === 0,
  // Drift is only decided when both thirds have enough slices.
  driftPump: !enough ? null
    : last.pump.p50 <= first.pump.p50 * baseline.driftPumpRatioMax + baseline.driftPumpSlackMs,
  driftStateHz: !enough ? null
    : last.stateHz >= first.stateHz * baseline.driftStateHzRatioMin,
  driftGapP99: !enough ? null
    : last.gaps.p99 <= first.gaps.p99 * baseline.driftGapP99RatioMax + baseline.driftGapSlackMs,
} : null;
const decided = checks ? Object.values(checks).filter((v) => v !== null) : [];
const contaminated = !!report?.contaminated;
const status = !one || !baseline ? "error"
  : contaminated ? "invalid"
  : decided.every(Boolean) ? "pass" : "fail";

const out = {
  schema: 1,
  status,
  commit,
  pin,
  machine: {
    cpu,
    cores: os.cpus().length,
    platform: os.platform(),
    release: os.release(),
    loadStart: report?.machine?.loadStart || null,
    loadEnd: report?.machine?.loadEnd || null,
    maxLoad,
  },
  seconds,
  hz: 20,
  kernel: one?.kernel || null,
  stateHz: one?.stateHz || 0,
  stateRatio,
  stateGaps: gaps,
  pump,
  pumpPerStep: step,
  coreCpuPct: one?.coreCpuPct || 0,
  bytesPerState: one?.bytesPerState || 0,
  worker: one?.worker || null,
  chunks: one?.chunks || null,
  segments: segs,
  drift: one?.drift || null,
  checks,
  baseline,
  contaminated,
  profile: path.relative(root, profile),
};
fs.writeFileSync(outFile, JSON.stringify(out, null, 2) + "\n");

const line = `tick-gate: ${status}  state ${out.stateHz.toFixed(2)} Hz (${(100 * stateRatio).toFixed(1)}% of ticks) ` +
  `gap p50 ${gaps.p50?.toFixed(1)} p95 ${gaps.p95?.toFixed(1)} p99 ${gaps.p99?.toFixed(1)} max ${gaps.max?.toFixed(1)} ms  ` +
  `pump p50 ${pump.p50?.toFixed(1)} p99 ${pump.p99?.toFixed(1)} ms (${step.p50?.toFixed(2)}/${step.p95?.toFixed(2)} ms/step p50/p95)  ` +
  `cpu ${out.coreCpuPct.toFixed(1)}%  ` +
  `thirds ${segs.map((s) => `${s.pump.p50.toFixed(0)}ms/${s.stateHz.toFixed(1)}Hz`).join(" ")}  ` +
  `load ${report?.machine?.loadStart?.[0]?.toFixed(2) ?? "?"}->${report?.machine?.loadEnd?.[0]?.toFixed(2) ?? "?"}` +
  `${contaminated ? "  CONTAMINATED" : ""}`;
console.log(line);
if (process.env.GITHUB_STEP_SUMMARY) {
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,
    `\n### Tick gate: ${status}\n\n${line}\n\n` +
    `- commit: \`${commit}\`\n- Aura pin: \`${pin?.commit_sha || "?"}\`\n- CPU: ${cpu} (${os.cpus().length} cores)\n` +
    `- report: \`${path.relative(root, outFile)}\`\n`);
}
if (status === "pass" || status === "invalid") process.exit(0);
process.exit(1);
