// Twin of lib/ease.aura. The numbers are the starting assist.
// N=3 hits inside 60 s, one parameter, +0.02, cap 0.20.
// M=8 clears walk back by 0.01, never under the baseline.
// Those cuts have not been playtested. Off leaves the state untouched.

const NAMES = ["forgive", "coyote", "jump-buffer", "slide-buffer"];
const STEP_UP = 2;
const STEP_DOWN = 1;
const CAP = 20;
const NEED_HITS = 3;
const NEED_CLEARS = 8;
const WINDOW = 60;

function cents(v) {
  return Math.round(Number(v) * 100);
}

function units(c) {
  return c / 100;
}

export function easeFixed(v) {
  const c = cents(v);
  const whole = Math.floor(c / 100);
  const frac = c - whole * 100;
  return String(whole) + "." + (frac < 10 ? "0" : "") + String(frac);
}

export function easeBlank(on = false) {
  return {
    on: !!on,
    hits: [],
    clears: 0,
    cursor: 0,
    forgive: 0.12,
    coyote: 0.12,
    "jump-buffer": 0.14,
    "slide-buffer": 0.14,
    "base-forgive": 0.12,
    "base-coyote": 0.12,
    "base-jump-buffer": 0.14,
    "base-slide-buffer": 0.14,
  };
}

function ceiling(baseCents) {
  return baseCents > CAP ? baseCents : CAP;
}

function pick(st, dir) {
  for (let i = 0; i < 4; i++) {
    const idx = (st.cursor + i) % 4;
    const name = NAMES[idx];
    const oldC = cents(st[name]);
    const baseC = cents(st["base-" + name]);
    const nextC = dir > 0 ? oldC + STEP_UP : oldC - STEP_DOWN;
    if (dir > 0 && nextC <= ceiling(baseC)) {
      return { name, old: units(oldC), new: units(nextC), idx, was: st.cursor };
    }
    if (dir < 0 && nextC >= baseC && nextC < oldC) {
      return { name, old: units(oldC), new: units(nextC), idx, was: st.cursor };
    }
  }
  return null;
}

function move(st, dir, why) {
  const row = pick(st, dir);
  if (!row) return [st, null];
  st[row.name] = row.new;
  st.cursor = (row.idx + 1) % 4;
  return [st, { name: row.name, old: row.old, new: row.new, why, was: row.was, failed: false }];
}

function onHit(st, t) {
  st.clears = 0;
  const cut = t - WINDOW;
  const hits = st.hits.filter((hit) => hit >= cut);
  hits.push(t);
  st.hits = hits;
  if (hits.length < NEED_HITS) return [st, null];
  st.hits = [];
  return move(st, 1, "hits");
}

function onClear(st) {
  st.hits = [];
  const n = st.clears + 1;
  if (n < NEED_CLEARS) {
    st.clears = n;
    return [st, null];
  }
  st.clears = 0;
  return move(st, -1, "clears");
}

// kind is "hit" or "clear". Off returns the same object and no change.
export function easeEvent(st, kind, t) {
  if (!st || !st.on) return [st, null];
  if (kind === "hit") return onHit(st, t);
  if (kind === "clear") return onClear(st);
  return [st, null];
}

export function easeValue(st, name) {
  return st ? st[name] : 0;
}
