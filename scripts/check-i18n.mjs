// The page speaks the child's language: English stays word for word,
// Chinese covers the HUD, the toasts, and the end-of-run card.
import assert from "node:assert/strict";
import { bannerLine, challengeText, cueText, gradeName, saidLine, worldDisplayName, zh } from "../web/i18n.mjs";
import { hudText } from "../web/thinghud.mjs";
import { gapLine } from "../web/over.mjs";
import { pickLang } from "../web/ready.mjs";
import { LAW_ICONS, lawFace, lawIds } from "../web/law.mjs";

const q = (s) => new URLSearchParams(s);
assert.equal(pickLang(q(""), "zh-CN"), "zh");
assert.equal(pickLang(q("lang=en"), "zh-CN"), "en");
assert.equal(pickLang(q("lang=zh"), "en-US"), "zh");

// English is unchanged.
assert.equal(cueText("en", "Run over"), "Run over");
assert.equal(zh("en", "pace", "Level 2", 2), "Level 2");
assert.equal(zh("en", "speed", "8 m/s", 8), "8 m/s");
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
assert.equal(zh("zh", "pace", "x", 2), "第 2 关");
assert.equal(zh("zh", "speed", "8 m/s", 8), "8 米/秒");
assert.equal(zh("zh", "overRace", "x", 1, 2), "你 1 · 对手 2");
assert.equal(zh("zh", "missing-key", "fallback"), "fallback");
assert.equal(gradeName("zh", "Sprout", 1), "嫩芽");
assert.equal(challengeText("zh", { id: "overtake", text: "Overtake rival" }), "超过前面");
assert.equal(saidLine("zh", "马上就换一幅画面"), "");
assert.equal(saidLine("zh", "还在想…"), "");
assert.equal(saidLine("zh", "没听清，再按一次"), "没听清");
assert.equal(saidLine("en", "Still thinking…"), "");
assert.equal(saidLine("zh", "A paper plane drifts down the left lane."), "A paper plane drifts down the left lane.");
assert.equal(saidLine("en", "Tulips are opening across the grass."), "Tulips are opening across the grass.");
assert.equal(bannerLine("第2关 · 花园 · ×2 · 路更难一点 · You led · Rival trains harder"), "花园 · 更难一点");
assert.equal(bannerLine("第2关 · 花园 · ×2 +1 · 路轻松一点"), "花园 · 轻松一点");
assert.equal(bannerLine("来到海边了"), "来到海边了");
assert.equal(bannerLine("金币 ×3"), "金币 ×3");
assert.equal(bannerLine("A new world: Candy"), "Candy");
assert.equal(hudText({ phase: "thinking", asked: 4, info: { fibers: 4 } }).text, "在想");
assert.equal(hudText({ phase: "chosen", info: { variant: 1, passed: 2, got: 3, ms: 1000 } }), null);
assert.equal(hudText({ phase: "live", info: { variant: 0, name: "blob" } }).text, "换上了");
assert.equal(hudText({ phase: "kept" }).text, "画好了");
assert.equal(hudText({ phase: "none", info: { why: "commit" } }).hide, true);
assert.equal(hudText({ phase: "rollback" }).text, "回来了");
assert.equal(gapLine(best, run, "zh"), "还差 55 分 · 还差 20 米 · 最好到第 2 关");

// Every law face exists in both languages, and each language differs.
for (const id of lawIds()) {
  const zhFace = lawFace(id, "zh");
  const enFace = lawFace(id, "en");
  assert.ok(zhFace.label && enFace.label, "law label " + id);
  assert.ok(zhFace.say && enFace.say, "law say " + id);
  assert.notEqual(zhFace.label, enFace.label, "law label is not translated " + id);
  assert.ok(LAW_ICONS.includes(zhFace.icon), "law icon " + zhFace.icon);
  assert.ok(zhFace.tier >= 1 && zhFace.tier <= 3, "law tier " + id);
}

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
assert.equal(cueText("zh", "That shape drifted away"), "路上形状没换");
assert.equal(saidLine("en", "That shape drifted away"), "Road shape unchanged");
assert.equal(worldDisplayName("zh", "beijing", "Beijing"), "北京");
assert.equal(worldDisplayName("zh", "grown", "Grown"), "演化新世界");
console.log("i18n ok:", cues.size, "core cues have Chinese; English unchanged");
