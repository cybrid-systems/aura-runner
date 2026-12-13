# Hot-path allocations (M3b)

Target: no per-frame object or row allocation in steady play.

## What changed

- `web/present.mjs` keeps one interpolated row per moving piece in a
  `WeakMap` and rewrites it in place. Before, every moving piece did
  `q.slice()` on every frame. `presentStats.rows` counts only the first
  row for a piece; `presentStats.frames` counts rendered frames.
- `web/main.mjs` keeps one `frameArgs` object and assigns its fields
  before `renderer.frame(frameArgs)`. The renderer reads it
  synchronously.
- `web/render.mjs` `noteFrameTime` reuses a `Float64Array` scratch and a
  `subarray` instead of a fresh `[]` with `push` and a comparator sort.
- The static prop cache (`docs/render-batching.md`) is one typed-array
  copy on a hit.

## Evidence

`scripts/perf-baseline.mjs --seconds 30`, 2026-12-13, arm64 shared host,
headless Chrome/SwiftShader, load 6.88 -> 8.55 (contaminated):

| metric | value |
| --- | --- |
| frames | 1471 |
| `presentStats.rows` | **7** (first row per mover; 0 in steady state) |
| frame arg objects | 1 (module lifetime) |
| `noteFrameTime` arrays | 0 (scratch reused) |
| frame work p50 / p95 | 0.8 / 2.2 ms |
| frames > 33 ms | 1.7% (load-contaminated) |
| JS heap growth | 5.31 MB over 30 s |

The heap growth is not a per-frame row leak: the row counter is flat.
It includes Chrome/WebGL warm caches and the protocol's one parsed
message object per server packet, both outside the frame row path. A
quiet-machine 90 s run in the M4 gate (#122/#123) is the place to decide
the 1 KB/frame budget; this document does not claim it from a
contaminated run.

`node scripts/check-interp.mjs`, `check-juice.mjs` and
`check-quality.mjs` pass after the representation change.
