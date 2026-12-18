// Frame profile helpers for ?perf=1 and scripts/perf-baseline.mjs.
// Pure: the test scripts can import the summary without a browser.

export function sortSamples(values, n) {
  const count = Math.max(0, Math.min(Number(n) || 0, values.length));
  const out = new Float64Array(count);
  for (let i = 0; i < count; i++) out[i] = values[i];
  out.sort();
  return out;
}

export function summarize(values, n) {
  const sorted = sortSamples(values, n);
  const count = sorted.length;
  const p = (q) => (count ? sorted[Math.min(count - 1, Math.floor(q * (count - 1)))] : 0);
  let over33 = 0;
  let over50 = 0;
  let sum = 0;
  for (let i = 0; i < count; i++) {
    const v = sorted[i];
    sum += v;
    if (v > 33) over33 += 1;
    if (v > 50) over50 += 1;
  }
  const p50 = p(0.5);
  return {
    n: count,
    p50,
    p95: p(0.95),
    p99: p(0.99),
    max: count ? sorted[count - 1] : 0,
    mean: count ? sum / count : 0,
    over33: count ? over33 / count : 0,
    over50: count ? over50 / count : 0,
    fps: p50 > 0 ? 1000 / p50 : 0,
  };
}

export function heapNow(win) {
  const mem = win && win.performance && win.performance.memory;
  if (!mem || typeof mem.usedJSHeapSize !== "number") return null;
  return mem.usedJSHeapSize;
}

// Long animation frames land in Chrome 123+. Older Chrome exposes
// longtask; keep whichever the page has, never both.
export function watchLongTasks(win, onEntry) {
  if (!win || typeof win.PerformanceObserver !== "function") {
    return { supported: false, stop() {} };
  }
  const observers = [];
  let kind = "";
  const take = (list) => {
    for (const entry of list.getEntries()) {
      if (onEntry) onEntry(entry);
    }
  };
  for (const name of ["long-animation-frame", "longtask"]) {
    try {
      const obs = new win.PerformanceObserver((list) => take(list));
      obs.observe({ type: name, buffered: true });
      observers.push(obs);
      kind = name;
      break;
    } catch {
      // The type is unsupported; try the next one.
    }
  }
  return {
    supported: observers.length > 0,
    kind,
    stop() {
      for (const obs of observers) {
        try { obs.disconnect(); } catch { /* already gone */ }
      }
    },
  };
}

export function formatPerf(snapshot) {
  if (!snapshot) return "perf —";
  const f = snapshot.frame || snapshot.frames || {};
  const s = snapshot.stages || {};
  const pct = (v) => (100 * (Number(v) || 0)).toFixed(1) + "%";
  const ms = (v) => (Number(v) || 0).toFixed(1);
  const late = snapshot.longtasks || {};
  const heap = snapshot.heap || {};
  const rows = [
    `${(f.fps || 0).toFixed(0)} fps  frame p50 ${ms(f.p50)} p95 ${ms(f.p95)} p99 ${ms(f.p99)} max ${ms(f.max)} ms`,
    `slow >33 ${pct(f.over33)}  >50 ${pct(f.over50)}  frames ${f.n || 0}`,
  ];
  if (s.work) rows.push(`work p50 ${ms(s.work.p50)} p95 ${ms(s.work.p95)} p99 ${ms(s.work.p99)} max ${ms(s.work.max)} ms`);
  if (s.sim) rows.push(`sim p50 ${ms(s.sim.p50)} p95 ${ms(s.sim.p95)}  render p50 ${ms(s.render && s.render.p50)} p95 ${ms(s.render && s.render.p95)}  msg p50 ${ms(s.msg && s.msg.p50)} p95 ${ms(s.msg && s.msg.p95)}`);
  if (late.supported) rows.push(`long ${late.kind || "task"} n ${late.count || 0} max ${ms(late.max)} ms total ${ms(late.total)} ms`);
  if (heap.available) rows.push(`heap ${(heap.end / 1048576).toFixed(1)} MB  +${(heap.growth / 1048576).toFixed(1)} MB`);
  if (snapshot.stateGaps && snapshot.stateGaps.n) {
    const g = snapshot.stateGaps;
    rows.push(`state gap p50 ${ms(g.p50)} p95 ${ms(g.p95)} p99 ${ms(g.p99)} max ${ms(g.max)} ms  (${(1000 / (g.p50 || 16)).toFixed(1)} Hz)`);
  }
  if (snapshot.bytes) {
    const b = snapshot.bytes;
    rows.push(`down ${(b.down / 1024).toFixed(1)} KiB  state ${b.perState.toFixed(0)} B/tick  up ${b.up} B`);
  }
  rows.push(`states ${snapshot.states || 0}  span ${(snapshot.spanMs / 1000).toFixed(1)} s`);
  if (snapshot.road) rows.push(`road limited ${snapshot.road.limitedFrames || 0} frames`);
  return rows.join("\n");
}
