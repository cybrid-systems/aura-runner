// Render pose between the previous physics step and the current one.
// alpha = accumulator / DT, clamped to [0, 1]. The sim, the audio, and
// the pose sent upstream stay on the current step. A snap copies the
// current pose over the previous one so a teleport is not blended.

export function clampAlpha(acc, dt) {
  if (!(dt > 0)) return 0;
  const a = acc / dt;
  if (!(a > 0)) return 0;
  if (a >= 1) return 1;
  return a;
}

export function mixPose(prev, cur, alpha) {
  const a = alpha > 0 ? (alpha < 1 ? alpha : 1) : 0;
  const p = prev || cur || { x: 0, y: 0, lx: 0 };
  const c = cur || p;
  return {
    x: p.x + (c.x - p.x) * a,
    y: p.y + (c.y - p.y) * a,
    lx: p.lx + (c.lx - p.lx) * a,
  };
}

export function mixPoseInto(prev, cur, alpha, out) {
  const a = alpha > 0 ? (alpha < 1 ? alpha : 1) : 0;
  const p = prev || cur || { x: 0, y: 0, lx: 0 };
  const c = cur || p;
  out.x = p.x + (c.x - p.x) * a;
  out.y = p.y + (c.y - p.y) * a;
  out.lx = p.lx + (c.lx - p.lx) * a;
  return out;
}

export function poseFrom(player) {
  return {
    x: player[0] || 0,
    y: player[1] || 0,
    lx: player[10] || 0,
  };
}

// Pieces that move inside a step. Static road slabs are the same in
// both samples, so the camera's interpolated x carries them.
const MOVER = { 5: 1, 8: 1, 9: 1, 10: 1 };

function copyPose(p) {
  return { x: p.x, y: p.y, lx: p.lx };
}

export const presentStats = { rows: 0, frames: 0 };

export function createPresent() {
  let prev = { x: 0, y: 0, lx: 0 };
  let cur = { x: 0, y: 0, lx: 0 };
  let hold = true;
  const movers = new WeakMap();
  // One interpolated row per moving piece, reused across frames. The
  // renderer reads the rows inside frame(); it does not retain them.
  const rows = new WeakMap();
  const frameOut = { pose: { x: 0, y: 0, lx: 0 }, alpha: 0 };
  let scratch = [];

  function remember(pieces) {
    if (!pieces) return;
    for (let i = 0; i < pieces.length; i++) {
      const q = pieces[i];
      if (!q || !MOVER[q[0]]) continue;
      movers.set(q, { x: q[1] || 0, y: q[4] || 0 });
    }
  }

  return {
    seed(pose) {
      prev = copyPose(pose);
      cur = copyPose(pose);
      hold = true;
    },
    note(pose, pieces) {
      prev = copyPose(pose);
      remember(pieces);
    },
    commit(pose) {
      cur = copyPose(pose);
    },
    snap(pose, pieces) {
      cur = copyPose(pose);
      prev = copyPose(pose);
      hold = true;
      remember(pieces);
    },
    frame(alpha) {
      const a = hold ? 1 : (alpha > 0 ? (alpha < 1 ? alpha : 1) : 0);
      mixPoseInto(prev, cur, a, frameOut.pose);
      frameOut.alpha = a;
      hold = false;
      presentStats.frames += 1;
      return frameOut;
    },
    pieces(pieces, alpha) {
      const a = alpha > 0 ? (alpha < 1 ? alpha : 1) : 0;
      if (!pieces || a === 1) return pieces;
      let copy = null;
      for (let i = 0; i < pieces.length; i++) {
        const q = pieces[i];
        const was = q && movers.get(q);
        if (!was) continue;
        const x = was.x + ((q[1] || 0) - was.x) * a;
        const y = was.y + ((q[4] || 0) - was.y) * a;
        if (x === q[1] && y === (q[4] || 0)) continue;
        if (!copy) {
          copy = scratch;
          if (copy.length !== pieces.length) copy.length = pieces.length;
          for (let j = 0; j < pieces.length; j++) copy[j] = pieces[j];
        }
        let row = rows.get(q);
        if (!row) {
          row = q.slice();
          rows.set(q, row);
          presentStats.rows += 1;
        } else {
          if (row.length !== q.length) row.length = q.length;
          for (let k = 0; k < q.length; k++) row[k] = q[k];
        }
        row[1] = x;
        row[4] = y;
        copy[i] = row;
      }
      return copy || pieces;
    },
  };
}
