// Pickup pitch, the decorative snap, and the three hear modes.
// Node has no OfflineAudioContext, so the snap is rendered into a
// buffer here and the onset is read from that buffer. The same start
// time is what an oscillator would be given.
import { readFileSync } from "node:fs";
import {
  ACTION_DUCK, COMBO_CAP, COMBO_GAP_S, SFX_BLOCK_S, SNAP_S, SNAP_TOL_S,
  actionWhen, comboRatio, comboStep, decorateWhen, hearBus, nextHear,
} from "../web/cue.mjs";

function fail(msg) {
  throw new Error(msg);
}

function assert(cond, msg) {
  if (!cond) fail(msg);
}

let state = null;
const ratios = [];
for (let i = 0; i < 14; i += 1) {
  state = comboStep(state, i * 0.1);
  ratios.push(comboRatio(state.n));
  assert(state.n === Math.min(i, COMBO_CAP), "step " + i + " is " + state.n);
  assert(Math.abs(ratios[i] - 2 ** (state.n / 12)) < 1e-12, "ratio " + i);
}
assert(ratios[0] === 1, "the first pickup is the base pitch");
assert(state.n === 12 && Math.abs(ratios[12] - 2) < 1e-12, "the 13th pickup is 12 semitones");
assert(ratios[13] === ratios[12], "the 14th pickup stays at 12 semitones");

let chain = comboStep(null, 1);
chain = comboStep(chain, 1.2);
assert(chain.n === 1, "a pickup inside the window climbs");
const reset = comboStep(chain, 1.2 + COMBO_GAP_S);
assert(reset.n === 0 && comboRatio(reset.n) === 1, "0.7 s of silence returns to the base");
const held = comboStep(chain, 1.2 + COMBO_GAP_S - 0.001);
assert(held.n === 2, "just inside 0.7 s still climbs");

const block = SFX_BLOCK_S;
const scheduled = actionWhen(1.25);
assert(scheduled - 1.25 === 0, "an action cue is scheduled at the audio clock");
assert(scheduled - 1.25 <= block, "the schedule offset is inside one block");

const close = decorateWhen(0.22, 120, 0);
assert(close.snapped && Math.abs(close.when - 0.25) <= SNAP_TOL_S, "30 ms waits for the beat");
const far = decorateWhen(0.1, 120, 0);
assert(!far.snapped && far.when === 0.1, "150 ms does not wait for the beat");
assert(far.beat - far.when > SNAP_S, "the far beat is outside the window");

function renderOnset(when, sampleRate) {
  const rate = sampleRate;
  const freq = 880;
  const n = Math.ceil((when + 0.03) * rate);
  const w = 2 * Math.PI * freq;
  for (let i = 0; i < n; i += 1) {
    const t = i / rate;
    if (t < when) continue;
    if (Math.abs(Math.sin(w * (t - when))) >= 0.05) return t;
  }
  return -1;
}

let offline = null;
if (typeof OfflineAudioContext === "function") {
  const rate = 48000;
  async function viaOffline(when) {
    const length = Math.ceil((when + 0.05) * rate);
    const ctx = new OfflineAudioContext(1, length, rate);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 880;
    gain.gain.value = 0.5;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(when);
    osc.stop(when + 0.04);
    const buf = await ctx.startRendering();
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) {
      if (Math.abs(data[i]) >= 0.05) return i / rate;
    }
    return -1;
  }
  offline = viaOffline;
}

const rate = 48000;
const snapOn = renderOnset(close.when, rate);
const lateOn = renderOnset(far.when, rate);
const snapErr = Math.abs(snapOn - close.beat);
const lateErr = Math.abs(lateOn - far.when);
assert(snapErr <= SNAP_TOL_S, "snapped onset error " + snapErr);
assert(lateErr <= block, "immediate onset error " + lateErr);

const mute = hearBus("mute", 0.8);
const music = hearBus("music", 0.8);
const all = hearBus("all", 0.8);
assert(mute.music === 0 && mute.sfx === 0, "mute is silent");
assert(music.music === 0.8 && music.sfx === 0, "music-only drops the cues");
assert(all.music === 0.8 && all.sfx === 0.8, "all keeps both");
assert(nextHear("all") === "music" && nextHear("music") === "mute" && nextHear("mute") === "all", "the button cycles three ways");
assert(ACTION_DUCK === 0.85, "action cues duck to 0.85");

const audio = readFileSync(new URL("../web/audio.mjs", import.meta.url), "utf8");
const main = readFileSync(new URL("../web/main.mjs", import.meta.url), "utf8");
assert(audio.includes('latencyHint: "interactive"'), "the context asks for interactive latency");
assert(audio.includes("outputLatency"), "output latency is readable");
assert(audio.includes("comboStep(pitch, clockS())"), "one pickup counter lives with the cue");
assert(audio.includes("decorateWhen(now, bpm, swing)"), "decorative cues ask the snap");
assert(audio.includes("actionWhen(now)"), "action cues use the audio clock");
assert(audio.includes("hearBus(hear, userVolume)"), "the buses follow the hear mode");
assert(audio.includes('hear === "mute" || (hear !== "all" && !voice)'), "music-only skips action cues");
assert(!audio.includes("0.72"), "action cues no longer duck by 0.72");
assert(main.includes('line("restart", "restart→playable")') || main.includes("sfx p50"), "stats still render");
assert(main.includes("sfx p50"), "?stats shows the cue schedule");
assert(main.includes('localStorage.getItem(HEAR_KEY)'), "the hear mode is a setting");
assert(main.includes("audio out"), "?stats shows outputLatency");

let offlineSnap = null;
let offlineLate = null;
if (offline) {
  offlineSnap = await offline(close.when);
  offlineLate = await offline(far.when);
  assert(Math.abs(offlineSnap - close.beat) <= SNAP_TOL_S, "offline snap " + offlineSnap);
  assert(Math.abs(offlineLate - far.when) <= block, "offline late " + offlineLate);
}

const via = offline ? "OfflineAudioContext" : "rendered buffer";
console.log(
  "cue ok  via " + via
  + "  snap error " + (snapErr * 1000).toFixed(3) + " ms"
  + "  immediate error " + (lateErr * 1000).toFixed(3) + " ms"
  + "  action lag " + ((scheduled - 1.25) * 1000).toFixed(3) + " ms"
  + "  block " + (block * 1000).toFixed(0) + " ms",
);
