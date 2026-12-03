// Input-to-picture timing. The present time is an upper bound: the next
// animation frame after the sim consumed the edge. A high-speed camera
// is still required to turn that bound into a glass-to-photon number.

export const LATENCY_BUDGET_MS = 100;
export const SOFTWARE_FRAME_MS = 1000 / 60;

export function percentile(values, q) {
  if (!values || !values.length) return 0;
  const copy = values.slice().sort((a, b) => a - b);
  const i = Math.min(copy.length - 1, Math.max(0, Math.floor(q * (copy.length - 1))));
  return copy[i];
}

function gap(later, earlier) {
  const d = later - earlier;
  return d > 0 ? d : 0;
}

export function createLatency(limit) {
  const cap = limit > 0 ? limit : 120;
  const pending = [];
  const done = [];

  function remember(row) {
    done.push(row);
    if (done.length > cap) done.shift();
  }

  return {
    arm(kind, eventAt, consumedAt) {
      const event = Number.isFinite(eventAt) ? eventAt : consumedAt;
      const consumed = Number.isFinite(consumedAt) ? consumedAt : event;
      pending.push({
        kind: kind || "jump",
        eventAt: event,
        consumedAt: consumed,
        simAt: 0,
        paintAt: 0,
      });
    },
    markSim(kind, now) {
      for (let i = 0; i < pending.length; i++) {
        const row = pending[i];
        if (row.kind === kind && !row.simAt) {
          row.simAt = now;
          return;
        }
      }
    },
    // Call at the start of a frame. A row whose sim already ran is
    // presented no later than this callback.
    closePaint(now) {
      const still = [];
      for (let i = 0; i < pending.length; i++) {
        const row = pending[i];
        if (row.simAt && !row.paintAt) {
          row.paintAt = now;
          remember(row);
        } else if (!row.simAt && now - row.eventAt > 500) {
          // The edge never became a jump. Drop it so a later takeoff
          // is not credited to this press.
        } else {
          still.push(row);
        }
      }
      pending.length = 0;
      for (let i = 0; i < still.length; i++) pending.push(still[i]);
    },
    rows() {
      return done;
    },
    summary() {
      const kinds = ["jump", "slide", "lane", "restart"];
      const out = {};
      for (let k = 0; k < kinds.length; k++) {
        const kind = kinds[k];
        const mine = done.filter((row) => row.kind === kind && row.paintAt);
        const total = mine.map((row) => gap(row.paintAt, row.eventAt));
        const consume = mine.map((row) => gap(row.consumedAt, row.eventAt));
        const sim = mine.map((row) => gap(row.simAt, row.consumedAt));
        const paint = mine.map((row) => gap(row.paintAt, row.simAt));
        out[kind] = {
          n: mine.length,
          p50: percentile(total, 0.5),
          p95: percentile(total, 0.95),
          consumeP50: percentile(consume, 0.5),
          consumeP95: percentile(consume, 0.95),
          simP50: percentile(sim, 0.5),
          simP95: percentile(sim, 0.95),
          paintP50: percentile(paint, 0.5),
          paintP95: percentile(paint, 0.95),
          late: mine.length > 0 && percentile(total, 0.95) > LATENCY_BUDGET_MS,
        };
      }
      out.late = kinds.some((kind) => out[kind].late);
      return out;
    },
  };
}
