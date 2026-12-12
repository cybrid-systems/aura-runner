// Feel table. The text lives in feel.sexpr.mjs. Aura reads that same
// file. This module parses it and keeps the live copy a tune writes.
// Step reads the live numbers, so a kept change is the next step.

import { FEEL_TEXT } from "./feel.sexpr.mjs";

const PROTECTED = [
  "step", "collide", "finish-step", "road-at", "road-lookup", "road-index!",
  "road-same-ground?", "road-height", "road-grade", "grade-for-pace",
  "pace-on-grade", "launch-jump",
];

export const MOTION_KEYS = [
  "takeoff", "coyote", "forgive", "jump-buffer", "slide-buffer", "pickup-pad",
  "grace", "drag", "drag-scale", "ph", "pw", "sh",
  "g", "jump", "slide", "speed",
];

function skip(s, i) {
  while (i < s.length && " \t\n\r".includes(s[i])) i += 1;
  return i;
}

function parseNum(s, i) {
  let k = i;
  if (s[k] === "-") k += 1;
  let dot = false;
  let digits = 0;
  while (k < s.length) {
    const c = s[k];
    if (c >= "0" && c <= "9") {
      digits += 1;
      k += 1;
    } else if (c === "." && !dot) {
      dot = true;
      k += 1;
    } else break;
  }
  if (!digits || k <= i) return null;
  const n = Number(s.slice(i, k));
  if (!Number.isFinite(n)) return null;
  return { v: n, i: k };
}

function parseSym(s, i) {
  let k = i;
  while (k < s.length) {
    const c = s[k];
    const ok = (c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || (c >= "0" && c <= "9") || c === "-" || c === "!";
    if (!ok) break;
    k += 1;
  }
  if (k === i) return null;
  return { v: s.slice(i, k), i: k };
}

function parseOne(s, i) {
  if (i >= s.length) return null;
  const c = s[i];
  if (c === "(") return parseList(s, i + 1);
  if ((c >= "0" && c <= "9") || (c === "-" && s[i + 1] >= "0" && s[i + 1] <= "9")) return parseNum(s, i);
  if ((c >= "a" && c <= "z") || (c >= "A" && c <= "Z")) return parseSym(s, i);
  return null;
}

function parseList(s, i) {
  const acc = [];
  let k = i;
  while (k < s.length) {
    k = skip(s, k);
    if (k >= s.length) return null;
    if (s[k] === ")") return { v: acc, i: k + 1 };
    const one = parseOne(s, k);
    if (!one) return null;
    acc.push(one.v);
    k = one.i;
  }
  return null;
}

export function parseFeel(text) {
  if (typeof text !== "string" || text.length === 0 || text.length > 12000) return null;
  const i = skip(text, 0);
  const one = parseOne(text, i);
  if (!one || !Array.isArray(one.v) || one.v[0] !== "feel") return null;
  if (skip(text, one.i) !== text.length) return null;
  const specs = [];
  const vals = {};
  for (let n = 1; n < one.v.length; n++) {
    const row = one.v[n];
    if (!Array.isArray(row) || row.length !== 7) return null;
    const [name, layer, def, min, max, unit, source] = row;
    if (typeof name !== "string" || typeof layer !== "string") return null;
    if (typeof unit !== "string" || typeof source !== "string") return null;
    if (layer !== "design" && layer !== "derived" && layer !== "present") return null;
    if (![def, min, max].every((x) => typeof x === "number" && Number.isFinite(x))) return null;
    if (!(min <= def && def <= max)) return null;
    if (vals[name] !== undefined) return null;
    specs.push({ name, layer, default: def, min, max, unit, source });
    vals[name] = def;
  }
  if (!specs.length) return null;
  return { specs, vals };
}

const boot = parseFeel(FEEL_TEXT);
if (!boot) throw new Error("feel table");

const specs = boot.specs;
const defaults = { ...boot.vals };
let vals = { ...defaults };

export function feelSpecs() {
  return specs;
}

export function feelSpec(name) {
  for (let i = 0; i < specs.length; i++) if (specs[i].name === name) return specs[i];
  return null;
}

export function feelNum(name) {
  const n = vals[name];
  return typeof n === "number" ? n : defaults[name];
}

export function feelValues() {
  return { ...vals };
}

export function feelDefaults() {
  return { ...defaults };
}

export function charterHit(text) {
  if (typeof text !== "string") return false;
  for (let i = 0; i < PROTECTED.length; i++) {
    const name = PROTECTED[i];
    if (text.includes(`(define (${name} `) || text.includes(`(define (${name})`) || text.includes(`(define ${name} `)) {
      return true;
    }
  }
  return false;
}

function numText(n) {
  return String(n);
}

export function exportFeel(source = vals) {
  const lines = ["(feel"];
  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
    const v = source[spec.name];
    lines.push(`(${spec.name} ${spec.layer} ${numText(v)} ${numText(spec.min)} ${numText(spec.max)} ${spec.unit} ${spec.source})`);
  }
  lines.push(")");
  return lines.join("\n");
}

function reject(hint) {
  return { ok: false, hint, values: feelValues() };
}

