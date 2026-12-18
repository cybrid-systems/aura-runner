// Unit tests & microbenchmark for web/render.mjs resize() reflow guard
// and dressPalette/mixPaletteInto allocation optimizations (#189).
import {
  createCanvasResize,
  dressPalette,
  mixPalette,
  mixPaletteInto,
  palette,
  transitionPalette,
  transitionPaletteInto,
} from "../web/render.mjs";

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

// 1. Test createCanvasResize with mock ResizeObserver
{
  let clientReads = 0;
  let dprWrites = 0;
  let viewportCalls = 0;
  let lastW = 0;
  let lastH = 0;
  let dprVal = 2;
  let roCb = null;

  class MockRO {
    constructor(cb) { roCb = cb; }
    observe() {}
    disconnect() { roCb = null; }
  }

  const dataset = {};
  Object.defineProperty(dataset, "dpr", {
    get() { return this._dpr; },
    set(v) { dprWrites++; this._dpr = v; },
    enumerable: true,
  });

  const canvas = {
    width: 0,
    height: 0,
    dataset,
    get clientWidth() { clientReads++; return 1280; },
    get clientHeight() { clientReads++; return 720; },
  };
  const gl = {
    viewport(x, y, w, h) { viewportCalls++; lastW = w; lastH = h; },
  };

  const ctrl = createCanvasResize(canvas, gl, () => dprVal, null, MockRO);
  // Simulate ResizeObserver firing before first frame
  roCb([{ contentRect: { width: 1280, height: 720 } }]);
  for (let i = 0; i < 1200; i++) ctrl.sync();

  assert(clientReads === 0, `expected 0 clientWidth/Height reads with RO, got ${clientReads}`);
  assert(dprWrites === 1, `expected 1 dpr write, got ${dprWrites}`);
  assert(viewportCalls === 1, `expected 1 viewport call, got ${viewportCalls}`);
  assert(canvas.width === 2560 && canvas.height === 1440, `unexpected size ${canvas.width}x${canvas.height}`);
  assert(lastW === 2560 && lastH === 1440, "gl.viewport size mismatch");

  // Resize via ResizeObserver
  roCb([{ contentRect: { width: 800, height: 600 } }]);
  ctrl.sync();
  assert(canvas.width === 1600 && canvas.height === 1200, "RO resize did not update canvas");
  assert(viewportCalls === 2, `expected 2 viewport calls, got ${viewportCalls}`);
  assert(dprWrites === 1, "dpr should not rewrite on size-only change");

  // DPR change
  dprVal = 1;
  ctrl.sync();
  assert(canvas.width === 800 && canvas.height === 600, "DPR change did not update canvas");
  assert(dprWrites === 2, `expected 2 dpr writes, got ${dprWrites}`);
  assert(dataset.dpr === "1", `unexpected dataset.dpr ${dataset.dpr}`);
  ctrl.disconnect();
}

// 2. Test createCanvasResize fallback without ResizeObserver
{
  let cw = 1000;
  let ch = 500;
  let reads = 0;
  const canvas = {
    width: 0,
    height: 0,
    dataset: {},
    get clientWidth() { reads++; return cw; },
    get clientHeight() { reads++; return ch; },
  };
  let vp = 0;
  const gl = { viewport() { vp++; } };
  const ctrl = createCanvasResize(canvas, gl, () => 1, null, null);
  ctrl.sync();
  for (let i = 0; i < 100; i++) ctrl.sync();
  assert(reads === 2, `fallback should only read clientWidth/Height on initial sync, got ${reads}`);
  assert(vp === 1, `fallback viewport calls expected 1, got ${vp}`);

  cw = 1200;
  ch = 600;
  ctrl.sync(true); // window resize event passes force=true
  assert(canvas.width === 1200 && canvas.height === 600, "forced fallback sync did not update");
  assert(vp === 2, `expected 2 viewport calls after force sync, got ${vp}`);
}

// 3. Test mixPaletteInto & transitionPaletteInto equivalence and non-aliasing
{
  const base = palette(0, null);
  const a = dressPalette(base, "garden", "day");
  const b = dressPalette(base, "city", "neon");
  const scratch = {};
  for (const u of [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1]) {
    const fresh = mixPalette(a, b, u);
    const reused = mixPaletteInto(a, b, u, scratch);
    assert(JSON.stringify(fresh) === JSON.stringify(reused), `mixPaletteInto mismatch at u=${u}`);
    const tf = transitionPalette(a, b, u);
    const tr = transitionPaletteInto(a, b, u, scratch);
    assert(JSON.stringify(tf) === JSON.stringify(tr), `transitionPaletteInto mismatch at u=${u}`);
  }
  // Verify public mixPalette still returns independent objects
  const m1 = mixPalette(a, b, 0.2);
  const m2 = mixPalette(a, b, 0.8);
  assert(m1 !== m2 && m1.sky0 !== m2.sky0, "public mixPalette must not alias");
}

// 4. Microbenchmark: fresh mixPalette vs scratch mixPaletteInto
{
  const base = palette(0, null);
  const a = dressPalette(base, "garden", "day");
  const b = dressPalette(base, "space", "night");
  const N = 20000;
  const scratch = {};
  let sink = 0;

  for (let i = 0; i < 1000; i++) {
    sink += mixPalette(a, b, 0.4).sky0[0] + mixPaletteInto(a, b, 0.4, scratch).sky0[0];
  }

  const t0 = performance.now();
  for (let i = 0; i < N; i++) {
    const u = (i & 1023) / 1023;
    sink += transitionPalette(a, b, u).sky0[0];
  }
  const freshMs = performance.now() - t0;

  const t1 = performance.now();
  for (let i = 0; i < N; i++) {
    const u = (i & 1023) / 1023;
    sink += transitionPaletteInto(a, b, u, scratch).sky0[0];
  }
  const scratchMs = performance.now() - t1;

  if (!Number.isFinite(sink)) throw new Error("NaN sink");
  console.log(
    `render-perf ok  resize-ro-reads=0  dpr-writes=1/1200  ` +
    `transitionPalette(${N}): fresh ${freshMs.toFixed(1)}ms -> scratch ${scratchMs.toFixed(1)}ms (${(freshMs / Math.max(0.01, scratchMs)).toFixed(1)}x)`
  );
}
