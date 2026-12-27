import { DT, bodyLane, clearVarJump, makePlayer, praiseClear, pressJump, pressLane, pressSlide, rulesOf, step, useKernel } from "./sim.mjs";
import { loadKernel } from "./kernel.mjs";
import { gradeForPace, invalidateRoadIndex, paceOnGrade, roadGrade, roadHeight } from "./road.mjs";
import { cancelPortal, createOtherworldRun, createPortalState, createReturnBuff, noteOtherworldCollect, otherworldObjectiveBanner, otherworldPhysicsAt, portalBanner, portalMessage, portalVisual, returnBuffLabel, startPortal, stepPortal, tickReturnBuff } from "./portal.mjs";
import { DEFAULT_HERO_FORM, acceptHeroSpec, formatHeroEdsl, heroStyleLabel, isHeroStyle, parseHeroEdsl, readHeroStyle, resolveHeroLook, writeHeroStyle } from "./hero.mjs";
import { applyParamTable } from "./paramtable.mjs";
import { applyPrototypes } from "./prototypes.mjs";
import { shaderStats } from "./post.mjs";
import { awardPickup, challengeFor, challengeMet, daring, dropGrade, feverMagnet, feverPickupMult, flowBlank, flowFill, flowHit, flowTick, gradeLabel, lineCleared, lootWorth, nearMiss, overtake, praise, skimmed, stampCoinLines, trackOvertake } from "./score.mjs";
import { clampMult } from "./runstate.mjs";
import { COMBO_HEART, HEART_IFRAME, HEARTS_MAX, heartsBlank, heartsHit, heartsRecover, heartsTick } from "./hearts.mjs";
import { raceGate, raceRead } from "./race.mjs";
import { GRADE_CITY, activeGrade, forceGrade, setActiveGrade } from "./grade.mjs";
import { activeDress, setActiveDress } from "./dress.mjs";
import { acceptSpec, createRenderer, setPaintBg, setPaintEvolution, setPaintMix, takeVenue } from "./render.mjs";
import { createFallback } from "./fallback.mjs";
import { readQualityMode, writeQualityMode } from "./quality.mjs";
import { createInput } from "./input.mjs";
import { createLatency, LATENCY_BUDGET_MS } from "./latency.mjs";
import { clampAlpha, createPresent, poseFrom, presentStats } from "./present.mjs";
import { createSupply } from "./supply.mjs";
import { CATCH_CAP, JUICE_ON, armFreeze, dangerVignette, noteFlash, planCatchup, takeDue, tickFreeze } from "./feel.mjs";
import { createAudio } from "./audio.mjs";
import { volumeFromStore } from "./music.mjs";
import { installWish, mentionsSong, nextCityWish } from "./wish.mjs";
import { validThing } from "./thing.mjs";
import { installThingHud } from "./thinghud.mjs";
import { adoptDecision, loadWorld, paintWorld, saveWorld } from "./world.mjs";
import { gapLine, overKeyAction, overKeyKind, overReady, overShows, restartPlan } from "./over.mjs";
import { classifyLanding, downhillSlideBonus, lanePan, NEAR_SLOW_S, NEAR_SLOW_SCALE, nextHear } from "./cue.mjs";
import { pickLang, readyNeeded, readyStep, readyText } from "./ready.mjs";
import { bannerLine, challengeText, cueText, feverLabel, gradeName, saidLine, worldDisplayName, zh } from "./i18n.mjs";
import { mountTune } from "./tune.mjs";
import { MOTION_KEYS, feelDefaults, feelNum, feelValues, gradeEvent } from "./feel-table.mjs";
import { dailyFlag, evolverFlag } from "./evolver.mjs";
import { activeChips, lanePick, offerCards, trailRows } from "./lawsui.mjs";
import { lawFace, lawIds } from "./law.mjs";
import { betterDaily, noteStreak, pageSeed, readDaily, readStreak, shareDaily, utcDay, writeDaily, writeStreak } from "./daily.mjs";
import { jobLabel, jobProgress, missionsFor, tierWord } from "./missions.mjs";
import { addDust, buyTrail, grantDust, readMeta, saveMeta, trailLook, TRAILS } from "./meta.mjs";
import { formatPerf, heapNow, summarize, watchLongTasks } from "./perf.mjs";
import { installMotifHud } from "./motifhud.mjs";

// The shared kernel is optional. Until it loads, and whenever it
// refuses a step, web/sim.mjs runs its JavaScript twin.
loadKernel().then((k) => {
  if (k) {
    useKernel(k);
    window.__lumenKernelActive = true;
  }
}).catch(() => { window.__lumenKernelActive = false; });

const canvas = document.getElementById("view");
const scoreEl = document.getElementById("score");
const gradeEl = document.getElementById("grade");
const paceEl = document.getElementById("pace");
const speedEl = document.getElementById("speed");
const goalEl = document.getElementById("goal");
const goalFill = document.getElementById("goal-fill");
const replayEl = document.getElementById("replay");
const statsEl = document.getElementById("stats");
const motionBtn = document.getElementById("motion");
const muteBtn = document.getElementById("mute");
const benchEl = document.getElementById("bench");
const saidEl = document.getElementById("said");
const toastEl = document.getElementById("toast");
const flashEl = document.getElementById("flash");
const dangerEl = document.getElementById("danger");
const portalEl = document.getElementById("portal");
const portal = createPortalState();
let owRun = null;
let returnBuff = null;
window.__lumenPortal = portal;
function paintPortal(vis) {
  if (!portalEl) return;
  if (!vis || !vis.active) {
    portalEl.hidden = true;
    portalEl.style.setProperty("--portal-veil", "0");
    portalEl.style.setProperty("--portal-iris", "1");
    return;
  }
  const c = vis.accent || [0.48, 0.86, 1];
  portalEl.hidden = false;
  portalEl.style.setProperty("--portal-iris", String(vis.iris.toFixed(4)));
  portalEl.style.setProperty("--portal-veil", String(vis.veil.toFixed(4)));
  portalEl.style.setProperty("--portal-r", String(Math.round(c[0] * 255)));
  portalEl.style.setProperty("--portal-g", String(Math.round(c[1] * 255)));
  portalEl.style.setProperty("--portal-b", String(Math.round(c[2] * 255)));
}
function sendPortal(target) {
  if (!ws || ws.readyState !== 1) return;
  const msg = portalMessage(target, LANG);
  if (msg) ws.send(JSON.stringify(msg));
}
const comboEl = document.getElementById("combo");
const multEl = document.getElementById("mult");
const evoEl = document.getElementById("evo");
const lawsTrailEl = document.getElementById("laws-trail");
const lawsFoundEl = document.getElementById("laws-found");
const lawsEl = document.getElementById("laws");
const gainEl = document.getElementById("gain");
const meterEl = document.getElementById("meter");
const meterFill = document.getElementById("meter-fill");
const badgeEl = document.getElementById("badge");
const notesEl = document.getElementById("notes");
const noteList = document.getElementById("note-list");
const modelBtn = document.getElementById("model");
const markEl = document.getElementById("mark");
const wardEl = document.getElementById("ward");
const recordEl = document.getElementById("record");
const challengeEl = document.getElementById("challenge");
const againBtn = document.getElementById("again");
const heartsEl = document.getElementById("hearts");
const raceEl = document.getElementById("race");
const overEl = document.getElementById("over");
const overScoreEl = document.getElementById("over-score");
const overLevelEl = document.getElementById("over-level");
const overMultEl = document.getElementById("over-mult");
const overRaceEl = document.getElementById("over-race");
const overBestEl = document.getElementById("over-best");
const overGapEl = document.getElementById("over-gap");
const playAgainBtn = document.getElementById("play-again");
const restartHereBtn = document.getElementById("restart-here");
const overDailyEl = document.getElementById("over-daily");
const overJobsEl = document.getElementById("over-jobs");
const overDustEl = document.getElementById("over-dust");
const trailPickEl = document.getElementById("trail-pick");

const params = new URLSearchParams(location.search);
// Client tick cadence. The send clock is independent of rAF (#150);
// 20 Hz is the authority default, 30/60 are the opt-in steps.
const TICK_HZ = (() => {
  const n = Number(params.get("hz"));
  return n === 30 || n === 60 ? n : 20;
})();
const lawsParam = params.get("laws") || "";
document.documentElement.dataset.kids = params.get("kids") === "1" ? "1" : "0";

function waveFlag() {
  return params.get("pace") === "0" ? 0 : 1;
}
// On for a child. ?fever=0 leaves the score, the magnet, and the grade
// bar as they are, so a sim that never asks still matches its golden.
// ?mercy=0 spends the heart and keeps the burst.
const feverEnabled = params.get("fever") !== "0";
const mercyOn = params.get("mercy") !== "0";
// On unless the address is ?risk=0. The core lays today's chunks when
// the hello omits it. ?kids=1 halves how often the side line shows up.
function riskFlag() {
  return params.get("risk") === "0" ? 0 : 1;
}
function kidsFlag() {
  return params.get("kids") === "1" ? 1 : 0;
}
// zh or en for the words a child reads. See i18n.mjs.
const LANG = pickLang(params, navigator.language);
if (LANG === "zh") document.documentElement.lang = "zh-CN";
// The card's fixed words, for a Chinese page. English stays in index.html.
if (LANG === "zh") {
  const put = (sel, key) => {
    const el = document.querySelector(sel);
    if (el) el.textContent = zh(LANG, key, el.textContent);
  };
  put("#over .over-kicker", "overKicker");
  put("#over-title", "overTitle");
  put("#over-soft", "overSoft");
  put("#over-best", "overBest");
  put("#restart-here", "fromLevel");
  put("#kicker", "points");
  put(".badge-kicker", "world");
  put("#again", "restart");
}
if (speedEl) speedEl.textContent = speedText(8);
const dayKey = utcDay(new Date());
const todayJobs = missionsFor(dayKey);
const dailyOn = params.get("daily") === "1";
let meta = readMeta(localStorage);
let dailyShown = null;
function gradeParts(g) {
  const en = gradeLabel(g);
  const sp = en.indexOf(" ");
  const name = gradeName(LANG, sp < 0 ? en : en.slice(0, sp), g);
  const stars = sp < 0 ? en : en.slice(sp + 1);
  return { name, stars };
}
function gradeShown(g) {
  return gradeParts(g).stars;
}
function paceLevel(n) {
  return zh(LANG, "overLevel", "Level " + n, n);
}
function paceText(n) {
  return zh(LANG, "pace", "Level " + n, n);
}
function speedText(n) {
  const mps = Math.max(0, Math.round(Number(n) || 0));
  return zh(LANG, "speed", mps + " m/s", mps);
}
function liveMps() {
  const base = Number(rules.speed) || 0;
  const dragged = player[12] > 0 ? base * feelNum("drag-scale") : base;
  return paceOnGrade(dragged, gradeForPace(player[0], pieces));
}
function askNextCity() {
  if (!ws || ws.readyState !== 1) return;
  ws.send(JSON.stringify(nextCityWish(LANG)));
}
const reducedPref = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let reduced = localStorage.getItem("lumen-motion") === "reduce" || (localStorage.getItem("lumen-motion") !== "full" && reducedPref);
document.documentElement.dataset.motion = reduced ? "reduce" : "full";
let showStats = params.has("stats");
const benchMode = params.has("bench");
const perfMode = params.has("perf");
const perfEl = perfMode ? document.createElement("pre") : null;
if (perfEl) {
  perfEl.id = "perf";
  document.body.appendChild(perfEl);
}

const gpuNote = document.getElementById("nogpu");
const bootEl = document.getElementById("boot");
const bootStep = document.getElementById("boot-step");
const bootBar = document.getElementById("boot-bar");
function makeRenderer() {
  try {
    return createRenderer(canvas, {
      onStatus(ev) {
        if (!gpuNote) return;
        if (ev.type === "restored") {
          gpuNote.hidden = true;
          return;
        }
        if (ev.type === "lost" || ev.type === "failed" || ev.type === "fallback") {
          gpuNote.hidden = false;
          gpuNote.textContent = ev.message || "The picture was interrupted. Bringing it back…";
        }
      },
    }) || createFallback(canvas);
  } catch (err) {
    // A shader failure used to abort the module before connect(), so the
    // opening card stayed on its first line forever.
    console.error(err);
    try { return createFallback(canvas); } catch { return null; }
  }
}
const renderer = makeRenderer();
// One frame argument object. The renderer reads it synchronously and
// does not keep a reference, so the hot path does not allocate it again.
const frameArgs = {};
const input = createInput(canvas, {
  profile: params.get("kids") === "1" ? "kid" : "",
});
const audio = createAudio();
if (!renderer || renderer.kind === "canvas2d") {
  if (gpuNote) {
    gpuNote.hidden = false;
    gpuNote.textContent = "This browser has no WebGL2. The garden is drawn flat so the run can continue.";
  }
}

const player = makePlayer(1.2);
let rules = rulesOf(32, 11.2, 8, 0.48, 0.12, 0.12);
const paceParam = Number(params.get("pace"));
if (paceParam >= 6 && paceParam <= 16) {
  rules = rulesOf(rules.g, rules.jump, paceParam, rules.slide, rules.coyote, rules.forgive, rules["pickup-pad"], rules["jump-buffer"], rules["slide-buffer"]);
}
let pieces = [];
const present = createPresent();
present.seed(poseFrom(player));
// When the server is late with a chunk, the picture eases to a crawl
// instead of hitting the end of the sent road. Set window.__lumenRoad
// for ?perf=1 / the baseline script.
const supply = createSupply();
window.__lumenRoad = supply.stats;
let hue = 0;
const sceneTarget = {
  sky: [0.55, 0.72, 0.95],
  ground: [0.42, 0.68, 0.38],
  flower: "daisy",
  density: 0.45,
  light: 0.82,
  fog: 0.22,
};
const sceneView = {
  sky: sceneTarget.sky.slice(),
  ground: sceneTarget.ground.slice(),
  flower: "daisy",
  density: 0.45,
  light: 0.82,
  fog: 0.22,
};
// A scene change is a timed uniform tween, not an exponential chase.
// 1.6 s by default, clamped to the issue's 1.0-2.0 s band. From-values
// are reused arrays, so a transition allocates nothing per frame.
const sceneFrom = {
  sky: sceneView.sky.slice(),
  ground: sceneView.ground.slice(),
  density: sceneView.density,
  light: sceneView.light,
  fog: sceneView.fog,
};
let sceneT = 1;
let sceneDur = 1.6;
let sceneCurve = 0;
const SCENE_MS_MIN = 1000;
const SCENE_MS_MAX = 2000;

function sceneEase(u) {
  const x = u < 0 ? 0 : u > 1 ? 1 : u;
  if (sceneCurve === 1) return x;
  if (sceneCurve === 2) return 1 - (1 - x) * (1 - x);
  return x * x * (3 - 2 * x);
}

function startSceneTween(msg) {
  for (let i = 0; i < 3; i++) {
    sceneFrom.sky[i] = sceneView.sky[i];
    sceneFrom.ground[i] = sceneView.ground[i];
  }
  sceneFrom.density = sceneView.density;
  sceneFrom.light = sceneView.light;
  sceneFrom.fog = sceneView.fog;
  const raw = msg && Number.isFinite(msg["scene-ms"]) ? msg["scene-ms"] : 1600;
  sceneDur = Math.min(SCENE_MS_MAX, Math.max(SCENE_MS_MIN, raw)) / 1000;
  sceneCurve = msg && Number.isFinite(msg["scene-curve"]) ? msg["scene-curve"] : 0;
  sceneT = 0;
}
let pals = [
  { kind: "kitten", name: "mochi", r: 0.95, g: 0.62, b: 0.35, motion: "hop", plan: "kitten" },
  { kind: "car", name: "beep", r: 0.3, g: 0.55, b: 0.95, motion: "pace", plan: "car" },
  { kind: "van", name: "nori", r: 0.98, g: 0.78, b: 0.32, motion: "pace", plan: "van" },
  { kind: "racer", name: "vroom", r: 0.96, g: 0.45, b: 0.32, motion: "follow", plan: "racer" },
];
let hero = { kind: "keeper", plan: "keeper", r: 0.95, g: 0.72, b: 0.45 };
let bend = 0.38;
let loot = "coin";
let levelN = 1;
let wavePhase = "";
let runMult = 1;
let biomeName = "garden";
let biomeSpec = null;
let moodName = "day";
// The level step: the sky body, where its disc sits, and how far a
// venue's props rotate. Absent keys keep the last look.
let skyBody = "";
let sunUv = null;
let propShift = 0;
let bannerId = 0;
let bannerUntil = 0;
let levelGoal = 0;
let props = [];
let sunHide = false;
let shownToys = [];
let levelStart = 0;
let formN = 0;
const WARD_WAIT = 9;
let wardReady = true;
let wardLeft = 0;
const RECORD_KEY = "lumen-record";
const RESTART_HERE_KEY = "lumen-restart-here";
const LOOTS = new Set(["coin", "star", "gem", "blossom", "apple"]);
let provider = "";
let modelName = "";
let providers = [];
let stumble = 0;
let lastCue = "";
let lastCueAt = 0;
let alive = true;
let seed = 1;
let seenChunks = new Set();
const frames = new Float32Array(240);
// ?perf=1 keeps every frame of the session, not the 240-frame stats
// ring, so a 90 s baseline can report p99 and max over the whole run.
const PERF_CAP = 30000;
const perfSamples = new Float32Array(PERF_CAP);
let perfSampleN = 0;
const perfSim = new Float32Array(1200);
const perfRender = new Float32Array(1200);
const perfMsg = new Float32Array(1200);
const perfWork = new Float32Array(1200);
let perfSimN = 0;
let perfRenderN = 0;
let perfMsgN = 0;
let perfWorkN = 0;
let perfStates = 0;
const perfStateTimes = new Float32Array(4096);
let perfStateN = 0;
let perfStateBytes = 0;
let perfChunkBytes = 0;
let perfOtherBytes = 0;
let perfDownBytes = 0;
let perfUpBytes = 0;
const perfEncoder = typeof TextEncoder === "function" ? new TextEncoder() : null;
function perfBytes(text) {
  if (!perfEncoder || typeof text !== "string") return 0;
  return perfEncoder.encode(text).length;
}
let perfStartedAt = performance.now();
let perfHeapStart = perfMode ? heapNow(window) : null;
const perfLate = { supported: false, kind: "", count: 0, total: 0, max: 0 };
function perfPush(buf, n, v) {
  buf[n % buf.length] = v;
  return n + 1;
}
function perfNote(kind, ms) {
  if (!perfMode) return;
  const v = Number.isFinite(ms) ? ms : 0;
  if (kind === "sim") perfSimN = perfPush(perfSim, perfSimN, v);
  else if (kind === "render") perfRenderN = perfPush(perfRender, perfRenderN, v);
  else if (kind === "msg") perfMsgN = perfPush(perfMsg, perfMsgN, v);
  else if (kind === "work") perfWorkN = perfPush(perfWork, perfWorkN, v);
}
function perfReset() {
  perfSampleN = 0;
  perfSimN = 0;
  perfRenderN = 0;
  perfMsgN = 0;
  perfWorkN = 0;
  perfStates = 0;
  perfStateN = 0;
  perfStateBytes = 0;
  perfChunkBytes = 0;
  perfOtherBytes = 0;
  perfDownBytes = 0;
  perfUpBytes = 0;
  perfStartedAt = performance.now();
  perfHeapStart = perfMode ? heapNow(window) : null;
  perfLate.count = 0;
  perfLate.total = 0;
  perfLate.max = 0;
}
const perfLateWatch = perfMode ? watchLongTasks(window, (entry) => {
  const d = Number(entry && entry.duration) || 0;
  perfLate.count += 1;
  perfLate.total += d;
  if (d > perfLate.max) perfLate.max = d;
}) : null;
if (perfLateWatch) {
  perfLate.supported = perfLateWatch.supported;
  perfLate.kind = perfLateWatch.kind;
}
let frameN = 0;
let lastNow = performance.now();
let lastPump = performance.now();
const followSnap = { speed: 0, level: 1, reduced: false, combo: 0, near: false, hit: false, shield: false, phase: "", fever: false };
let acc = 0;
let freezeLeft = 0;
let freezeOwed = 0;
let freezeMark = 0;
let heldInput = [];
let catching = false;
let replayCursor = 0;
let gradeTraumaAmt = 0;
let gradeZoom = null;
let gradeFlash = 0;
let takeoffFrame = false;
let landImpactFrame = 0;
let landTierFrame = "";
let slideEndFrame = false;
let nearSideFrame = 0;
let nearSlowLeft = 0;
let flashAmt = 0;
let flashStamps = [];
let sendAcc = 0;
// 16384 slots hold 819 s of states/ticks at 20 Hz and 273 s of frames at
// 60 fps, so one 300 s live run still has its whole first third (#169).
const liveStateAt = new Float64Array(16384);
let liveStateN = 0;
const liveTickAt = new Float64Array(16384);
let liveTickN = 0;
const liveFrameAt = new Float64Array(4096);
let liveFrameN = 0;
let tickTimer = 0;
let lastTickAt = 0;
let jumpQ = 0;
let slideQ = 0;
let laneQ = 0;
let jumpHeld = 0;
const latency = createLatency();
let lastShown = "0";
let spark = "";
let nearSpark = false;
let musicHit = false;
let musicShield = false;
let evoCue = "";
let rejectSpark = false;
let forkUntil = 0;
let combo = 0;
let comboUntil = 0;
let grade = 1;
let gradeBank = 0;
let gainText = "";
let gainUntil = 0;
let comboText = "";
let feltSpeed = 8;
let skillBank = 0;
let levelMaxCombo = 0;
let levelNear = 0;
let levelOvertakes = 0;
let levelBumps = 0;
let runCoins = 0;
let runNear = 0;
let runOvertakes = 0;
let runLevels = 0;
let runHeartsLost = 0;
const jobToasted = new Set();
let challengeDone = false;
let rewardUntil = 0;
let hearts = heartsBlank();
let heartsShown = -1;
let flow = flowBlank();
let hurtUntil = 0;
let runOver = false;
let overAt = 0;
let restartAt = 0;
let runBestCombo = 1;
let levelComboHeart = false;
let playerWins = 0;
let rivalWins = 0;
let winStreak = 0;
let lastPlace = 0;
let duel = "";
let poseHold = false;
let paused = false;
// A normal load starts at once. `?ready=1` waits for the first move (web/ready.mjs).
let waitStart = readyNeeded(params);
let readyClicked = false;
const readyEl = document.getElementById("ready");
function paintReady() {
  if (!readyEl) return;
  const touch = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  const lang = LANG;
  const t = readyText(lang, touch);
  readyEl.lang = lang === "zh" ? "zh-CN" : "en";
  document.getElementById("ready-title").textContent = t.title;
  const list = document.getElementById("ready-rows");
  list.textContent = "";
  for (const [k, v] of t.rows) {
    const li = document.createElement("li");
    const kb = document.createElement("kbd");
    kb.textContent = k;
    const sp = document.createElement("span");
    sp.textContent = v;
    li.append(kb, sp);
    list.append(li);
  }
  const go = document.getElementById("ready-go");
  go.textContent = t.go;
  go.onclick = () => { readyClicked = true; };
  document.getElementById("ready-hint").textContent = t.hint;
  readyEl.hidden = !waitStart;
  document.documentElement.dataset.ready = waitStart ? "wait" : "go";
}
paintReady();
let bestAtStart = { points: 0, level: 1, combo: 0, meters: 0 };
const nearSeen = new Set();
const toastQ = [];
let toastUntil = 0;
const gardenNotes = [];
const easeNotes = [];
let worldline = loadWorld(localStorage);
const saidRows = [];
let ws;
let connected = false;
const FEEL_CELLS = ["g", "jump", "slide", "speed", "coyote", "forgive", "pickup-pad", "jump-buffer", "slide-buffer", "ph", "pw", "sh"];
function feelDrift() {
  const values = feelValues();
  const defaults = feelDefaults();
  return MOTION_KEYS.some((k) => Math.abs(values[k] - defaults[k]) > 1e-9);
}
function writeFeelCell(k) {
  const n = feelNum(k);
  if (FEEL_CELLS.includes(k) && typeof n === "number") rules[k] = n;
}
function stampFeelRules(name, imported) {
  const drift = feelDrift();
  if (drift) {
    if (imported) FEEL_CELLS.forEach(writeFeelCell);
    else writeFeelCell(name);
    writeFeelCell("ph");
    writeFeelCell("pw");
    writeFeelCell("sh");
    return;
  }
  if (imported || MOTION_KEYS.includes(name)) FEEL_CELLS.forEach(writeFeelCell);
}
function snapFeelRules() {
  const s = {};
  for (const k of FEEL_CELLS) s[k] = rules[k];
  return s;
}
function restoreFeelRules(s) {
  if (!s) return;
  for (const k of FEEL_CELLS) if (typeof s[k] === "number") rules[k] = s[k];
}
function echoFeelRules(msg) {
  if (!msg) return;
  for (const k of FEEL_CELLS) {
    if (k === "ph" || k === "pw" || k === "sh") continue;
    if (typeof msg[k] === "number") rules[k] = msg[k];
  }
  writeFeelCell("ph");
  writeFeelCell("pw");
  writeFeelCell("sh");
}
const tuneRoot = document.getElementById("tune");
let tunePort = null;
if (params.has("tune") && tuneRoot) {
  tunePort = mountTune(tuneRoot, {
    send(msg) {
      if (!ws || ws.readyState !== 1) return false;
      ws.send(JSON.stringify(msg));
      return true;
    },
    apply: stampFeelRules,
    snapshot: snapFeelRules,
    restore: restoreFeelRules,
    echo: echoFeelRules,
  });
  tuneRoot.hidden = false;
}
const thingHud = installThingHud();
let booted = false;

