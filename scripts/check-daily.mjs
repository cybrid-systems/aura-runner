// Today's seed, the midnight boundary, and a text-only share.
// The chunk golden is tests/daily_test.aura. This file does not run Aura.

import assert from "node:assert/strict";
import fs from "node:fs";
import {
  betterDaily,
  dailySeed,
  dailySeedFor,
  nextUtcDay,
  noteStreak,
  pageSeed,
  readDaily,
  readStreak,
  sanitizeDaily,
  shareDaily,
  utcDay,
  writeDaily,
  writeStreak,
} from "../web/daily.mjs";
import { dailyFlag } from "../web/evolver.mjs";
import { zh } from "../web/i18n.mjs";

const DAY = "20261212";
const SEED = 1932631058;
assert.equal(dailySeed(DAY), SEED);
assert.equal(dailySeed(DAY), dailySeed(DAY));
assert.equal(dailySeedFor(new Date("2026-12-12T15:00:00Z")), SEED);

const before = new Date("2026-12-12T23:59:59Z");
const after = new Date("2026-12-13T00:00:00Z");
assert.equal(utcDay(before), DAY);
assert.equal(utcDay(after), "20261213");
assert.notEqual(dailySeed(utcDay(before)), dailySeed(utcDay(after)));
assert.equal(nextUtcDay(DAY), "20261213");

// A clock west or east of UTC that is still this UTC day matches.
const sameUtc = new Date("2026-12-13T07:30:00+08:00");
assert.equal(utcDay(sameUtc), DAY);
assert.equal(dailySeed(utcDay(sameUtc)), SEED);
const crossed = new Date("2026-12-12T20:30:00-05:00");
assert.equal(utcDay(crossed), "20261213");
assert.notEqual(dailySeed(utcDay(crossed)), SEED);

const q = (s) => new URLSearchParams(s);
assert.equal(pageSeed(q("daily=1"), before), SEED);
assert.equal(pageSeed(q("daily=1&seed=7"), before), 7);
assert.equal(pageSeed(q("seed=7"), before), 7);
assert.equal(pageSeed(q(""), before), 42);
assert.equal(pageSeed(q("daily=1&seed=0"), before), SEED);
assert.equal(dailyFlag(q("daily=1")), 1);
assert.equal(dailyFlag(q("")), 0);
assert.equal(dailyFlag(q("daily=0")), 0);

assert.deepEqual(noteStreak({ last: "20261211", streak: 4 }, DAY), { last: DAY, streak: 5 });
assert.deepEqual(noteStreak({ last: DAY, streak: 4 }, DAY), { last: DAY, streak: 4 });
assert.deepEqual(noteStreak({ last: DAY, streak: 0 }, DAY), { last: DAY, streak: 1 });
assert.deepEqual(noteStreak({ last: "20261210", streak: 9 }, DAY), { last: DAY, streak: 1 });
assert.deepEqual(noteStreak(null, DAY), { last: DAY, streak: 1 });
assert.equal(Object.hasOwn(noteStreak({ last: "20261210", streak: 3 }, DAY), "broken"), false);

const store = new Map();
const storage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
};
assert.deepEqual(readDaily(storage, DAY), { points: 0, meters: 0, level: 1 });
writeDaily(storage, DAY, { points: 40, meters: 12, level: 2 });
const kept = betterDaily(readDaily(storage, DAY), { points: 10, meters: 3, level: 1 });
assert.equal(kept.points, 40);
assert.equal(kept.level, 2);
assert.deepEqual(sanitizeDaily({ points: 900000, meters: -4, level: 99 }), { points: 500000, meters: 0, level: 40 });
store.set("lumen-daily-" + DAY, "{");
assert.deepEqual(readDaily(storage, DAY), { points: 0, meters: 0, level: 1 });
writeStreak(storage, noteStreak(readStreak(storage), DAY));
assert.equal(readStreak(storage).streak, 1);
store.set("lumen-daily-streak", "nope");
assert.deepEqual(readStreak(storage), { last: "", streak: 0 });

const text = shareDaily("https://play.example", "/lumen/", 7, "a.1", DAY, 40, "en");
assert.equal(text, "Daily 20261212 / Score 40\nhttps://play.example/lumen/?daily=1&seed=7&cards=a.1");
const zhText = shareDaily("https://play.example", "/lumen/", 7, "a.1", DAY, 40, "zh");
assert.ok(zhText.startsWith("今日 20261212 / 得分 40\n"));
assert.equal(zhText.split("\n")[1], text.split("\n")[1]);
assert.equal(text.includes("data:"), false);
assert.equal(text.includes("blob:"), false);
assert.equal(zh("zh", "dailyBest", "x", 12), "今日最佳 12");
assert.equal(zh("en", "dailyBest", "Today's best 12", 12), "Today's best 12");
assert.equal(zh("zh", "dailyDays", "x", 3), "连续 3 天");
assert.equal(zh("en", "dailyDays", "3 days", 3), "3 days");

const page = fs.readFileSync("web/main.mjs", "utf8");
const evolver = fs.readFileSync("web/evolver.mjs", "utf8");
assert.ok(page.includes("pageSeed(params, new Date())"));
assert.ok(page.includes("daily: dailyFlag(params)"));
assert.ok(page.includes("shareDaily("));
assert.ok(page.includes("?seed=${seed}&cards=${ids}"));
assert.ok(!page.includes("seedParam ? Number(seedParam) : 42"));
assert.ok(evolver.includes('params.get("daily") === "1"'));
const words = fs.readFileSync("web/daily.mjs", "utf8") + fs.readFileSync("web/i18n.mjs", "utf8");
assert.equal(words.includes("断签"), false);
assert.equal(words.includes("streak broken"), false);

console.log("daily ok seed " + DAY + "=" + SEED + " midnight " + DAY + "/20261213 streak 1 share text");