function inRange(spec, value) {
  return typeof value === "number" && Number.isFinite(value) && value >= spec.min && value <= spec.max;
}

export function proposeFeel(name, value, fair) {
  const spec = feelSpec(name);
  if (!spec) return reject("没有这项");
  if (!inRange(spec, value)) return reject("超出范围");
  const prev = vals;
  vals = { ...prev, [name]: value };
  const text = exportFeel();
  if (charterHit(text) || (fair && fair(vals) === false)) {
    vals = prev;
    return reject(charterHit(text) ? "被宪法拒绝" : "这次不公平，已回到上一份");
  }
  return { ok: true, hint: "", values: feelValues() };
}

export function importFeel(text, fair) {
  if (charterHit(text)) return reject("被宪法拒绝");
  const next = parseFeel(text);
  if (!next) return reject("这份配置读不了");
  if (next.specs.length !== specs.length) return reject("这份配置读不了");
  const prev = vals;
  const merged = { ...defaults };
  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
    const row = next.specs[i];
    if (!row || row.name !== spec.name) return reject("这份配置读不了");
    if (!inRange(spec, next.vals[spec.name])) return reject("超出范围");
    merged[spec.name] = next.vals[spec.name];
  }
  vals = merged;
  if (charterHit(text) || (fair && fair(vals) === false)) {
    vals = prev;
    return reject(charterHit(text) ? "被宪法拒绝" : "这次不公平，已回到上一份");
  }
  return { ok: true, hint: "", values: feelValues() };
}

export function resetFeel() {
  vals = { ...defaults };
  return feelValues();
}

export function installFeel(next) {
  const prev = vals;
  const merged = { ...defaults };
  for (let i = 0; i < specs.length; i++) {
    const name = specs[i].name;
    const v = next[name];
    if (typeof v !== "number" || !Number.isFinite(v)) {
      vals = prev;
      return false;
    }
    merged[name] = v;
  }
  vals = merged;
  return true;
}

// Height gained while the takeoff push runs, then the coast to vy = 0.
// The live g and jump stay the stored numbers. Editing the height
// proposes a new jump and the cards bound refuses it when it leaves 9–16.
export function jumpHeight(v = vals) {
  return 0.5 * v.jump * v.takeoff + (v.jump * v.jump) / (2 * v.g);
}

export function apexTime(v = vals) {
  return v.takeoff + v.jump / v.g;
}

export function proposeHeight(h, fair) {
  if (typeof h !== "number" || !Number.isFinite(h)) return reject("超出范围");
  if (Math.abs(h - jumpHeight(defaults)) < 1e-12) return proposeFeel("jump", defaults.jump, fair);
  const g = vals.g;
  const t = vals.takeoff;
  const a = 1 / (2 * g);
  const b = t / 2;
  const disc = b * b + 4 * a * h;
  if (!(disc >= 0) || !(a > 0)) return reject("超出范围");
  return proposeFeel("jump", (-b + Math.sqrt(disc)) / (2 * a), fair);
}

export function proposeApex(t, fair) {
  if (typeof t !== "number" || !Number.isFinite(t)) return reject("超出范围");
  if (Math.abs(t - apexTime(defaults)) < 1e-12) return proposeFeel("g", defaults.g, fair);
  const dt = t - vals.takeoff;
  if (!(dt > 0)) return reject("超出范围");
  return proposeFeel("g", vals.jump / dt, fair);
}

export function motionKey(name) {
  return MOTION_KEYS.includes(name);
}

// Success grades. Light is an ordinary coin. Medium is a near miss, a
// Nice, or an overtake. Heavy is a gem, a star, a gate, the combo cap,
// or a heart back. A tune writes the same cells as the rest of the table.
const GRADE_EVENT = {
  coin: "light",
  near: "medium",
  nice: "medium",
  overtake: "medium",
  gem: "heavy",
  star: "heavy",
  gate: "heavy",
  combo: "heavy",
  heal: "heavy",
};

export function gradeName(event) {
  return GRADE_EVENT[event] || "light";
}

export function gradeRow(name) {
  const g = name === "light" || name === "medium" || name === "heavy" ? name : gradeName(name);
  return {
    name: g,
    steps: feelNum(`grade-${g}-stop`),
    trauma: feelNum(`grade-${g}-trauma`),
    zoom: feelNum(`grade-${g}-zoom`),
    zoomIn: feelNum(`grade-${g}-zoom-in`),
    zoomOut: feelNum(`grade-${g}-zoom-out`),
    flash: feelNum(`grade-${g}-flash`),
    layers: feelNum(`grade-${g}-layers`),
  };
}

// Gate clear and the combo cap are the only slow moments.
export function gradeEvent(event) {
  const row = gradeRow(gradeName(event));
  return {
    event,
    slow: event === "gate" || event === "combo",
    name: row.name,
    steps: row.steps,
    trauma: row.trauma,
    zoom: row.zoom,
    zoomIn: row.zoomIn,
    zoomOut: row.zoomOut,
    flash: row.flash,
    layers: row.layers,
  };
}
