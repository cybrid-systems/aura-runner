// Frame-time regression gate (issue #122).
//
// Runs the reproducible 90 s profile (scripts/perf-baseline.mjs) and
// checks the frame distribution and state gaps. A run whose start or end
// load1 is above --max-load is INVALID, not a failure: the machine was
// busy, so the numbers cannot decide anything. The report always carries
// the CPU model, load, the Aura pin, and the commit.
//
//   node scripts/check-frame-gate.mjs
//   node scripts/check-frame-gate.mjs --seconds 90 --max-load 2 --out out/frame-gate.json
//
// Targets (quiet machine, 60 Hz): frame work p95 <= 18 ms, p99 <= 25 ms,
// >33 ms <= 1%; state gap p99 <= 75 ms and no gap > 150 ms. The 120 Hz
// p95 <= 10 ms target is printed as a reference; headless Chrome reports
// work, not a display interval, so it is not gated here.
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
const seconds = Number(arg("seconds", 90));
const maxLoad = Number(arg("max-load", 2));
const outFile = path.resolve(root, arg("out", "out/frame-gate.json"));
const profile = path.join(root, "out", "frame-gate-profile.json");
fs.mkdirSync(path.dirname(outFile), { recursive: true });

const common = spawnSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" });
const commit = (common.stdout || "").trim();
let pin = null;
try {
  pin = JSON.parse(fs.readFileSync(path.join(root, "baseline", "aura-baseline.json"), "utf8")).aura;
} catch { /* report absence */ }
const cpu = (() => {
  try {
    const text = fs.readFileSync("/proc/cpuinfo", "utf8");
    const m = /model name\s*:\s*(.+)/.exec(text);
    return m ? m[1].trim() : os.cpus()[0]?.model || "unknown";
  } catch { return os.cpus()[0]?.model || "unknown"; }
})();

const run = spawnSync(process.execPath, [
  path.join(root, "scripts", "perf-baseline.mjs"),
  "--seconds", String(seconds),
  "--max-load", String(maxLoad),
  "--out", profile,
], { cwd: root, encoding: "utf8", timeout: (seconds + 120) * 1000 });

let report = null;
try {
  report = JSON.parse(fs.readFileSync(profile, "utf8"));
} catch { /* the report below records the missing run */ }
const one = report && report.runs && report.runs[0];
const loadStart = report?.runs?.[0]?.loadStart || null;
const loadEnd = report?.runs?.[0]?.loadEnd || null;
const contaminated = !!(one && one.contaminated);

const frame = one?.frameWork || one?.frame || {};
const gaps = one?.states?.gaps || {};
const stateHz = one?.states?.hz ?? 0;
const physics = report?.physics || one?.physics || null;
let baseline = null;
try {
  baseline = JSON.parse(fs.readFileSync(path.join(root, "baseline", "perf-baseline.json"), "utf8"));
} catch { /* the checks below record its absence */ }
const target = {
  frameP95: 18,
  frameP99: 25,
  over33: 0.01,
  gapP99: 75,
  gapMax: 150,
  frameP95_120: 10,
};
const physicsOn = !!(physics && !physics.error && physics.kernel);
const checks = {
  frameP95: frame.p95 <= target.frameP95,
  frameP99: frame.p99 <= target.frameP99,
  over33: frame.over33 <= target.over33,
  gapP99: gaps.p99 <= target.gapP99,
  gapMax: gaps.max <= target.gapMax,
  frameP95_120_reference: frame.p95 <= target.frameP95_120,
  // The real ./run.sh default: state rate, gap tail and the live physics
  // step may not regress against the committed baseline. A missing kernel
  // makes the step check not applicable, not a pass.
  stateHz: baseline ? stateHz >= baseline.stateHzMin : false,
  gapP99Baseline: baseline ? gaps.p99 <= baseline.gapP99Max : false,
  physicsStep: !baseline ? false : physicsOn ? physics.msPerStep <= baseline.physicsStepMsMax : null,
};
const decided = Object.values(checks).filter((v) => v !== null);
const status = !one || !baseline ? "error" : contaminated ? "invalid" : decided.every(Boolean) ? "pass" : "fail";
const out = {
  schema: 1,
  status,
  commit,
  pin: pin ? { name: pin.assets ? Object.values(pin.assets)[0]?.name : null, commit_sha: pin.commit_sha } : null,
  machine: {
    cpu,
    cores: os.cpus().length,
    platform: os.platform(),
    release: os.release(),
    loadStart,
    loadEnd,
    maxLoad,
  },
  seconds,
  frame,
  stateGaps: gaps,
  stateHz,
  physics,
  checks,
  target,
  baseline,
  contaminated,
  profile: path.relative(root, profile),
};
fs.writeFileSync(outFile, JSON.stringify(out, null, 2) + "\n");

const physicsText = physicsOn
  ? `${physics.msPerStep.toFixed(2)} ms/step`
  : physics && physics.error ? `error (${physics.error})` : "kernel off";
const line = `frame-gate: ${status}  frame p95 ${frame.p95?.toFixed(1)} p99 ${frame.p99?.toFixed(1)} ms, >33 ms ${(100 * (frame.over33 || 0)).toFixed(1)}%, state ${stateHz.toFixed(1)} Hz gap p99 ${gaps.p99?.toFixed(1)} max ${gaps.max?.toFixed(1)} ms, physics ${physicsText}, load ${loadStart ? loadStart[0].toFixed(2) : "?"}->${loadEnd ? loadEnd[0].toFixed(2) : "?"}`;
console.log(line);
if (process.env.GITHUB_STEP_SUMMARY) {
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,
    `\n### Frame gate: ${status}\n\n${line}\n\n` +
    `- commit: \`${commit}\`\n- Aura pin: \`${out.pin?.commit_sha || "?"}\`\n- CPU: ${cpu} (${os.cpus().length} cores)\n` +
    `- load1: ${loadStart?.[0]?.toFixed(2) ?? "?"} -> ${loadEnd?.[0]?.toFixed(2) ?? "?"} (max ${maxLoad})\n` +
    `- report: \`${path.relative(root, outFile)}\`\n`);
}
if (status === "pass" || status === "invalid") process.exit(0);
process.exit(1);