function num(v, fallback) {
  return typeof v === "number" ? v : fallback;
}

function takeColor(v, fallback) {
  if (!Array.isArray(v) || v.length < 3) return fallback;
  return [num(v[0], fallback[0]), num(v[1], fallback[1]), num(v[2], fallback[2])];
}

function applyScene(msg) {
  let changed = false;
  if (Array.isArray(msg.sky)) {
    const c = takeColor(msg.sky, sceneTarget.sky);
    for (let i = 0; i < 3; i++) if (c[i] !== sceneTarget.sky[i]) { sceneTarget.sky[i] = c[i]; changed = true; }
  }
  if (Array.isArray(msg.ground)) {
    const c = takeColor(msg.ground, sceneTarget.ground);
    for (let i = 0; i < 3; i++) if (c[i] !== sceneTarget.ground[i]) { sceneTarget.ground[i] = c[i]; changed = true; }
  }
  if (typeof msg.flower === "string" && msg.flower && msg.flower !== sceneTarget.flower) {
    sceneTarget.flower = msg.flower;
    changed = true;
  }
  if (typeof msg.density === "number" && msg.density !== sceneTarget.density) {
    sceneTarget.density = msg.density;
    changed = true;
  }
  if (typeof msg.light === "number" && msg.light !== sceneTarget.light) {
    sceneTarget.light = msg.light;
    changed = true;
  }
  if (typeof msg.fog === "number") {
    const fog = Math.min(0.38, Math.max(0, msg.fog));
    if (fog !== sceneTarget.fog) { sceneTarget.fog = fog; changed = true; }
  }
  if (changed) startSceneTween(msg);
}

function applyPals(msg) {
  // An empty Aura list is JSON null. Leave the roster alone when the key is absent.
  if (msg.pals === null) {
    pals = [];
    return;
  }
  if (!Array.isArray(msg.pals)) return;
  const next = [];
  for (const row of msg.pals) {
    if (!row || typeof row.kind !== "string" || typeof row.name !== "string") continue;
    const r = Number(row.r);
    const g = Number(row.g);
    const b = Number(row.b);
    if (![r, g, b].every((n) => Number.isFinite(n))) continue;
    next.push({
      kind: row.kind,
      name: row.name,
      r, g, b,
      motion: typeof row.motion === "string" ? row.motion : "pace",
      plan: typeof row.plan === "string" ? row.plan : row.kind,
    });
    if (next.length >= 6) break;
  }
  pals = next;
}

// Same bodies drawBody knows, and the same kinds plan-of keeps.
const HERO_PLANS = new Set([
  "keeper", "kitten", "car", "van", "racer", "taxi", "wagon",
  "bunny", "bird", "butterfly", "frog", "duck",
  "puppy", "fox", "turtle", "bee", "friend",
]);

function applyHero(msg) {
  if (msg && msg.heroEdsl && typeof msg.heroEdsl === "object") {
    const valid = acceptHeroSpec(msg.heroEdsl);
    if (valid) {
      heroEdslSpec = valid;
      if (valid.style && valid.style !== "keep") {
        heroStyle = valid.style;
        writeHeroStyle(localStorage, heroStyle);
      }
      paintHeroPicker();
      paintNotes();
    }
  }
  const row = msg.hero;
  if (!row || typeof row !== "object") return;
  const kind = typeof row.kind === "string" ? row.kind.toLowerCase() : "keeper";
  const plan = typeof row.plan === "string" ? row.plan.toLowerCase() : kind;
  const r = Number(row.r);
  const g = Number(row.g);
  const b = Number(row.b);
  hero = {
    kind,
    plan: HERO_PLANS.has(plan) ? plan : "friend",
    r: Number.isFinite(r) ? r : 0.95,
    g: Number.isFinite(g) ? g : 0.72,
    b: Number.isFinite(b) ? b : 0.45,
  };
}

function paintModel() {
  const label = provider === "deepseek" ? "DeepSeek" : "";
  const canSwitch = providers.length >= 2 && !!label;
  // One provider used to hide the button, so a live DeepSeek run looked offline.
  modelBtn.hidden = !label;
  const modelRow = document.getElementById("model-row");
  if (modelRow) modelRow.hidden = !label;
  modelBtn.textContent = label || "Model";
  const which = modelName || label;
  modelBtn.setAttribute("aria-disabled", canSwitch ? "false" : "true");
  modelBtn.setAttribute("aria-label", canSwitch
    ? `Switch model, now ${which}`
    : (which ? `Asking ${which}` : "Model"));
}

function applyProvider(msg) {
  if (typeof msg.provider === "string") provider = msg.provider;
  if (typeof msg.model === "string") modelName = msg.model;
  if (Array.isArray(msg.providers)) {
    providers = msg.providers.filter((name) => name === "deepseek");
  }
  paintModel();
}

function applyProps(msg) {
  // An empty Aura list is JSON null. A missing key does not clear the sky.
  if (msg.props === null) props = [];
  else if (Array.isArray(msg.props)) {
    const next = [];
    for (const name of msg.props) {
      if ((name === "sun" || name === "moon" || name === "plane") && !next.includes(name)) next.push(name);
      if (next.length >= 3) break;
    }
    props = next;
  }
  if (typeof msg["sun-hide"] === "boolean") sunHide = msg["sun-hide"];
}

function applyShown(msg) {
  if (msg.shown === null) {
    shownToys = [];
    return;
  }
  if (!Array.isArray(msg.shown)) return;
  const next = [];
  for (const raw of msg.shown) {
    const t = validThing(raw);
    if (t) next.push(t);
    if (next.length >= 4) break;
  }
  shownToys = next;
}

function applyLook(msg) {
  if (typeof msg.bend === "number" && msg.bend >= 0.05 && msg.bend <= 0.75) bend = msg.bend;
  if (typeof msg.loot === "string" && LOOTS.has(msg.loot)) loot = msg.loot;
  const named = lootWorth(loot);
  rules.worth = typeof msg.worth === "number" && msg.worth > 0 ? msg.worth : named;
}

function applyVar(msg, prev) {
  if (Object.prototype.hasOwnProperty.call(msg, "var-jump")) {
    const v = msg["var-jump"];
    rules.varJump = v === true || Number(v) === 1 ? 1 : 0;
  } else if (prev && Object.prototype.hasOwnProperty.call(prev, "varJump")) {
    rules.varJump = prev.varJump;
  }
  const rows = [
    ["var-cut", "varCut"],
    ["var-fall", "varFall"],
    ["var-half", "varHalf"],
    ["var-min", "varMin"],
  ];
  for (const [wire, prop] of rows) {
    if (Object.prototype.hasOwnProperty.call(msg, wire) && typeof msg[wire] === "number") {
      rules[prop] = msg[wire];
    } else if (prev && Object.prototype.hasOwnProperty.call(prev, prop)) {
      rules[prop] = prev[prop];
    }
  }
  if (!(rules.varJump === 1 || rules.varJump === true)) clearVarJump(player);
}

function applyRules(msg) {
  const prev = rules;
  applyParamTable(msg);
  applyPrototypes(msg);
  const slide = typeof msg["slide-dur"] === "number" ? msg["slide-dur"] : msg.slide;
  rules = rulesOf(
    num(msg.g, rules.g),
    num(msg.jump, rules.jump),
    num(msg.speed, rules.speed),
    num(slide, rules.slide),
    num(msg.coyote, rules.coyote),
    num(msg.forgive, rules.forgive),
    num(msg["pickup-pad"], rules["pickup-pad"]),
    num(msg["jump-buffer"], rules["jump-buffer"]),
    num(msg["slide-buffer"], rules["slide-buffer"]),
  );
  rules.air = num(msg.air, rules.air || 0);
  rules.magnet = num(msg.magnet, rules.magnet || 0);
  applyVar(msg, prev);
  if (typeof msg.hue === "number") hue = msg.hue;
  applyScene(msg);
  if (typeof msg.grade === "string" && msg.grade.startsWith("(grade")) setActiveGrade(msg.grade);
  if (typeof msg.dress === "string" && msg.dress.startsWith("(dress")) setActiveDress(msg.dress);
  applyLook(msg);
  applyPals(msg);
  applyHero(msg);
  applyProvider(msg);
  applyLevel(msg);
  applyProps(msg);
  applyShown(msg);
}

function lerpScene(dt) {
  if (sceneT >= 1) return;
  sceneT = Math.min(1, sceneT + Math.max(0, dt) / sceneDur);
  const u = sceneEase(sceneT);
  for (let i = 0; i < 3; i++) {
    sceneView.sky[i] = sceneFrom.sky[i] + (sceneTarget.sky[i] - sceneFrom.sky[i]) * u;
    sceneView.ground[i] = sceneFrom.ground[i] + (sceneTarget.ground[i] - sceneFrom.ground[i]) * u;
  }
  sceneView.density = sceneFrom.density + (sceneTarget.density - sceneFrom.density) * u;
  sceneView.light = sceneFrom.light + (sceneTarget.light - sceneFrom.light) * u;
  sceneView.fog = sceneFrom.fog + (sceneTarget.fog - sceneFrom.fog) * u;
  if (sceneT >= 0.72) sceneView.flower = sceneTarget.flower;
}

function requestRewind(node) {
  if (!node || node.kind !== "KEEP" || !node.snap) return;
  if (!connected || !ws || ws.readyState !== 1) return;
  ws.send(JSON.stringify({ op: "rewind", id: node.id, kind: "KEEP", snap: node.snap }));
}

function paintNotes() {
  paintWorld(noteList, worldline, requestRewind);
  paintEase();
  const shown = activeGrade();
  const pre = document.getElementById("grade-form");
  const edit = document.getElementById("grade-edit");
  if (pre) pre.textContent = shown;
  if (edit && document.activeElement !== edit) edit.value = shown;
  const sculpture = activeDress();
  const dressPre = document.getElementById("dress-form");
  const dressEdit = document.getElementById("dress-edit");
  if (dressPre) dressPre.textContent = sculpture;
  if (dressEdit && document.activeElement !== dressEdit) dressEdit.value = sculpture;
  const heroForm = activeHeroForm();
  const heroPre = document.getElementById("hero-form");
  const heroEdit = document.getElementById("hero-edit");
  if (heroPre) heroPre.textContent = heroForm;
  if (heroEdit && document.activeElement !== heroEdit) heroEdit.value = heroForm;
}

function applyDressEdit() {
  const edit = document.getElementById("dress-edit");
  const note = document.getElementById("dress-note");
  const text = edit ? edit.value.trim() : "";
  const result = setActiveDress(text);
  if (note) {
    note.textContent = result.ok
      ? "KEEP  cubes " + result.count
      : "ROLLBACK  " + (result.why || "shape");
  }
  paintNotes();
  if (result.ok && ws && ws.readyState === 1) {
    ws.send(JSON.stringify({ op: "dress", text: result.form }));
  }
}

function applyGradeEdit() {
  const edit = document.getElementById("grade-edit");
  const note = document.getElementById("grade-note");
  const text = edit ? edit.value.trim() : "";
  const result = setActiveGrade(text);
  if (note) {
    note.textContent = result.ok
      ? "KEEP  sat " + result.report.sat.toFixed(3)
      : "ROLLBACK  " + (result.why || "shape");
  }
  paintNotes();
  if (result.ok && ws && ws.readyState === 1) {
    ws.send(JSON.stringify({ op: "grade", text: result.form }));
  }
}

let heroStyle = readHeroStyle(localStorage);
let heroEdslSpec = null;

function activeHeroForm() {
  if (heroEdslSpec) return formatHeroEdsl(heroEdslSpec);
  const worldHero = biomeSpec && biomeSpec.hero ? biomeSpec.hero : null;
  if (worldHero) {
    const merged = resolveHeroLook({ baseStyle: heroStyle, worldHero });
    return formatHeroEdsl({ style: merged.style, decor: merged.decor });
  }
  return formatHeroEdsl({ style: heroStyle, decor: [] });
}

function setHeroStyle(next) {
  if (!isHeroStyle(next)) return false;
  heroStyle = next;
  writeHeroStyle(localStorage, next);
  if (heroEdslSpec && heroEdslSpec.style !== "keep") {
    heroEdslSpec = { ...heroEdslSpec, style: next };
  }
  paintHeroPicker();
  paintNotes();
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify({ op: "hero", text: activeHeroForm() }));
  }
  return true;
}

function setActiveHeroEdsl(text) {
  const clean = String(text || "").trim();
  if (!clean) {
    heroEdslSpec = null;
    paintHeroPicker();
    paintNotes();
    return { ok: true, cleared: true, form: activeHeroForm() };
  }
  const res = parseHeroEdsl(clean);
  if (!res.ok) return res;
  heroEdslSpec = res.spec;
  if (res.spec.style !== "keep") {
    heroStyle = res.spec.style;
    writeHeroStyle(localStorage, heroStyle);
  }
  paintHeroPicker();
  paintNotes();
  return res;
}

function applyHeroEdit() {
  const edit = document.getElementById("hero-edit");
  const note = document.getElementById("hero-note");
  const text = edit ? edit.value.trim() : "";
  const result = setActiveHeroEdsl(text);
  if (note) {
    note.textContent = result.ok
      ? (result.cleared ? "RESET  " + heroStyle : "KEEP  " + result.spec.style + " · " + result.spec.decor.length + " decor")
      : "ROLLBACK  " + (result.why || "hero");
  }
  if (result.ok && ws && ws.readyState === 1) {
    ws.send(JSON.stringify({ op: "hero", text: result.cleared ? "" : result.form }));
  }
}

function paintHeroPicker() {
  const btn = document.getElementById("hero-btn");
  const menu = document.getElementById("hero-menu");
  const activeStyle = heroEdslSpec && heroEdslSpec.style !== "keep" ? heroEdslSpec.style : heroStyle;
  if (btn) btn.textContent = heroStyleLabel(activeStyle, LANG);
  if (menu) {
    for (const opt of menu.querySelectorAll("button[data-hero]")) {
      const id = opt.dataset.hero;
      opt.textContent = heroStyleLabel(id, LANG);
      opt.setAttribute("aria-selected", id === activeStyle ? "true" : "false");
    }
  }
}

function showSaid(text, verdict = "") {
  const clean = String(text || "").trim();
  if (!clean || !saidEl) return;
  if (!verdict && saidRows[0] === clean) return;
  saidRows.unshift(clean);
  if (saidRows.length > 6) saidRows.pop();
  const line = verdict ? clean : saidLine(LANG, clean);
  const body = document.getElementById("said-body");
  const kicker = document.getElementById("said-kicker");
  if (kicker) {
    if (verdict === "KEEP") kicker.textContent = LANG === "zh" ? "已响应 · " : "Applied · ";
    else if (verdict === "ROLLBACK") kicker.textContent = LANG === "zh" ? "提示 · " : "Note · ";
    else if (verdict === "ASK") kicker.textContent = LANG === "zh" ? "收到 · " : "Heard · ";
    else kicker.textContent = "";
  }
  if (!line) {
    saidEl.hidden = true;
    if (body) body.textContent = "";
    saidEl.dataset.verdict = "";
    return;
  }
  if (body) body.textContent = line;
  else saidEl.textContent = line;
  saidEl.dataset.verdict = verdict || "";
  saidEl.hidden = false;
  clearTimeout(showSaid._t);
  showSaid._t = setTimeout(() => {
    if (document.documentElement.dataset.wish !== "live" && saidEl) saidEl.hidden = true;
  }, verdict === "KEEP" ? 4600 : 3400);
}

function showCue(text) {
  if (!text) return;
  const now = performance.now();
  if (text === lastCue && now - lastCueAt < 1200) return;
  lastCue = text;
  lastCueAt = now;
  toastQ.push(cueText(LANG, text));
}

window.addEventListener("lumen-music-note", (ev) => {
  const text = ev && ev.detail;
  if (typeof text === "string" && text.trim()) showCue(text.trim());
});

function paintEase() {
  const list = document.getElementById("ease-list");
  if (!list) return;
  list.replaceChildren();
  for (let i = 0; i < easeNotes.length; i++) {
    const li = document.createElement("li");
    li.textContent = easeNotes[i];
    list.appendChild(li);
  }
}

function remember(msg) {
  // The server's stumble is a late sim. The picture toasts only when
  // the body on screen meets a hole or an obstacle.
  if (msg.kind === "BUMP") return;
  // Assist notes stay in the garden panel. They do not toast or move.
  if (msg.arm === "ease") {
    const line = typeof msg.cue === "string" ? msg.cue : "";
    if (line) {
      easeNotes.unshift(line);
      if (easeNotes.length > 8) easeNotes.pop();
      paintEase();
    }
    return;
  }
  const cue = msg.cue || "";
  if (!cue) return;
  gardenNotes.unshift({ cue, why: msg.why || "", ask: msg.ask || "" });
  if (gardenNotes.length > 6) gardenNotes.pop();
  if (!notesEl.hidden) paintNotes();
  // The corner keeps a sentence worth reading. Status ("about to
  // change", "still thinking") stays quiet. A marked note names an
  // internal arm; the picture and the short thing line are the feedback.
  const isVoiceResp = msg.arm === "wish" || msg.arm === "paint" || msg.arm === "voice";
  if (msg.ask || isVoiceResp) {
    const v = msg.kind === "KEEP" ? "KEEP" : (msg.kind === "ROLLBACK" ? "ROLLBACK" : "");
    showSaid(cue, v);
    if (msg.kind === "KEEP" && !msg.mark) showCue(cue);
  } else if (!msg.mark) {
    showCue(cue);
  }
}

// A chunk may carry a generated thing. It is checked here once; a thing
// this page cannot draw is reported so the core puts the previous one back.
let thingChunks = [];
const thingSeen = new Map();
function chunkThing(raw) {
  if (!raw) return null;
  const key = raw.id;
  if (thingSeen.has(key)) return thingSeen.get(key);
  const t = validThing(raw);
  thingSeen.set(key, t);
  if (thingSeen.size > 16) thingSeen.delete(thingSeen.keys().next().value);
  if (!t && connected && ws && ws.readyState === 1) {
    ws.send(JSON.stringify({ op: "thing-bad", gen: key }));
  }
  return t;
}

function addChunk(msg) {
  motifHud.noteChunk(msg);
  if (typeof msg.x1 === "number" && msg.x1 > roadEnd) roadEnd = msg.x1;
  if (seenChunks.has(msg.id)) return;
  seenChunks.add(msg.id);
  const born = msg.origin === "motif" ? performance.now() : 0;
  const thing = chunkThing(msg.thing);
  if (thing) {
    thingChunks.push({ id: msg.id, x0: msg.x0, x1: msg.x1, thing });
    if (thingChunks.length > 12) thingChunks.shift();
  }
  const fresh = [];
  for (const q of msg.pieces) {
    const copy = q.slice();
    if (born) copy.born = born;
    if (thing) copy.thing = thing;
    pieces.push(copy);
    fresh.push(copy);
  }
  invalidateRoadIndex(pieces);
  if (feverEnabled) stampCoinLines(fresh);
}

function prune() {
  const z = player[0] - 12;
  if (pieces.length < 400) {
    let w = 0;
    for (let i = 0; i < pieces.length; i++) {
      const q = pieces[i];
      if (q[0] !== 0 && q[1] + q[2] >= z) pieces[w++] = q;
    }
    pieces.length = w;
    invalidateRoadIndex(pieces);
    return;
  }
  const next = [];
  for (let i = 0; i < pieces.length; i++) {
    const q = pieces[i];
    if (q[0] !== 0 && q[1] + q[2] >= z) next.push(q);
  }
  pieces = next;
}

// Last server run clock, in ms. A stall leaves it where it was. reset-run!
// and a fresh process put it back near zero.
let serverRun = -1;
// The core sends this only with ?bench=1. It never rides the state hash.
let styleBucket = "";
let lawOffer = [];
let lawActive = [];
let lawChoice = -1;
// Offers are advisory now: pick one for the player instead of stopping the run.
let autoLawTurn = 0;
// Far end of the road the server has actually sent. The picture must not
// run past it: a stalled tick used to leave the runner in empty air.
let roadEnd = 0;

