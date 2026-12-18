// Equivalence test & microbenchmark for web/road.mjs indexed lookup.
import { gradeForPace, invalidateRoadIndex, roadAt, roadGrade, roadHeight } from "../web/road.mjs";

function readRoadRef(x, pieces) {
  let lip = 0;
  let bestEnd = -1;
  let height = 0;
  let grade = 0;
  let hit = false;
  if (pieces) {
    for (let i = 0; i < pieces.length; i++) {
      const q = pieces[i];
      if (!q || q[0] !== 1) continue;
      const x0 = q[1];
      const w = q[2];
      const x1 = x0 + w;
      const y0 = q[4] || 0;
      const rise = q.length > 6 ? q[6] : 0;
      if (x >= x0 && x < x1) {
        const t = w > 0.0001 ? (x - x0) / w : 0;
        height = y0 + rise * t;
        grade = w > 0.0001 ? rise / w : 0;
        hit = true;
      } else if (x1 <= x && x1 > bestEnd) {
        lip = y0 + rise;
        bestEnd = x1;
      }
    }
  }
  return { height: hit ? height : lip, grade: hit ? grade : 0 };
}

function assertEq(label, got, want) {
  if (Object.is(got, want)) return;
  if (typeof got === "number" && typeof want === "number" && Math.abs(got - want) <= 1e-12) return;
  throw new Error(`${label}: got ${got}, want ${want}`);
}

function verifyAll(label, pieces, xs) {
  for (const x of xs) {
    const ref = readRoadRef(x, pieces);
    const gotAt = roadAt(x, pieces);
    const gotH = roadHeight(x, pieces);
    const gotG = roadGrade(x, pieces);
    assertEq(`${label} x=${x} roadAt.height`, gotAt.height, ref.height);
    assertEq(`${label} x=${x} roadAt.grade`, gotAt.grade, ref.grade);
    assertEq(`${label} x=${x} roadHeight`, gotH, ref.height);
    assertEq(`${label} x=${x} roadGrade`, gotG, ref.grade);
  }
}

// 1. Empty / null / non-road
verifyAll("null", null, [-5, 0, 10]);
verifyAll("empty", [], [-5, 0, 10]);
verifyAll("non-road", [[2, 0, 10, 1, 2], [3, 10, 5, 1, 0]], [-2, 0, 5, 12]);

// 2. Disjoint track with gaps, slopes, negative x1 <= -1, tiny width
const disjoint = [
  [1, -10, 5, 0, 3, 0, 1],       // [-10, -5], x1=-5 <= -1
  [1, -0.5, 4.5, 0, 1.0, 0, 0.9], // [-0.5, 4.0], lip=1.9
  [2, 1, 1, 1, 0],               // non-road
  [1, 6, 8, 0, 1.9, 0, -0.8],    // [6, 14], lip=1.1
  [1, 14, 0.00005, 0, 2.5, 0, 0.3], // tiny width
  [1, 16, 10, 0, 0, 0, 2.0],     // [16, 26]
];
const xs1 = [-12, -10, -7, -5, -4, -1, -0.5, 0, 2, 3.999, 4, 5, 6, 10, 13.99, 14, 14.00002, 14.00005, 15, 16, 21, 26, 30];
verifyAll("disjoint-seq", disjoint, xs1);
verifyAll("disjoint-rev", disjoint, xs1.slice().reverse());

// 3. Overlapping slabs + unsorted + x1 ties + zero-width
const overlapping = [
  [1, 10, 10, 0, 2, 0, 1],   // [10, 20], lip=3 (ord 0)
  [1, 0, 12, 0, 1, 0, 0.5],  // [0, 12], overlaps [10,12], ord 1 > ord 0 -> wins on [10,12)
  [1, 15, 5, 0, 5, 0, -1],   // [15, 20], x1=20 ties with ord 0! lip=4, ord 2 > ord 0 -> ord 0 wins lip at x>=20
  [1, 25, 0, 0, 7, 0, 1],    // zero-width at 25, lip=8
  [1, 25, 0, 0, 9, 0, 1],    // zero-width tie at 25, lip=10 -> earlier ord wins lip
  [1, 30, 6, 0, 1.5, 0, 0],  // [30, 36]
];
const xs2 = [-2, 0, 5, 9.9, 10, 11, 11.99, 12, 14, 15, 17, 19.99, 20, 22, 25, 25.001, 29, 30, 33, 36, 40];
verifyAll("overlap-seq", overlapping, xs2);
verifyAll("overlap-rev", overlapping, xs2.slice().reverse());

