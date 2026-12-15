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
  distributions, plus `drift` ratios last/first (#158);
- with `LUMEN_KERNEL_TRACE=1`, one `KTRACE` line per 200 kernel steps:
  elapsed ms, `ns`/`nm`/`n`, full packs, snapshots, Aura fallbacks,
  rebuilt mover rows, and the live vector shape (`head`/`used`/`cap`),
  mover count and packed slab/gap table sizes (#169);
- `--restart-every N` sends `op:"restart"` every N ticks, so a long run
  also covers the reset path, the welcome/chunk replay and the kernel
  cache being packed again.

`--kernel 0` runs the Aura physics fallback for a side-by-side table.
A run whose start or end load1 is above `--max-load` (default 2) is
marked contaminated; the numbers stay, the conclusion does not.

## Gate

`scripts/check-tick-gate.mjs` runs the tool at 20 Hz for 600 s and reads
`baseline/tick-load.json`. It fails on a state rate, gap tail, pump tail,
per-step cost, core CPU, tick/state ratio or worker exit below the
committed line, and on a last third slower than the first third (pump
p50 > 1.5x + 5 ms, state Hz < 0.8x, or gap p99 > 1.5x + 10 ms).
A contaminated run is `invalid` (exit 0), like the frame gate.
The nightly `perf-gate` job runs it after the frame gate and uploads both
reports; it stays `continue-on-error` until the numbers are stable.

The 600 s window is 12000 ticks. Its first third is the 0-4000 tick
range the old 300 s gate measured; #169 saw the pump grow only after
tick 4000 in a real page run. The longer window makes that growth a
last-third failure instead of hiding in the second half of a 300 s run.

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

## #158: pump grew with run time

The kernel branch of `step-live` returned the live state without
`maybe-prune`; only the Aura fallback pruned. With the kernel on, the
live vector, the packed road and the mover list therefore only grew:
`ns` went 54 -> 127 and the mover list kept every flyer/popper while the
C step, the per-chunk full repack and the mover read walked ever more
rows. The box run saw pump climb from about 20 ms to about 200 ms.

`KTRACE` (`LUMEN_KERNEL_TRACE=1`, one line per 200 steps) now reports
`ns`/`nm`/`n`, full packs, snapshots, Aura fallbacks, elapsed ms and the
Aura-side live vector shape (#169), and
`tick-load.mjs` stores them as `kernelTrace`. The fix calls
`maybe-prune` on both kernel returns, exactly as the Aura branch does.

20 Hz tick-load, 300 s, arm64 shared host, seed 42, evolver on, kernel
on. Both runs are contaminated (load1 1.38 -> 4.89 before, 5.31 ->
1.93 after); this is a before/after comparison.

| | state Hz | gap p50/p95/p99/max (ms) | pump p50/p95/p99 (ms) | step p50/p95 (ms) | CPU | worker |
| --- | --- | --- | --- | --- | --- | --- |
| before (4f66ec4) | 19.62 | 49.2 / 110.7 / 139.2 / 426 | 4 / 64 / 95 | 1.3 / 21.3 | 43.2% | ready |
| after | 19.83 | 49.8 / 61.6 / 66.0 / 243 | 3 / 12 / 17 | 1.0 / 4.0 | 17.6% | ready |

Thirds (pump p50, state Hz, gap p99):

| | 1st | 2nd | 3rd | drift p50 / Hz / gap |
| --- | --- | --- | --- | --- |
| before | 3 ms, 20.00 Hz, 81.9 ms | 4 ms, 19.84 Hz, 135.9 ms | 6 ms, 19.03 Hz, 142.9 ms | 2.00 / 0.95 / 1.74 |
| after | 3 ms, 19.99 Hz, 67.9 ms | 3 ms, 19.96 Hz, 65.6 ms | 3 ms, 19.55 Hz, 65.9 ms | 1.00 / 0.98 / 0.97 |

After the fix `ns` stays 2-58 and `nm` 0-7 for the whole run (91
KTRACE rows); before it was monotonically rising. Full packs still
happen about once a second because a one-row prune moves the packed
head; that is #146's incremental-slot work, and it no longer grows.

300 s headed page run (`perf-baseline.mjs --seconds 300`, same host,
load1 2.52 -> 13.15 so contaminated): state 16.7 Hz, gap p50/p95/p99/max
55.1 / 71.2 / 73.6 / 81.8 ms, 0 road limited/stopped, pump mean 0.24 ms
per tick (max 28 ms), core CPU 12.9%. All of #158's target lines are met
(>= 14.8 Hz, p99 <= 130 ms, max <= 530 ms, no >1000 ms, 0 stopped,
CPU <= 35%).

## #169: a magnet rule dropped the tick to the Aura path

The live timer in `step-live` sent the whole tick to `live-aura-full`
when the rules hash had `var-jump` on or a magnet radius above zero. The
C kernel already implements both as generic numeric mechanics
(`var_gravity` and `pull_pickups`/`rule_magnet`), and trial batches had
always used them, so the guard was stale. A law card that turned the
magnet on only after a few levels silently moved every 1/60 s step from
the kernel (about 0.5 ms/step) to the Aura integrator (about 10-20
ms/step). The kernel-live counters stayed flat; the missing signal was
that no kernel step happened at all.

`KTRACE` now also prints elapsed ms and the Aura-side live shape
(`head`/`used`/`cap`, mover count, packed slab/gap sizes), and
`kernel-status` carries `live-steps`, counted separately from the batch
calls that also advance `steps`.

`scripts/check-live-kernel.mjs` builds the kernel and runs
`scripts/check-live-kernel.aura`: a magnet road and a variable hop are
stepped through `step` (Aura) and `step-live` in parallel, the player,
score and event must match every step, and the live kernel step count
must grow by exactly the number of steps. `tests/road_fast_test.aura`
and `tests/varjump_test.aura` carry the same parity with the kernel on.

300 s live page run, headless Chrome + SwiftShader, `--robot`, seed 42,
20 Hz tick timer, kernel on, same arm64 host. Load is start -> end; the
end load includes the measured browser itself (60 fps SwiftShader), not
an outside job.

| | 13e6d6c before | after |
| --- | --- | --- |
| load1 | 1.74 -> 13.51 | 2.64 -> 13.12 |
| state Hz | 16.80 | 19.99 |
| gap p50/p95/p99/max (ms) | 52.7 / 103.9 / 116.4 / 237.6 | 50.0 / 61.5 / 69.0 / 257.5 |
| pump p50/p95/p99/max (ms) | 7 / 96 / 107 / 121 | 2 / 9 / 14 / 27 |
| pump p50 thirds (ms) | 3 / 6 / 74 | 2 / 2 / 2 |
| state Hz thirds | 20.0 / 20.0 / 12.5 | 20.0 / 20.0 / 20.0 |
| gap p99 thirds (ms) | 73.9 / 70.4 / 120.6 | 70.5 / 65.7 / 71.0 |
| drift p50 / Hz / gap | 24.67 / 1.000 / 1.63 | 1.00 / 1.000 / 1.01 |
| core CPU | 62.3% | 23.5% |

The before run's last kernel step is `KTRACE step=7800` (tick 2600)
with `why=aura-rule`; after that the log has no kernel step. The after
run keeps stepping to `step=18000` (tick 6000), `fall=0`, with
`ns=37..65`, `head` 1-11, `used` 39-54, `cap=512`, movers 0-7 and
slabs 17-27 for the whole run. The box symptom (pump about 19 -> 70 ms
after about tick 4000) is this mode switch plus the deeper level's law
timing, not a growing data structure.

The widened 600 s server gate on the fixed tree, load1 2.01 -> 2.12:
`pass`, state 19.92 Hz, gap p50/p95/p99/max 50.0 / 56.7 / 61.8 / 173.6
ms, pump p50 2 / p99 12 ms, 0.67 ms/step p50, core CPU 15.4%, thirds
pump 2 / 2 / 2 ms, state 20.0 / 20.0 / 19.8 Hz, gap p99 63.2 / 60.8 /
63.7 ms, drift 1.00 / 0.99 / 0.90. All gate checks are true.

## #174: state-gap attribution

`GAP` (`LUMEN_GAP_TRACE=1`, or any `LUMEN_IDLE_TRACE`) prints one line
when two state sends are more than 100 ms apart:

```
GAP tick=5222 ms=1573.988 slice_ms=1564.599 unattr_ms=9.389 recv_ms=0.0
 busy_ms=9.389 max_ms=1493.399 max_phase=dress work=1
 gc=string:6133/pairs:8870/... gcpause=(count total-us max-us)
```

- `slice_ms` is the sum of traced slices since the previous state;
- `recv_ms` is time blocked in `tcp-recv-timeout` waiting for the next
tick (late client/bridge, not a server stall);
- `busy_ms = ms - slice_ms - recv_ms` is untraced core time (scheduler,
GC or an unmarked call);
- `max_ms`/`max_phase` name the longest slice in the gap;
- `gcpause` is `stats:get "query:gc-pause-stats"` (count/total/max us).

A 300 s page run on the shared VM (load1 5.89 -> 19.96, contaminated)
printed 165 gaps. The two largest, 1574 ms and 1514 ms, were attributed
slices (`max_phase=dress`, 1493/1484 ms); others were `pals-bind`
(435 ms), `road`/`gate` (250-340 ms), and gaps where `slice_ms` was only
17-22 ms (`max_phase=pump`, max 9-12 ms). A second 120 s run with GC
stats showed `gc-pause-max-us` at most 27 ms, so GC alone does not
explain the 300-450 ms untraced gaps; `recv_ms` and `busy_ms` separate a
late page tick from a stalled core on the next box run.

## #181: trace probes cost nothing by default

#173/#174 added `now-us` clock calls on the tick path even when tracing
was off: `idle-mark!` once per phase, `idle-trace!` once per phase plus
GAP accumulation, `gap-trace!` once per tick, one after each state send,
and twice per 1 ms `recv-wait` timeout. On the VM that raised core CPU
about 8 points (36-39% vs 17% baseline) and doubled >100 ms gaps.

`main` now reads `LUMEN_IDLE_TRACE`, `LUMEN_GAP_TRACE` and
`LUMEN_SEND_TRACE` once (`trace-init!`) and selects plain or traced
implementations of `idle-span!`, `idle-mark!`, `idle-trace!` and
`recv-wait` once (`trace-select!`). The default path has no clock call
and no trace condition; enabling any trace env keeps the #173/#174
sub-millisecond IDLE/GAP output.

VM 配对测(pin 56edca00b,taskset 2,3,每版 2 次交替,load1 1.9-4.5):
默认配置(`LUMEN_IDLE_TRACE=0`,tick-load 临时副本)下 `545fb49` 18.99/18.93%,
修复后 15.24/14.87%(该两次 drain 多 2 s,按 span 归一后约 16.3/15.9%);
开启 trace 的配对里 `545fb49` 19.50/18.99%,修复后 18.50/18.43%。
默认关闭 trace 后 core CPU 回到/低于基线量级,box 空闲 300 s A/B 复测见 issue #181。

## #182: tierable scalar helpers for the five hot spots

Per aura `docs/tier-ineligible-5988.md`, the mutable/allocating wrappers
stay interpreted and the hot scalar work is extracted into straight-line
helpers (`sets a nonlocal` / callers / `makes_ref` cannot tier as
wrappers):

| hot spot | extracted helper | used by |
| --- | --- | --- |
| `pump!` | `pump-acc-add` (cap+add) | `pump!` |
| `one-step!` | `ward-wait-left` (max(0,wait-dt)) | `ward-step` |
| `state-msg` | `state-msg-wants-full?` | `state-msg` |
| `live-kernel-step` | `kernel-live-span` (`used - packed-head`) | `kernel-step-live` |
| `send-new-chunks` | `chunks-pending?` (`sent < next`) | `emit-chunks` |

Under `AURA_TIER_JIT_TRACE=1 AURA_TIER_JIT_HOT=1 AURA_TIER_JIT_SYNC=1`
on the local aura main build, all five helpers show `queued as` +
`compiled` (20 s tick-load: 66 queued / 66 compiled). The five original
wrappers still report `ineligible: snapshot refused` by design (they
call other defines or allocate); the helpers are the compiled native
pieces.

Paired VM A/B (pin 56edca00b, tick-load 20 Hz 30 s, taskset 2,3,
before/after/before order, load1 8-31): before 22.37/24.50% core CPU,
after 23.16/24.68% (paired deltas +0.8 / -0.18 points, within load
noise, no regression). The same 12 s trace confirms the helpers compile
under both pin 56edca00b and local aura main; smoke steps and full
`aura test` pass.

## #173: sub-millisecond send profile

`monotonic-ms` cannot show a 0.5 ms p99. `lib/timing.aura` now calls
`clock_gettime(CLOCK_MONOTONIC)` through std/ffi and returns microseconds
(ms * 1000 when the ffi grant is absent, so boot still works). The IDLE
trace and every phase use it.

`LUMEN_SEND_TRACE=1` splits the send window into `send-chunks`,
`send-rules`, `send-notes`, `send-style`, `send-state` and `send-flush`.
At 20 Hz, 30 s: `send-state` p50/p95/p99 0.277/0.354/0.465 ms,
chunks/rules/notes/style/flush each p99 < 0.3 ms; the spans themselves
add ~7 clock calls and are off by default.

Two steady-path copies were removed: `emit-chunks` returns before walking
the chunk list when `sent-id` already equals `next-id`, and `send` adopts
the line instead of `string-append`-ing it into an empty batch buffer.
A direct JSON string for the compact state was tried and reverted: paired
120 s runs were slower (send mean 0.586/1.269 vs 0.439/0.577 ms), because
the repeated string-append costs more than the hash/list plus
`json-encode`.

60 s tick-load, load1 1.74 -> 2.45, kernel on, no send sub-trace: send
p50 0.368, p95 0.475, p99 0.902, mean 0.395 ms. p99 still misses 0.5 ms:
about 1% of ticks carry a 4-9 ms send pause while pump/input/road on that
tick are normal. That is an allocation/GC pause in the Aura runtime, not
the 98 B state encode; tracked with aura#5965. The box run decides the
0.5 ms line.

## #171: chunk install no longer repacks the prefix in the pump

`PTRACE` (`LUMEN_KERNEL_TRACE=1`, one line per pump over 6 ms) showed the
chunk-install ticks: tick 16 and tick 41 ran 30 ms, with `packs` moving
1 -> 2 and 2 -> 3 while `used` moved 18 -> 36 -> 54. `live-append` builds
a new vector, so the next `kernel-step-live` missed the static cache and
repacked every static row inside the pump.

`kernel-live-append-static!` now packs only the appended rows at the old
`used` offset, in the install slice, and adopts the new vector in the
cache. The next pump hits the cache. On the same loaded host the two
install ticks fell from 30 ms to 11 ms.

`PTRACE` is the permanent per-spike trace: tick, pump ms, x, packs,
snapshots, fallbacks, live steps and the live `head`/`used`/`cap`,
mover, slab and gap counts.

VM paired A/B while `dev:2` kept compiling Aura (load1 5.6-15.4; no idle
window; both sides `taskset -c 12,13`, alternating after/before/before/
after, 120 s each, kernel on):

| run | load1 | pump p50 | p95 | p99 | max | CPU |
| --- | --- | --- | --- | --- | --- | --- |
| after-1 | 8.04 -> 5.60 | 2 | 14 | 27 | 67 | 26.5% |
| before-1 | 5.60 -> 14.06 | 4 | 24 | 53 | 145 | 37.2% |
| before-2 | 15.21 -> 13.65 | 8 | 44 | 78 | 200 | 55.5% |
| after-2 | 13.65 -> 15.39 | 8 | 31 | 55 | 156 | 49.8% |

The after side is lower on both adjacent pairs (27 vs 53 and 55 vs 78
p99), but these are same-load paired numbers, not the <=3 ms idle
conclusion; the quiet 600 s line and the box run are still to be
measured. `LUMEN_KERNEL_TRACE` is off in these four runs.

## #172: evolution pauses while the worker is down

Worker exit used to stop only the bind: tune, gate follow-ups, pals trial
and the tick-tail evolution steps still ran in the core, and the old
120 s measurement carried the tree-walker pump and the chunk-install
repack with them. `work-on` now gates `maybe-tune!`,
`maybe-gate-followup!`, `pals-step!`, `tick-tail!` and the on-tick
evolution tail. The queues keep their work; the next worker start
resumes it. Physics, state send and road stay live.

Worker kill (`--kill-worker-at 10`, 20 Hz, 120 s) paired 6.67-12.17
load1, `taskset -c 12,13`, after/before/before/after:

| run | load1 | idle >8 ms | gap max | gap p99 | CPU |
| --- | --- | --- | --- | --- | --- |
| after-1 | 6.67 -> 7.59 | 166 | 162.1 | 64.3 | 21.5% |
| before-1 | 7.94 -> 9.48 | 508 | 296.2 | 74.1 | 31.0% |
| before-2 | 9.48 -> 9.47 | 162 | 176.9 | 64.3 | 24.0% |
| after-2 | 9.47 -> 12.17 | 545 | 271.2 | 77.1 | 33.1% |

The paired result is not stable: after wins one pair and loses the
other because the worker restarts after 1 s and the load moves with it.
The <=8 ms/0 slices and gap max <=150 ms acceptance has to be decided
on the quiet box; the 300 s kill run is queued for the next idle window.

## #146: incremental kernel slots

The steady step no longer repacks the road or rebuilds every mover:

- the native buffer keeps its packed static head for up to
  `KERNEL-STATIC-SLACK` (64) dead rows; a one-row prune no longer forces
  a full prefix repack;
- the rule row is packed only when `rule-rev` + the feel revision changes;
- the kernel names the rows it wrote. A changed mover row is rebuilt
  from its old piece with only the fields its kind can move; unchanged
  movers keep their list. A changed static row (a pickup) becomes a
  fresh vector with that one cell replaced, and the pack cache follows
  the new vector: the native buffer already holds the row, so no full
  repack. A changed list over 64 rows (a magnet pull) still uses the
  snapshot path;
- `live-compact` waits for 8x free capacity instead of 4x, so a growing
  then pruned vector does not churn a new identity (and a repack) every
  few steps.

Bench, `perf/bench-live-step.aura` (240 pieces, 600 steps, one static
pack in 630 steps): 0.45 ms/step, kernel-only path 0.40 ms/step, so the
Aura pack + writeback (player, rule version check, changed rows, pruner)
is about 0.05 ms/step, under the 0.3 ms target.

20 Hz tick-load, 120 s, arm64 shared host, seed 42, evolver on, real
default (load1 2.15 -> 2.11, contaminated):

| | state Hz | gap p50/p95/p99/max (ms) | pump p50/p95/p99 (ms) | step p50/p95 | CPU | states/ticks |
| --- | --- | --- | --- | --- | --- | --- |
| after #158 | 19.83 | 49.8/61.6/66.0/243 | 3/12/17 | 1.0/4.0 | 17.6% | 99.8% |
| after #146 | 19.67 | 50.0/54.5/57.7/153 | 2/6/9 | 0.67/2.0 | 15.4% | 99.96% |

`KTRACE` over 7200 steps: 92 full packs, 0 snapshots, 0 Aura fallbacks,
`ns` 18-54, `nm` 0-7, monotonic. The 60 s thirds are flat (pump p50 2/2/2,
state 20.0/20.0/19.0 Hz, gap p99 57/56/59 ms). The pump p99 of 9 ms is
still above the 3 ms target: the remaining spikes are allocations and GC
in the live lists, which #147 targets.

300 s page run (`perf-baseline.mjs --seconds 300`, load1 1.92 -> 13.03,
contaminated): 16.8 Hz, gap p50/p95/p99/max 56.3/71.9/74.3/79.6 ms,
road 0 limited/0 stopped, pump mean 0.30 ms per tick (max 22, 2 slices
over 16 ms), core CPU 13.4%.

## #147: allocation per step

The live mover list is refreshed once per tick (every third 1/60 s
step), not once per step. The native buffer keeps the movers exact; the
server-side queries (`ahead`, road supply) tolerate two steps of lag.
Between refreshes only static rows (coin pickups) are applied, and those
touch the vector only when a pickup happened. `KTRACE` reports the
number of rebuilt mover rows (`rows=`), so the batching is visible:
3,957 rows over 3,600 steps (1.1/step), while a per-step rebuild would
walk every mover on every step (the trace's `nm` is 0-7, and every
flyer/rival/popper row changes).

Aura has no production allocation counter: `gc` is a destructive heap
reset and is denied on the production face, and the engine exposes no
"bytes allocated" primitive. `tick-load.mjs` therefore reports the core
RSS at window start and end (`rssKb.start/end/growth`) as a proxy. On
this shared host that number is dominated by the evolver and the 300 MB
boot heap and moved by tens of MB between runs; it did not show the
expected reduction (before: +40.8 MB/120 s, after: +73.0 MB/120 s on a
different host load), so the memory claim is **not** proven here.

The Aura fallback path (kernel off) is 2.0 ms/step p50 (3.3 p95,
3.7 p99) in a 30 s 20 Hz tick-load, under the 3 ms target. The kernel
path is 0.67 ms/step p50, pump p50 2 / p95 5 / p99 9 ms per tick, core
CPU 14.2% over 120 s with flat thirds (pump p50 2/2/2).

## #148: realtime isolation

The bridge supervises `core/work.aura`: a non-zero exit (or spawn error)
is logged and the worker is restarted with 1 s -> 30 s backoff. The core
is told `work-ready false` immediately and again `true` when the new
worker reports ready. `/work-status` returns `{ready, pid, restarts,
lastExit, nextRestartInMs}` for the HUD and the logs; `out/work.log`
carries `worker exit`, `worker restart in <ms>` and `restart <n>`.

With the worker gone the core no longer runs the heavy paths inline:
`law-proof-start!` waits instead of laying out/simulating a proof,
`dress-step!` returns at once, and a pals job waits at its bind phase
(a publish/rebind that costs 20-140 ms) until the worker is back. The
kernel live step keeps its own 3-step mover cadence.

`scripts/check-worker-restart.mjs` starts the bridge, waits for the
first `ready true`, SIGKILLs the work.aura child, and requires a restart
in `/work-status` and another `ready true`.

20 Hz tick-load, 60 s, worker SIGKILLed at 5 s, arm64 shared host:
state 20.01 Hz, gap p50/p95/p99/max 49.9/54.8/62.0/146.1 ms, pump p50 2
/ p99 17 ms, core CPU 16.3%, worker restarted once and was ready again.

**Still open:** the `>8 ms` idle-slice target is not met. The 120 s
worker-alive run recorded 66 slices over 8 ms; the biggest are `dress`
(140 ms) and `pals-bind` (19-33 ms), both a publish/rebind that must run
in the core, plus tune/dream slices of 9-12 ms. They run between states
(the state gap stays at 50-62 ms p99), but they are not zero. This is
recorded rather than hidden.

## #151: compact state

The compact state (requested with `hello.compact=1`) dropped the fields
that rules/welcome already publish: g, magnet, var-*, seed, level0,
biome and mood. What remains is the per-tick set the page needs: x
(2 decimals), alive, score, pace, level, goal (2 decimals), phase, run,
over, combo, chunks, ahead, busy bits, watchdogs, stall, mult (2
decimals). The page keeps every absent field from its last rules/state.

Measured on tick-load (20 Hz, host load 15, so send time is inflated):
state bytes p50/p95/p99 73/76/76 B, mean 89.5 B (full states at level
changes are larger and excluded from the steady p95); send slice p50 2 ms,
p95 8 ms, p99 14 ms under that load. The <=96 B line is met; the
<=0.5 ms send p99 is **not** proven on this busy host and needs a quiet
re-run. The page decode is the same 16-slot map in web/main.mjs; a
missing slot falls back to the named state for old cores.

## #152: render counts

The renderer now counts per frame: `draws` (every drawArrays /
drawElements and the instanced variants), `drawInstances` (sum of
instance counts), and `passes` (draws inside `post.present`). The GPU
time was already sampled through `EXT_disjoint_timer_query_webgl2` when
the browser exposes it; it is reported as `gpu`/`gpuP95` and `gpuExt`.
The stats HUD adds one line `draw N calls  M inst  passes P  gpu …`,
and `window.__lumenClock()` / `__lumenSceneInfo()` expose the same counts
for a normal (non-perf) page run. `perf-baseline.mjs --live` runs the
real-time page (tick timer from #150) and reads that clock; it does not
use the virtual 60 Hz driver. `--robot` presses real W/S/A/D keys through
CDP while a live run is in progress, and starts the next run from the
over card. Without input the page sits on the over card after its first
obstacle, so a live run needs the robot to reach the later levels and
the restart path (#169).

```sh
node scripts/perf-baseline.mjs --live --robot --seconds 300 --out out/live.json
```

SwiftShader box, 60 s live run (load1 13.6 -> 21.1, so contaminated):
draws 7, instances 312, passes 0 (software tier takes no post chain),
GPU timer extension present but the software path does not open a query;
frame interval p50 83.4 ms / p95 150 ms (about 12 fps), state 19.7 Hz,
gap p99 98.5 ms, road 0/0. The 33 ms SwiftShader p50 target is **not
met under this load** (earlier quiet 90 s work p50 was 0.7-1.6 ms; the
live interval is the display timer under load).

Real-device Chrome (user's Mac, Metal) data is still missing: this VM
has no GPU and cannot produce it. The HUD and clock are the instrument;
the acceptance run is pending on that machine.
