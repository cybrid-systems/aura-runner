// The over screen. Space and Enter restart after a short guard. The jump
// key is swallowed for that same window so a mash cannot land in the next
// run. R and the play-again button are not decided here.
//
// 400 ms sits inside the 0.3–0.5 s mis-tap window. It has not been playtested.

export const OVER_GUARD_MS = 400;

export function overReady(now, overAt) {
  if (!Number.isFinite(now) || !Number.isFinite(overAt)) return false;
  return now - overAt >= OVER_GUARD_MS;
}

export function overKeyKind(code, key) {
  const c = code || "";
  if (c === "Space" || c === "Enter" || key === " ") return "restart";
  if (c === "ArrowUp" || c === "KeyW") return "jump";
  return "";
}

// "drop" swallows the key. "restart" starts a run. "pass" leaves it alone.
export function overKeyAction(kind, now, overAt) {
  if (kind !== "restart" && kind !== "jump") return "pass";
  if (!overReady(now, overAt)) return "drop";
  if (kind === "restart") return "restart";
  return "pass";
}

// Keys that arrived while the card was up. A dropped key is not a jump
// of the next run. Space after the card has closed is not a jump either.
export function applyOverKeys(overAt, keys) {
  let over = true;
  let restarts = 0;
  let dropped = 0;
  let jumps = 0;
  let restartAt = 0;
  const list = keys || [];
  for (let i = 0; i < list.length; i++) {
    const key = list[i];
    if (!over) {
      if (key.kind === "jump") jumps += 1;
      continue;
    }
    const action = overKeyAction(key.kind, key.at, overAt);
    if (action === "drop") dropped += 1;
    else if (action === "restart") {
      restarts += 1;
      restartAt = key.at;
      over = false;
    }
  }
  return { over, restarts, dropped, jumps, restartAt };
}

// Which optional lines the end-of-run card shows. A first run used to
// read seven lines, including "Level 1", "Best ×1" and "You 0 · Rival 0"
// for a race that never happened. Now the score and the record gap carry
// the card, and a line shows only when it says something.
export function overShows(s) {
  const v = s || {};
  return {
    level: (v.level | 0) > 1,
    mult: (v.bestMult | 0) >= 2,
    race: (v.you | 0) + (v.rival | 0) > 0,
  };
}

// Shortfall against the record from the start of the run. Empty when
// nothing was stored, and when this run is ahead on every stored field.
export function gapLine(best, run, lang) {
  const z = lang === "zh";
  const prev = best || {};
  const now = run || {};
  const points = Math.max(0, Math.round(prev.points) || 0);
  const meters = Math.max(0, Number(prev.meters) || 0);
  const level = Math.max(1, Math.round(prev.level) || 1);
  const has = points > 0 || meters >= 1 || level > 1;
  if (!has) return "";
  const parts = [];
  const shortPoints = points - Math.max(0, Math.round(now.points) || 0);
  if (shortPoints > 0) parts.push(z ? `还差 ${shortPoints} 分` : "Short " + shortPoints + " points");
  const shortMeters = Math.round(meters - Math.max(0, Number(now.meters) || 0));
  if (shortMeters > 0) parts.push(z ? `还差 ${shortMeters} 米` : "Short " + shortMeters + " m");
  const runLevel = Math.max(1, Math.round(now.level) || 1);
  if (level > runLevel) parts.push(z ? `最好到第 ${level} 关` : "Best level " + level);
  if (parts.length) return parts.join(" · ");
  if (points > 0) return z ? `最好 ${points} 分` : "Best " + points + " points";
  if (meters >= 1) return z ? `最好 ${Math.round(meters)} 米` : "Best " + Math.round(meters) + " m";
  return z ? `最好到第 ${level} 关` : "Best level " + level;
}

// Off, and level 1 with the switch on, both start at level 1 and score 0.
// On, a later level starts that level over, at score 0.
export function restartPlan(on, level, form) {
  const lv = Math.max(1, Math.min(40, Math.round(level) || 1));
  const fm = Math.max(0, Math.min(4, Math.round(form) || 0));
  if (!on || (lv <= 1 && fm === 0)) {
    return { level: 1, form: 0, points: 0, resume: null };
  }
  return {
    level: lv,
    form: fm,
    points: 0,
    resume: { level: lv, form: fm, points: 0 },
  };
}
