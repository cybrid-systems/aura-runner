// Fever fill, decay, the 8 second burst, the multiplier cap, and the
// first-hit mercy. tests/replays/fever-*.replay is the frame log.
// lib/phys does not run these files. ?fever=0 is asserted on the page
// so a sim that never asks keeps its golden.
import { readFileSync, readdirSync } from "node:fs";
import { checkPure } from "../tests/fever_test.mjs";
import { FEVER_MAGNET, playFlow } from "../web/score.mjs";
import { MULT_CAP } from "../web/runstate.mjs";

let failed = 0;
function check(name, ok) {
  if (!ok) {
    failed += 1;
    console.error("fail", name);
  }
}

function parseFever(text, file) {
  const runs = [];
  let cur = null;
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith(";")) continue;
    const tok = line.split(/\s+/);
    const op = tok[0];
    const need = () => {
      if (!cur) throw new Error(`${file}:${i + 1} missing run`);
      return cur;
    };
    if (op === "name") continue;
    if (op === "run") {
      cur = {
        id: tok[1], frames: 0, enabled: 1, mercy: 1, mult: 1, worth: 25,
        events: [], expect: {},
      };
      runs.push(cur);
    } else if (op === "frames") need().frames = Number(tok[1]);
    else if (op === "enabled") need().enabled = Number(tok[1]);
    else if (op === "mercy") need().mercy = Number(tok[1]);
    else if (op === "mult") need().mult = Number(tok[1]);
    else if (op === "worth") need().worth = Number(tok[1]);
    else if (op === "at") need().events.push({ frame: Number(tok[1]), kind: tok[2] });
    else if (op === "expect-start") need().expect.start = Number(tok[1]);
    else if (op === "expect-end") need().expect.end = Number(tok[1]);
    else if (op === "expect-score") need().expect.score = Number(tok[1]);
    else if (op === "expect-hearts") need().expect.hearts = Number(tok[1]);
    else if (op === "expect-on") need().expect.on = Number(tok[1]);
    else throw new Error(`${file}:${i + 1} bad line ${line}`);
  }
  return runs;
}

function runFile(file) {
  const runs = parseFever(readFileSync(file, "utf8"), file);
  let chain = null;
  for (const run of runs) {
    const got = playFlow(run);
    const again = playFlow(run);
    check(run.id + "-twin", JSON.stringify(got) === JSON.stringify(again));
    const want = run.expect;
    check(run.id + "-start", got.start === want.start);
    check(run.id + "-end", got.end === want.end);
    check(run.id + "-score", got.score === want.score);
    check(run.id + "-hearts", got.hearts === want.hearts);
    check(run.id + "-on", (got.on ? 1 : 0) === want.on);
    if (run.id === "chain") chain = got;
  }
  return chain;
}

checkPure(check);

const files = readdirSync("tests/replays").filter((name) => name.startsWith("fever-") && name.endsWith(".replay")).sort();
check("replay-files", files.length >= 1);
let chain = null;
for (const name of files) chain = runFile("tests/replays/" + name) || chain;

const page = readFileSync("web/main.mjs", "utf8");
const html = readFileSync("web/index.html", "utf8");
const css = readFileSync("web/style.css", "utf8");
const cards = readFileSync("lib/cards.aura", "utf8");
const render = readFileSync("web/render.mjs", "utf8");
const magnet = /CARD-MAGNET-R\s+([0-9.]+)/.exec(cards);
check("magnet-card", !!(magnet && Number(magnet[1]) === FEVER_MAGNET));
check("page-switch", page.includes('params.get("fever") !== "0"') && page.includes('params.get("mercy") !== "0"'));
check("page-step", page.includes("step(player, pieces, rules, DT, roadStop, jumpHeld, roadScaleNow)"));
check("page-flow", page.includes("flowTick(flow, DT, true)") && page.includes("flowFill(flow, kind, true)")
  && page.includes("flowHit(flow, mercyOn, true)") && page.includes("feverMagnet(magnetWas, true)"));
check("page-score", page.includes("feverPickupMult(runMult, true)") && page.includes("skillBank += got.extra"));
check("page-music", page.includes('__musicEvent("fever")') && page.includes('__musicEvent("fever-end")'));
check("page-meter", page.includes("feverLabel(LANG") && html.includes('id="meter"') && html.includes('id="goal"')
  && !html.includes('id="fever"'));
check("page-goal", page.includes("goalFill.style.width"));
check("page-reduced", page.includes('if (!reduced) flashAmt = Math.max(flashAmt, pictureTier() === "low" ? 0.85 : 0.22)'));
check("page-halo", page.includes("low || reduced"));
check("render-bloom", render.includes('st.fever && !reduced && activeProfile.tier !== "low"')
  && render.includes("feverBloom(") && render.includes("feverTrailEmit("));
const haloAt = css.indexOf('html[data-motion="reduce"] #flash.halo');
const halo = haloAt < 0 ? "" : css.slice(haloAt, css.indexOf("html[data-flow"));
check("css-still", halo.includes("#flash.halo") && !halo.includes("animation"));

const seconds = chain ? (chain.end - chain.start) / 60 : -1;
check("chain-seconds", seconds === 8);
if (failed || !chain) {
  console.error("fever fail");
  process.exit(1);
}
console.log(`fever ok chain ${chain.start}..${chain.end} ${seconds.toFixed(3)}s score ${chain.score} mercy-hearts 1 cap ${MULT_CAP} magnet ${FEVER_MAGNET}`);
