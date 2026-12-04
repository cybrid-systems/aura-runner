// The page speaks the child's language: English stays word for word,
// Chinese covers the HUD, the toasts, and the end-of-run card.
import assert from "node:assert/strict";
import { challengeText, cueText, gradeName, zh } from "../web/i18n.mjs";
import { gapLine } from "../web/over.mjs";
import { pickLang } from "../web/ready.mjs";

const q = (s) => new URLSearchParams(s);
assert.equal(pickLang(q(""), "zh-CN"), "zh");
assert.equal(pickLang(q("lang=en"), "zh-CN"), "en");
assert.equal(pickLang(q("lang=zh"), "en-US"), "zh");

// English is unchanged.
assert.equal(cueText("en", "Run over"), "Run over");
assert.equal(zh("en", "pace", "Level 2 · Speed 9", 2, 9), "Level 2 · Speed 9");
assert.equal(gradeName("en", "Sprout", 1), "Sprout");
assert.equal(challengeText("en", { id: "clean", text: "Zero bumps" }), "Zero bumps");
const best = { points: 120, meters: 40, level: 2 };
const run = { points: 65, meters: 20, level: 1 };
assert.equal(gapLine(best, run), "Short 55 points · Short 20 m · Best level 2");

// Chinese.
assert.equal(cueText("zh", "Oops! Keep going"), "哎呀！继续跑");
assert.equal(cueText("zh", "The runner became a little car"), "变成小车了");
assert.equal(cueText("zh", "Something new from the core"), "Something new from the core");
assert.equal(cueText("zh", "来到火山峡谷了"), "来到火山峡谷了");
assert.equal(zh("zh", "pace", "x", 2, 9), "第 2 关 · 速度 9");
assert.equal(zh("zh", "overRace", "x", 1, 2), "你 1 · 对手 2");
assert.equal(zh("zh", "missing-key", "fallback"), "fallback");
assert.equal(gradeName("zh", "Sprout", 1), "嫩芽");
assert.equal(challengeText("zh", { id: "overtake", text: "Overtake rival" }), "超过对手");
assert.equal(gapLine(best, run, "zh"), "还差 55 分 · 还差 20 米 · 最好到第 2 关");

// Every cue string the core and the page send has a Chinese line.
import fs from "node:fs";
const src = ["core/main.aura", ...fs.readdirSync("lib").filter((f) => f.endsWith(".aura")).map((f) => "lib/" + f)]
  .map((f) => fs.readFileSync(f, "utf8")).join("\n");
const cues = new Set();
for (const m of src.matchAll(/\(note! "[A-Z]+" "[^"]*" "[^"]*" "([A-Z][^"]+)"/g)) cues.add(m[1]);
for (const m of src.matchAll(/\(\(string=\? kind "[a-z-]+"\) "([A-Z][^"]+)"\)/g)) cues.add(m[1]);
// The HUD labels a child reads every second are Chinese too, and the
// shield label does not break into one character per line.
assert.equal(zh("zh", "points", "points"), "分数");
assert.equal(zh("zh", "world", "world"), "世界");
assert.equal(zh("zh", "restart", "Restart"), "重来");
assert.equal(zh("en", "restart", "Restart"), "Restart");
{
  const css = fs.readFileSync("web/style.css", "utf8");
  const ward = css.slice(css.indexOf("#ward {"), css.indexOf("}", css.indexOf("#ward {")));
  assert.ok(ward.includes("white-space: nowrap"), "#ward stays on one line");
}
const missing = [...cues].filter((c) => cueText("zh", c) === c);
assert.deepEqual(missing, [], "cues without Chinese: " + missing.join(", "));
console.log("i18n ok:", cues.size, "core cues have Chinese; English unchanged");
