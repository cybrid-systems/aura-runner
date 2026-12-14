# Frame-time gate (M4a)

`scripts/check-frame-gate.mjs` runs the reproducible profile
(`scripts/perf-baseline.mjs`), then decides:

- **invalid** when start or end load1 is above `--max-load` (default 2):
  the numbers are printed but do not fail the job.
- **pass/fail** on a quiet machine:
  frame work p95 <= 18 ms, p99 <= 25 ms, > 33 ms <= 1%;
  state gap p99 <= 75 ms and max <= 150 ms.
  The 120 Hz p95 <= 10 ms target is printed as a reference only, because
  headless Chrome reports per-frame work, not a display interval.
- **baseline** assertions in `baseline/perf-baseline.json`, taken with the
  real `./run.sh` default (ffi grant, `LUMEN_KERNEL=1`): state rate
  >= 10 Hz, state gap p99 <= 150 ms, and the live physics step <= 3 ms.
  The profile builds the kernel when a compiler is present and runs
  `perf/bench-live-step.aura` (240 pieces, 600 steps) so a full-road pack
  per step shows up as a step-time regression even if the page's 60 Hz
  clock hides it.

`perf-baseline.mjs` also spawns the bridge worker with the same ffi grant
and kernel switch as `./run.sh`, so the off-process law/evolution worker
reaches the trial kernel it is meant to use.

Every report carries the CPU model, cores, load1 start/end, Aura pin
from `baseline/aura-baseline.json`, and the git commit. The nightly job
`perf-gate` runs it as a report (`continue-on-error: true`), uploads
`out/frame-gate.json`, and leaves the decision to move it into the PR
gate until the numbers are stable.

## 2026-12-14 #142/#143 fix run (arm64 shared host)

60 s, seed 42, evolver on, real default (ffi grant, kernel on), start
load 8.14 -> 14.92 (contaminated, so the decision is invalid):

```
physics bench: 0.95 ms/step, 240 pieces, 600 steps, kernel on, packs 1
run 1: work p50 0.7 p95 7.1 p99 29.4 max 1306.7 ms,
       states 889/60 s (14.8 Hz), state gap p95 81.3 p99 92.8,
       road 0 limited / 0 stopped, down 131 B/tick
```

The regressed default (worker dead, full-road pack per step) was ~6 Hz,
gap p99 291-301 ms, and hundreds of road-limited/stopped frames. The
baseline file encodes the floor/ceiling lines that catch that shape.

## 2026-12-14 runs (arm64 shared host)

90 s, start load 1.51:

```
frame-gate: invalid  frame p95 1.4 p99 3.1 ms, >33 ms 0.0%,
state gap p99 72.7 max 79.1 ms, load 1.51->11.72
```

Every threshold check was **true** (p95 1.4 <= 18, p99 3.1 <= 25,
>33 ms 0%, gap p99 72.7 <= 75, gap max 79.1 <= 150, and even the 120 Hz
reference p95 1.4 <= 10), but the end load spiked to 11.72, so the gate
correctly reports **invalid** rather than pass. `out/frame-gate.json`
keeps the numbers and the machine record.

An earlier 30 s run was invalid at p95 48.0 ms (load 1.16->7.47); another
p95 8.8 ms (load 2.96->7.51) and 1.7 ms (load 3.62->6.81). The host is
the variable. A run with both start and end load under 2.0 is still
required before the thresholds decide a merge.
