# Performance baseline

`scripts/perf-baseline.mjs` is the reproducible profile for HP-M1 and
later. It starts the Aura core and the Node bridge on temporary ports
(never 8080 or 8765), opens the page in headless Chrome with a fixed
seed, runs the normal 90 s game, says a world change at 30 s and 60 s,
leaves the evolver on, and writes one JSON report.

```sh
node scripts/perf-baseline.mjs
node scripts/perf-baseline.mjs --runs 3 --seconds 90 --out out/base.json
```

The report carries frame work p50/p95/p99/max, the sim/render/message
slices, Long Animation Frame entries, JS heap start/end/growth, state
arrival intervals, down/up bytes, the slowest core IDLE phases, RSS of
the core, bridge, and work process, the CPU model, and the load average
at the start and end. A start or end load1 above `--max-load` (default
2) marks the run `contaminated`, which is not a conclusion.

Since the #142/#143 fix it also mirrors the real `./run.sh` default:
`scripts/build-kernel.sh` runs when a compiler is present, the core and
the bridge worker get `--grant network,ffi`, `LUMEN_KERNEL` and
`LUMEN_TRIAL_KERNEL` default to 1, and `perf/bench-live-step.aura` reports
one live physics step (240 pieces, 600 steps). The gate compares the
state rate, gap p99, and that step against `baseline/perf-baseline.json`.

## How to read the frame numbers

Headless Chrome throttles `requestAnimationFrame` to 20 Hz, so its
intervals are the browser timer, not the game. The page hook
`window.__lumenDriveRun()` advances a virtual 60 Hz clock, one frame at
a time, and calls `gl.finish()` before recording the work. `work` is
therefore the CPU+GPU work of one frame, not a display interval. A real
60 Hz tab shows `max(work, 16.7 ms)`.

The core side is independent of the display: `LUMEN_IDLE_TRACE=all`
writes one structured line per slice:

```
IDLE phase=<name> ms=<n> kind=<tick|idle> tick=<n> state=<ms since last state>
```

`?perf=1` shows the same profile in the page; `?stats` keeps the
input-latency HUD and now also prints p99 and max.

## Baseline before HP-M1 (2026-12-13, main `2286887`)

One 90 s run with the verified nightly (`aura nightly 18645dcd`), seed
42, evolver on, quality auto (SwiftShader), 1280×720. The machine was
shared and busy: load1 16.29 → 21.06, so the run is **contaminated** and
is a reference point, not a pass claim. The earlier same-day 90 s run at
load 8.91 → 16.41 measured work p50 0.7 / p95 3.3 / p99 7.2 ms and
17.2 state Hz; the gap to this run is the machine, not a code change.

| metric | value |
| --- | --- |
| frame work p50 / p95 / p99 / max | 1.1 / 30.7 / 74.6 / 2058.5 ms |
| frames > 33 ms / > 50 ms | 4.2% / 2.0% |
| state packets | 966 / 90 s = **10.73 Hz** |
| state gap p50 / p95 / p99 / max | 67.8 / 159.9 / 890.1 / 2142.3 ms |
| down bytes per state | **719 B** |
| idle slice max (all idle phases) | 24 ms; 6 slices > 16 ms |
| slowest idle phases (max) | dream-arm 24, dream-consider 22, dream 17, dream-layout 10, roster 6, pals 3 ms |
| slowest tick phases (max) | pump 54, send 26, input 9, road 9 ms |
| core / bridge / work RSS | 360 MB / 66 MB / 183 MB |
| JS heap | 4.75 MB → 11.28 MB (+6.53 MB) |

Raw JSON: `out/perf-baseline-m1.json` (git-ignored). The quiet-machine
condition in issue #111 (three runs, p95 relative deviation ≤ 10%) could
not be met on this shared host; every run is marked contaminated.

## #142/#143 fix (2026-12-14)

60 s, seed 42, evolver on, real default: 14.8 state Hz, gap p95 81.3 /
p99 92.8 ms, 131 B/tick, road 0 limited / 0 stopped, live physics
0.95 ms/step (240 pieces, one static pack in 630 steps). The pre-fix
default was ~6 Hz with gap p99 near 300 ms and 693/400 road frames.

## HP-M1 result (M1d, 2026-12-13)

One 90 s run after #112/#113/#114 on the same host, seed 42, evolver on,
quality auto. The host was shared and the end load spiked to 295, so the
run is **contaminated**; only the byte and core-phase numbers are
stable, the frame/state timing is a reference.

| metric | before M1 | after M1d |
| --- | --- | --- |
| frame work p50 / p95 / p99 / max | 1.1 / 30.7 / 74.6 / 2058.5 ms | 1.6 / 20.4 / 52.4 / 1822.3 ms |
| frames > 33 ms / > 50 ms | 4.2% / 2.0% | 2.5% / 1.3% |
| state packets | 10.73 Hz | 13.9 Hz |
| state gap p50 / p95 / p99 / max | 67.8 / 159.9 / 890.1 / 2142.3 ms | 63.7 / 80.6 / 134.7 / 1916 ms |
| down bytes per state | **719 B** | **132 B** (−81.7%) |
| tick `send` phase mean / max | 1.04 / 26 ms | 0.64 / 7 ms |
| idle slice max (> 16 ms count) | 24 ms (6) | 49 ms (4) |
| slowest idle phases | dream-arm 24, dream-consider 22, dream 17 | dream-commit 49, pals-bind 38, dream-layout 11, dream-arm 9 |
| road limited / stopped frames | n/a | 0 / 0 |
| GC STW reclaims per tick | 1.8 (perf/README nightly) | 1.89 (395 totals / 209 ticks) |

The 8 ms per-slice target is not met on this host. The remaining large
slices are Aura publishes (`binding-landed?` on a kept pals phrase and
`seal-commit!` for a dream), which stay on the core by the architecture
rule; at load 11 they measured 33-38 ms, and the quiet-machine
condition (load < 2) was never available. The same run's non-publish
idle phases peaked at 11 ms (dream-layout), so the two Aura publishes
are the only idle slices left above 16 ms.

The compact state is negotiated: the page sends `compact:1` in `hello`,
the core answers with `{op:"state","s":[...]}`; a client that does not
ask keeps the named `state-slim-msg`, so an old page still plays.

## Core IDLE naming

`kind=tick` lines are the game tick's own phases (`pump`, `send`, ...).
`kind=idle` lines are the between-tick evolution slices; only those are
compared against the 8 ms slice budget. `state` is the age of the last
state packet at the end of the slice, so a slice that delays the next
tick is visible without joining two logs.
