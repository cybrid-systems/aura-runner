// A page load starts the run. ?ready=1 waits for the first move, and that
// move only starts it. Stills, a bench, a pose, and ?go=1 do not wait.
// The page and the core both read the wait flag on the tick.
import { readFileSync } from "node:fs";
import { pickLang, readyNeeded, readyStep, readyText } from "../web/ready.mjs";

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}
const q = (s) => new URLSearchParams(s);

assert(readyNeeded(q("seed=42")) === false, "a plain load starts");
assert(readyNeeded(q("")) === false, "an empty query starts");
for (const s of ["shot=1", "bench=1", "pose=1", "go=1", "seed=42&shot=1&quality=low", "go=0", "ready=0"]) {
  assert(readyNeeded(q(s)) === false, s + " does not wait");
}
assert(readyNeeded(q("ready=1")) === true, "ready=1 waits");
assert(readyNeeded(q("ready=1&go=1")) === false, "go=1 skips a ready card");
assert(readyNeeded(q("ready=1&shot=1")) === false, "a still skips a ready card");

const none = { jump: 0, slide: 0, lanes: [] };
assert(readyStep(true, none, false).waiting === true, "no move keeps waiting");
assert(readyStep(true, none, false).start === false, "no move does not start");
for (const [name, inp] of [["jump", { jump: 1, lanes: [] }], ["slide", { slide: 1, lanes: [] }], ["lane", { lanes: [{ dir: -1 }] }]]) {
  const r = readyStep(true, inp, false);
  assert(r.start && !r.waiting, name + " starts the run");
}
assert(readyStep(true, none, true).start, "the button starts the run");
assert(readyStep(true, { restart: 1, lanes: [] }, false).waiting, "R alone does not start");
assert(!readyStep(false, { jump: 1, lanes: [] }, false).start, "a started run is not started again");

assert(pickLang(q("lang=zh"), "en-US") === "zh", "?lang=zh wins");
assert(pickLang(q("lang=en"), "zh-CN") === "en", "?lang=en wins");
assert(pickLang(q(""), "zh-CN") === "zh", "a Chinese browser reads Chinese");
assert(pickLang(q(""), "zh-TW") === "zh", "zh-TW reads Chinese");
assert(pickLang(q(""), "en-GB") === "en", "an English browser reads English");
assert(pickLang(q(""), "") === "en", "no language reads English");

for (const lang of ["zh", "en"]) {
  for (const touch of [false, true]) {
    const t = readyText(lang, touch);
    assert(t.title && t.go && t.hint, lang + " text is complete");
    assert(t.rows.length >= 3, lang + " lists the moves");
  }
}
assert(readyText("zh", false).rows.some(([, v]) => v === "跳"), "zh keys name the jump");
assert(readyText("zh", true).rows[0][0] === "点一下", "zh touch starts with a tap");

const main = readFileSync(new URL("../web/main.mjs", import.meta.url), "utf8");
assert(/wait: waitStart \? 1 : 0/.test(main), "the tick carries the wait flag");
assert(/!poseHold && !waitStart\)/.test(main), "the page does not step while waiting");
const core = readFileSync(new URL("../core/main.aura", import.meta.url), "utf8");
assert(/\(pump! \(if \(tick-wait\? msg\) 0\.0 \(tick-slice msg\)\)\)/.test(core), "the core does not step while waiting");
const html = readFileSync(new URL("../web/index.html", import.meta.url), "utf8");
assert(html.includes('id="ready"') && html.includes('id="ready-go"'), "the card is on the page");

console.log("ready gate ok: plain load starts, ready=1 waits, stills skip, first move only starts, zh/en text");
