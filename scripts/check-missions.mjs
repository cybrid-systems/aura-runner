// The three daily jobs are a pure function of the UTC date. Counts use
// the same events as levelNear, levelOvertakes, coins, clears, and hearts.

import assert from "node:assert/strict";
import fs from "node:fs";
import {
  jobCount,
  jobDone,
  jobProgress,
  jobTables,
  missionsFor,
  tierWord,
} from "../web/missions.mjs";
import { zh } from "../web/i18n.mjs";

const tables = jobTables();
assert.deepEqual(Object.keys(tables), ["short", "mid", "long"]);
const kinds = new Set();
for (const tier of ["short", "mid", "long"]) {
  assert.ok(tables[tier].length >= 2, tier);
  assert.equal(tierWord(tier, "en") === tierWord(tier, "zh"), false);
  for (const row of tables[tier]) {
    kinds.add(row.kind);
    assert.ok(row.en && row.zh, row.id);
    assert.notEqual(row.en, row.zh, row.id);
    assert.ok(row.need > 0, row.id);
  }
}
assert.deepEqual([...kinds].sort(), ["clean", "coins", "levels", "near", "overtakes"]);

const day = "20261212";
const jobs = missionsFor(day);
assert.deepEqual(jobs.map((job) => job.tier), ["short", "mid", "long"]);
assert.deepEqual(missionsFor(day).map((job) => job.id), jobs.map((job) => job.id));
assert.equal(missionsFor("20261213").length, 3);
// A nearby date has to move one tier, or the draw ignores the date.
let moved = false;
for (let n = 1; n <= 40; n++) {
  const key = "202612" + String(n).padStart(2, "0");
  const pick = missionsFor(key);
  if (pick.map((job) => job.id).join(",") !== jobs.map((job) => job.id).join(",")) {
    moved = true;
    break;
  }
}
assert.equal(moved, true);

const empty = { coins: 0, near: 0, overtakes: 0, levels: 0, heartsLost: 0 };
assert.equal(jobCount({ kind: "coins", need: 6 }, { ...empty, coins: 6 }), 6);
assert.equal(jobCount({ kind: "near", need: 1 }, { ...empty, near: 2 }), 2);
assert.equal(jobCount({ kind: "overtakes", need: 3 }, { ...empty, overtakes: 3 }), 3);
assert.equal(jobCount({ kind: "levels", need: 5 }, { ...empty, levels: 4 }), 4);
assert.equal(jobCount({ kind: "clean", need: 2 }, { ...empty, levels: 2, heartsLost: 0 }), 2);
assert.equal(jobCount({ kind: "clean", need: 2 }, { ...empty, levels: 2, heartsLost: 1 }), 0);
assert.equal(jobDone({ kind: "coins", need: 6 }, { ...empty, coins: 6 }), true);
assert.equal(jobDone({ kind: "coins", need: 6 }, { ...empty, coins: 5 }), false);
assert.equal(jobDone({ kind: "clean", need: 2 }, { ...empty, levels: 2, heartsLost: 1 }), false);

const rows = jobProgress(jobs, { coins: 100, near: 10, overtakes: 10, levels: 8, heartsLost: 0 });
assert.equal(rows.length, 3);
assert.equal(rows.every((row) => row.done), true);
const undone = jobProgress(jobs, { coins: 100, near: 10, overtakes: 10, levels: 8, heartsLost: 1 });
for (let i = 0; i < rows.length; i++) {
  if (rows[i].kind === "clean") assert.equal(undone[i].done, false);
  else assert.equal(undone[i].done, rows[i].done);
}

assert.equal(zh("zh", "jobHead", "Today"), "今日任务");
assert.equal(zh("en", "jobHead", "Today"), "Today");
assert.equal(zh("zh", "mileLumen", "First Lumen"), "第一次流光");
assert.equal(zh("en", "mileLumen", "First Lumen"), "First Lumen");

const page = fs.readFileSync("web/main.mjs", "utf8");
function near(src, a, b) {
  const i = src.indexOf(a);
  assert.ok(i >= 0, "missing " + a);
  const window = src.slice(i, i + a.length + 60);
  assert.ok(window.includes(b), a + " without " + b);
}
near(page, "levelNear += 1;", "runNear += 1;");
near(page, "levelOvertakes += 1;", "runOvertakes += 1;");
const coinAt = page.indexOf("runCoins += countPaidCoins(pieces);");
const worthAt = page.indexOf("takeCoinWorth(pieces)");
assert.ok(coinAt > 0 && coinAt < worthAt, "coins counted before they are spent");
assert.ok(page.includes("runLevels += 1;"));
assert.ok(page.includes("if (lost) runHeartsLost += 1;"));
assert.ok(page.includes("noteJobs();"));
const src = fs.readFileSync("web/missions.mjs", "utf8");
assert.equal(src.includes("runMult"), false);
assert.equal(src.includes("断签"), false);

console.log("missions ok tiers 3 kinds " + kinds.size);
