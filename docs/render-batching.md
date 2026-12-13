# Geometry prototypes and static instance cache (M3a)

The renderer still draws one instanced call per frame. What changed is
where the instance rows come from.

## Aura prototype table

`lib/proto.aura` normalises the prop pool into

```
[kind, density, scale, shape, material]
```

where `shape` and `material` are generic slots (box/sphere/cylinder/cone/
torus; matte/rough/glow/glass). The table is sent as `proto` with
`welcome`/`rules`; `web/prototypes.mjs` validates it and `web/render.mjs`
reads density and scale from it instead of branching on raw prop rows.
A world switch replaces this table; it never recompiles a shader or
relinks a program.

## Static chunk cache

A prop row is a function of the world chunk and the palette, not of the
camera. `drawMix` now keys the expanded rows by

```
biome | density scale | plan id | post | casting | near | sway bucket | chunk
```

and copies a cached `Float32Array` with `data.set` instead of re-running
the kind branches. The cache is dropped when a palette blend starts
(`!blendFrom`) and capped at 512 chunks. `window.__lumenPropCache` exposes
`{hits, misses}`; `window.__lumenPerf()` includes it as `proto`.

The road/deck, coins, pals and the hero stay per-frame; only static
scenery is copied.

## What was measured

`scripts/perf-baseline.mjs --seconds 20` on 2026-12-13, arm64 shared
host, headless Chrome/SwiftShader, load 3.62 -> 6.81:

| metric | value |
| --- | --- |
| frame work p50 / p95 / p99 / max | 0.7 / **1.7** / 2.6 / 4.7 ms |
| frames > 33 ms | 0 |
| state packets | 323 / 20 s = 16.1 Hz |
| state gap p95 / p99 | 72.5 / 75.4 ms |
| draw calls | one `drawArraysInstanced` for the whole scene |

The earlier 20 s run on this branch before the prototype/cache change was
p95 1.9 ms; the difference is inside run noise, so this document does not
claim a 30% CPU win from that pair. The cache is still a real reduction
in per-frame JS work: a hit is one typed-array copy instead of the prop
kind branches and their `push` calls. A quiet-machine A/B is left to the
M4 gate (`#122`), which records load with every number.