function resetLocal() {
  supply.reset();
  lawOffer = [];
  lawActive = [];
  lawChoice = -1;
  paintLaws();
  const p = makePlayer(1.2);
  player.set(p);
  pieces = [];
  seenChunks = new Set();
  roadEnd = 0;
  thingChunks = [];
  alive = true;
  acc = 0;
  freezeLeft = 0;
  freezeOwed = 0;
  heldInput = [];
  catching = false;
  replayCursor = 0;
  styleBucket = "";
  gradeTraumaAmt = 0;
  gradeZoom = null;
  gradeFlash = 0;
  takeoffFrame = false;
  landImpactFrame = 0;
  landTierFrame = "";
  slideEndFrame = false;
  nearSideFrame = 0;
  nearSlowLeft = 0;
  flashAmt = 0;
  flashStamps = [];
  combo = 0;
  comboUntil = 0;
  grade = 1;
  gradeBank = 0;
  gainText = "";
  gainUntil = 0;
  comboText = "";
  skillBank = 0;
  levelMaxCombo = 0;
  levelNear = 0;
  levelOvertakes = 0;
  levelBumps = 0;
  runCoins = 0;
  runNear = 0;
  runOvertakes = 0;
  runLevels = 0;
  runHeartsLost = 0;
  jobToasted.clear();
  challengeDone = false;
  rewardUntil = 0;
  hearts = heartsBlank();
  heartsShown = -1;
  flow = flowBlank();
  document.documentElement.dataset.fever = "0";
  musicHit = false;
  musicShield = false;
  audio.resetTune();
  hurtUntil = 0;
  runOver = false;
  runBestCombo = 1;
  levelComboHeart = false;
  playerWins = 0;
  rivalWins = 0;
  winStreak = 0;
  lastPlace = 0;
  duel = "";
  if (overEl) overEl.hidden = true;
  document.documentElement.dataset.reward = "0";
  if (wardEl) wardEl.classList.remove("boost");
  runMult = 1;
  biomeName = venueId(params.get("venue")) ? params.get("venue") : "garden";
  biomeSpec = null;
  cancelPortal(portal);
  owRun = null;
  returnBuff = null;
  paintPortal(portalVisual(portal));
  moodName = params.get("mood") && MOODS.has(params.get("mood")) ? params.get("mood") : "day";
  bannerId = 0;
  bannerUntil = 0;
  if (multEl) {
    multEl.textContent = "×1";
    multEl.hidden = true;
  }
  if (evoEl) {
    evoEl.hidden = true;
    evoEl.textContent = "";
    evoEl.classList.remove("show");
  }
  if (motifHud) motifHud.reset();
  feltSpeed = rules.speed;
  comboEl.hidden = true;
  comboEl.classList.remove("hot");
  if (gainEl) gainEl.hidden = true;
  if (gradeEl) gradeEl.textContent = gradeShown(1);
  if (paceEl) paceEl.textContent = paceText(1);
  levelN = 1;
  levelGoal = 0;
  levelStart = 0;
  present.snap(poseFrom(player), pieces);
  formN = 0;
  props = [];
  sunHide = false;
  shownToys = [];
  wardReady = true;
  wardLeft = 0;
  if (goalFill) goalFill.style.width = "0%";
  paintMeter();
  nearSeen.clear();
  stumble = 0;
  flashEl.hidden = true;
  flashEl.classList.remove("on");
  flashEl.classList.remove("halo");
  serverRun = -1;
}

function reconcile(st) {
  if (typeof st.g === "number") applyRules(st);
  alive = true;
  player[5] = 1;
  // lead > 0 means the prediction is ahead of this pose. A slow tick or a
  // stalled server is behind on the same run; yanking the body back there
  // rewinds the road, because the view is drawn from arc length. Leave the
  // prediction alone and let the server catch up. Pieces stay on the arc
  // the body is already on, so a later pose that has caught up does not
  // have to teleport anyone. A pose more than 12 m ahead is a real split:
  // snap forward so the body meets the obstacles that are actually there.
  // A new run rewinds the server clock (reset-run!, restart, a process
  // that is back at the opening). That one still snaps to the start.
  if (st.over === true && !runOver) settleOver();
  if (!runOver && st.alive !== false && typeof st.x === "number") {
    const lead = player[0] - st.x;
    const run = typeof st.run === "number" ? st.run : null;
    const restarted = run !== null && serverRun >= 0 && run + 800 < serverRun;
    if (lead < -12 || (lead > 12 && restarted)) {
      player[0] = st.x;
      present.snap(poseFrom(player), pieces);
    }
    if (run !== null && (serverRun < 0 || restarted || run >= serverRun)) serverRun = run;
  }
  if (typeof st.hue === "number") hue = st.hue;
  applyLevel(st);
}

function grantReward(ch) {
  challengeDone = true;
  record.crests = (record.crests | 0) + 1;
  wardReady = true;
  wardLeft = 0;
  rewardUntil = performance.now() + 6500;
  document.documentElement.dataset.reward = "1";
  if (wardEl) wardEl.classList.add("boost");
  showCue(ch.text + " · Shield bright");
  showGain("Trail lit", true);
  writeRecord();
  paintRecord();
}

function maybeClearChallenge() {
  if (challengeDone) return;
  const ch = challengeFor(levelN);
  if (ch.id === "clean") return;
  if (!challengeMet(ch.id, { bumps: levelBumps, combo: levelMaxCombo, overtakes: levelOvertakes })) return;
  grantReward(ch);
  paintChallenge();
}

function noteRace(goal) {
  const q = nearestRival();
  const race = q ? raceGate(player[0], q[1] + q[2] * 0.5, goal) : "";
  if (race === "player") {
    playerWins += 1;
    winStreak = winStreak > 0 ? winStreak + 1 : 1;
    record.playerWins = (record.playerWins | 0) + 1;
  } else if (race === "rival") {
    rivalWins += 1;
    winStreak = winStreak < 0 ? winStreak - 1 : -1;
    record.rivalWins = (record.rivalWins | 0) + 1;
  }
  if (winStreak > (record.bestStreak | 0)) record.bestStreak = winStreak;
  lastPlace = 0;
}

function onLevelChange(prev, goal) {
  const ch = challengeFor(prev);
  noteGrade("gate", performance.now());
  audio.cheer(gradeEvent("gate").layers);
  noteRace(goal);
  if (levelBumps === 0) {
    record.cleanRuns = (record.cleanRuns | 0) + 1;
    const healed = heartsRecover(hearts, "clean");
    if (healed.recovered) {
      hearts = healed;
      pulseHearts();
      showCue("Heart back");
      noteGrade("heal", performance.now());
      audio.rise(gradeEvent("heal").layers);
    }
  }
  if (levelMaxCombo > (record.bestCombo | 0)) record.bestCombo = levelMaxCombo;
  if (levelMaxCombo > runBestCombo) runBestCombo = levelMaxCombo;
  if (!challengeDone && ch.id === "clean" && challengeMet("clean", { bumps: 0 })) grantReward(ch);
  runLevels += 1;
  noteLevelMile();
  levelBumps = 0;
  levelMaxCombo = 0;
  levelNear = 0;
  levelOvertakes = 0;
  levelComboHeart = false;
  challengeDone = false;
  writeRecord();
  paintRecord();
  noteJobs();
}

// The core sends a compact array when hello carries compact:1. Old
// clients never ask, so they keep the named state. The order is fixed
// in core/main.aura's state-compact-msg.
function decodeCompactState(msg) {
  const s = msg && msg.s;
  if (!Array.isArray(s) || s.length < 16) return msg;
  const busy = s[12] | 0;
  return {
    op: "state",
    x: s[0], alive: s[1] === 1, score: s[2], pace: s[3], level: s[4],
    goal: s[5], phase: s[6], run: s[7], over: s[8] === 1, combo: s[9],
    chunks: s[10], ahead: s[11],
    "llm-busy": busy !== 0,
    "motif-busy": (busy & 1) !== 0,
    "scene-busy": (busy & 2) !== 0,
    "pals-busy": (busy & 4) !== 0,
    watchdogs: s[13], stall: s[14] === 1, mult: s[15],
  };
}

function applyLevel(msg) {
  // A gate updates the level. The combo and the distance stay.
  const prev = levelN;
  const prevGoal = levelGoal;
  if (typeof msg.level === "number") levelN = msg.level;
  if (typeof msg.goal === "number") levelGoal = msg.goal;
  if (typeof msg.level0 === "number") levelStart = msg.level0;
  if (typeof msg.pace === "number") formN = Math.max(0, Math.min(4, Math.round(msg.pace)));
  if (typeof msg.phase === "string") {
    const next = msg.phase === "peak" || msg.phase === "breather" || msg.phase === "build" ? msg.phase : "";
    if (next !== wavePhase) {
      wavePhase = next;
      if (window.__musicPhase) window.__musicPhase(wavePhase);
    }
  }
  if (typeof msg.level === "number" && levelN !== prev) present.snap(poseFrom(player), pieces);
  if (typeof msg.level === "number" && levelN > prev && serverRun >= 0 && !runOver) onLevelChange(prev, prevGoal);
  noteCardGrants();
  paintChallenge();
}

const VENUES = new Set(["garden", "city", "space", "coast"]);
const VENUE_ID = /^[a-z][a-z0-9-]{1,23}$/;
const MOODS = new Set(["day", "night", "sunset", "neon"]);

function venueId(s) {
  return typeof s === "string" && VENUE_ID.test(s);
}

function showEvo(text) {
  if (!evoEl || !text) return;
  const line = bannerLine(text);
  if (!line) return;
  evoEl.hidden = false;
  evoEl.textContent = line;
  evoEl.classList.remove("show");
  void evoEl.offsetWidth;
  evoEl.classList.add("show");
  bannerUntil = performance.now() + 1700;
}

const diffTierEl = document.getElementById("diff-tier");
const worldBadgePaintEl = document.getElementById("world-badge-paint");
let paintBgNowUi = "";
let paintAutoUi = true;
let diffTierUi = 1;

const PAINT_BADGE = {
  zh: { vangogh: "梵高", picasso: "毕加索", davinci: "达芬奇", raphael: "拉斐尔" },
  en: { vangogh: "Van Gogh", picasso: "Picasso", davinci: "Da Vinci", raphael: "Raphael" },
};

// Plain text inside the world badge: current master, plus a lock mark
// while a spoken painting is being held. Never a button.
function syncPaintBadge() {
  if (!worldBadgePaintEl) return;
  const name = (PAINT_BADGE[LANG === "zh" ? "zh" : "en"])[paintBgNowUi];
  if (!name) { worldBadgePaintEl.hidden = true; worldBadgePaintEl.textContent = ""; return; }
  worldBadgePaintEl.textContent = paintAutoUi ? name : name + (LANG === "zh" ? " · 锁定" : " · held");
  worldBadgePaintEl.hidden = false;
}

function syncDiffBadge(tier, dynamicOn) {
  if (!diffTierEl) return;
  const t = Math.max(1, Math.min(8, Math.round(Number(tier) || 1)));
  diffTierUi = t;
  diffTierEl.textContent = LANG === "zh"
    ? (dynamicOn ? `难度 Lv.${t}` : `Lv.${t}`)
    : `Diff Lv.${t}`;
}

function applyPaint(msg) {
  if (!msg) return;
  if (typeof msg.paintBg === "string") {
    paintBgNowUi = setPaintBg(msg.paintBg);
  }
  if (typeof msg.paintAuto === "boolean") paintAutoUi = msg.paintAuto;
  if (typeof msg.paintBg === "string" || typeof msg.paintAuto === "boolean") {
    syncPaintBadge();
    window.__lumen = Object.assign(window.__lumen || {}, { paintBg: paintBgNowUi, paintAuto: paintAutoUi });
  }
  if (typeof msg.paintEvo === "number") {
    setPaintEvolution(msg.paintEvo, msg.paintGen);
    window.__lumen = Object.assign(window.__lumen || {}, { paintEvo: msg.paintEvo, paintGen: msg.paintGen });
  }
  if (typeof msg.diffTier === "number") {
    syncDiffBadge(msg.diffTier, msg.diffDynamic !== false);
    window.__lumen = Object.assign(window.__lumen || {}, { diffTier: msg.diffTier, obstacleBias: msg.obstacleBias || "" });
  }
  if (msg.comboOrch && typeof msg.comboOrch === "object") {
    motifHud.setComboOrch(msg.comboOrch);
    window.__lumen = Object.assign(window.__lumen || {}, { comboOrch: msg.comboOrch });
  }
  if (!Array.isArray(msg.paint) || msg.paint.length < 4) return;
  const next = setPaintMix(msg.paint);
  window.__lumen = Object.assign(window.__lumen || {}, { paint: next });
}

let biomePinned = false;
let wishPinned = false;
let fastBlendSeq = 0;

const worldBadgeEl = document.getElementById("world-badge");
const worldBadgeNameEl = document.getElementById("world-badge-name");
const worldBadgePinEl = document.getElementById("world-badge-pin");

function currentBiomeLabel() {
  return (biomeSpec && biomeSpec.label) ? biomeSpec.label : biomeName;
}

function paintWorldBadge() {
  if (!worldBadgeEl || !worldBadgeNameEl) return;
  const label = worldDisplayName(LANG, biomeName, currentBiomeLabel());
  worldBadgeNameEl.textContent = label;
  const pinned = !!(wishPinned || biomePinned);
  worldBadgeEl.dataset.pinned = pinned ? "1" : "0";
  if (worldBadgePinEl) {
    worldBadgePinEl.textContent = LANG === "zh" ? "许愿锁定" : "Pinned";
    worldBadgePinEl.hidden = !pinned;
  }
}

function currentReturnWorld() {
  if (!wishPinned && !biomePinned) return null;
  if (!biomeName) return null;
  const label = currentBiomeLabel();
  return {
    id: biomeName,
    zh: label,
    en: label,
    mood: moodName,
    spec: biomeSpec || null,
  };
}

function applyVenue(msg) {
  applyPaint(msg);
  if (typeof msg.mult === "number") runMult = clampMult(msg.mult);
  const prevName = biomeName;
  const prevSpecId = biomeSpec && biomeSpec.id ? biomeSpec.id : "";
  const prevSpecForm = biomeSpec && biomeSpec.form ? biomeSpec.form : "";
  const venue = takeVenue({ name: biomeName, spec: biomeSpec }, msg);
  biomeName = venue.name;
  biomeSpec = venue.spec;
  if (typeof msg.mood === "string" && MOODS.has(msg.mood)) moodName = msg.mood;
  if (typeof msg.biomePin === "boolean") biomePinned = msg.biomePin;
  if (typeof msg.wishPin === "boolean") wishPinned = msg.wishPin;
  const nextSpecId = biomeSpec && biomeSpec.id ? biomeSpec.id : "";
  const nextSpecForm = biomeSpec && biomeSpec.form ? biomeSpec.form : "";
  const worldChanged = biomeName !== prevName || nextSpecId !== prevSpecId || nextSpecForm !== prevSpecForm;
  if (worldChanged && (wishPinned || biomePinned || msg.banner)) {
    fastBlendSeq += 1;
  }
  applySky(msg);
  paintWorldBadge();
  const id = msg["banner-id"];
  if (typeof id === "number" && id !== bannerId && typeof msg.banner === "string" && msg.banner) {
    bannerId = id;
    showEvo(msg.banner);
  }
}

const SKY_BODIES = new Set(["sun", "moon", "stars", "aurora", "none"]);

// The level step. A missing key keeps the last look, so a thin rules
// message does not reset the sky.
function applySky(msg) {
  if (typeof msg.skybody === "string" && SKY_BODIES.has(msg.skybody)) skyBody = msg.skybody;
  if (Array.isArray(msg.sunuv) && msg.sunuv.length === 2) {
    const [ux, uy] = msg.sunuv;
    if (Number.isFinite(ux) && Number.isFinite(uy) && ux >= 0 && ux <= 1 && uy >= 0 && uy <= 1) {
      sunUv = [ux, uy];
    }
  }
  if (Number.isInteger(msg.propshift)) propShift = Math.abs(msg.propshift);
}

function clampMeters(v) {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(1000000, n);
}

function clampInt(v, lo, hi, fallback) {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(lo, Math.min(hi, Math.round(n)));
}

function blankRecord() {
  return {
    level: 1, form: 0, points: 0, grade: 1, bank: 0, bestLevel: 1, bestPoints: 0,
    bestMeters: 0, bestCombo: 0, cleanRuns: 0, crests: 0, mult: 1, biome: "garden", mood: "day",
    playerWins: 0, rivalWins: 0, bestStreak: 0,
  };
}

function sanitizeRecord(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return blankRecord();
  const level = clampInt(raw.level, 1, 40, 1);
  const form = clampInt(raw.form, 0, 4, 0);
  const points = clampInt(raw.points, 0, 500000, 0);
  const grade = clampInt(raw.grade, 1, 5, 1);
  const bank = clampInt(raw.bank, 0, 99, 0);
  const bestLevel = Math.max(clampInt(raw.bestLevel, 1, 40, 1), level);
  const bestPoints = Math.max(clampInt(raw.bestPoints, 0, 500000, 0), points);
  const bestMeters = Math.max(clampMeters(raw.bestMeters), 0);
  const bestCombo = clampInt(raw.bestCombo, 0, 99, 0);
  const cleanRuns = clampInt(raw.cleanRuns, 0, 9999, 0);
  const crests = clampInt(raw.crests, 0, 9999, 0);
  const mult = clampInt(raw.mult, 1, 8, Math.max(1, Math.min(8, level)));
  const spec = acceptRecordSpec(raw.spec);
  const biome = spec ? spec.id : (venueId(raw.biome) ? raw.biome : "garden");
  const mood = typeof raw.mood === "string" && MOODS.has(raw.mood) ? raw.mood : "day";
  const playerWinsN = clampInt(raw.playerWins, 0, 9999, 0);
  const rivalWinsN = clampInt(raw.rivalWins, 0, 9999, 0);
  const bestStreak = clampInt(raw.bestStreak, 0, 999, 0);
  return {
    level, form, points, grade, bank, bestLevel, bestPoints, bestMeters, bestCombo, cleanRuns, crests,
    mult, biome, mood, spec, playerWins: playerWinsN, rivalWins: rivalWinsN, bestStreak,
  };
}

function acceptRecordSpec(raw) {
  const spec = acceptSpec(raw);
  if (!spec || spec.recipe !== "mix") return null;
  return spec;
}

function readRecord() {
  try {
    return sanitizeRecord(JSON.parse(localStorage.getItem(RECORD_KEY) || "null"));
  } catch {
    return blankRecord();
  }
}

let record = readRecord();
let carry = null;
// Stale ticks from the run we just left must not write over a restart.
let freshRun = false;

function writeRecord() {
  if (!booted) return;
  try {
    localStorage.setItem(RECORD_KEY, JSON.stringify(record));
  } catch {
    /* a private window can refuse the record */
  }
}

function gearTier() {
  if (record.bestLevel >= 3) return 3;
  if (record.bestLevel >= 2) return 2;
  return 1;
}

function noteGear(prev, next) {
  if (prev < 2 && next >= 2) showCue("A clasp on the cape");
  if (prev < 3 && next >= 3) showCue("A circlet");
}

function paintRecord() {
  if (!recordEl) return;
  const n = record.bestPoints | 0;
  const show = n > 0;
  recordEl.hidden = !show;
  recordEl.textContent = show ? zh(LANG, "bestNow", "Best " + n, n) : "";
}

function paintChallenge() {
  if (!challengeEl) return;
  const ch = challengeFor(levelN);
  const missed = ch.id === "clean" && levelBumps > 0 && !challengeDone;
  challengeEl.classList.toggle("done", challengeDone);
  challengeEl.classList.remove("miss");
  if (missed) {
    challengeEl.hidden = true;
    challengeEl.textContent = "";
    return;
  }
  challengeEl.hidden = false;
  challengeEl.textContent = challengeDone
    ? zh(LANG, "challengeDone", "Done")
    : challengeText(LANG, ch);
}

function specMark(rec) {
  const s = rec && rec.spec;
  if (!s || typeof s !== "object") return "";
  return [s.id || "", s.surface || "", s.particles || "", s.mood, s.fogAmt].join("|");
}

function sameRecord(a, b) {
  return a.level === b.level && a.form === b.form && a.points === b.points
    && a.grade === b.grade && a.bank === b.bank
    && a.bestLevel === b.bestLevel && a.bestPoints === b.bestPoints
    && Math.abs((a.bestMeters || 0) - (b.bestMeters || 0)) < 0.05
    && a.bestCombo === b.bestCombo && a.cleanRuns === b.cleanRuns && a.crests === b.crests
    && a.mult === b.mult && a.biome === b.biome && a.mood === b.mood
    && specMark(a) === specMark(b)
    && a.playerWins === b.playerWins && a.rivalWins === b.rivalWins && a.bestStreak === b.bestStreak;
}

function syncRecord() {
  if (!booted || freshRun) return;
  const points = Math.max(0, Math.floor(player[6]));
  const prevBest = record.bestLevel;
  const next = {
    level: clampInt(levelN, 1, 40, 1),
    form: clampInt(formN, 0, 4, 0),
    points,
    grade: clampInt(grade, 1, 5, 1),
    bank: clampInt(gradeBank, 0, 99, 0),
    bestLevel: Math.max(record.bestLevel, clampInt(levelN, 1, 40, 1)),
    bestPoints: Math.max(record.bestPoints, points),
    bestMeters: record.bestMeters || 0,
    bestCombo: Math.max(record.bestCombo | 0, levelMaxCombo | 0),
    cleanRuns: record.cleanRuns | 0,
    crests: record.crests | 0,
    mult: clampInt(runMult, 1, 8, 1),
    biome: biomeName,
    mood: moodName,
    spec: biomeSpec && biomeSpec.recipe === "mix" ? biomeSpec : null,
    playerWins: record.playerWins | 0,
    rivalWins: record.rivalWins | 0,
    bestStreak: Math.max(record.bestStreak | 0, winStreak > 0 ? winStreak : 0),
  };
  if (sameRecord(record, next)) return;
  record = next;
  noteGear(prevBest, record.bestLevel);
  writeRecord();
  paintRecord();
}

function paintWard() {
  if (!wardEl) return;
  // Hidden while it recharges. The body shows the shield when it is up.
  if (!wardReady) {
    if (!wardEl.hidden) wardEl.hidden = true;
    return;
  }
  const label = zh(LANG, "shield", "Shield");
  if (wardEl.textContent !== label) wardEl.textContent = label;
  if (wardEl.hidden) wardEl.hidden = false;
  if (wardEl.classList.contains("down")) wardEl.classList.remove("down");
}

