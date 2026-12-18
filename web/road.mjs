// Twin of road-at in lib/phys.aura. Kind 1 is the road. Field 4 is the
// height at the start of the slab. Field 6, when present, is the rise
// across its width. A flat piece has neither, so the floor stays 0.
// Over a gap the floor is the lip of the ground that ended just behind.

// One scratch for the draw and the step. roadHeight and roadGrade copy the
// number out before the next sample, so the slab loop does not allocate a
// pose per query. roadAt still returns a fresh object for a stored result.
const roadScratch = { height: 0, grade: 0 };

// Cached sorted road-slab index per pieces array. Invalidated explicitly on
// chunk arrival / prune via invalidateRoadIndex(pieces), and also guarded by
// length + endpoint reference checks for callers that mutate arrays directly.
const roadIndexCache = new WeakMap();

export function invalidateRoadIndex(pieces) {
  if (pieces && typeof pieces === "object") roadIndexCache.delete(pieces);
}

function buildRoadIndex(pieces) {
  const len = pieces.length;
  const raw = [];
  for (let i = 0; i < len; i++) {
    const q = pieces[i];
    if (!q || q[0] !== 1) continue;
    const x0 = q[1];
    const w = q[2];
    const x1 = x0 + w;
    const y0 = q[4] || 0;
    const rise = q.length > 6 ? q[6] : 0;
    raw.push({ x0, x1, w, y0, rise, grade: w > 0.0001 ? rise / w : 0, ord: i });
  }
  const n = raw.length;
  if (n === 0) {
    return {
      len,
      first: len > 0 ? pieces[0] : null,
      last: len > 0 ? pieces[len - 1] : null,
      n: 0,
      disjoint: true,
      cursor: 0,
      x0: null,
      x1: null,
      w: null,
      y0: null,
      rise: null,
      grade: null,
      lip: null,
      ord: null,
      maxX1: null,
      byEndX1: null,
      byEndLip: null,
    };
  }

  raw.sort((a, b) => (a.x0 - b.x0) || (a.ord - b.ord));

  const x0 = new Float64Array(n);
  const x1 = new Float64Array(n);
  const w = new Float64Array(n);
  const y0 = new Float64Array(n);
  const rise = new Float64Array(n);
  const grade = new Float64Array(n);
  const lip = new Float64Array(n);
  const ord = new Int32Array(n);
  const maxX1 = new Float64Array(n);

  let disjoint = true;
  let runningMax = -Infinity;
  for (let i = 0; i < n; i++) {
    const s = raw[i];
    x0[i] = s.x0;
    x1[i] = s.x1;
    w[i] = s.w;
    y0[i] = s.y0;
    rise[i] = s.rise;
    grade[i] = s.grade;
    lip[i] = s.y0 + s.rise;
    ord[i] = s.ord;
    if (s.x1 > runningMax) runningMax = s.x1;
    maxX1[i] = runningMax;
    if (s.w <= 0 || (i > 0 && s.x0 < x1[i - 1])) {
      disjoint = false;
    }
  }

  let byEndX1 = null;
  let byEndLip = null;
  if (!disjoint) {
    // Sort by x1 ascending, breaking ties by ord descending so the last
    // entry with x1 <= x and maximal x1 has the smallest original index
    // (matching strict `x1 > bestEnd` in the linear scan).
    const byEnd = raw.slice().sort((a, b) => (a.x1 - b.x1) || (b.ord - a.ord));
    byEndX1 = new Float64Array(n);
    byEndLip = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      byEndX1[i] = byEnd[i].x1;
      byEndLip[i] = byEnd[i].y0 + byEnd[i].rise;
    }
  }

  return {
    len,
    first: pieces[0],
    last: pieces[len - 1],
    n,
    disjoint,
    cursor: 0,
    x0,
    x1,
    w,
    y0,
    rise,
    grade,
    lip,
    ord,
    maxX1,
    byEndX1,
    byEndLip,
  };
}

function getRoadIndex(pieces) {
  let idx = roadIndexCache.get(pieces);
  const len = pieces.length;
  const first = len > 0 ? pieces[0] : null;
  const last = len > 0 ? pieces[len - 1] : null;
  if (!idx || idx.len !== len || idx.first !== first || idx.last !== last) {
    idx = buildRoadIndex(pieces);
    roadIndexCache.set(pieces, idx);
  }
  return idx;
}

