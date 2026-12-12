// Pure portal state: sanitize offers, lane/key picks, active chips.
import assert from "node:assert/strict";
import { activeChips, keyPick, lanePick, offerCards, trailRows } from "../web/lawsui.mjs";

const good = {
  cards: [
    { id: "feather.1.1", lane: 0, label: "羽毛", say: "落得更轻", icon: "feather", tier: 1 },
    { id: "magnet.2.1", lane: 1, label: "磁铁", say: "吸得更远", icon: "magnet", tier: 2 },
    { id: "spring.1.1", lane: 2, label: "弹簧", say: "弹得更高", icon: "spring", tier: 1 },
  ],
};
const cards = offerCards(good);
assert.equal(cards.length, 3);
assert.deepEqual(cards.map((c) => c.lane), [0, 1, 2]);
assert.equal(lanePick(cards, 1), "magnet.2.1");
assert.equal(keyPick(cards, "1"), 0);
assert.equal(keyPick(cards, "Digit3"), 2);
assert.equal(keyPick(cards, "4"), -1);
assert.equal(offerCards({ cards: [] }).length, 0);
assert.equal(offerCards({ cards: [good.cards[0], good.cards[0], good.cards[2]] }).length, 0);
assert.equal(offerCards({ cards: [good.cards[0], good.cards[1], { ...good.cards[2], id: "bad" }] }).length, 0);
assert.equal(offerCards({ cards: [good.cards[0], good.cards[1], { ...good.cards[2], lane: 7 }] }).length, 0);
const chips = activeChips([{ id: "magnet.2.1", ttl: 2 }], "zh");
assert.equal(chips.length, 1);
assert.equal(chips[0].label, "磁铁");
assert.equal(chips[0].ttl, 2);
assert.deepEqual(activeChips(null), []);
const trail = trailRows([
  { kind: "KEEP", arm: "laws", cue: "磁铁 · 云朵收藏家", snap: { level: 3, laws: [{ id: "magnet.2.1", ttl: 2 }] } },
  { kind: "KEEP", arm: "run", cue: "x", snap: {} },
  { kind: "ROLLBACK", arm: "laws", cue: "y", snap: {} },
], "zh");
assert.equal(trail.length, 1);
assert.equal(trail[0].level, 3);
assert.equal(trail[0].label, "磁铁");
assert.equal(trail[0].icon, "magnet");
assert.equal(trailRows(null).length, 0);
console.log("laws ui ok");