function wardStep(ready, left, ev, dt) {
  if (ready && ev === "bump") return { ready: false, left: WARD_WAIT, held: true };
  if (ready) return { ready: true, left: 0, held: false };
  const left2 = Math.max(0, left - dt);
  return { ready: left2 <= 0, left: left2, held: false };
}

const CARD_KEY = "lumen-cards";
const CARD_INFO = { light: "轻轻的", double: "再跳一下", magnet: "吸过来" };
const CARD_ORDER = ["light", "double", "magnet"];
const cardsOpen = document.getElementById("cards-open");
const deckEl = document.getElementById("deck");
const cardBookEl = document.getElementById("card-book");
const cardShareEl = document.getElementById("card-share");
const cardsUse = document.getElementById("cards-use");
const cardsShare = document.getElementById("cards-share");

function loadCardBook() {
  const blank = { owned: new Set(), equipped: [] };
  try {
    const raw = JSON.parse(localStorage.getItem(CARD_KEY) || "null");
    if (!raw || typeof raw !== "object") return blank;
    const owned = new Set((Array.isArray(raw.owned) ? raw.owned : []).filter((id) => CARD_INFO[id]));
    const equipped = CARD_ORDER.filter((id) => Array.isArray(raw.equipped) && raw.equipped.includes(id) && owned.has(id));
    return { owned, equipped };
  } catch {
    return blank;
  }
}

function saveCardBook() {
  localStorage.setItem(CARD_KEY, JSON.stringify({
    owned: CARD_ORDER.filter((id) => cardBook.owned.has(id)),
    equipped: cardBook.equipped,
  }));
}

function applyServerDeck(ids) {
  const next = CARD_ORDER.filter((id) => ids.includes(id));
  for (const id of next) cardBook.owned.add(id);
  cardBook.equipped = next;
  cardPick = next.slice();
  saveCardBook();
  paintCards();
}

let cardBook = loadCardBook();
const queriedCards = (params.get("cards") || "")
  .split(",")
  .map((s) => s.split(".")[0])
  .filter((id) => CARD_INFO[id])
  .slice(0, 3);
if (queriedCards.length) {
  for (const id of queriedCards) cardBook.owned.add(id);
  cardBook.equipped = CARD_ORDER.filter((id) => queriedCards.includes(id));
  saveCardBook();
}
let cardPick = cardBook.equipped.slice();

function grantCard(id) {
  if (!CARD_INFO[id] || cardBook.owned.has(id)) return;
  cardBook.owned.add(id);
  saveCardBook();
  paintCards();
  showCue(CARD_INFO[id]);
}

function noteCardGrants() {
}

function sendDeck(ids) {
  if (!ws || ws.readyState !== 1) return;
  ws.send(JSON.stringify({ op: "cards", action: "equip", ids }));
}

const primerEl = document.getElementById("primer");
const primerText = document.getElementById("primer-text");
const primerTry = document.getElementById("primer-try");
let primerCard = "";
let primerBusy = false;

function primerLine(id) {
  const n = (v) => Number(v || 0).toFixed(1);
  if (id === "light") return `(define (rule-gravity) ${n(rules.g)})`;
  if (id === "double") return `(define (rule-double-jump) ${n(rules.air)})`;
  if (id === "magnet") return `(define (rule-magnet) ${n(rules.magnet)})`;
  return "";
}

function endPrimerWait() {
  primerBusy = false;
  if (primerTry) {
    primerTry.disabled = false;
    primerTry.textContent = "试一下";
  }
  if (primerCard && primerText && primerEl && !primerEl.hidden) primerText.value = primerLine(primerCard);
}

function openPrimer(id) {
  if (!primerEl) return;
  if (primerCard === id && !primerEl.hidden) {
    primerEl.hidden = true;
    primerCard = "";
    paintCards();
    return;
  }
  primerCard = id;
  primerEl.hidden = false;
  if (primerText) primerText.value = primerLine(id);
  paintCards();
}

function paintCards() {
  if (!cardBookEl) return;
  cardBookEl.replaceChildren();
  for (const id of CARD_ORDER) {
    const row = document.createElement("div");
    row.className = "card-row";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "card" + (cardPick.includes(id) ? " on" : "");
    btn.textContent = CARD_INFO[id];
    btn.disabled = !cardBook.owned.has(id);
    btn.setAttribute("aria-pressed", cardPick.includes(id) ? "true" : "false");
    btn.addEventListener("click", () => {
      if (!cardBook.owned.has(id)) return;
      if (cardPick.includes(id)) cardPick = cardPick.filter((x) => x !== id);
      else if (cardPick.length < 3) cardPick = CARD_ORDER.filter((x) => x === id || cardPick.includes(x));
      paintCards();
    });
    row.appendChild(btn);
    if (cardBook.owned.has(id)) {
      const adv = document.createElement("button");
      adv.type = "button";
      adv.className = "primer-open" + (primerCard === id && primerEl && !primerEl.hidden ? " on" : "");
      adv.textContent = "进阶";
      adv.setAttribute("aria-expanded", primerCard === id && primerEl && !primerEl.hidden ? "true" : "false");
      adv.addEventListener("click", () => openPrimer(id));
      row.appendChild(adv);
    }
    cardBookEl.appendChild(row);
  }
  if (cardsOpen) cardsOpen.textContent = cardBook.equipped.length ? `cards ${cardBook.equipped.length}` : "cards";
}


const LAW_ICON_PATHS = {
  feather: "M4 20c8-1 14-7 16-16-9 2-15 8-16 16Z",
  boot: "M7 4h10l2 8H5l2-8Zm-3 10h16v6H4v-6Z",
  spring: "M5 18c3-2 3-4 0-6s-3-4 0-6h14M5 6h14M5 12h14M5 18h14",
  magnet: "M7 4v9a5 5 0 0 0 10 0V4h-4v9a1 1 0 0 1-2 0V4H7Zm0 0V2m10 2V2",
  slide: "M4 18h16M6 14l5-8 4 5 3-2",
  cushion: "M4 14c0-4 3-7 8-7s8 3 8 7v4H4v-4Z",
  pocket: "M5 6h14l-2 12H7L5 6Zm5 4v4m4-4v4",
  bounce: "M4 18c4-10 12-10 16 0M8 10l4 4 4-4",
};
function lawIcon(name) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", LAW_ICON_PATHS[name] || LAW_ICON_PATHS.feather);
  svg.appendChild(path);
  return svg;
}
function autoLawLane(cards) {
  const active = new Set(lawActive.map((c) => c.id));
  let pool = cards.filter((c) => !active.has(c.id));
  if (!pool.length) pool = cards.slice();
  const tier = (c) => (Number.isInteger(c.tier) ? c.tier : 1);
  const best = Math.max(...pool.map(tier));
  const ties = pool.filter((c) => tier(c) === best);
  const card = ties[autoLawTurn % ties.length];
  autoLawTurn += 1;
  return card ? card.lane : -1;
}
function chooseLaw(lane) {
  if (!lawOffer.length) return;
  if (!lanePick(lawOffer, lane)) return;
  lawChoice = lane;
  if (ws && ws.readyState === 1) ws.send(JSON.stringify({ op: "laws", action: "pick", idx: lane }));
  paintLaws();
}
function paintLaws() {
  if (!lawsEl) return;
  lawsEl.textContent = "";
  const chips = document.createElement("div");
  chips.className = "law-active";
  for (const chip of lawActive) {
    const one = document.createElement("span");
    one.className = "law-chip";
    one.appendChild(lawIcon(chip.icon));
    const label = document.createElement("span");
    label.textContent = chip.label + (chip.tier > 1 ? " " + "•".repeat(chip.tier) : "");
    one.appendChild(label);
    chips.appendChild(one);
  }
  if (chips.childNodes.length) lawsEl.appendChild(chips);
  lawsEl.hidden = chips.childNodes.length === 0;
}

function applyCardDecision(msg) {
  if (msg.kind === "KEEP") {
    cardBook.equipped = CARD_ORDER.filter((id) => cardPick.includes(id));
    saveCardBook();
  } else if (msg.kind === "ROLLBACK") {
    cardPick = cardBook.equipped.slice();
  }
  paintCards();
}

function shareText() {
  const ids = cardBook.equipped.map((id) => `${id}.1`).join(",");
  const laws = lawActive.map((c) => c.id).join(",");
  const tail = laws ? `&laws=${encodeURIComponent(laws)}` : "";
  if (dailyOn) {
    const score = Math.max(0, Math.floor(player[6]));
    return shareDaily(location.origin, location.pathname, seed, ids, utcDay(new Date()), score, LANG) + tail;
  }
  return `${location.origin}${location.pathname}?seed=${seed}&cards=${ids}${tail}`;
}

const LAWS_FOUND_KEY = "lumen-laws-found";
function loadLawsFound() {
  try {
    const raw = JSON.parse(localStorage.getItem(LAWS_FOUND_KEY) || "[]");
    return new Set(Array.isArray(raw) ? raw.filter((s) => typeof s === "string").slice(0, 80) : []);
  } catch { return new Set(); }
}
let lawsFound = loadLawsFound();
function saveLawsFound() {
  try { localStorage.setItem(LAWS_FOUND_KEY, JSON.stringify([...lawsFound].slice(0, 80))); } catch { /* private */ }
}
function noteLawsFound(ids, titles) {
  for (const id of ids || []) lawsFound.add(String(id));
  for (const t of titles || []) lawsFound.add(String(t));
  saveLawsFound();
}
function paintLawsTrail() {
  if (!lawsTrailEl) return;
  const rows = trailRows(worldline.nodes || [], LANG);
  lawsTrailEl.textContent = "";
  lawsTrailEl.hidden = rows.length === 0;
  if (rows.length) {
    const kicker = document.createElement("span");
    kicker.className = "law-trail-kicker";
    kicker.textContent = zh(LANG, "lawsTrail", "Laws this run");
    lawsTrailEl.appendChild(kicker);
    for (const row of rows) {
      const one = document.createElement("span");
      one.className = "law-trail-row";
      if (row.icon) one.appendChild(lawIcon(row.icon));
      const text = document.createElement("span");
      text.textContent = (row.level ? `L${row.level} ` : "") + row.label +
        (row.cue && row.cue !== row.label ? ` · ${row.cue}` : "");
      one.appendChild(text);
      lawsTrailEl.appendChild(one);
    }
  }
  if (lawsFoundEl) {
    const total = lawIds().length + 10;
    const n = [...lawsFound].length;
    lawsFoundEl.hidden = n === 0;
    lawsFoundEl.textContent = n ? zh(LANG, "lawsFound", `Discovered ${n}/${total}`, n, total) : "";
  }
}

// The boot file freezes on its last line. Once the socket has opened,
// that file must not paint itself back over the live status. A close
// before any message clears this, so the next boot line can show.
let bootLocal = false;
let bootWatch = 0;
let bootSaw = false;
// Last byte from the core. A visible tab that goes quiet this long
// closes the socket. onclose opens a fresh one, and the core can
// accept it because the bridge has dropped the wedged session.
let heardAt = 0;
const HEARD_STALL_MS = 20000;

function paintBoot(text) {
  if (bootLocal || !bootEl || bootEl.hidden || !text) return;
  const cut = text.indexOf(" ");
  const pct = cut > 0 ? Number(text.slice(0, cut)) : NaN;
  const label = cut > 0 ? text.slice(cut + 1).trim() : text.trim();
  if (Number.isFinite(pct) && bootBar) bootBar.style.width = Math.min(96, pct) + "%";
  if (label) showBoot(label);
}

function showBoot(label) {
  if (!bootEl || bootEl.hidden || !bootStep || !label) return;
  bootStep.textContent = label;
}

function pollBoot() {
  if (!bootEl || bootEl.hidden) return;
  fetch("/boot", { cache: "no-store" })
    .then((r) => (r.status === 200 ? r.text() : ""))
    .then((text) => paintBoot(text))
    .catch(() => {})
    .finally(() => {
      if (bootEl && !bootEl.hidden) setTimeout(pollBoot, 150);
    });
}

function clearBootWatch() {
  if (bootWatch) clearTimeout(bootWatch);
  bootWatch = 0;
}

function hideBoot() {
  if (!bootEl || bootEl.hidden) return;
  bootLocal = true;
  clearBootWatch();
  if (bootBar) bootBar.style.width = "100%";
  if (bootStep) bootStep.textContent = "可以跑了";
  bootEl.hidden = true;
}

pollBoot();

function connect() {
  const proto = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(`${proto}://${location.host}/ws`);
  ws.onopen = () => {
    connected = true;
    bootLocal = true;
    showBoot("正在铺路");
    if (bootBar) bootBar.style.width = "70%";
    clearBootWatch();
    // A socket that never gets a welcome used to sit on the frozen line.
    // Closing at 8s also cut off a hello the core was still answering,
    // and this process accepts one client, so the retry then waited on
    // a socket that was already gone. Give the first welcome longer,
    // and do not close once any message has arrived.
    bootWatch = setTimeout(() => {
      bootWatch = 0;
      if (!bootEl || bootEl.hidden || bootSaw) return;
      try { ws.close(); } catch { /* already closed */ }
    }, 25000);
    if (booted) {
      // The local list has already been pruned. Ask the server for the
      // chunks it still has instead of inventing an empty road.
      pieces = [];
      seenChunks = new Set();
      roadEnd = 0;
      ws.send(JSON.stringify({ op: "resync" }));
    } else {
      const hello = {
        op: "hello",
        seed: pageSeed(params, new Date()),
        wave: waveFlag(),
        evolver: evolverFlag(params),
        daily: dailyFlag(params),
        laws: lawsParam,
        bench: params.has("bench") ? 1 : 0,
        risk: riskFlag(),
        kids: kidsFlag(),
        lang: LANG,
        compact: 1,
      };
      const resumeWorld = record.level > 1 || record.form > 0 || record.points > 0
        || (record.spec && record.spec.id)
        || (venueId(record.biome) && !VENUES.has(record.biome));
      if (resumeWorld) {
        hello.resume = {
          level: record.level,
          form: record.form,
          points: record.points,
          mult: record.mult,
          biome: record.spec && record.spec.id ? record.spec.id : record.biome,
          mood: record.mood,
        };
        if (record.spec && record.spec.recipe === "mix") hello.resume.spec = record.spec;
        carry = { grade: record.grade, bank: record.bank, level: record.level };
      }
      if (params.get("venue")) hello.venue = params.get("venue");
      if (params.get("mood")) hello.mood = params.get("mood");
      ws.send(JSON.stringify(hello));
    }
  };
  const onMessage = (ev) => {
    bootSaw = true;
    heardAt = performance.now();
    let msg;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object") return;
    if (freshRun && msg.op !== "welcome" && msg.op !== "resync") return;
    if (msg.op === "welcome" || msg.op === "chunk" || msg.op === "state") hideBoot();
    if (msg.op === "offer") {
      lawOffer = offerCards(msg);
      lawChoice = -1;
      const lane = lawOffer.length ? autoLawLane(lawOffer) : -1;
      if (lane >= 0) chooseLaw(lane);
      else paintLaws();
    } else if (msg.op === "laws") {
      lawActive = activeChips(msg.active, LANG);
      noteLawsFound(lawActive.map((c) => c.id), msg.titles);
      if (Number.isInteger(msg.choice) && msg.choice >= 0 && msg.choice <= 2) lawChoice = msg.choice;
      paintLaws();
    } else if (msg.op === "welcome") {
      startTickClock();
      freshRun = false;
      resetLocal();
      booted = true;
      seed = msg.seed;
      applyRules(msg);
      applyVenue(msg);
      if (msg.tune) audio.tuneHear(msg.tune);
      feltSpeed = rules.speed;
      if (typeof msg.points === "number" && msg.points >= 0) player[6] = msg.points;
      if (carry && typeof msg.level === "number" && msg.level === carry.level) {
        grade = carry.grade;
        gradeBank = carry.bank;
        if (gradeEl) gradeEl.textContent = gradeShown(grade);
        paintMeter();
        noteLumen();
      }
      carry = null;
      replayEl.textContent = msg.replay;
      syncRecord();
      if (typeof msg.world === "string") {
        worldline = { ...worldline, tip: msg.world };
        saveWorld(localStorage, worldline);
      }
      if (!notesEl.hidden) paintNotes();
    } else if (msg.op === "resync") {
      startTickClock();
      lawOffer = [];
      lawActive = [];
      lawChoice = -1;
      paintLaws();
      freshRun = false;
      pieces = [];
      seenChunks = new Set();
      roadEnd = 0;
      booted = true;
    } else if (msg.op === "rules") {
      applyRules(msg);
      applyVenue(msg);
      if (msg.tune) audio.tuneHear(msg.tune);
      window.__lumen = Object.assign(window.__lumen || {}, {
        motif: msg.motif || "",
        scene: msg.scene || "",
        gardenScene: msg.scene || "",
        biome: biomeName,
        biomeLabel: currentBiomeLabel(),
        world: biomeName,
        mood: moodName,
        biomePinned,
        wishPinned,
        via: msg.via || "",
        flower: msg.flower,
        sky: msg.sky,
      });
    } else if (msg.op === "chunk") {
      addChunk(msg);
    } else if (msg.op === "motifs") {
      motifHud.setItems(Array.isArray(msg.items) ? msg.items : []);
      if (msg.lifecycle) motifHud.setLifecycle(msg.lifecycle);
      if (msg.comboOrch) {
        motifHud.setComboOrch(msg.comboOrch);
        window.__lumen = Object.assign(window.__lumen || {}, { comboOrch: msg.comboOrch });
      }
    } else if (msg.op === "lifecycle-cue") {
      motifHud.showLifecycleCue(msg.cue);
    } else if (msg.op === "state") {
      liveStateAt[liveStateN % liveStateAt.length] = performance.now();
      liveStateN += 1;
      if (Array.isArray(msg.s)) msg = decodeCompactState(msg);
      reconcile(msg);
      applyScene(msg);
      applyLook(msg);
      applyVenue(msg);
      const nextScene = msg.scene || (window.__lumen && window.__lumen.scene);
      window.__lumen = Object.assign(window.__lumen || {}, {
        chunks: msg.chunks,
        motif: msg.motif || (window.__lumen && window.__lumen.motif),
        scene: nextScene,
        gardenScene: nextScene,
        biome: biomeName,
        biomeLabel: currentBiomeLabel(),
        world: biomeName,
        mood: moodName,
        biomePinned,
        wishPinned,
        alive: true,
      });
    } else if (msg.op === "style") {
      styleBucket = typeof msg.bucket === "string" ? msg.bucket : "";
      window.__lumen = Object.assign(window.__lumen || {}, {
        style: styleBucket,
        stylePrimary: msg.primary || "",
      });
      document.documentElement.dataset.style = styleBucket;
    } else if (msg.op === "decision") {
      if (msg.arm === "laws") {
        lawOffer = [];
        lawChoice = -1;
        paintLaws();
      }
      const next = adoptDecision(worldline, msg);
      if (next !== worldline) {
        worldline = next;
        saveWorld(localStorage, worldline);
      }
      remember(msg);
      if (msg.arm === "cards") applyCardDecision(msg);
      if (msg.arm === "tune") {
        if (msg.kind === "KEEP") audio.tuneKeep(msg.tune);
        else if (msg.kind === "ROLLBACK") audio.tuneRollback(msg.tune);
      }
      if (msg.arm === "music" && msg.kind === "KEEP") {
        if (songSkips > 0) songSkips -= 1;
        else audio.skip();
      }
      if (msg.arm === "rule") endPrimerWait();
      if (msg.fork) forkUntil = performance.now() + 1100;
      if (window.__lumenOnDecision) window.__lumenOnDecision(msg);
      if (msg.kind === "KEEP" && (msg.arm === "motif" || msg.arm === "scene" || msg.arm === "pals")) audio.keep();
      if (msg.kind === "ROLLBACK") rejectSpark = true;
      if ((msg.arm === "scene" || msg.arm === "pals") && (msg.kind === "KEEP" || msg.kind === "ROLLBACK")) {
        evoCue = msg.kind === "KEEP" ? "keep" : "rollback";
      }
    } else if (msg.op === "thing") {
      thingHud.show(msg);
    } else if (msg.op === "primer" && msg.status === "same") {
      endPrimerWait();
    } else if (msg.op === "err" && msg.why === "rewind") {
      showCue("Still this world");
    } else if (msg.op === "feel") {
      if (tunePort) tunePort.hear(msg);
    }
  };
  ws.onmessage = (ev) => {
    const perfT0 = perfMode ? performance.now() : 0;
    const text = ev && typeof ev.data === "string" ? ev.data : "";
    const stateAt = perfMode && text.includes('"op":"state"') ? performance.now() : 0;
    try {
      onMessage(ev);
    } finally {
      if (perfMode) {
        perfNote("msg", performance.now() - perfT0);
        const bytes = perfBytes(text);
        perfDownBytes += bytes;
        if (stateAt > 0) {
          perfStates += 1;
          perfStateBytes += bytes;
          perfStateTimes[perfStateN % perfStateTimes.length] = stateAt;
          perfStateN += 1;
        } else if (text.includes('"op":"chunk"')) {
          perfChunkBytes += bytes;
        } else {
          perfOtherBytes += bytes;
        }
      }
    }
  };
  ws.onclose = () => {
    connected = false;
    clearBootWatch();
    if (bootEl && !bootEl.hidden) {
      // No message yet: the boot file is still the truth. Keeping
      // bootLocal set here left the card on 还在启动 while the core
      // was still writing the next boot line.
      if (!bootSaw) bootLocal = false;
      showBoot("还在启动");
    }
    setTimeout(connect, 600);
  };
}

// The page's authority clock. A render frame that stalls no longer
// lowers the state rate: this timer keeps sending at TICK_HZ with the
// real elapsed time. perf mode keeps the virtual 60 Hz driver, whose
// tests advance one frame at a time.
function startTickClock() {
  if (perfMode || tickTimer) return;
  const period = 1000 / TICK_HZ;
  lastTickAt = performance.now();
  tickTimer = setInterval(() => {
    const now = performance.now();
    if (!connected || ws.readyState !== 1) { lastTickAt = now; return; }
    const dt = Math.max(0, Math.min(200, now - lastTickAt));
    lastTickAt = now;
    sendTick(dt);
    lastPump = now;
  }, period);
}

