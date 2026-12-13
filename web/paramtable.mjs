// The compact parameter table the Aura core compiles from an S-expr
// recipe. The page keeps the exact same words; it does not reinterpret
// them into gameplay. A malformed or older table is ignored, and the
// local twin keeps the rules it already had.

export const PARAM_VERSION = 1;
export const PARAM_MAGIC = 1280658757;

let table = null;
let rev = 0;
let seq = 0;

export function tableValid(t) {
  return Array.isArray(t) &&
    t.length > 8 &&
    t[0] === PARAM_MAGIC &&
    t[1] === PARAM_VERSION &&
    t[2] === t.length &&
    t[6] === 0;
}

export function applyParamTable(msg) {
  if (!msg || !tableValid(msg.pt)) return false;
  table = msg.pt;
  rev = Number.isFinite(msg["pt-rev"]) ? msg["pt-rev"] : rev;
  seq = Number.isFinite(msg["pt-seq"]) ? msg["pt-seq"] : seq;
  return true;
}

export function paramTableNow() {
  return table;
}

export function paramSeqNow() {
  return seq;
}

export function paramRevNow() {
  return rev;
}

export function paramPhysics(t = table) {
  // Header 8, then count, then the kernel's LUMEN_R_* words.
  if (!tableValid(t) || t[8] < 1) return null;
  return t.slice(9, 9 + t[8]);
}
