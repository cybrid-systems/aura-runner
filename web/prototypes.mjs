// The Aura-compiled geometry prototype table. The renderer reads only
// kind -> density/scale/shape/material; no theme name is branched on in
// this file or in the C kernel.
let rows = null;
let byKind = new Map();

export function applyPrototypes(msg) {
  const next = msg && Array.isArray(msg.proto) ? msg.proto : null;
  if (!next) return false;
  const map = new Map();
  for (const row of next) {
    if (!Array.isArray(row) || row.length < 5) continue;
    const [kind, density, scale, shape, material] = row;
    if (typeof kind !== "string") continue;
    if (!Number.isFinite(density) || !Number.isFinite(scale)) continue;
    map.set(kind, { density, scale, shape, material });
  }
  rows = next;
  byKind = map;
  return true;
}

export function protoTable() {
  return rows;
}

export function protoFor(kind) {
  return byKind.get(kind) || null;
}