function sendTick(dtMs) {
  if (!connected || ws.readyState !== 1) return;
  if (paused && !waitStart) {
    const pauseText = JSON.stringify({
      op: "tick",
      jump: 0,
      slide: 0,
      lane: 0,
      skill: Math.max(0, Math.floor(skillBank)),
      combo: levelMaxCombo | 0,
      near: levelNear | 0,
      overtakes: levelOvertakes | 0,
      level: levelN | 0,
      hearts: runOver ? 0 : (hearts.hearts | 0),
      dt: 0,
      x: Number.isFinite(player[0]) ? Math.round(player[0] * 10) / 10 : 0,
      held: 0,
      assist: params.get("assist") === "0" ? 0 : 1,
      varjump: params.get("varjump") === "1" ? 1 : 0,
      wave: waveFlag(),
      wait: 1,
    });
    if (perfMode) perfUpBytes += perfBytes(pauseText);
    ws.send(pauseText);
    liveTickAt[liveTickN % liveTickAt.length] = performance.now();
    liveTickN += 1;
    return;
  }
  const dt = Math.max(0, Math.min(200, Math.round(Number(dtMs) || 0)));
  const tickText = JSON.stringify({
    op: "tick",
    jump: jumpQ,
    slide: slideQ,
    lane: laneQ,
    skill: Math.max(0, Math.floor(skillBank)),
    combo: levelMaxCombo | 0,
    near: levelNear | 0,
    overtakes: levelOvertakes | 0,
    level: levelN | 0,
    hearts: runOver ? 0 : (hearts.hearts | 0),
    dt,
    x: Number.isFinite(player[0]) ? Math.round(player[0] * 10) / 10 : 0,
    held: jumpHeld ? 1 : 0,
    assist: params.get("assist") === "0" ? 0 : 1,
    varjump: params.get("varjump") === "1" ? 1 : 0,
    wave: waveFlag(),
    wait: waitStart ? 1 : 0,
  });
  if (perfMode) perfUpBytes += perfBytes(tickText);
  ws.send(tickText);
  liveTickAt[liveTickN % liveTickAt.length] = performance.now();
  liveTickN += 1;
  jumpQ = 0;
  slideQ = 0;
  laneQ = 0;
}

// Headless Chrome pauses requestAnimationFrame while a test is only
// reading the page. The socket still has to move, and the probe has to
// publish, or a kept garden never shows up. A live frame updates
// lastPump; the test calls __lumenPump itself.
function pumpNet(now) {
  const dt = Math.min(0.1, Math.max(0.016, (now - lastPump) / 1000));
  lastPump = now;
  sendTick(dt * 1000);
  lerpScene(dt);
  publishProbe(now, true);
}

function stateGapSummary() {
  const span = Math.min(perfStateN, perfStateTimes.length);
  if (span < 2) return summarize(new Float32Array(0), 0);
  const start = perfStateN - span;
  const gaps = new Float32Array(span - 1);
  let prev = 0;
  for (let i = 0; i < span; i++) {
    const t = perfStateTimes[(start + i) % perfStateTimes.length];
    if (i > 0) gaps[i - 1] = Math.max(0, t - prev);
    prev = t;
  }
  return summarize(gaps, gaps.length);
}
function perfSnapshot() {
  const spanMs = Math.max(0, performance.now() - perfStartedAt);
  const heap = perfMode ? heapNow(window) : null;
  const snapshot = {
    spanMs,
    frames: summarize(perfSamples, Math.min(perfSampleN, perfSamples.length)),
    stages: {
      sim: summarize(perfSim, Math.min(perfSimN, perfSim.length)),
      render: summarize(perfRender, Math.min(perfRenderN, perfRender.length)),
      msg: summarize(perfMsg, Math.min(perfMsgN, perfMsg.length)),
      work: summarize(perfWork, Math.min(perfWorkN, perfWork.length)),
    },
    longtasks: { ...perfLate },
    heap: {
      available: perfHeapStart !== null && heap !== null,
      start: perfHeapStart || 0,
      end: heap || 0,
      growth: heap !== null && perfHeapStart !== null ? heap - perfHeapStart : 0,
    },
    states: perfStates,
    stateGaps: stateGapSummary(),
    bytes: {
      down: perfDownBytes,
      up: perfUpBytes,
      state: perfStateBytes,
      chunk: perfChunkBytes,
      other: perfOtherBytes,
      perState: perfStates ? perfStateBytes / perfStates : 0,
      perTick: perfStates ? (perfStateBytes + perfChunkBytes) / perfStates : 0,
    },
    frameWorkMs: window.__lumenFrameWork || 0,
    road: window.__lumenRoad || null,
    proto: window.__lumenPropCache || null,
    alloc: window.__lumenAlloc || null,
  };
  return snapshot;
}
let lastPerfPaint = 0;
function paintPerf() {
  if (!perfEl) return;
  perfEl.hidden = false;
  perfEl.textContent = formatPerf(perfSnapshot());
}
window.__lumenAlloc = presentStats;
window.__lumenShader = shaderStats;
window.__lumenSceneInfo = () => {
  const t = renderer && renderer.timing ? renderer.timing() : {};
  return {
    t: sceneT, dur: sceneDur, curve: sceneCurve,
    draws: t.draws, drawInstances: t.drawInstances, passCount: t.passCount,
    gpu: t.gpu, gpuP95: t.gpuP95, gpuExt: t.ext,
  };
};
window.__lumenPerf = () => perfSnapshot();
// Always-on arrival clocks, for a normal (non-perf) page run: the state
// and tick cadence with the tick timer independent of rAF (#150).
function summarizeThirds(gaps) {
  const out = [];
  for (let k = 0; k < 3; k++) {
    const lo = Math.floor((gaps.length * k) / 3);
    const hi = Math.floor((gaps.length * (k + 1)) / 3);
    out.push(summarize(gaps.subarray(lo, hi), hi - lo));
  }
  return out;
}
window.__lumenClock = () => {
  const span = Math.min(liveStateN, liveStateAt.length);
  const gaps = new Float32Array(Math.max(0, span - 1));
  const start = liveStateN - span;
  let prev = 0;
  for (let i = 0; i < span; i++) {
    const t = liveStateAt[(start + i) % liveStateAt.length];
    if (i > 0) gaps[i - 1] = Math.max(0, t - prev);
    prev = t;
  }
  const tspan = Math.min(liveTickN, liveTickAt.length);
  const tgaps = new Float32Array(Math.max(0, tspan - 1));
  const tstart = liveTickN - tspan;
  let tprev = 0;
  for (let i = 0; i < tspan; i++) {
    const t = liveTickAt[(tstart + i) % liveTickAt.length];
    if (i > 0) tgaps[i - 1] = Math.max(0, t - tprev);
    tprev = t;
  }
  const fspan = Math.min(liveFrameN, liveFrameAt.length);
  const fgaps = new Float32Array(Math.max(0, fspan - 1));
  const fstart = liveFrameN - fspan;
  let fprev = 0;
  for (let i = 0; i < fspan; i++) {
    const t = liveFrameAt[(fstart + i) % liveFrameAt.length];
    if (i > 0) fgaps[i - 1] = Math.max(0, t - fprev);
    fprev = t;
  }
  const s = renderer && renderer.timing ? renderer.timing() : {};
  return {
    states: liveStateN, ticks: liveTickN, hz: TICK_HZ,
    stateGaps: summarize(gaps, gaps.length),
    tickGaps: summarize(tgaps, tgaps.length),
    stateThirds: summarizeThirds(gaps),
    tickThirds: summarizeThirds(tgaps),
    scene: { draws: s.draws, drawInstances: s.drawInstances, passCount: s.passCount,
      gpu: s.gpu, gpuP95: s.gpuP95, gpuExt: s.ext, tier: s.tier, software: s.software },
    frame: summarize(fgaps, fgaps.length),
  };
};
window.__lumenPump = () => pumpNet(performance.now());
window.__lumenPublish = () => publishProbe(performance.now(), true);
window.__lumenQuality = () => (renderer && renderer.qualitySnapshot ? renderer.qualitySnapshot() : null);
window.__lumenSetQuality = (mode) => {
  if (renderer && renderer.setQualityMode) renderer.setQualityMode(mode);
  paintQuality();
  return window.__lumenQuality();
};
window.__lumenSetCombo = (n) => {
  combo = Math.max(0, n | 0);
  comboUntil = performance.now() + 8000;
  comboText = "×" + combo;
};

// One forced near-miss for a recording. side -1 or 1 picks the nudge
// direction. The cue is consumed on the next drawn frame unless hold is set.
window.__lumenForceNear = (opts) => {
  const cue = opts || {};
  window.__lumenForceNearCue = {
    side: cue.side < 0 ? -1 : 1,
    ahead: Number.isFinite(cue.ahead) ? cue.ahead : 1.4,
    hold: !!cue.hold,
  };
  return window.__lumenForceNearCue;
};

// Headless Chrome pauses animation frames. A few calls of the live frame
// keep the picture moving while a test is the only thing reading the page.
// scripts/perf-baseline.mjs drives a virtual 60 Hz clock. Headless
// Chrome throttles requestAnimationFrame to 20 Hz, so the intervals it
// reports are the browser's timer, not the work the game does. This
// hook runs one 16.67 ms frame at a time and lets the socket breathe
// between them.
window.__lumenPerfReset = () => {
  perfReset();
  shaderStats.compiles = 0;
  shaderStats.links = 0;
  return true;
};
window.__lumenDriveRun = (seconds, wishes) => new Promise((resolve) => {
  const span = Math.max(0.1, Number(seconds) || 1) * 1000;
  const list = Array.isArray(wishes) ? wishes.slice() : [];
  const t0 = performance.now();
  stepping = true;
  const tick = () => {
    const elapsed = performance.now() - t0;
    while (list.length && elapsed >= Number(list[0][0]) * 1000) {
      const say = list.shift();
      if (typeof say[1] === "string") window.__lumenSay(say[1], say[2] || "zh");
    }
    if (elapsed >= span) {
      stepping = false;
      publishProbe(performance.now(), true);
      requestAnimationFrame(frame);
      resolve({ elapsed, states: perfStates });
      return;
    }
    const frameT0 = performance.now();
    frame((lastNow || performance.now()) + 1000 / 60);
    if (renderer && renderer.gl) {
      try { renderer.gl.finish(); } catch { /* context lost */ }
    }
    perfNote("work", performance.now() - frameT0);
    setTimeout(tick, 16);
  };
  tick();
});
window.__lumenFrames = (n) => {
  const count = Math.max(0, Math.min(8, n | 0));
  let t = lastNow || performance.now();
  stepping = true;
  try {
    for (let i = 0; i < count; i++) {
      t += 1000 / 60;
      frame(t);
    }
  } finally {
    stepping = false;
  }
  publishProbe(performance.now(), true);
};

// Start the 180-frame bench window after the page is ready. Frames
// recorded while headless Chrome was still on the real clock are discarded.
window.__lumenBenchMark = () => {
  frameN = 0;
  frames.fill(0);
  lastNow = performance.now();
  if (benchEl) {
    benchEl.hidden = true;
    benchEl.textContent = "";
  }
};

// Real elapsed time for one drawn frame, without the vsync gap. Headless
// Chrome does not deliver animation frames, so the bench calls this.
window.__lumenTimeFrames = (n, sync) => {
  const count = Math.max(1, Math.min(60, n | 0));
  const samples = [];
  const pix = sync ? new Uint8Array(4) : null;
  stepping = true;
  try {
    for (let i = 0; i < count; i++) {
      const t0 = performance.now();
      frame(t0);
      if (renderer && renderer.gl) {
        if (pix) renderer.gl.readPixels(0, 0, 1, 1, renderer.gl.RGBA, renderer.gl.UNSIGNED_BYTE, pix);
        else renderer.gl.finish();
      }
      samples.push(performance.now() - t0);
    }
  } finally {
    stepping = false;
  }
  samples.sort((a, b) => a - b);
  const at = (q) => samples[Math.min(samples.length - 1, Math.floor(q * (samples.length - 1)))] || 0;
  const picture = renderer && renderer.timing ? renderer.timing() : {};
  return {
    n: samples.length,
    p50: at(0.5),
    p95: at(0.95),
    instances: Number(canvas.dataset.instances || 0),
    biome: canvas.dataset.biome || biomeName,
    tier: picture.tier || (canvas.dataset.tier || ""),
    work: picture.work,
    gpu: picture.gpu,
    gpuP50: picture.gpuP50,
    gpuP95: picture.gpuP95,
    gpuN: picture.gpuN,
    passes: picture.passes || {},
    gpuExt: picture.ext ? 1 : 0,
    fxaa: canvas.dataset.fxaa || "0",
    ao: canvas.dataset.ao || "0",
    grade: canvas.dataset.grade || "0",
    blur: canvas.dataset.blur || "0",
    hdr: canvas.dataset.hdr || "0",
  };
};

window.__lumenFramePeek = () => {
  const n = Math.min(frameN, frames.length);
  if (!n) return { n: 0 };
  const copy = Array.from(frames.subarray(0, n)).sort((a, b) => a - b);
  const at = (q) => copy[Math.min(n - 1, Math.floor(q * (n - 1)))] || 0;
  return {
    n,
    p50: at(0.5),
    p95: at(0.95),
    slow: copy.filter((v) => v > 22).length,
    head: copy.slice(0, 3),
    tail: copy.slice(-5),
  };
};

function restartHereOn() {
  try {
    return localStorage.getItem(RESTART_HERE_KEY) === "1";
  } catch {
    return false;
  }
}

function requestRestart(eventAt) {
  if (restartAt) return;
  restartAt = Number.isFinite(eventAt) && eventAt > 0 ? eventAt : performance.now();
}

function restart() {
  lawOffer = [];
  lawActive = [];
  lawChoice = -1;
  if (lawsEl) paintLaws();
  const plan = restartPlan(restartHereOn(), levelN, formN);
  const fromHere = !!plan.resume;
  const venue = venueId(params.get("venue")) ? params.get("venue") : "";
  const moodPick = params.get("mood") && MOODS.has(params.get("mood")) ? params.get("mood") : "";
  const keptBiome = record.biome;
  const keptMood = record.mood;
  const keptSpec = record.spec;
  freshRun = true;
  if (booted) {
    record = {
      level: plan.level,
      form: plan.form,
      points: 0,
      grade: 1,
      bank: 0,
      bestLevel: record.bestLevel,
      bestPoints: record.bestPoints,
      bestMeters: record.bestMeters || 0,
      bestCombo: record.bestCombo | 0,
      cleanRuns: record.cleanRuns | 0,
      crests: record.crests | 0,
      mult: 1,
      biome: fromHere && !venue ? keptBiome : (venue || "garden"),
      spec: fromHere && !venue ? keptSpec : null,
      mood: fromHere && !moodPick ? keptMood : (moodPick || "day"),
      playerWins: record.playerWins | 0,
      rivalWins: record.rivalWins | 0,
      bestStreak: record.bestStreak | 0,
    };
    writeRecord();
    paintRecord();
  }
  carry = null;
  toastQ.length = 0;
  lastCue = "";
  toastUntil = 0;
  showCue(fromHere ? paceLevel(plan.level) : zh(LANG, "fromStart", "From the start"));
  resetLocal();
  if (fromHere) {
    levelN = plan.level;
    formN = plan.form;
    if (paceEl) paceEl.textContent = paceText(levelN);
  }
  if (input.quiet) input.quiet();
  jumpHeld = 0;
  poseHold = false;
  snapshotBest();
  paintHearts();
  paintAgainReady(performance.now());
  if (connected && ws && ws.readyState === 1) {
    const again = {
      op: "restart",
      seed,
      wave: waveFlag(),
      evolver: evolverFlag(params),
      daily: dailyFlag(params),
      bench: params.has("bench") ? 1 : 0,
      risk: riskFlag(),
      kids: kidsFlag(),
    };
    if (fromHere) {
      again.resume = {
        level: plan.resume.level,
        form: plan.resume.form,
        points: 0,
        biome: record.biome,
        mood: record.mood,
      };
      if (record.spec && record.spec.recipe === "mix") again.resume.spec = record.spec;
    }
    if (params.get("venue")) again.venue = params.get("venue");
    if (params.get("mood")) again.mood = params.get("mood");
    ws.send(JSON.stringify(again));
  }
}

let probeAt = 0;
function publishProbe(now, force) {
  // The DOM probe is for tests and screenshots. Writing ~40 dataset
  // fields plus the mapped arrays every frame was pure churn; keep the
  // test hooks exact and publish the picture at 10 Hz in live play.
  const at = Number.isFinite(now) ? now : performance.now();
  if (!force && at - probeAt < 100) return;
  probeAt = at;
  const root = document.documentElement;
  root.dataset.sky = sceneView.sky.map((n) => n.toFixed(2)).join(",");
  root.dataset.flower = sceneView.flower;
  root.dataset.alive = "1";
  root.dataset.light = sceneView.light.toFixed(2);
  window.__lumen = {
    style: styleBucket,
    laws: { offer: lawOffer.map((c) => c.id), active: lawActive.map((c) => c.id), choice: lawChoice },
    sky: sceneTarget.sky.slice(),
    ground: sceneTarget.ground.slice(),
    flower: sceneTarget.flower,
    density: sceneTarget.density,
    light: sceneTarget.light,
    viewSky: sceneView.sky.slice(),
    alive: true,
    motif: window.__lumen && window.__lumen.motif,
    scene: window.__lumen && window.__lumen.scene,
    gardenScene: window.__lumen && window.__lumen.scene,
    biome: biomeName,
    biomeLabel: currentBiomeLabel(),
    world: biomeName,
    mood: moodName,
    biomePinned,
    wishPinned,
    via: window.__lumen && window.__lumen.via,
    chunks: window.__lumen && window.__lumen.chunks,
    cues: gardenNotes.map((row) => row.cue),
    pals: pals.map((row) => row.name),
    hero: hero.plan,
    provider,
    model: modelName,
  };
  root.dataset.pals = pals.map((row) => row.name).join(",");
  root.dataset.hero = hero.plan || "keeper";
  root.dataset.provider = provider;
  root.dataset.loot = loot;
  root.dataset.points = String(Math.max(0, Math.floor(player[6])));
  root.dataset.grade = gradeLabel(grade).split(" ")[0];
  root.dataset.bank = String(gradeBank);
  root.dataset.speed = String(rules.speed);
  root.dataset.level = String(levelN);
  root.dataset.mult = String(runMult);
  root.dataset.combo = String(combo);
  root.dataset.biomeLabel = currentBiomeLabel();
  paintWorldBadge();
  root.dataset.biome = biomeName;
  root.dataset.mood = moodName;
  root.dataset.biomePinned = biomePinned ? "1" : "0";
  root.dataset.wishPinned = wishPinned ? "1" : "0";
  root.dataset.banner = evoEl && !evoEl.hidden ? evoEl.textContent : "";
  root.dataset.goal = Number.isFinite(levelGoal) ? levelGoal.toFixed(1) : "";
  root.dataset.props = props.join(",");
  root.dataset.sun = sunHide ? "off" : props.includes("sun") ? "on" : "soft";
  root.dataset.shown = shownToys.map((toy) => toy.name).join(",");
  root.dataset.ward = wardReady ? "1" : "0";
  root.dataset.gear = String(gearTier());
  root.dataset.best = String(record.bestLevel);
  root.dataset.bend = bend.toFixed(2);
  const markWord = document.getElementById("mark-word");
  const saidBody = document.getElementById("said-body");
  root.dataset.mark = markEl && !markEl.hidden ? (markWord ? markWord.textContent : markEl.textContent) : "";
  root.dataset.g = String(rules.g);
  root.dataset.air = String(rules.air || 0);
  root.dataset.magnet = String(rules.magnet || 0);
  root.dataset.cards = cardBook.equipped.join(",");
  root.dataset.owned = CARD_ORDER.filter((id) => cardBook.owned.has(id)).join(",");
  root.dataset.chat = saidRows.join(" | ");
  root.dataset.said = saidEl && !saidEl.hidden ? (saidBody ? saidBody.textContent : saidEl.textContent) : "";
  root.dataset.flyers = String(pieces.reduce((n, q) => n + (q[0] === 8 ? 1 : 0), 0));
  root.dataset.poppers = String(pieces.reduce((n, q) => n + (q[0] === 9 ? 1 : 0), 0));
  root.dataset.rivals = String(pieces.reduce((n, q) => n + (q[0] === 10 ? 1 : 0), 0));
  root.dataset.x = Number.isFinite(player[0]) ? player[0].toFixed(1) : "";
  let rivalAhead = "";
  let rivalLook = "";
  let rivalDist = 1e9;
  for (let i = 0; i < pieces.length; i++) {
    const q = pieces[i];
    if (q[0] !== 10) continue;
    const d = q[1] - player[0];
    if (d > -6 && d < rivalDist) {
      rivalDist = d;
      rivalAhead = q[1].toFixed(1);
      rivalLook = String(Math.round(q.length > 6 ? q[6] : 0));
    }
  }
  root.dataset.rivalx = rivalAhead;
  root.dataset.rivallook = rivalLook;
  root.dataset.hearts = String(hearts.hearts | 0);
  root.dataset.over = runOver ? "1" : "0";
  root.dataset.place = raceEl && !raceEl.hidden ? raceEl.dataset.place || "" : "";
  root.dataset.gap = raceEl && !raceEl.hidden ? raceEl.textContent : "";
  root.dataset.wins = playerWins + "-" + rivalWins;
}

let stepping = false;

function pictureTier() {
  const snap = renderer && renderer.qualitySnapshot && renderer.qualitySnapshot();
  const tier = snap && snap.tier;
  if (tier === "low" || tier === "medium" || tier === "high") return tier;
  return "low";
}

function holdFreeze(kind, now) {
  const graded = kind === "light" || kind === "medium" || kind === "heavy" || kind === "slow";
  if (graded && (catching || reduced || pictureTier() === "low")) return;
  const next = armFreeze(freezeLeft, kind);
  if (!(next > freezeLeft)) return;
  freezeLeft = next;
  freezeMark = now;
  freezeOwed = 0;
  heldInput = [];
  catching = false;
  replayCursor = 0;
}

// One success moment. The table picks the pause, the shake, the punch,
// and the flash. Gate and combo cap take the slow window instead of the
// short heavy pause. A freeze that is already running does not grow.
function noteGrade(event, now) {
  const g = gradeEvent(event);
  const tier = pictureTier();
  const slow = g.slow && !reduced && tier !== "low";
  holdFreeze(slow ? "slow" : g.name, now);
  if (!reduced && tier !== "low") gradeTraumaAmt = Math.max(gradeTraumaAmt, g.trauma);
  if (!reduced) {
    if (!gradeZoom || g.zoom >= gradeZoom.amp) {
      gradeZoom = { amp: g.zoom, inn: g.zoomIn, out: g.zoomOut };
    }
  }
  gradeFlash = Math.max(gradeFlash, g.flash);
}

