// The evolver defaults on; ?evolver=0 turns it off, and ?daily=1
// keeps the observer but asks the core for the neutral bucket.
import { dailyFlag, evolverFlag } from "../web/evolver.mjs";

function q(text) {
  return new URLSearchParams(text);
}

const cases = [
  ["", 1, 0],
  ["?evolver=0", 0, 0],
  ["?evolver=1", 1, 0],
  ["?evolver=true", 1, 0],
  ["?evolver=2", 1, 0],
  ["?evolver=", 1, 0],
  ["?evolver=1&daily=1", 1, 1],
  ["?daily=1", 1, 1],
  ["?daily=0&evolver=1", 1, 0],
  ["?EVOLVER=1", 1, 0],
];
for (const [text, wantE, wantD] of cases) {
  const p = q(text);
  const gotE = evolverFlag(p);
  const gotD = dailyFlag(p);
  if (gotE !== wantE || gotD !== wantD) {
    throw new Error(`${text || "(none)"}: evolver ${gotE} daily ${gotD}, want ${wantE}/${wantD}`);
  }
}
if (evolverFlag(null) !== 1 || dailyFlag(null) !== 0) throw new Error("missing params");
if (evolverFlag({}) !== 1 || dailyFlag({}) !== 0) throw new Error("params without get");
console.log("evolver flags ok");
