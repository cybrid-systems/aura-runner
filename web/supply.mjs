// When the server has not sent more road yet, the picture eases to a
// crawl instead of hitting a hard wall. The limiter only scales forward
// distance; the physics step, collision and heights stay untouched. A
// fresh chunk recovers the scale smoothly over about a second.

export const SUPPLY_LEAD_M = 12;
export const SUPPLY_MIN_SCALE = 0.08;

export function roadScale(roadStop, x, prev, dt, opts = {}) {
  const lead = Number(opts.lead) > 0 ? Number(opts.lead) : SUPPLY_LEAD_M;
  const min = Number(opts.min) > 0 ? Number(opts.min) : SUPPLY_MIN_SCALE;
  const down = Number(opts.down) > 0 ? Number(opts.down) : 12;
  const up = Number(opts.up) > 0 ? Number(opts.up) : 2.4;
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const was = Number.isFinite(prev) ? Math.min(1, Math.max(min, prev)) : 1;
  const stop = Number.isFinite(roadStop) ? roadStop : Infinity;
  const distance = stop - x;
  const target = distance <= 0 ? min : Math.min(1, distance / lead);
  const rate = target < was ? down : up;
  const eased = was + (target - was) * (1 - Math.exp(-rate * step));
  const scale = Math.min(1, Math.max(min, eased));
  return {
    scale,
    target,
    distance,
    limited: scale < 0.999,
    stopped: distance <= 0,
  };
}

export function createSupply() {
  const stats = { limitedFrames: 0, limitedMs: 0, maxDrop: 0, scale: 1, stoppedFrames: 0 };
  let scale = 1;
  return {
    stats,
    reset() {
      scale = 1;
      stats.limitedFrames = 0;
      stats.limitedMs = 0;
      stats.maxDrop = 0;
      stats.stoppedFrames = 0;
      stats.scale = 1;
    },
    step(roadStop, x, dtMs) {
      const dt = Math.max(0, Number(dtMs) || 0) / 1000;
      const next = roadScale(roadStop, x, scale, dt);
      scale = next.scale;
      stats.scale = scale;
      if (next.limited) {
        stats.limitedFrames += 1;
        stats.limitedMs += dt * 1000;
        const drop = 1 - scale;
        if (drop > stats.maxDrop) stats.maxDrop = drop;
        if (next.stopped) stats.stoppedFrames += 1;
      }
      return scale;
    },
  };
}