let flashShown = "";
function paintHitFlash() {
  if (!flashEl) return;
  const low = pictureTier() === "low";
  const halo = feverEnabled && flow.on && (low || reduced) && !(flashAmt > 0.02);
  if (flashAmt > 0.02) {
    flashShown = "flash";
    flashEl.hidden = false;
    flashEl.classList.remove("on");
    flashEl.classList.toggle("halo", halo);
    flashEl.style.background = "rgba(255, 236, 190, " + (0.4 * flashAmt).toFixed(3) + ")";
  } else if (halo) {
    if (flashShown === "halo") return;
    flashShown = "halo";
    flashEl.hidden = false;
    flashEl.classList.remove("on");
    flashEl.classList.add("halo");
    flashEl.style.background = "";
  } else {
    if (flashShown === "off") return;
    flashShown = "off";
    flashEl.hidden = true;
    flashEl.classList.remove("on");
    flashEl.classList.remove("halo");
    flashEl.style.background = "";
  }
}

let dangerShown = "";
function paintDanger(now) {
  if (!dangerEl) return;
  const tier = pictureTier();
  const amt = tier === "low" && !reduced ? dangerVignette(hearts.hearts, now / 1000, { reduced }) : 0;
  if (!(amt > 0)) {
    if (dangerShown === "0") return;
    dangerShown = "0";
    dangerEl.hidden = true;
    dangerEl.style.opacity = "";
    return;
  }
  const shown = amt.toFixed(3);
  if (dangerShown === shown) return;
  dangerShown = shown;
  dangerEl.hidden = false;
  dangerEl.style.opacity = shown;
}

function frame(now) {
  liveFrameAt[liveFrameN % liveFrameAt.length] = now;
  liveFrameN += 1;
  if (!stepping) requestAnimationFrame(frame);
  const perfFrameT0 = perfMode ? performance.now() : 0;
  // Checked before this frame's work. Messages queued during a long
  // frame are applied first, so a slow paint does not look like silence.
  if (connected && bootSaw && heardAt && document.visibilityState !== "hidden"
      && now - heardAt > HEARD_STALL_MS && ws && ws.readyState === 1) {
    heardAt = now;
    try { ws.close(); } catch { /* already closing */ }
  }
  // A backwards stamp (a stepped probe, a hidden tab) must not dig a
  // hole in the accumulator. That hole used to freeze the runner.
  const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
  lastNow = now;
  frames[frameN % frames.length] = dt * 1000;
  frameN++;
  if (perfMode) perfSampleN = perfPush(perfSamples, perfSampleN, dt * 1000);
  if (renderer && frameN > 48 && frameN % 20 === 0) {
    renderer.noteFrameTime(frames, Math.min(frameN, frames.length));
  }
  latency.closePaint(now);
  const inp = input.consume();
  if (waitStart && alive) {
    const r = readyStep(waitStart, inp, readyClicked);
    readyClicked = false;
    if (r.start) {
      waitStart = false;
      audio.unlock();
      if (readyEl) readyEl.hidden = true;
      document.documentElement.dataset.ready = "go";
      // The first move only starts the run.
      inp.jump = 0;
      inp.slide = 0;
      inp.lanes = [];
      inp.held = 0;
    }
  }
  const laneEvents = Array.isArray(inp.lanes) ? inp.lanes : [];
  jumpHeld = inp.held ? 1 : 0;
  if (inp.jump || inp.slide || laneEvents.length || inp.restart) audio.unlock();
  if (inp.jump) latency.arm("jump", inp.jumpAt, now);
  if (inp.slide) latency.arm("slide", inp.slideAt, now);
  if (laneEvents.length) latency.arm("lane", inp.laneAt, now);
  if (inp.restart) requestRestart(inp.restartAt || now);
  const perfSimStart = perfMode ? performance.now() : 0;
  if (restartAt) {
    const at = restartAt;
    restartAt = 0;
    latency.arm("restart", at, now);
    restart();
    jumpHeld = 0;
    latency.markSim("restart", now);
  } else if (!paused && alive && !runOver && !poseHold && !waitStart) {
    // A hit freezes the prediction. Input waits with a timestamp and the
    // server tick below still goes out, so the core keeps its own clock.
    const pstep = stepPortal(portal, dt * 1000);
    if (pstep.switched && pstep.target) {
      biomeName = pstep.target.id;
      biomeSpec = pstep.target.spec;
      moodName = pstep.target.mood;
      player[11] = Math.max(player[11], 1.6);
      present.snap(poseFrom(player), pieces);
      if (pstep.target.enteringOtherworld) {
        owRun = createOtherworldRun(pstep.target.id);
      } else {
        if (owRun && owRun.completed) {
          returnBuff = createReturnBuff(owRun.reward, owRun.rewardS);
          if (returnBuff.kind === "shield") wardReady = true;
        }
        owRun = null;
      }
      sendPortal(pstep.target);
      audio.portalEmerge();
      const extraBanner = pstep.target.enteringOtherworld && owRun
        ? otherworldObjectiveBanner(owRun.biomeId, 0, owRun.goal, LANG)
        : (returnBuff && returnBuff.active ? returnBuffLabel(returnBuff, LANG) : portalBanner(pstep.target, LANG));
      showCue(extraBanner || portalBanner(pstep.target, LANG));
    }
    const pvis = portalVisual(portal);
    paintPortal(pvis);
    if (freezeLeft > 0) {
      freezeOwed += dt;
      if (inp.jump) { heldInput.push({ kind: "jump", at: freezeOwed }); }
      if (inp.slide) { heldInput.push({ kind: "slide", at: freezeOwed }); }
      for (let li = 0; li < laneEvents.length; li++) {
        heldInput.push({ kind: "lane", at: freezeOwed, lane: laneEvents[li].dir });
      }
      freezeLeft = tickFreeze(freezeLeft, dt);
      if (freezeLeft === 0) {
        acc = planCatchup(acc, freezeOwed, DT).acc;
        freezeOwed = 0;
        catching = true;
      }
    } else if (pvis.freezeSim) {
      acc = 0;
    } else {
      if (inp.jump) { pressJump(player, rules["jump-buffer"]); jumpQ = 1; }
      if (inp.slide) { pressSlide(player, rules["slide-buffer"]); slideQ = 1; latency.markSim("slide", now); }
      for (let li = 0; li < laneEvents.length; li++) {
        pressLane(player, laneEvents[li].dir);
        laneQ = laneEvents[li].dir;
        if (li === 0) latency.markSim("lane", now);
      }
      acc = Math.min(catching ? 0.45 : 0.25, Math.max(0, acc + dt));
    }
    let guard = 0;
    // Stay on the road that has been sent. Stepping past it draws an
    // empty track, and once past the end the picture would not come back.
    const roadStop = roadEnd > 24 ? roadEnd - 10 : Infinity;
    const roadScaleNow = supply.step(roadStop, player[0], dt * 1000);
    // Stopping the whole step at the end of the sent road froze a jump
    // in the air until the next chunk arrived. Keep falling, and do not
    // run past the road that has actually been sent.
    while (!(freezeLeft > 0) && !pvis.freezeSim && acc >= DT && guard < (catching ? CATCH_CAP : 4)) {
      if (catching) {
        const queued = takeDue(heldInput, replayCursor, DT);
        heldInput = queued.rest;
        for (let qi = 0; qi < queued.due.length; qi++) {
          const evq = queued.due[qi];
          if (evq.kind === "jump") { pressJump(player, rules["jump-buffer"]); jumpQ = 1; }
          else if (evq.kind === "slide") { pressSlide(player, rules["slide-buffer"]); slideQ = 1; latency.markSim("slide", now); }
          else if (evq.kind === "lane") { pressLane(player, evq.lane); laneQ = evq.lane; latency.markSim("lane", now); }
        }
      }
      const before = player[2];
      const wasY = player[1];
      const preVy = player[2];
      const wasSlide = player[3] > 0;
      const curSurface = (biomeSpec && biomeSpec.surface) || "grass";
      const scoreBefore = player[6];
      hearts = heartsTick(hearts, DT);
      // Clamp inside the step, before the floor is sampled. Rewinding x
      // afterwards left the body on a hill it had not reached.
      if (feverEnabled) applyFlow(flowTick(flow, DT, true));
      const preX = player[0];
      const preLx = player[9];
      const preFloor = roadHeight(preX, pieces);
      present.note(poseFrom(player), pieces);
      const magnetWas = rules.magnet;
      const buffTick = returnBuff ? tickReturnBuff(returnBuff, DT) : null;
      if (buffTick && buffTick.active && buffTick.kind === "shield") wardReady = true;
      const feverPull = (feverEnabled && flow.on) || !!(buffTick && buffTick.active && (buffTick.kind === "magnet" || buffTick.kind === "starlight"));
      if (feverPull) rules.magnet = Math.max(feverMagnet(magnetWas, true), 2.4);
      const ev0 = step(player, pieces, rules, DT, roadStop, jumpHeld, roadScaleNow);
      if (feverPull) rules.magnet = magnetWas;
      const jumped = before <= 0 && player[2] > 0;
      const landed = wasY > player[1] + 0.2 && player[2] === 0 && player[5] > 0;
      const relocated = Math.abs(player[0] - preX) > 0.75;
      if (ev0 === "oops" || ev0 === "bump" || jumped || landed || relocated) present.snap(poseFrom(player), pieces);
      else present.commit(poseFrom(player));
      motifHud.maybeCue(player[0]);
      const wasWard = wardReady;
      const ward = wardStep(wardReady, wardLeft, ev0, DT);
      wardReady = ward.ready;
      wardLeft = ward.left;
      let ev = ev0;
      if (ward.held) {
        player[6] = scoreBefore;
        player[12] = 0;
        ev = "ok";
        showCue("Shield held");
        audio.ward();
        spark = "ward";
        musicShield = true;
      } else if (!wasWard && wardReady) {
        showCue("Shield ready");
      }
      const curPan = lanePan(bodyLane(player), true);
      if (before <= 0 && player[2] > 0) {
        latency.markSim("jump", now);
        takeoffFrame = true;
        audio.jump({ surface: curSurface, pan: curPan });
      }
      if (!wasSlide && player[3] > 0) {
        const gSlide = roadGrade(player[0], pieces);
        const bonus = downhillSlideBonus(gSlide);
        if (bonus > 0) player[3] += bonus;
        audio.slide({ surface: curSurface, pan: curPan, downhill: bonus > 0 });
      } else if (wasSlide && player[3] <= 0 && player[2] <= 0) {
        slideEndFrame = true;
      }
      if (ev === "coin") {
        const riskTake = takeDaring(pieces);
        runCoins += countPaidCoins(pieces);
        if (owRun && !owRun.completed) {
          const owProg = noteOtherworldCollect(owRun, 1);
          if (owProg.completedNow) {
            showCue(otherworldObjectiveBanner(owRun.biomeId, owProg.collected, owProg.goal, LANG));
            if (startPortal(portal, { currentBiome: biomeName, pitX: player[0], pitLx: player[10], pitFloor: roadHeight(player[0], pieces), reduced })) {
              audio.portalFall();
            }
          }
        }
        const rareLoot = riskTake.n > 0
          ? (riskTake.worth >= 100 ? "gem" : "star")
          : (loot === "gem" || loot === "star" ? loot : "coin");
        noteGrade(rareLoot, now);
        audio.pickup(loot, gradeEvent(rareLoot).layers);
        spark = "coin";
        if (feverEnabled && lineCleared(pieces)) noteFlow("line");
        const worth = takeCoinWorth(pieces) || rules.worth;
        const payMult = feverEnabled && flow.on ? feverPickupMult(runMult, true) : runMult;
        const got = awardPickup(worth, combo, comboUntil, now, grade, gradeBank, payMult);
        combo = got.combo;
        comboUntil = got.comboUntil;
        player[6] += got.extra;
        skillBank += got.extra;
        if (got.combo > levelMaxCombo) levelMaxCombo = got.combo;
        if (got.combo > runBestCombo) runBestCombo = got.combo;
        if (got.combo > (record.bestCombo | 0)) record.bestCombo = got.combo;
        if (got.combo >= COMBO_HEART && !levelComboHeart && !hearts.over) {
          levelComboHeart = true;
          noteGrade("combo", now);
          const healed = heartsRecover(hearts, "combo");
          if (healed.recovered) {
            hearts = healed;
            pulseHearts();
            showCue("Heart back");
            noteGrade("heal", now);
            audio.rise(gradeEvent("heal").layers);
          } else {
            audio.cheer(gradeEvent("combo").layers);
          }
        }
        const rose = got.grade > grade;
        grade = got.grade;
        gradeBank = got.bank;
        comboText = got.text;
        showGain(got.text, got.combo >= 3);
        if (rose) celebrateGrade();
        if (riskTake.n > 0) {
          paySkill(daring(grade, gradeBank, runMult), true);
          noteFlow("daring");
          nearSlowLeft = Math.max(nearSlowLeft, NEAR_SLOW_S);
          showCue("Daring!");
        }
      }
      if (!ward.held && ev !== "bump" && ev !== "oops" && scanPraise()) {
        paySkill(praise(grade, gradeBank, runMult), false);
        noteFlow("nice");
        noteGrade("nice", now);
        audio.nice(gradeEvent("nice").layers);
        nearSpark = true;
      }
      if (ev === "spring") { audio.spring(); spark = "spring"; }
      if (ev === "bump" || ev === "oops") {
        let spared = false;
        if (ev === "bump" && feverEnabled && flow.on) {
          const hit = flowHit(flow, mercyOn, true);
          applyFlow(hit);
          spared = !hit.spendHeart;
        }
        if (spared) {
          showCue("Fever over");
        } else {
          stumble = 1500;
          player[5] = 1;
          if (ev === "oops") {
            const started = startPortal(portal, {
              currentBiome: biomeName,
              returnWorld: currentReturnWorld(),
              reduced,
              pitX: preX,
              pitLx: preLx,
              pitFloor: preFloor,
            });
            if (started) {
              paintPortal(portalVisual(portal));
              audio.portalFall();
              heldInput = [];
              acc = 0;
              break;
            }
            showCue("Back on the path");
            askNextCity();
          } else {
            showCue("Oops! Keep going");
          }
          audio.near();
          musicHit = true;
          if (ev === "bump") {
            holdFreeze("hit", now);
            const flashed = noteFlash(flashStamps, now);
            flashStamps = flashed.stamps;
            if (flashed.fire) flashAmt = 1;
            const next = heartsHit(hearts, false);
            const lost = next.heart;
            hearts = next;
            levelBumps += 1;
            if (lost) runHeartsLost += 1;
            grade = dropGrade(grade);
            gradeBank = 0;
            combo = 0;
            comboUntil = 0;
            paintChallenge();
            if (lost) hurtUntil = now + HEART_IFRAME * 1000;
            if (hearts.over) {
              acc = 0;
              settleOver();
              break;
            }
          }
        }
      }
      if (wasY > player[1] + 0.2 && player[2] === 0 && player[5] > 0) {
        const lInfo = classifyLanding(preVy);
        landImpactFrame = Math.max(landImpactFrame, lInfo.intensity);
        landTierFrame = lInfo.tier;
        audio.land({ ...lInfo, surface: curSurface, pan: curPan });
      }
      if (hearPoppers(pieces)) audio.pop();
      const nearHit = scanNear(now);
      if (nearHit) {
        paySkill(nearMiss(grade, gradeBank, runMult), false);
        noteFlow("near");
        levelNear += 1;
        runNear += 1;
        nearSpark = true;
        nearSideFrame = nearHit.side;
        nearSlowLeft = Math.max(nearSlowLeft, NEAR_SLOW_S);
        noteGrade("near", now);
        audio.near(gradeEvent("near").layers, { lane: bodyLane(player), side: nearHit.side });
      }
      const passes = scanOvertakes();
      for (let pass = 0; pass < passes; pass++) {
        paySkill(overtake(grade, gradeBank, runMult), false);
        noteFlow("overtake");
        levelOvertakes += 1;
        runOvertakes += 1;
        noteGrade("overtake", now);
        audio.nice(gradeEvent("overtake").layers);
      }
      maybeClearChallenge();
      noteJobs();
      player[5] = 1;
      acc -= DT;
      guard++;
      if (catching) replayCursor += DT;
      if (freezeLeft > 0) break;
    }
    if (!(acc >= DT)) {
      if (catching && heldInput.length) {
        for (let qi = 0; qi < heldInput.length; qi++) {
          const evq = heldInput[qi];
          if (evq.kind === "jump") { pressJump(player, rules["jump-buffer"]); jumpQ = 1; }
          else if (evq.kind === "slide") { pressSlide(player, rules["slide-buffer"]); slideQ = 1; latency.markSim("slide", now); }
          else if (evq.kind === "lane") { pressLane(player, evq.lane); laneQ = evq.lane; latency.markSim("lane", now); }
        }
        heldInput = [];
      }
      catching = false;
    }
    if (gradeFlash > 0) {
      const flashed = noteFlash(flashStamps, now);
      flashStamps = flashed.stamps;
      if (flashed.fire) flashAmt = Math.max(flashAmt, reduced ? Math.min(gradeFlash, 0.35) : gradeFlash);
      gradeFlash = 0;
    }
    prune();
  }
  if (perfMode) perfNote("sim", performance.now() - perfSimStart);
  if (perfMode) {
    sendAcc += dt;
    if (sendAcc >= 0.05) {
      const sent = sendAcc;
      sendAcc = 0;
      sendTick(sent * 1000);
      lastPump = now;
    }
  }
  if (freezeLeft === 0) stumble = Math.max(0, stumble - dt * 1000);
  if (freezeLeft === 0) flashAmt = Math.max(0, flashAmt - dt / 0.22);
  paintHitFlash();
  paintDanger(now);
  if (rewardUntil && now > rewardUntil) {
    rewardUntil = 0;
    document.documentElement.dataset.reward = "0";
    if (wardEl) wardEl.classList.remove("boost");
  }
  if (window.__forceSpec) {
    const forced = acceptSpec(window.__forceSpec);
    if (forced && forced.recipe === "mix") {
      biomeSpec = forced;
      biomeName = forced.id;
    }
  }
  const visDt = freezeLeft > 0 ? 0 : (nearSlowLeft > 0 ? dt * NEAR_SLOW_SCALE : dt);
  if (nearSlowLeft > 0) nearSlowLeft = Math.max(0, nearSlowLeft - dt);
  lerpScene(visDt);
  publishProbe(now);
  followSnap.speed = rules.speed;
  followSnap.level = levelN;
  followSnap.reduced = reduced;
  followSnap.combo = combo;
  followSnap.near = nearSpark;
  followSnap.hit = musicHit;
  followSnap.shield = musicShield;
  followSnap.phase = wavePhase;
  followSnap.fever = feverEnabled && !!flow.on;
  audio.follow(followSnap);
  musicHit = false;
  musicShield = false;
  audio.music(reduced);
  markRivalMoments();
  paintHearts();
  paintRace();
  window.__lumenFreeze = { left: freezeLeft, x: player[0] };
  paintAgainReady(now);
  if (renderer) {
    const perfRenderStart = perfMode ? performance.now() : 0;
    try {
      renderer.resize();
      const shown = present.frame(clampAlpha(acc, DT));
      window.__lumenShown = shown.pose;
      const drawNow = freezeLeft > 0 ? freezeMark : now;
      const drawPieces = present.pieces(pieces, shown.alpha);
      const drawPortal = portalVisual(portal);
      frameArgs.x = drawPortal.usePitPose ? drawPortal.pitX : shown.pose.x;
      frameArgs.y = drawPortal.usePitPose ? drawPortal.pitFloor : shown.pose.y;
      frameArgs.vy = drawPortal.active ? 0 : player[2];
      frameArgs.lx = drawPortal.usePitPose ? drawPortal.pitLx : shown.pose.lx;
      frameArgs.portal = drawPortal;
      frameArgs.owPhys = otherworldPhysicsAt(biomeName, drawNow / 1000, 96);
      frameArgs.slide = player[3];
      frameArgs.time = drawNow / 1000;
      frameArgs.now = drawNow;
      frameArgs.hearts = hearts.hearts | 0;
      frameArgs.gradeAdd = reduced ? 0 : gradeTraumaAmt;
      frameArgs.zoom = reduced ? null : gradeZoom;
      frameArgs.gapMs = freezeLeft > 0 ? 0 : dt * 1000;
      frameArgs.visible = document.visibilityState !== "hidden";
      frameArgs.event = spark;
      frameArgs.alive = true;
      frameArgs.speed = rules.speed;
      frameArgs.g = rules.g;
      frameArgs.pieces = drawPieces;
      frameArgs.near = nearSpark || !!window.__lumenForceNearCue;
      frameArgs.nearCue = window.__lumenForceNearCue || null;
      frameArgs.reject = rejectSpark;
      frameArgs.evo = evoCue;
      frameArgs.blink = 0;
      frameArgs.takeoff = takeoffFrame;
      frameArgs.landImpact = landImpactFrame;
      frameArgs.landTier = landTierFrame;
      frameArgs.slideEnd = slideEndFrame;
      frameArgs.nearSide = nearSideFrame;
      frameArgs.downhill = player[3] > 0 && roadGrade(player[0], pieces) < -0.015;
      frameArgs.onFootStrike = () => {
        audio.step({ surface: (biomeSpec && biomeSpec.surface) || "grass", pan: lanePan(bodyLane(player), true), speed: rules.speed });
      };
      frameArgs.pop = JUICE_ON.pop;
      frameArgs.scene = sceneView;
      frameArgs.stumble = stumble / 1500;
      frameArgs.goal = levelGoal;
      frameArgs.level = levelN;
      frameArgs.level0 = levelStart;
      frameArgs.biome = biomeName;
      frameArgs.mood = moodName;
      frameArgs.skybody = skyBody;
      frameArgs.sunuv = sunUv;
      frameArgs.propshift = propShift;
      frameArgs.spec = biomeSpec;
      frameArgs.fastBlend = fastBlendSeq;
      frameArgs.shown = shownToys;
      frameArgs.gear = gearTier();
      frameArgs.ward = wardReady ? 1 : Math.max(0, (WARD_WAIT - wardLeft) / WARD_WAIT);
      frameArgs.fork = forkUntil > now ? (forkUntil - now) / 1100 : 0;
      frameArgs.fever = feverEnabled && !!flow.on;
      frameArgs.cape = trailLook(meta);
      frameArgs.hue = hue;
      frameArgs.reduced = reduced;
      frameArgs.combo = combo;
      frameArgs.duel = duel;
      frameArgs.pals = pals;
      frameArgs.hero = hero;
      frameArgs.heroStyle = heroStyle;
      frameArgs.heroEdsl = heroEdslSpec;
      frameArgs.bend = bend;
      frameArgs.loot = loot;
      frameArgs.seed = seed;
      frameArgs.props = props;
      frameArgs.sunHide = sunHide;
      frameArgs.thingChunks = thingChunks;
      renderer.frame(frameArgs);
      if (perfMode) perfNote("render", performance.now() - perfRenderStart);
    } catch (err) {
      window.__lumenErr = String(err && err.stack || err);
      console.error(err);
    }
    spark = "";
    nearSpark = false;
    landImpactFrame = 0;
    landTierFrame = "";
    slideEndFrame = false;
    nearSideFrame = 0;
    gradeTraumaAmt = 0;
    gradeZoom = null;
    if (window.__lumenForceNearCue && !window.__lumenForceNearCue.hold) window.__lumenForceNearCue = null;
    rejectSpark = false;
    evoCue = "";
    duel = "";
  }
  if (toastQ.length && now >= toastUntil && !waitStart) {
    toastEl.hidden = false;
    toastEl.textContent = toastQ.shift();
    toastEl.classList.remove("show");
    void toastEl.offsetWidth;
    toastEl.classList.add("show");
    toastUntil = now + 1700;
  } else if (!toastQ.length && toastUntil && now > toastUntil + 200) {
    toastEl.hidden = true;
    toastUntil = 0;
  }
  if (bannerUntil && performance.now() > bannerUntil && !window.__lumenHoldBanner) {
    if (evoEl) evoEl.hidden = true;
    bannerUntil = 0;
  }
  if (multEl) {
    if (runMult < 2) {
      if (!multEl.hidden) multEl.hidden = true;
    } else {
      const multLabel = "×" + runMult;
      const reveal = multEl.hidden;
      if (reveal) multEl.hidden = false;
      if (reveal || multEl.textContent !== multLabel) {
        multEl.textContent = multLabel;
        multEl.classList.remove("pop");
        void multEl.offsetWidth;
        multEl.classList.add("pop");
      }
    }
  }
  if (combo >= 2 && now < comboUntil) {
    comboEl.hidden = false;
    comboEl.textContent = comboText || ("×" + combo);
    comboEl.classList.toggle("hot", combo >= 3);
  } else if (!comboEl.hidden) {
    comboEl.hidden = true;
    comboEl.classList.remove("hot");
  }
  if (!(gainText && now < gainUntil) && gainEl && !gainEl.hidden) {
    gainEl.hidden = true;
    gainText = "";
  }
  const shown = Math.max(0, Math.floor(player[6]));
  if (scoreEl.textContent !== String(shown)) {
    scoreEl.textContent = String(shown);
    scoreEl.classList.remove("pop");
    void scoreEl.offsetWidth;
    scoreEl.classList.add("pop");
    lastShown = String(shown);
  }
  if (gradeEl) {
    const label = gradeShown(grade);
    if (gradeEl.textContent !== label) gradeEl.textContent = label;
  }
  if (paceEl) {
    const paceN = Math.round(rules.speed);
    const paceLabel = paceText(levelN);
    const span = levelGoal - levelStart;
    const along = span > 1 ? Math.max(0, Math.min(1, (player[0] - levelStart) / span)) : 0;
    if (goalFill) goalFill.style.width = (along * 100).toFixed(1) + "%";
    if (booted && paceN > Math.round(feltSpeed)) {
      showCue("Faster!");
      audio.rise();
      paceEl.classList.remove("pop");
      void paceEl.offsetWidth;
      paceEl.classList.add("pop");
    }
    feltSpeed = rules.speed;
    if (paceEl.textContent !== paceLabel) paceEl.textContent = paceLabel;
  }
  if (speedEl) {
    const speedLabel = speedText(liveMps());
    if (speedEl.textContent !== speedLabel) speedEl.textContent = speedLabel;
  }
  paintWard();
  syncRecord();
  paintMeter();
  if (showStats && frameN % 20 === 0) paintStats();
  if (perfMode && (lastPerfPaint === 0 || now - lastPerfPaint >= 500)) { lastPerfPaint = now; paintPerf(); }
  if (frameN % 30 === 0) paintQuality();
  if (benchMode && frameN === 180) finishBench();
  takeoffFrame = false;
  if (perfMode) {
    // Whole-frame CPU work. A real 60 Hz tab shows max(work, vsync);
    // a headless tab uses this as the frame-time baseline.
    const work = performance.now() - perfFrameT0;
    window.__lumenFrameWork = work;
    perfNote("work", work);
  }
}

