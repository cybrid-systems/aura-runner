// Twin of road-at in lib/phys.aura. Kind 1 is the road. Field 4 is the
// height at the start of the slab. Field 6, when present, is the rise
// across its width. A flat piece has neither, so the floor stays 0.
// Over a gap the floor is the lip of the ground that ended just behind.

export function roadAt(x, pieces) {
  let hit = null;
  let lip = 0;
  let bestEnd = -1;
  if (!pieces) return { height: 0, grade: 0 };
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
      const grade = w > 0.0001 ? rise / w : 0;
      hit = { height: y0 + rise * t, grade };
    } else if (x1 <= x && x1 > bestEnd) {
      lip = y0 + rise;
      bestEnd = x1;
    }
  }
  return hit || { height: lip, grade: 0 };
}

export function roadHeight(x, pieces) {
  return roadAt(x, pieces).height;
}

export function roadGrade(x, pieces) {
  return roadAt(x, pieces).grade;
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
