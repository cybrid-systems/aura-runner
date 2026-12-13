# Scene uniforms and 1-2 s transitions (M3c)

`applyScene` writes the Aura scene numbers into a target block. A change
now starts a timed tween: from = current view, to = target, duration
1600 ms by default, clamped to 1000-2000 ms. The curve is a word
(`scene-curve`: 0 smoothstep, 1 linear, 2 ease-out). `lerpScene` advances
by elapsed seconds, not by a fixed per-frame alpha, so 60 Hz and 120 Hz
show the same 1.6 s transition.

The from-block is three reusable arrays and three numbers; a transition
allocates nothing per frame. A change that arrives mid-transition
re-bases from the current view, so there is no jump.

The shader path is unchanged: `post.mjs` and `render.mjs` count
`compileShader`/`linkProgram` in `shaderStats`. The page exposes
`window.__lumenShader`, and `__lumenPerfReset` zeroes it before the
measured drive. `window.__lumenSceneInfo()` exposes the current tween.

Verification 2026-12-13/14, arm64 shared host, headless Chrome:

| check | result |
| --- | --- |
| `perf-baseline --seconds 30` (two voice world changes) | shader compiles **0**, links **0** during the drive |
| scene info after the drive | `{t:1, dur:1.6, curve:0}` |
| frame work p50 / p95 / p99 | 0.8 / 8.8 / 29.0 ms (load 2.96 -> 7.51, contaminated) |
| `check-sky.mjs`, `check-contrast.mjs`, `check-grade.mjs` | pass |

The p95 is contaminated by the shared host; the shader and duration
numbers are independent of load.
