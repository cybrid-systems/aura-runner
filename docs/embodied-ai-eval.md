# Embodied AI ability eval

The per-tick embodied pipeline (`lib/embodied.aura`) runs only for AI
automatic test runners. Player sessions keep the chunk-generation guide
coins and kid-friendly obstacle evolution (`lib/embodied-evo.aura`) and do
not run the embodied pipeline on each tick.

`scripts/embodied-eval.aura` drives an AI runner with the time-sliced auto
driver (one phase per physics step, reaction latency compensated by
projecting the runner forward) over the game's own seeded course. Chunks
are streamed 60 m ahead, as in the game. Rules are the band-2 feel rules,
strict: any hit ends the run. The road is 600 m.

```sh
aura --quiet --preset dev --grant ffi scripts/embodied-eval.aura
EMBODIED_EVAL_ROUNDS=6 EMBODIED_EVAL_SEEDS=4 aura --quiet --preset dev --grant ffi scripts/embodied-eval.aura
```

| Variable | Default | Meaning |
| --- | --- | --- |
| `EMBODIED_EVAL_ROUNDS` | 5 | evolution rounds |
| `EMBODIED_EVAL_SEEDS` | 3 | seeds per round (same seeds every round) |
| `EMBODIED_EVAL_ROAD_M` | 600 | road length in metres |

Each round prints the reaction lead, mean distance, crash rate,
action-contract gate rejections and slice time (p50, p99, max, slices over
2 ms). Between rounds the AI tries the next candidate lead
(2.0, 1.4, 0.7, 1.0, 0.4, 1.6) and keeps it only when the mean distance
improves.

## Results (Aura nightly b0fea7c3f, 6 rounds x 4 seeds)

| Round | Lead (s) | Distance (m) | Crash rate | Slice p50 (ms) | Slice p99 (ms) | Slice max (ms) |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | 2.0 | 350.09 | 1.0 | 0.69 | 3.88 | 9.74 |
| 1 | 1.4 | 600.16 | 0.0 | 0.72 | 3.93 | 12.20 |
| 2 | 0.7 | 600.16 | 0.0 | 0.70 | 3.90 | 10.17 |
| 3 | 1.0 | 559.20 | 0.0 | 0.66 | 4.09 | 11.69 |
| 4 | 0.4 | 152.89 | 1.0 | 0.69 | 4.19 | 11.42 |
| 5 | 1.6 | 419.82 | 0.0 | 0.67 | 4.00 | 8.80 |

Leads 0.7 and 1.4 both finish the 600 m with no crash; the reported best
lead is 1.4 because it reached 600 m first and later ties do not replace it.
Gate-reject-rate is 0.0 in every round.

## Slice time and GC

Thread-CPU profile of the sliced driver, 2 seeds, 5941 slices, with
`AURA_GC_TRACE=1`:

| | p50 | p90 | p99 | max |
| --- | --- | --- | --- | --- |
| slice (ms) | 0.78 | 1.77 | 4.34 | 12.75 |
| slice minus overlapping GC STW (ms) | 0.74 | 1.61 | 2.63 | 7.25 |

95 of the 110 slices over 3 ms overlap a GC stop-the-world pause (full GC
p90 about 3.3 ms in this run). The remaining tail is runtime GC pause, not
runner work. Slice p99 varies between runs (about 4.3-7.0 ms untraced).

## Player tick

A/B of the player server tick, 6 rounds, medians in ms. A = before the
embodied integration (73f6a1a), C = per-tick embodied pipeline for players
(9a5a8f8), B = AI-only (this change).

| | A p50 | C p50 | B p50 | A p90 | C p90 | B p90 |
| --- | --- | --- | --- | --- | --- | --- |
| lockstep | 13.27 | 15.43 | 10.75 | 23.04 | 32.12 | 22.84 |
| 60 Hz | 13.10 | 17.19 | 13.26 | 24.43 | 35.89 | 27.18 |

## Kid coin pickup

Simulated slow-reacting and coin-following kids, 6 seeds, 16 chunks:

| | slow kid | follow kid | crashes |
| --- | --- | --- | --- |
| base layout | 348/381 (91.3%) | 351/381 (92.1%) | 0 |
| evolved guide coins | 2394/2490 (96.1%) | 2397/2490 (96.3%) | 0 |