// Last index i in [0, n-1] such that arr[i] <= x, or -1 if none.
function upperBoundMinusOne(arr, n, x) {
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (arr[mid] <= x) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

function findDisjointIdx(idx, x) {
  const { x0, n } = idx;
  let c = idx.cursor;
  if (c >= 0 && c < n) {
    if (x >= x0[c]) {
      if (c + 1 >= n || x < x0[c + 1]) return c;
      if (c + 2 >= n || x < x0[c + 2]) {
        idx.cursor = c + 1;
        return c + 1;
      }
    } else if (c > 0 && x >= x0[c - 1]) {
      idx.cursor = c - 1;
      return c - 1;
    }
  }
  const found = upperBoundMinusOne(x0, n, x);
  idx.cursor = found < 0 ? 0 : found;
  return found;
}

function readRoad(x, pieces, out) {
  if (!pieces || pieces.length === 0) {
    out.height = 0;
    out.grade = 0;
    return out;
  }
  const idx = getRoadIndex(pieces);
  const n = idx.n;
  if (n === 0) {
    out.height = 0;
    out.grade = 0;
    return out;
  }

  if (idx.disjoint) {
    const i = findDisjointIdx(idx, x);
    if (i < 0) {
      out.height = 0;
      out.grade = 0;
      return out;
    }
    if (x < idx.x1[i]) {
      const wi = idx.w[i];
      const t = wi > 0.0001 ? (x - idx.x0[i]) / wi : 0;
      out.height = idx.y0[i] + idx.rise[i] * t;
      out.grade = idx.grade[i];
      return out;
    }
    out.height = idx.x1[i] > -1 ? idx.lip[i] : 0;
    out.grade = 0;
    return out;
  }

  // General path: overlapping slabs or zero-width ties.
  const hi = upperBoundMinusOne(idx.x0, n, x);
  let bestOrd = -1;
  let bestI = -1;
  for (let i = hi; i >= 0 && idx.maxX1[i] > x; i--) {
    if (x < idx.x1[i] && idx.ord[i] > bestOrd) {
      bestOrd = idx.ord[i];
      bestI = i;
    }
  }
  if (bestI >= 0) {
    const wi = idx.w[bestI];
    const t = wi > 0.0001 ? (x - idx.x0[bestI]) / wi : 0;
    out.height = idx.y0[bestI] + idx.rise[bestI] * t;
    out.grade = idx.grade[bestI];
    return out;
  }
  const j = upperBoundMinusOne(idx.byEndX1, n, x);
  out.height = (j >= 0 && idx.byEndX1[j] > -1) ? idx.byEndLip[j] : 0;
  out.grade = 0;
  return out;
}

export function roadAt(x, pieces) {
  return readRoad(x, pieces, { height: 0, grade: 0 });
}

export function roadHeight(x, pieces) {
  return readRoad(x, pieces, roadScratch).height;
}

export function roadGrade(x, pieces) {
  return readRoad(x, pieces, roadScratch).grade;
}

// Pace looks a step ahead and behind so a crest does not lurch the speed
// in one frame. A fully flat sample stays exactly 0, which keeps the
// golden trace on the unscaled pace.
export function gradeForPace(x, pieces) {
  const g = roadGrade(x, pieces);
  const a = roadGrade(x - 2, pieces);
  const b = roadGrade(x + 2, pieces);
  if (g === 0 && a === 0 && b === 0) return 0;
  return g * 0.5 + a * 0.25 + b * 0.25;
}

// Constant-power pace on a slope. Linear drag plus the weight along
// the hill is s^2 + k*sin(θ)*s - 1 = 0, so the downhill ratio is the
// reciprocal of the uphill one: the hill gives the speed back.
// sin(θ) = grade / sqrt(1 + grade^2), because grade is rise/run.
// Grade 0 returns the speed unchanged, or the flat golden moves.
// Twin of pace-on-grade in lib/phys.aura.
const PACE_GRADE = 4.2;
export function paceOnGrade(speed, grade) {
  if (grade === 0) return speed;
  const sin = grade / Math.sqrt(1 + grade * grade);
  const b = PACE_GRADE * sin;
  let scale = (-b + Math.sqrt(b * b + 4)) * 0.5;
  if (scale < 0.55) scale = 0.55;
  else if (scale > 1.65) scale = 1.65;
  return speed * scale;
}
