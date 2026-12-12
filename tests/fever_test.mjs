// Pure Fever rules. The page and the replay both call these.
import { awardPickup } from "../web/score.mjs";
import { MULT_CAP } from "../web/runstate.mjs";
import { effectFor, layersFor } from "../web/music.mjs";
import {
  FEVER_FRAMES, FEVER_MAGNET, FEVER_S, FLOW_LINE, FLOW_NEAR, FLOW_NICE, FLOW_OVERTAKE,
  feverBloom, feverMagnet, feverPickupMult, feverTrailEmit, flowBlank, flowFill, flowHit, flowTick,
  lineCleared, playFlow, stampCoinLines,
} from "../web/score.mjs";

export function checkPure(check) {
  check("near-nice-over-line", FLOW_NEAR === 16 && FLOW_NICE === 22 && FLOW_OVERTAKE === 30 && FLOW_LINE === 42
    && FLOW_NEAR !== FLOW_NICE && FLOW_NICE !== FLOW_OVERTAKE && FLOW_OVERTAKE !== FLOW_LINE);
  check("fever-length", FEVER_S === 8 && FEVER_FRAMES === 480 && FEVER_MAGNET === 2.4);

  const near = flowFill(flowBlank(), "near");
  check("fill-near", near.bar === 16 && !near.on && !near.started);
  const decayed = flowTick(near, 1 / 60, true);
  check("decay-frame", decayed.bar === 15.8 && !decayed.on && !decayed.ended);
  let faded = near;
  for (let i = 0; i < 80; i++) faded = flowTick(faded, 1 / 60, true);
  check("decay-floor", faded.bar === 0 && !faded.on);
  check("decay-stays", flowTick(faded, 1 / 60, true).bar === 0);

  const under = flowFill({ bar: 83, frames: 0, on: false, mercy: false }, "near");
  const over = flowFill({ bar: 84, frames: 0, on: false, mercy: false }, "near");
  check("trigger-edge", !under.on && under.bar === 99 && !under.started
    && over.on && over.started && over.frames === FEVER_FRAMES && over.mercy && over.bar === 100);

  const held = flowFill(over, "line");
  check("no-stack", held.on && !held.started && held.frames === FEVER_FRAMES && held.bar === 100);
  const still = flowTick({ bar: 100, frames: 2, on: true, mercy: true }, 1 / 60, true);
  check("end-hold", still.on && !still.ended && still.frames === 1 && still.bar === 100);
  const done = flowTick(still, 1 / 60, true);
  check("end-edge", done.ended && !done.on && done.bar === 0 && done.frames === 0);

  const quiet = flowFill(flowBlank(), "line", false);
  check("fill-off", quiet.bar === 0 && !quiet.started && !quiet.on);
  const wiped = flowTick(over, 1 / 60, false);
  check("tick-off", !wiped.on && !wiped.ended && wiped.bar === 0);

  const spared = flowHit(over, true, true);
  check("mercy-first", !spared.spendHeart && spared.ended && !spared.on);
  const second = flowHit(spared, true, true);
  check("mercy-second", second.spendHeart && !second.ended && !second.on);
  const strict = flowHit(over, false, true);
  check("mercy-off", strict.spendHeart && strict.on && !strict.ended && strict.frames === FEVER_FRAMES);
  const plainHit = flowHit(flowBlank(), true, true);
  check("hit-idle", plainHit.spendHeart && !plainHit.ended);

  check("mult-off", feverPickupMult(1, false) === 1 && feverPickupMult(4, false) === 4);
  check("mult-on", feverPickupMult(1, true) === 2 && feverPickupMult(3, true) === 6);
  check("mult-cap", feverPickupMult(5, true) === MULT_CAP && feverPickupMult(8, true) === MULT_CAP
    && feverPickupMult(5, true) <= MULT_CAP);
  const hot = awardPickup(25, 4, 9999, 0, 1, 0, feverPickupMult(5, true));
  const cap = awardPickup(25, 4, 9999, 0, 1, 0, MULT_CAP);
  const coin = awardPickup(25, 0, 0, 1000, 1, 0);
  check("award-cap", hot.gained === cap.gained && coin.gained === 25 && coin.extra === 0);

  check("magnet-off", feverMagnet(0, false) === 0 && feverMagnet(2.4, false) === 2.4);
  check("magnet-on", feverMagnet(0, true) === FEVER_MAGNET && feverMagnet(3, true) === 3);

  let bloomOk = feverBloom(0, 1) === 0;
  for (let i = 0; i < 60; i++) {
    const b = feverBloom(0.16, i / 60);
    if (!(b <= 0.16 + 1e-9) || !(b >= 0.16 * 0.78 - 1e-9)) bloomOk = false;
  }
  check("bloom-cap", bloomOk);
  check("trail-off", feverTrailEmit(0.5, false) === 0.5);
  check("trail-on", feverTrailEmit(0.9, true) === Math.min(1, 0.9 * 1.22) && feverTrailEmit(0.95, true) === 1);

  const baseLayers = layersFor(2, 8, 1, false, "build");
  check("layer", layersFor(2, 8, 1, false, "build", true) === baseLayers + 1
    && layersFor(4, 20, 20, false, "peak", true) === 4
    && layersFor(2, 8, 1, true, "build", true) === 1
    && layersFor(2, 8, 1, false, "peak") === baseLayers + 1);
  const feverCue = effectFor("fever");
  const feverEnd = effectFor("fever-end");
  check("stinger", !!(feverCue && feverCue.stinger && feverEnd && feverEnd.stinger)
    && !feverCue.lift && !feverEnd.lift && effectFor("nope") === null);

  const row = [0, 1.2, 2.4].map((x) => [5, x, 0.42, 0.42, 0.5, 1]);
  stampCoinLines(row);
  check("line-open", row[0].line === row[2].line && row[0].lineN === 3 && !lineCleared(row));
  row[0][0] = 0;
  row[0].paid = 25;
  check("line-mid", !lineCleared(row));
  row[0].paid = 0;
  row[1][0] = 0;
  row[1].paid = 25;
  check("line-two", !lineCleared(row));
  row[1].paid = 0;
  row[2][0] = 0;
  row[2].paid = 25;
  check("line-done", lineCleared(row));
  row[2].paid = 0;
  check("line-once", !lineCleared(row));

  const pair = [0, 1.2].map((x) => [5, x, 0.42, 0.42, 0.5, 1]);
  stampCoinLines(pair);
  pair[0][0] = 0;
  pair[0].paid = 25;
  pair[1][0] = 0;
  pair[1].paid = 25;
  check("line-short", pair[0].lineN === 2 && !lineCleared(pair));

  const split = [0, 1.2, 2.4, 8, 9.2, 10.4].map((x) => [5, x, 0.42, 0.42, 0.5, 1]);
  stampCoinLines(split);
  check("line-gap", split[0].line !== split[3].line);
  for (let i = 3; i < 6; i++) {
    split[i][0] = 0;
    split[i].paid = i === 5 ? 25 : 0;
  }
  check("line-other", lineCleared(split) && split[0][0] === 5);

  const script = {
    frames: 30, enabled: true, mercy: true, mult: 1, worth: 25,
    events: [
      { frame: 0, kind: "line" }, { frame: 0, kind: "overtake" },
      { frame: 0, kind: "nice" }, { frame: 0, kind: "near" },
      { frame: 4, kind: "coin" },
    ],
  };
  const a = playFlow(script);
  const b = playFlow(script);
  check("replay-twin", a.start === 0 && a.score === 50 && a.end === -1 && a.on
    && JSON.stringify(a) === JSON.stringify(b));
}

const invoked = process.argv[1] && process.argv[1].endsWith("fever_test.mjs");
if (invoked) {
  let failed = 0;
  checkPure((name, ok) => {
    if (!ok) {
      failed += 1;
      console.error("fail", name);
    }
  });
  if (failed) process.exit(1);
  console.log("fever pure ok");
}