// 4. In-place mutation detection (push + splice + invalidateRoadIndex)
const mut = [
  [1, 0, 10, 0, 0, 0, 1],
  [2, 5, 1, 1, 0],
];
verifyAll("mut-0", mut, [0, 5, 10, 15]);
mut.push([1, 12, 8, 0, 2, 0, -1]);
verifyAll("mut-push", mut, [0, 5, 10, 11, 12, 16, 20, 25]);
mut.splice(0, 1);
invalidateRoadIndex(mut);
verifyAll("mut-splice", mut, [0, 5, 10, 11, 12, 16, 20, 25]);

// 5. roadAt returns fresh object
const a1 = roadAt(2, disjoint);
const a2 = roadAt(10, disjoint);
if (a1 === a2) throw new Error("roadAt must return a fresh object");

// 6. Random fuzz (seeded LCG)
let seed = 1337;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
for (let trial = 0; trial < 20; trial++) {
  const arr = [];
  let x = -2;
  const allowOverlap = trial >= 10;
  for (let i = 0; i < 40; i++) {
    if (rand() < 0.35) {
      arr.push([2, x, 1, 1, 0]);
      continue;
    }
    const w = allowOverlap ? (rand() < 0.1 ? 0 : rand() * 12) : (0.5 + rand() * 10);
    const x0 = allowOverlap ? x + (rand() - 0.35) * 6 : x + (rand() < 0.3 ? rand() * 3 : 0);
    const y0 = (rand() - 0.3) * 4;
    const rise = (rand() - 0.5) * 2;
    arr.push([1, x0, w, 0, y0, 0, rise]);
    x = Math.max(x, x0 + w);
  }
  const qs = [];
  for (let q = 0; q < 80; q++) qs.push(-5 + rand() * (x + 15));
  verifyAll(`fuzz-${trial}`, arr, qs);
}

// 7. gradeForPace equivalence
for (const x of [0, 2, 4, 8, 12, 18, 22]) {
  const gRef = readRoadRef(x, disjoint).grade;
  const aRef = readRoadRef(x - 2, disjoint).grade;
  const bRef = readRoadRef(x + 2, disjoint).grade;
  const want = (gRef === 0 && aRef === 0 && bRef === 0) ? 0 : (gRef * 0.5 + aRef * 0.25 + bRef * 0.25);
  assertEq(`gradeForPace x=${x}`, gradeForPace(x, disjoint), want);
}

// 8. Microbenchmark: realistic 360-piece track (90 road slabs + 270 obstacles/coins)
const benchPieces = [];
let bx = 0;
for (let i = 0; i < 90; i++) {
  const w = 8 + (i % 5) * 2;
  benchPieces.push([1, bx, w, 0, (i % 4) * 0.3, 0, ((i % 3) - 1) * 0.2]);
  for (let k = 0; k < 3; k++) {
    benchPieces.push([2 + (k % 3), bx + k * 2.5, 1, 1, 0]);
  }
  bx += w + (i % 7 === 0 ? 2 : 0);
}
const NQ = 100000;
const monoXs = new Float64Array(NQ);
const randXs = new Float64Array(NQ);
for (let i = 0; i < NQ; i++) {
  monoXs[i] = ((i * 0.05) % bx);
  randXs[i] = rand() * bx;
}

// Warmup
let sink = 0;
for (let i = 0; i < 2000; i++) {
  sink += readRoadRef(monoXs[i], benchPieces).height + roadHeight(monoXs[i], benchPieces);
}

const t0 = performance.now();
for (let i = 0; i < NQ; i++) sink += readRoadRef(monoXs[i], benchPieces).height;
const refMonoMs = performance.now() - t0;

const t1 = performance.now();
for (let i = 0; i < NQ; i++) sink += roadHeight(monoXs[i], benchPieces);
const optMonoMs = performance.now() - t1;

const t2 = performance.now();
for (let i = 0; i < NQ; i++) sink += readRoadRef(randXs[i], benchPieces).height;
const refRandMs = performance.now() - t2;

const t3 = performance.now();
for (let i = 0; i < NQ; i++) sink += roadHeight(randXs[i], benchPieces);
const optRandMs = performance.now() - t3;

if (!Number.isFinite(sink)) throw new Error("NaN sink");
console.log(
  `road ok  pieces=${benchPieces.length} slabs=90 queries=${NQ}  ` +
  `mono: ${refMonoMs.toFixed(1)}ms -> ${optMonoMs.toFixed(1)}ms (${(refMonoMs / Math.max(0.01, optMonoMs)).toFixed(1)}x)  ` +
  `rand: ${refRandMs.toFixed(1)}ms -> ${optRandMs.toFixed(1)}ms (${(refRandMs / Math.max(0.01, optRandMs)).toFixed(1)}x)`
);