function snapshotBest() {
  bestAtStart = {
    points: record.bestPoints | 0,
    level: record.bestLevel | 0,
    combo: record.bestCombo | 0,
    mult: record.mult | 1,
    meters: record.bestMeters || 0,
  };
}

function nearestRival() {
  let best = null;
  let dist = 1e9;
  for (let i = 0; i < pieces.length; i++) {
    const q = pieces[i];
    if (q[0] !== 10) continue;
    const mid = q[1] + (q[2] || 0) * 0.5;
    const d = Math.abs(mid - player[0]);
    if (d < dist) {
      dist = d;
      best = q;
    }
  }
  return best;
}

function pulseHearts() {
  heartsShown = -1;
  if (!heartsEl) return;
  heartsEl.classList.remove("back");
  void heartsEl.offsetWidth;
  heartsEl.classList.add("back");
}

function paintHearts() {
  if (!heartsEl) return;
  const n = Math.max(0, Math.min(HEARTS_MAX, hearts.hearts | 0));
  if (n === heartsShown && heartsEl.childElementCount === HEARTS_MAX) return;
  heartsShown = n;
  heartsEl.setAttribute("aria-label", n + (n === 1 ? " heart" : " hearts"));
  heartsEl.replaceChildren();
  for (let i = 0; i < HEARTS_MAX; i++) {
    const bit = document.createElement("span");
    bit.textContent = i < n ? "♥" : "♡";
    if (i >= n) bit.className = "gone";
    heartsEl.appendChild(bit);
  }
}

function paintRace() {
  if (!raceEl) return;
  if (runOver) {
    if (!raceEl.hidden) raceEl.hidden = true;
    return;
  }
  const q = nearestRival();
  if (!q) {
    if (!raceEl.hidden) raceEl.hidden = true;
    lastPlace = 0;
    return;
  }
  const read = raceRead(player[0], q[1] + (q[2] || 0) * 0.5);
  raceEl.hidden = false;
  raceEl.dataset.place = String(read.place);
  const text = (read.place === 1 ? "1st" : "2nd") + "  " + read.label;
  if (raceEl.textContent !== text) raceEl.textContent = text;
  if (read.place === 2 && lastPlace !== 2) {
    showCue("Rival ahead");
    duel = "ahead";
    q.flare = "surge";
  } else if (read.place === 1 && lastPlace === 2) {
    showCue("Overtake boost");
    duel = "pass";
    q.flare = "pass";
  }
  lastPlace = read.place;
}

function markRivalMoments() {
  for (let i = 0; i < pieces.length; i++) {
    const q = pieces[i];
    if (q[0] !== 10) continue;
    const lane = q.length > 5 ? q[5] : 1;
    const x = q[1];
    const prev = q._x;
    q._x = x;
    const prevLane = q._lane;
    q._lane = lane;
    let flare = "";
    if (prevLane !== undefined && prevLane !== lane) flare = "surge";
    else if ((q[7] || 0) >= 2.4 && !q._surged) {
      q._surged = 1;
      flare = "surge";
    }
    if (prev !== undefined) {
      const mid = x + (q[2] || 0) * 0.5;
      for (let j = 0; j < pieces.length; j++) {
        const o = pieces[j];
        const k = o[0];
        const ol = o.length > 5 ? o[5] : -1;
        if (ol >= 0 && ol !== lane) continue;
        const ox = o[1];
        if (k === 5 && Math.abs(ox + (o[2] || 0) * 0.5 - mid) < 0.7) {
          const key = ox.toFixed(1);
          if (q._coin !== key) {
            q._coin = key;
            flare = "coin";
          }
        }
        if ((k === 3 || k === 4 || k === 7) && prev >= ox && x < ox) flare = "clear";
      }
    }
    if (flare) q.flare = flare;
  }
}

function writeMeta() {
  if (!booted) return;
  try {
    meta = saveMeta(localStorage, meta);
  } catch {
    /* a private window can refuse the save */
  }
}

function noteLumen() {
  if ((grade | 0) < 5 || meta.lumen) return;
  meta = { ...meta, lumen: true };
  writeMeta();
  toastQ.push(zh(LANG, "mileLumen", "First Lumen"));
}

function noteLevelMile() {
  const prev = meta.levels | 0;
  const next = Math.min(9999, prev + 1);
  if (next === prev) return;
  meta = { ...meta, levels: next };
  writeMeta();
  if (prev < 10 && next >= 10) toastQ.push(zh(LANG, "mileLevels", "Levels 10", 10));
  if (prev < 30 && next >= 30) toastQ.push(zh(LANG, "mileLevels", "Levels 30", 30));
}

function runStats() {
  return {
    coins: runCoins | 0,
    near: runNear | 0,
    overtakes: runOvertakes | 0,
    levels: runLevels | 0,
    heartsLost: runHeartsLost | 0,
  };
}

function noteJobs() {
  const rows = jobProgress(todayJobs, runStats());
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row.done || jobToasted.has(row.id)) continue;
    jobToasted.add(row.id);
    toastQ.push((LANG === "zh" ? "做到了 · " : "Done · ") + jobLabel(row, LANG));
  }
}

function noteDaily(score) {
  if (!dailyOn) {
    dailyShown = null;
    return;
  }
  const day = utcDay(new Date());
  const best = betterDaily(readDaily(localStorage, day), {
    points: score,
    meters: player[0],
    level: levelN,
  });
  const streak = noteStreak(readStreak(localStorage), day);
  try {
    writeDaily(localStorage, day, best);
    writeStreak(localStorage, streak);
  } catch {
    /* a private window can refuse the day's record */
  }
  dailyShown = { best, streak };
}

function grantRunDust(score) {
  const rows = jobProgress(todayJobs, runStats());
  let done = 0;
  for (let i = 0; i < rows.length; i++) if (rows[i].done) done += 1;
  const before = meta.earned | 0;
  meta = addDust(meta, grantDust(score, done));
  writeMeta();
  if (before < 50 && meta.earned >= 50) toastQ.push(zh(LANG, "mileDust", "Stardust 50"));
}

function jobCardLine(row) {
  const name = jobLabel(row, LANG);
  const mark = row.done
    ? (LANG === "zh" ? "做到了" : "Done")
    : (row.have | 0) + "/" + (row.need | 0);
  return tierWord(row.tier, LANG) + " · " + name + " · " + mark;
}

function paintTrails() {
  if (!trailPickEl) return;
  trailPickEl.hidden = false;
  trailPickEl.replaceChildren();
  const title = document.createElement("p");
  title.className = "trail-title";
  title.textContent = zh(LANG, "trailPick", "Trail");
  trailPickEl.appendChild(title);
  for (let i = 0; i < TRAILS.length; i++) {
    const row = TRAILS[i];
    const owned = meta.owned.includes(row.id);
    const btn = document.createElement("button");
    btn.type = "button";
    const name = LANG === "zh" ? row.zh : row.en;
    btn.textContent = owned || row.cost <= 0 ? name : name + " " + row.cost;
    if (meta.trail === row.id) btn.className = "on";
    btn.disabled = !owned && meta.dust < row.cost;
    btn.addEventListener("click", () => {
      const next = buyTrail(meta, row.id);
      if (next === meta) return;
      meta = next;
      writeMeta();
      paintGrowth();
    });
    trailPickEl.appendChild(btn);
  }
}

function paintGrowth() {
  if (overDailyEl) {
    if (!dailyOn || !dailyShown) {
      overDailyEl.hidden = true;
      overDailyEl.textContent = "";
    } else {
      const best = dailyShown.best.points | 0;
      const days = dailyShown.streak.streak | 0;
      overDailyEl.hidden = false;
      overDailyEl.textContent = zh(LANG, "dailyBest", "Today's best " + best, best)
        + " · "
        + zh(LANG, "dailyDays", days + " days", days);
    }
  }
  if (overJobsEl) {
    const rows = jobProgress(todayJobs, runStats());
    const lines = [zh(LANG, "jobHead", "Today")];
    for (let i = 0; i < rows.length; i++) lines.push(jobCardLine(rows[i]));
    if (meta.lumen) lines.push(zh(LANG, "mileLumen", "First Lumen"));
    if ((meta.levels | 0) > 0) lines.push(zh(LANG, "mileLevels", "Levels " + (meta.levels | 0), meta.levels | 0));
    if ((meta.earned | 0) >= 50) lines.push(zh(LANG, "mileDust", "Stardust 50"));
    overJobsEl.hidden = false;
    overJobsEl.textContent = lines.join("\n");
  }
  if (overDustEl) {
    const n = meta.dust | 0;
    overDustEl.hidden = false;
    overDustEl.textContent = zh(LANG, "dustLine", "Stardust " + n, n);
  }
  paintTrails();
}

function paintOver(best) {
  if (!overEl) return;
  const score = Math.max(0, Math.floor(player[6]));
  const bestMult = Math.max(1, runMult | 0, runBestCombo | 0);
  if (overScoreEl) overScoreEl.textContent = zh(LANG, "overScore", "Score " + score, score);
  if (overLevelEl) overLevelEl.textContent = zh(LANG, "overLevel", "Level " + levelN, levelN);
  if (overMultEl) overMultEl.textContent = zh(LANG, "overMult", "Best ×" + bestMult, bestMult);
  const shows = overShows({ level: levelN, bestMult, you: playerWins, rival: rivalWins });
  if (overLevelEl) overLevelEl.hidden = !shows.level;
  if (overMultEl) overMultEl.hidden = !shows.mult;
  if (overRaceEl) overRaceEl.hidden = !shows.race;
  if (overRaceEl) {
    let line = zh(LANG, "overRace", "You " + playerWins + " · Rival " + rivalWins, playerWins, rivalWins);
    if (winStreak >= 2) line += zh(LANG, "overStreak", " · streak " + winStreak, winStreak);
    overRaceEl.textContent = line;
  }
  if (overBestEl) overBestEl.hidden = !best;
  const gap = gapLine(
    { points: bestAtStart.points | 0, meters: bestAtStart.meters || 0, level: bestAtStart.level | 0 },
    { points: score, meters: player[0], level: levelN },
    LANG,
  );
  if (overGapEl) {
    overGapEl.hidden = !gap;
    overGapEl.textContent = gap;
  }
  paintLawsTrail();
  paintGrowth();
  overEl.hidden = false;
}

function paintAgainReady(now) {
  if (!playAgainBtn) return;
  const waiting = runOver && !overReady(now, overAt);
  playAgainBtn.classList.toggle("wait", waiting);
  const label = waiting ? zh(LANG, "notYet", "Not yet") : zh(LANG, "again", "Play Again");
  if (playAgainBtn.textContent !== label) playAgainBtn.textContent = label;
}

function settleOver() {
  if (runOver) return;
  runOver = true;
  overAt = performance.now();
  hurtUntil = 0;
  player[11] = 0;
  player[12] = 0;
  audio.die();
  const score = Math.max(0, Math.floor(player[6]));
  grantRunDust(score);
  noteDaily(score);
  const best = score > (bestAtStart.points | 0)
    || levelN > (bestAtStart.level | 0)
    || runBestCombo > Math.max(1, bestAtStart.combo | 0)
    || runMult > Math.max(1, bestAtStart.mult | 1);
  paintOver(best);
  const far = player[0];
  if (booted && far > (record.bestMeters || 0) + 0.5) {
    record.bestMeters = far;
    writeRecord();
    paintRecord();
  }
  paintAgainReady(overAt);
  if (playAgainBtn) playAgainBtn.focus();
}

function showGain(text, big) {
  gainText = text;
  gainUntil = performance.now() + 1100;
  if (!gainEl) return;
  gainEl.hidden = false;
  gainEl.textContent = text;
  gainEl.classList.toggle("big", !!big);
  gainEl.classList.remove("float");
  void gainEl.offsetWidth;
  if (!reduced) gainEl.classList.add("float");
}

function celebrateGrade() {
  noteLumen();
  showCue(gradeParts(grade).name + (LANG === "zh" ? "！" : "!"));
  audio.cheer();
  if (!gradeEl) return;
  gradeEl.classList.remove("pop");
  void gradeEl.offsetWidth;
  gradeEl.classList.add("pop");
}

function paintMeter() {
  if (!meterFill) return;
  if (feverEnabled) {
    const fill = flow.on ? 100 : Math.max(0, Math.min(100, Math.round(flow.bar)));
    meterFill.style.width = fill + "%";
    document.documentElement.dataset.flow = "1";
    if (meterEl) {
      meterEl.classList.toggle("full", !!flow.on);
      meterEl.setAttribute("aria-label", feverLabel(LANG, !!flow.on));
      meterEl.removeAttribute("aria-hidden");
    }
    return;
  }
  const fill = grade >= 5 ? 100 : Math.max(0, Math.min(99, Math.round(gradeBank)));
  meterFill.style.width = fill + "%";
  if (meterEl) meterEl.classList.toggle("full", grade >= 5);
}

function applyFlow(next) {
  const was = !!flow.on;
  flow = {
    bar: next.bar,
    left: next.left,
    frames: next.frames | 0,
    on: !!next.on,
    mercy: !!next.mercy,
  };
  if (next.started && !was) openFever();
  else if (next.ended && was) closeFever();
}

function noteFlow(kind) {
  if (!feverEnabled) return;
  applyFlow(flowFill(flow, kind, true));
}

function openFever() {
  document.documentElement.dataset.fever = "1";
  if (!reduced) flashAmt = Math.max(flashAmt, pictureTier() === "low" ? 0.85 : 0.22);
  showCue("Fever!");
  if (typeof window.__musicEvent === "function") window.__musicEvent("fever");
}

function closeFever() {
  document.documentElement.dataset.fever = "0";
  if (typeof window.__musicEvent === "function") window.__musicEvent("fever-end");
}

function hearPoppers(list) {
  let heard = false;
  for (let i = 0; i < list.length; i++) {
    const q = list[i];
    if (q[0] === 9 && q[6] > 0.5 && !q.heard) {
      q.heard = 1;
      heard = true;
    }
  }
  return heard;
}

// A slide that has passed a bar, or a burst left in the next lane, pays once.
// A bump the same moment does not. Grace after a hit does not pay either.
function scanPraise() {
  for (let i = 0; i < pieces.length; i++) {
    const q = pieces[i];
    const k = q[0];
    if (k !== 4 && k !== 9) continue;
    const key = q[1].toFixed(2) + ":" + k + ":" + (q[5] ?? -1);
    if (nearSeen.has(key)) continue;
    if (!praiseClear(player, q)) continue;
    nearSeen.add(key);
    if (nearSeen.size > 80) nearSeen.clear();
    return true;
  }
  return false;
}

// Field 7 marks a side-line pickup. Cleared once, so the same coin
// cannot pay Daring again after the worth is taken.
function takeDaring(list) {
  let n = 0;
  let worth = 0;
  for (let i = 0; i < list.length; i++) {
    const q = list[i];
    if (q && q[0] === 0 && q.paid > 0 && q[7] > 0.5) {
      n += 1;
      worth = q.paid;
      q[7] = 0;
    }
  }
  return { n, worth };
}

function countPaidCoins(list) {
  let n = 0;
  for (let i = 0; i < list.length; i++) {
    const q = list[i];
    if (q && q[0] === 0 && q.paid > 0) n += 1;
  }
  return n;
}

function takeCoinWorth(list) {
  let worth = 0;
  for (let i = 0; i < list.length; i++) {
    const q = list[i];
    if (q[0] === 0 && q.paid > 0) {
      worth = q.paid;
      q.paid = 0;
    }
  }
  return worth;
}

function paySkill(got, big) {
  player[6] += got.points;
  skillBank += got.points;
  const rose = got.grade > grade;
  grade = got.grade;
  gradeBank = got.bank;
  showGain(got.text, !!big);
  if (rose) celebrateGrade();
}

function scanNear(nowMs) {
  const x = player[0];
  const y = player[1];
  const lane = bodyLane(player);
  for (let i = 0; i < pieces.length; i++) {
    const q = pieces[i];
    const k = q[0];
    if (k !== 3 && k !== 7) continue;
    const key = q[1].toFixed(2) + ":" + k + ":" + (q[5] ?? -1);
    if (nearSeen.has(key)) continue;
    if (!skimmed(x, y, lane, q)) continue;
    nearSeen.add(key);
    if (nearSeen.size > 80) nearSeen.clear();
    void nowMs;
    const pl = q.length > 5 && q[5] >= 0 ? q[5] : lane;
    return { hit: true, side: pl - lane };
  }
  return null;
}

function scanOvertakes() {
  const x = player[0];
  let n = 0;
  for (let i = 0; i < pieces.length; i++) {
    const q = pieces[i];
    if (q[0] !== 10) continue;
    const mid = q[1] + q[2] * 0.5;
    const next = trackOvertake(q.chase, x, mid);
    q.chase = next;
    if (next.award && player[11] <= 0) n += 1;
  }
  return n;
}

function paintStats() {
  const n = Math.min(frameN, frames.length);
  const copy = Array.from(frames.subarray(0, n)).sort((a, b) => a - b);
  const p = (q) => copy[Math.min(n - 1, Math.floor(q * (n - 1)))] || 0;
  const lag = latency.summary();
  window.__lumenLatency = lag;
  const line = (kind, label) => {
    const row = lag[kind];
    const name = label || kind;
    if (!row || !row.n) return name + " —";
    const n0 = (v) => v.toFixed(0);
    return `${name} p50 ${n0(row.p50)} p95 ${n0(row.p95)} (raf p50 ${n0(row.consumeP50)} p95 ${n0(row.consumeP95)}, sim p50 ${n0(row.simP50)} p95 ${n0(row.simP95)}, paint p50 ${n0(row.paintP50)} p95 ${n0(row.paintP95)})`;
  };
  const audioMs = audio.outputLatency == null ? "n/a" : (audio.outputLatency * 1000).toFixed(0) + " ms";
  const sfx = audio.sfxTiming ? audio.sfxTiming() : null;
  const sfxLine = !sfx || !sfx.n
    ? "sfx —"
    : `sfx p50 ${sfx.p50.toFixed(1)} p95 ${sfx.p95.toFixed(1)}  block ${sfx.blockMs.toFixed(0)} ms`;
  statsEl.hidden = false;
  statsEl.classList.toggle("late", !!lag.late);
  statsEl.textContent = [
    `${(1000 / (p(0.5) || 16)).toFixed(0)} fps  frame p50 ${p(0.5).toFixed(2)} ms  p95 ${p(0.95).toFixed(2)} ms  p99 ${p(0.99).toFixed(2)} ms  max ${p(1).toFixed(2)} ms  lane ${bodyLane(player)}`,
    (() => {
      const t = renderer && renderer.timing ? renderer.timing() : {};
      const gpu = t.gpu >= 0 ? `${t.gpu.toFixed(2)} ms` : (t.ext ? "pending" : "no ext");
      return `draw ${t.draws || 0} calls  ${t.drawInstances || 0} inst  passes ${t.passCount || 0}  gpu ${gpu}  tier ${t.tier || ""}`;
    })(),
    line("jump"),
    line("slide"),
    line("lane"),
    line("restart", "restart→playable"),
    `audio out ${audioMs}  budget ${LATENCY_BUDGET_MS} ms`,
    sfxLine,
  ].join("\n");
}

