// Stardust save: version migration, a broken file, and a huge number.
// The trail stays on the existing puff. Low tier is one solid shape.

import assert from "node:assert/strict";
import fs from "node:fs";
import {
  DUST_MAX,
  DUST_RUN_MAX,
  META_VERSION,
  addDust,
  blankMeta,
  buyTrail,
  grantDust,
  readMeta,
  sanitizeMeta,
  trailLook,
  trailSolid,
  TRAILS,
} from "../web/meta.mjs";
import { zh } from "../web/i18n.mjs";

assert.equal(META_VERSION, 1);
assert.deepEqual(blankMeta().owned, ["cape"]);
assert.equal(trailLook(blankMeta()), null);

const migrated = sanitizeMeta({ dust: 12 });
assert.equal(migrated.version, 1);
assert.equal(migrated.dust, 12);
assert.equal(migrated.earned, 12);
assert.equal(migrated.trail, "cape");
assert.ok(migrated.owned.includes("cape"));

assert.equal(sanitizeMeta(null).dust, 0);
assert.equal(sanitizeMeta([]).dust, 0);
assert.equal(sanitizeMeta({ version: 9, dust: 40 }).dust, 0);
assert.equal(sanitizeMeta("nope").trail, "cape");

const huge = sanitizeMeta({ version: 1, dust: 1e15, earned: 1e15, levels: 1e9, trail: "no-such" });
assert.equal(huge.dust, DUST_MAX);
assert.equal(huge.earned, DUST_MAX);
assert.equal(huge.levels, 9999);
assert.equal(huge.trail, "cape");
assert.ok(huge.owned.includes("cape"));

const store = new Map();
const storage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
};
store.set("lumen-meta", "{");
assert.equal(readMeta(storage).dust, 0);
store.set("lumen-meta", JSON.stringify({ dust: 4, earned: 4 }));
assert.equal(readMeta(storage).version, 1);
assert.equal(readMeta(storage).dust, 4);

assert.equal(grantDust(39, 0), 0);
assert.equal(grantDust(40, 0), 1);
assert.equal(grantDust(80, 1), 8);
assert.equal(grantDust(100000, 10), DUST_RUN_MAX);
const gained = addDust({ version: 1, dust: DUST_MAX - 1, earned: DUST_MAX - 1, trail: "cape", owned: ["cape"], levels: 0, lumen: false }, 50);
assert.equal(gained.dust, DUST_MAX);
assert.equal(gained.earned, DUST_MAX);

const rich = { ...blankMeta(), dust: 40, earned: 40 };
const bought = buyTrail(rich, "rose");
assert.equal(bought.trail, "rose");
assert.equal(bought.dust, 16);
assert.equal(bought.earned, 40);
assert.ok(bought.owned.includes("rose"));
assert.equal(buyTrail(bought, "spark"), bought);
assert.equal(buyTrail(rich, "nope"), rich);
const again = buyTrail(bought, "cape");
assert.equal(again.trail, "cape");
assert.equal(again.dust, 16);

assert.deepEqual(trailSolid(null, "high", false), { rgb: null, shape: 2 });
assert.equal(trailSolid(trailLook(bought), "low", false).shape, 2);
assert.equal(trailSolid(trailLook(bought), "high", false).shape, 1);
assert.equal(trailSolid(trailLook(bought), "high", true).shape, 2);
assert.deepEqual(trailSolid({ rgb: [0.1, 0.2, 0.3], shape: 9 }, "medium", false).shape, 2);

for (const row of TRAILS) {
  assert.ok(row.en && row.zh, row.id);
  assert.notEqual(row.en, row.zh, row.id);
  assert.ok(row.shape === 0 || row.shape === 1 || row.shape === 2, row.id);
}
assert.equal(zh("zh", "dustLine", "x", 4), "星尘 4");
assert.equal(zh("en", "dustLine", "Stardust 4", 4), "Stardust 4");
assert.equal(zh("zh", "trailPick", "Trail"), "拖尾");
assert.equal(zh("en", "trailPick", "Trail"), "Trail");

const render = fs.readFileSync("web/render.mjs", "utf8");
const metaSrc = fs.readFileSync("web/meta.mjs", "utf8");
const page = fs.readFileSync("web/main.mjs", "utf8");
assert.equal(render.includes("createFramebuffer"), false);
const at = render.indexOf("const trailN");
const end = render.indexOf("const sparkSlots");
const trail = render.slice(at, end);
assert.ok(trail.includes("trailSolid"), "the puff asks the cosmetic");
assert.ok(trail.includes("pal.cape"), "no colour keeps the cape");
assert.equal(trail.includes("createFramebuffer"), false);
assert.ok(page.includes("frameArgs.cape = trailLook(meta)"));
assert.equal(metaSrc.includes("runMult"), false);
assert.equal(metaSrc.includes("feverPickupMult"), false);
assert.equal(page.includes("rules.worth"), true);

console.log("meta ok version " + META_VERSION + " dust-cap " + DUST_MAX + " run-cap " + DUST_RUN_MAX + " low-shape 2");
