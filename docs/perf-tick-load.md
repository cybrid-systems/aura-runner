# Server tick load (#145)

`scripts/tick-load.mjs` measures the server alone. It starts the Aura core
and the Node bridge on temporary ports with the same arguments `./run.sh`
uses (ffi grant, `LUMEN_KERNEL=1` by default), opens one WebSocket to the
bridge, and sends deterministic input ticks at a fixed 20/30/60 Hz. There
is no browser and no `rAF`, so the state arrival interval is the server's
own authority cadence.

```sh
node scripts/tick-load.mjs --hz 20 --seconds 300
node scripts/tick-load.mjs --hz 60 --seconds 30 --kernel 0
node scripts/check-tick-gate.mjs --seconds 300
```

The core runs with `LUMEN_IDLE_TRACE=all`; every slice is grouped by
phase and record kind (`tick` or `idle`). The report carries:

- state Hz, state bytes, the state arrival gap p50/p95/p99/max;
- send-to-state service time, both for every state and for the states
  that arrived with no older tick still in flight;
- `pump` per tick (the live step loop, normally three 1/60 s steps) and
  `pump/3` per physics step;
- per-phase tables for tick and idle slices, core and bridge CPU, RSS;
- piece and mover counts of every chunk the core lays;
- the worker's `ready true` / exit count from `out/work.log`;
- the measured window split into thirds with pump, state Hz and gap
  distributions, plus `drift` ratios last/first (#158).

`--kernel 0` runs the Aura physics fallback for a side-by-side table.
A run whose start or end load1 is above `--max-load` (default 2) is
marked contaminated; the numbers stay, the conclusion does not.

## Gate

`scripts/check-tick-gate.mjs` runs the tool at 20 Hz for 300 s and reads
`baseline/tick-load.json`. It fails on a state rate, gap tail, pump tail,
per-step cost, core CPU, tick/state ratio or worker exit below the
committed line, and on a last third slower than the first third (pump
p50 > 1.5x + 5 ms, state Hz < 0.8x, or gap p99 > 1.5x + 10 ms).
A contaminated run is `invalid` (exit 0), like the frame gate.
The nightly `perf-gate` job runs it after the frame gate and uploads both
reports; it stays `continue-on-error` until the numbers are stable.

## 2026-12-14, 4f66ec4 vs 3e5e175

Same arm64 shared host, seed 42, evolver on, real default (ffi grant,
kernel on), 20 Hz, 120 s, no browser. Both runs were contaminated
(load1 1.84 -> 2.24 and 2.04 -> 2.39) and are a comparison, not a pass.

| version | state Hz | gap p50/p95/p99/max (ms) | pump p50/p99 (ms) | step p50/p95 | CPU | states/ticks | worker |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 3e5e175 (regressed) | 8.74 | 110 / 165 / 168 / 177 | 107 / 165 | 35.7 / 53.3 | 98.2% | 44.4% | exit 1 |
| 4f66ec4 (fixed) | 19.66 | 49.6 / 90.6 / 100.8 / 188.8 | 3 / 53 | 1.0 / 15.3 | 27.2% | 99.9% | ready |

The thirds show the regression is a growth, not a constant:

| version | third | pump p50 (ms) | state Hz | gap p99 (ms) |
| --- | --- | --- | --- | --- |
| 3e5e175 | 1 / 2 / 3 | 70 / 107 / 145 | 12.0 / 8.0 / 6.2 | 115 / 153 / 172 |
| 4f66ec4 | 1 / 2 / 3 | 4 / 3 / 3 | 19.8 / 19.6 / 19.6 | 99 / 93 / 104 |

`3e5e175` never reaches 10 Hz, its pump tail is 35x the target and the
worker is down (issue #142), which is exactly the shape the gate rejects.
`4f66ec4` reaches 19.7 Hz with the worker ready; the pump p99 spikes are
the chunk installs (16 chunks in 120 s), not steady steps.

Kernel-off comparison on `4f66ec4`, 20 Hz, 12 s: 20.06 Hz, gap p99
58.2 ms, pump 2.33 ms/step, CPU 24.1%. This is the Aura physics floor;
the kernel path is within the same range on a steady tick.