function finishBench() {
  const n = Math.min(frameN, frames.length);
  const copy = Array.from(frames.subarray(0, n)).sort((a, b) => a - b);
  const p = (q) => copy[Math.min(n - 1, Math.floor(q * (n - 1)))] || 0;
  benchEl.hidden = false;
  benchEl.textContent = JSON.stringify({
    frames: n, p50: p(0.5), p95: p(0.95), p99: p(0.99), max: p(1), hz: 1000 / (p(0.5) || 16),
    instances: Number(canvas.dataset.instances || 0),
    biome: canvas.dataset.biome || biomeName,
  });
}

function paintMotion() {
  if (!motionBtn) return;
  motionBtn.setAttribute("aria-pressed", reduced ? "true" : "false");
  motionBtn.textContent = LANG === "zh" ? (reduced ? "已开启" : "关闭") : (reduced ? "On" : "Off");
}
paintMotion();
motionBtn.addEventListener("click", () => {
  reduced = !reduced;
  localStorage.setItem("lumen-motion", reduced ? "reduce" : "full");
  document.documentElement.dataset.motion = reduced ? "reduce" : "full";
  paintMotion();
  if (renderer && renderer.setReduced) renderer.setReduced(reduced);
});
const qualityBtn = document.getElementById("quality-btn");
const qualityMenu = document.getElementById("quality-menu");
const QUALITY_NAMES = { auto: "Auto", low: "Low", medium: "Medium", high: "High" };
const qualityParam = (params.get("quality") || "").toLowerCase();
let qualityMode = QUALITY_NAMES[qualityParam] ? qualityParam : readQualityMode(localStorage);
function paintQuality() {
  if (!qualityBtn || !renderer || !renderer.qualitySnapshot) return;
  const snap = renderer.qualitySnapshot();
  const label = QUALITY_NAMES[snap.mode] || "Auto";
  qualityBtn.textContent = snap.mode === "auto" ? label + " · " + (QUALITY_NAMES[snap.tier] || "Low") : label;
  qualityBtn.setAttribute("aria-pressed", snap.mode === "auto" ? "false" : "true");
}
if (renderer && renderer.setQualityMode) renderer.setQualityMode(qualityMode);
if (renderer && renderer.setReduced) renderer.setReduced(reduced);
if (renderer && renderer.setVisible) renderer.setVisible(document.visibilityState !== "hidden");
paintQuality();
document.addEventListener("visibilitychange", () => {
  if (renderer && renderer.setVisible) renderer.setVisible(document.visibilityState !== "hidden");
});
if (qualityBtn && qualityMenu) {
  qualityBtn.addEventListener("click", () => {
    const open = qualityMenu.hidden;
    qualityMenu.hidden = !open;
    qualityBtn.setAttribute("aria-expanded", open ? "true" : "false");
  });
  qualityMenu.addEventListener("click", (e) => {
    const mode = e.target && e.target.dataset ? e.target.dataset.q : "";
    if (!QUALITY_NAMES[mode]) return;
    qualityMode = mode;
    writeQualityMode(localStorage, mode);
    if (renderer && renderer.setQualityMode) renderer.setQualityMode(mode);
    qualityMenu.hidden = true;
    qualityBtn.setAttribute("aria-expanded", "false");
    paintQuality();
  });
}
const HEAR_KEY = "lumen-hear";
function readHear() {
  try {
    const stored = localStorage.getItem(HEAR_KEY);
    if (stored === "music" || stored === "mute") return stored;
  } catch {
    /* a private window can refuse the setting */
  }
  return "all";
}
function paintHear(mode) {
  if (!muteBtn) return;
  const label = mode === "mute" ? "×" : mode === "music" ? "♫" : "♪";
  const name = mode === "mute" ? "Muted" : mode === "music" ? "Music only" : "All sound";
  muteBtn.textContent = label;
  muteBtn.setAttribute("aria-label", name);
  muteBtn.setAttribute("aria-pressed", mode === "all" ? "false" : "true");
}
let hearMode = readHear();
audio.setHear(hearMode);
paintHear(hearMode);
muteBtn.addEventListener("click", () => {
  hearMode = nextHear(hearMode);
  try { localStorage.setItem(HEAR_KEY, hearMode); } catch { /* ignore */ }
  audio.setHear(hearMode);
  paintHear(hearMode);
});
const volumeEl = document.getElementById("volume");
const openingVolume = volumeFromStore(localStorage.getItem("lumen-volume"));
audio.setVolume(openingVolume);
if (volumeEl) {
  volumeEl.value = String(Math.round(openingVolume * 100));
  volumeEl.addEventListener("input", () => {
    const v = Number(volumeEl.value) / 100;
    audio.setVolume(v);
    localStorage.setItem("lumen-volume", String(v));
  });
}
modelBtn.addEventListener("click", () => {
  if (!connected || !ws || ws.readyState !== 1 || providers.length < 2) return;
  const ix = providers.indexOf(provider);
  const next = providers[(ix + 1) % providers.length];
  ws.send(JSON.stringify({ op: "provider", name: next }));
});
if (againBtn) {
  againBtn.addEventListener("click", (e) => {
    audio.unlock();
    requestRestart(e.timeStamp);
  });
}
if (playAgainBtn) {
  playAgainBtn.addEventListener("click", (e) => {
    audio.unlock();
    requestRestart(e.timeStamp);
  });
}
function paintRestartHere() {
  if (!restartHereBtn) return;
  const on = restartHereOn();
  restartHereBtn.setAttribute("aria-pressed", on ? "true" : "false");
}
paintRestartHere();
if (restartHereBtn) {
  restartHereBtn.addEventListener("click", () => {
    try {
      localStorage.setItem(RESTART_HERE_KEY, restartHereOn() ? "0" : "1");
    } catch {
      /* a private window can refuse the setting */
    }
    paintRestartHere();
  });
}
window.addEventListener("keydown", (e) => {
  if (!runOver) return;
  if (e.repeat) return;
  if (trailPickEl && e.target && trailPickEl.contains(e.target)) return;
  const tag = e.target && e.target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA") return;
  const kind = overKeyKind(e.code, e.key);
  if (!kind) return;
  const at = e.timeStamp > 0 ? e.timeStamp : performance.now();
  const action = overKeyAction(kind, at, overAt);
  if (action === "drop") {
    e.preventDefault();
    e.stopImmediatePropagation();
    return;
  }
  if (action === "restart") {
    e.preventDefault();
    e.stopImmediatePropagation();
    audio.unlock();
    requestRestart(at);
  }
}, true);
window.addEventListener("pagehide", () => syncRecord());
snapshotBest();
paintHearts();
paintRecord();
paintChallenge();
window.__lumenPose = (opts) => {
  const o = opts || {};
  poseHold = o.hold !== false;
  if (typeof o.x === "number") player[0] = o.x;
  if (Array.isArray(o.pieces)) pieces = o.pieces;
  if (typeof o.x === "number" || Array.isArray(o.pieces)) present.snap(poseFrom(player), pieces);
  if (typeof o.hearts === "number") {
    hearts = { ...heartsBlank(), hearts: Math.max(0, Math.min(HEARTS_MAX, o.hearts | 0)) };
    heartsShown = -1;
  }
  runBestCombo = typeof o.mult === "number" ? o.mult : runBestCombo;
  playerWins = o.playerWins | 0;
  rivalWins = o.rivalWins | 0;
  winStreak = o.streak | 0;
  levelN = o.level || levelN;
  if (typeof o.place === "number") lastPlace = o.place;
  if (typeof o.score === "number") player[6] = o.score;
  if (o.over) {
    runOver = false;
    if (o.best) {
      bestAtStart = { points: 0, level: 1, combo: 0, meters: 0 };
    }
    settleOver();
    if (!o.best && overBestEl) overBestEl.hidden = true;
  } else {
    runOver = false;
    if (overEl) overEl.hidden = true;
  }
  paintHearts();
  paintRace();
  return {
    hearts: hearts.hearts,
    over: runOver,
    race: raceEl ? raceEl.textContent : "",
  };
};
badgeEl.addEventListener("click", () => {
  const open = notesEl.hidden;
  notesEl.hidden = !open;
  badgeEl.setAttribute("aria-expanded", open ? "true" : "false");
  if (open) {
    paintNotes();
    if (deckEl) {
      deckEl.hidden = true;
      if (cardsOpen) cardsOpen.setAttribute("aria-expanded", "false");
    }
  }
});
paintCards();
if (cardsOpen && deckEl) {
  cardsOpen.addEventListener("click", () => {
    const open = deckEl.hidden;
    deckEl.hidden = !open;
    cardsOpen.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      notesEl.hidden = true;
      badgeEl.setAttribute("aria-expanded", "false");
      paintCards();
    }
  });
}
if (cardsUse) {
  cardsUse.addEventListener("click", () => {
    sendDeck(cardPick.slice());
  });
}
if (primerTry) {
  primerTry.addEventListener("click", () => {
    if (!primerCard || !primerText || primerBusy) return;
    if (!ws || ws.readyState !== 1) return;
    primerBusy = true;
    primerTry.disabled = true;
    primerTry.textContent = "在试跑";
    ws.send(JSON.stringify({ op: "primer", card: primerCard, text: primerText.value }));
  });
}
if (cardsShare && cardShareEl) {
  cardsShare.addEventListener("click", () => {
    const text = shareText();
    cardShareEl.hidden = false;
    cardShareEl.textContent = text;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
  });
}
// Unified Pause Modal, Engineering Monitor Drawer, and Wish Dock
const pauseEl = document.getElementById("pause");
const pauseBtn = document.getElementById("pause-btn");
const pauseResumeBtn = document.getElementById("pause-resume");
const pauseCloseBtn = document.getElementById("pause-close");
const pauseMetaEl = document.getElementById("pause-meta");
const debugDrawerEl = document.getElementById("debug-drawer");
const debugOpenBtn = document.getElementById("debug-open");
const debugCloseBtn = document.getElementById("debug-close");
const motifHud = installMotifHud({
  doc: document,
  lang: LANG,
  params,
  reduced: () => reduced,
  send: (obj) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); },
  onShow: (holdMs) => { bannerUntil = performance.now() + holdMs; },
});
const wishFab = document.getElementById("wish-fab");
const wishPopover = document.getElementById("wish-popover");
const wishClose = document.getElementById("wish-close");
const wishInput = document.getElementById("wish-input");
const wishMic = document.getElementById("wish-mic");
const wishSend = document.getElementById("wish-send");
const wishChips = document.getElementById("wish-chips");

function localizeChrome() {
  const isZh = LANG === "zh";
  const setText = (id, zhText, enText) => {
    const el = document.getElementById(id);
    if (el) el.textContent = isZh ? zhText : enText;
  };
  setText("pause-kicker", "暂停菜单", "PAUSED");
  setText("pause-title", "暂停", "Paused");
  setText("pause-resume", "继续奔跑", "Resume");
  setText("again", "重新开始", "Restart");
  setText("debug-open", "监控 / 调试", "Monitor / Debug");
  setText("lbl-volume", "音量", "Volume");
  setText("lbl-quality", "画质", "Quality");
  setText("lbl-hero", "角色", "Hero");
  setText("lbl-motion", "减弱动效", "Reduce motion");
  setText("lbl-model", "模型", "Model");
  setText("lbl-controls", "操作与快捷键", "Controls & Shortcuts");
  setText("debug-kicker", "遥测 · 世界进化", "TELEMETRY · EDSL");
  setText("debug-title", "监控与调试", "Monitor & Debug");
  setText("debug-perf-title", "性能监控", "Performance");
  setText("debug-evo-title", "进化与试跑状态", "Evolution & Trial");
  setText("debug-motif-title", "自发现抽象", "Self-Discovered Motifs");
  setText("wish-fab-label", "许愿", "Wish");
  setText("wish-pop-title", "许愿 · 世界进化", "Wish · Evolve World");
  setText("wish-send", "发送", "Send");
  setText("wish-hint", "按住空格可直接语音许愿", "Hold Space anywhere to speak a wish");
  if (wishInput) {
    wishInput.placeholder = isZh
      ? "去东京 / 重力轻一点 / 换成机甲…"
      : "Go to Tokyo / lighter gravity / mecha…";
  }
  if (pauseBtn) {
    pauseBtn.setAttribute("aria-label", isZh ? "暂停" : "Pause");
    pauseBtn.title = isZh ? "暂停 (Esc / P)" : "Pause (Esc / P)";
  }
  syncPaintBadge();
  if (wishChips && !isZh) {
    const chips = [
      ["switch to van gogh starry night background", "Van Gogh"],
      ["switch to picasso cubism background", "Picasso"],
      ["increase difficulty and add laser and pendulum obstacles", "Harder+Traps"],
      ["next city", "Next city"],
      ["lighter gravity", "Light gravity"],
      ["next song", "Next song"],
    ];
    wishChips.querySelectorAll("button").forEach((btn, i) => {
      if (chips[i]) {
        btn.dataset.wish = chips[i][0];
        btn.textContent = chips[i][1];
      }
    });
  }
  const grid = document.getElementById("pause-controls-grid");
  if (grid && !isZh) {
    grid.innerHTML = [
      "<span><kbd>↑ / W</kbd> Jump</span>",
      "<span><kbd>↓ / S</kbd> Slide</span>",
      "<span><kbd>← → / A D</kbd> Lane</span>",
      "<span><kbd>Hold Space</kbd> Voice wish</span>",
      "<span><kbd>Esc / P</kbd> Pause</span>",
      "<span><kbd>F3 / `</kbd> Monitor</span>",
    ].join("");
  }
}
localizeChrome();

function paintPauseMeta() {
  if (!pauseMetaEl) return;
  const world = replayEl ? replayEl.textContent : "LUMEN";
  const best = record.bestPoints | 0;
  pauseMetaEl.textContent = LANG === "zh"
    ? `世界 ${world}${best > 0 ? ` · 历史最高 ${best}` : ""}`
    : `World ${world}${best > 0 ? ` · Best ${best}` : ""}`;
}

function setPaused(next) {
  if (runOver || waitStart) next = false;
  paused = !!next;
  if (pauseEl) pauseEl.hidden = !paused;
  if (pauseBtn) pauseBtn.setAttribute("aria-expanded", paused ? "true" : "false");
  document.documentElement.dataset.paused = paused ? "1" : "0";
  if (paused) {
    setWishOpen(false);
    paintPauseMeta();
    if (qualityMenu) qualityMenu.hidden = true;
    if (heroMenu) heroMenu.hidden = true;
  } else {
    input.quiet();
    if (canvas) canvas.focus();
  }
}

function setDebugOpen(next) {
  const open = !!next;
  if (debugDrawerEl) debugDrawerEl.hidden = !open;
  if (debugOpenBtn) debugOpenBtn.setAttribute("aria-expanded", open ? "true" : "false");
  showStats = open || params.has("stats");
  if (statsEl) statsEl.hidden = !showStats;
  if (open) {
    if (notesEl) {
      notesEl.hidden = false;
      paintNotes();
      if (badgeEl) badgeEl.setAttribute("aria-expanded", "true");
    }
    if (ws && ws.readyState === 1) ws.send(JSON.stringify({ op: "motifs" }));
    motifHud.render();
    paintStats();
  }
}

function setWishOpen(next) {
  const open = !!next;
  if (wishPopover) wishPopover.hidden = !open;
  if (wishFab) wishFab.setAttribute("aria-expanded", open ? "true" : "false");
  if (open && wishInput) {
    setTimeout(() => wishInput.focus(), 0);
  }
}

function submitWishText(raw) {
  const text = String(raw || "").trim().slice(0, 80);
  if (!text) return;
  requestSongSkip(text);
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify({
      op: "wish",
      text,
      lang: LANG === "zh" ? "zh-CN" : "en",
      source: "type",
    }));
    showSaid(text, "ASK");
  } else {
    showCue(LANG === "zh" ? "当前离线，无法发送许愿" : "Offline — cannot send wish");
  }
  if (wishInput) wishInput.value = "";
  setWishOpen(false);
  if (canvas) canvas.focus();
}

if (pauseBtn) pauseBtn.addEventListener("click", () => setPaused(!paused));
if (pauseResumeBtn) pauseResumeBtn.addEventListener("click", () => setPaused(false));
if (pauseCloseBtn) pauseCloseBtn.addEventListener("click", () => setPaused(false));
if (pauseEl) {
  pauseEl.addEventListener("click", (e) => {
    if (e.target === pauseEl) setPaused(false);
  });
}
if (againBtn) {
  againBtn.addEventListener("click", () => setPaused(false));
}
if (debugOpenBtn) {
  debugOpenBtn.addEventListener("click", () => {
    setPaused(false);
    setDebugOpen(debugDrawerEl ? debugDrawerEl.hidden : true);
  });
}
if (debugCloseBtn) debugCloseBtn.addEventListener("click", () => setDebugOpen(false));
if (wishFab) {
  wishFab.addEventListener("click", () => {
    setWishOpen(wishPopover ? wishPopover.hidden : true);
  });
}
if (wishClose) wishClose.addEventListener("click", () => setWishOpen(false));
if (wishSend) wishSend.addEventListener("click", () => submitWishText(wishInput && wishInput.value));
if (wishInput) {
  wishInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      submitWishText(wishInput.value);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setWishOpen(false);
    }
  });
}
if (wishChips) {
  wishChips.addEventListener("click", (e) => {
    const btn = e.target && e.target.closest ? e.target.closest("button[data-wish]") : null;
    if (btn) submitWishText(btn.dataset.wish);
  });
}

// Close open menus on outside click
document.addEventListener("click", (e) => {
  const t = e.target;
  if (qualityMenu && !qualityMenu.hidden && qualityBtn && !qualityMenu.contains(t) && !qualityBtn.contains(t)) {
    qualityMenu.hidden = true;
    qualityBtn.setAttribute("aria-expanded", "false");
  }
  if (heroMenu && !heroMenu.hidden && heroBtn && !heroMenu.contains(t) && !heroBtn.contains(t)) {
    heroMenu.hidden = true;
    heroBtn.setAttribute("aria-expanded", "false");
  }
  if (wishPopover && !wishPopover.hidden && wishFab && !wishPopover.contains(t) && !wishFab.contains(t)) {
    setWishOpen(false);
  }
});

window.addEventListener("keydown", (e) => {
  const tag = e.target && e.target.tagName;
  const inInput = tag === "INPUT" || tag === "TEXTAREA";
  if (e.key === "F3" || (!inInput && e.code === "Backquote")) {
    e.preventDefault();
    setDebugOpen(debugDrawerEl ? debugDrawerEl.hidden : !showStats);
    return;
  }
  if (e.key === "Escape") {
    if (wishPopover && !wishPopover.hidden) { setWishOpen(false); return; }
    if (debugDrawerEl && !debugDrawerEl.hidden) { setDebugOpen(false); return; }
    if (!runOver && !waitStart) { setPaused(!paused); return; }
  }
  if (!inInput && !e.metaKey && !e.ctrlKey && !e.altKey) {
    if (e.code === "KeyP" && !runOver && !waitStart) {
      e.preventDefault();
      setPaused(!paused);
    } else if (e.code === "KeyV" && !paused && !runOver) {
      e.preventDefault();
      setWishOpen(wishPopover ? wishPopover.hidden : true);
    }
  }
});

paintLaws();
if (renderer) renderer.resize();
window.addEventListener("resize", () => renderer && renderer.resize(true));
let songSkips = 0;
function requestSongSkip(text) {
  if (!mentionsSong(text)) return;
  if (audio.skip()) songSkips += 1;
}
window.__lumenSetGrade = (text) => forceGrade(text);
const gradeApply = document.getElementById("grade-apply");
if (gradeApply) gradeApply.addEventListener("click", applyGradeEdit);
const dressApply = document.getElementById("dress-apply");
if (dressApply) dressApply.addEventListener("click", applyDressEdit);
window.__lumenSetDress = (text) => setActiveDress(text);
const heroApply = document.getElementById("hero-apply");
if (heroApply) heroApply.addEventListener("click", applyHeroEdit);
const notesWishInput = document.getElementById("notes-wish-input");
const notesWishSend = document.getElementById("notes-wish-send");
const notesWishNote = document.getElementById("notes-wish-note");
function sendNotesWish() {
  if (!notesWishInput) return;
  const text = notesWishInput.value.trim();
  if (!text) return;
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify({ op: "wish", text, lang: LANG === "zh" ? "zh-CN" : "en", source: "type" }));
    if (notesWishNote) notesWishNote.textContent = "SENT  " + text;
    notesWishInput.value = "";
  } else if (notesWishNote) {
    notesWishNote.textContent = "OFFLINE";
  }
}
if (notesWishSend) notesWishSend.addEventListener("click", sendNotesWish);
if (notesWishInput) notesWishInput.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); sendNotesWish(); } });
window.__lumenSetHero = (text) => setActiveHeroEdsl(text);
window.__lumenSetHeroStyle = (style) => setHeroStyle(style);
const heroBtn = document.getElementById("hero-btn");
const heroMenu = document.getElementById("hero-menu");
if (heroBtn && heroMenu) {
  heroBtn.addEventListener("click", () => {
    const open = heroMenu.hidden;
    heroMenu.hidden = !open;
    heroBtn.setAttribute("aria-expanded", open ? "true" : "false");
  });
  heroMenu.addEventListener("click", (e) => {
    const id = e.target && e.target.dataset ? e.target.dataset.hero : "";
    if (!isHeroStyle(id)) return;
    setHeroStyle(id);
    heroMenu.hidden = true;
    heroBtn.setAttribute("aria-expanded", "false");
  });
}
paintHeroPicker();
paintNotes();

const wishCtrl = installWish({
  send(payload) {
    if (!ws || ws.readyState !== 1) return false;
    ws.send(JSON.stringify(payload));
    return true;
  },
  onSong: requestSongSkip,
  onState(live) {
    if (wishFab) wishFab.classList.toggle("listening", !!live);
    if (wishMic) wishMic.setAttribute("aria-pressed", live ? "true" : "false");
  },
});
if (wishMic && wishCtrl) {
  wishMic.addEventListener("click", () => {
    if (wishCtrl.isListening()) wishCtrl.stop();
    else wishCtrl.start();
  });
}
window.__lumenSay = (text, lang) => {
  if (!ws || ws.readyState !== 1) return false;
  const clean = String(text || "").slice(0, 80);
  requestSongSkip(clean);
  ws.send(JSON.stringify({
    op: "wish",
    text: clean,
    lang: lang === "zh" ? "zh-CN" : "en",
    source: "voice",
  }));
  return true;
};
connect();
requestAnimationFrame(frame);
