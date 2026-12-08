## The profile on the nightly `238a665f0` (2026-12-03): the file-mode reclaim is the whole story

**This section replaces the `a792cf81c` profile below; the numbers there are
kept for the record.** The newest published nightly is `238a665f0` (aura
main HEAD, 2026-12-02); the repo's pin was still `97ed78a44`, so the pin
and the runtime under test differ by 44 commits.

The run was a soak of the same process a player talks to (`core/main.aura`,
the Aura core), driven at the browser's cadence (one tick every 16 ms) by
`perf/mine-run.aura`, with the runtime's own GC pause trace on
(`AURA_GC_TRACE=1`, #5713) and a native profile every 30 minutes.

### The three November findings are fixed

| November finding | now |
|---|---|
| [#5658](https://github.com/cybrid-systems/aura/issues/5658) `json-parse` leaks a hash table per object | **flat**: the tick probe grows 0 B/tick, and the `[heap]` region is flat |
| [#5659](https://github.com/cybrid-systems/aura/issues/5659) `assemble_nodeview` is the top symbol | **gone from the top** of the live tick |
| [#5660](https://github.com/cybrid-systems/aura/issues/5660) `ensure_dual_path_consistent` costs 10.5% per bind | **0.77%** |

### The reclaim is now the whole cost

Native profile of the live tick (60 s, task-clock, dwarf call graph):

| symbol | self |
|---|---|
| `file_reclaim_mark_value` | **25.33%** |
| `reclaim_tw_unreachable` | 11.46% + 7.83% + 2.34% = **21.63%** |
| `Env::lookup_cell_index` | 3.93% |
| `try_eval_flat_hot` | 1.78% |
| `ensure_dual_path_consistent` | 0.77% |

The runtime's own pause trace says the same thing in wall time - **1.8
reclaim pauses per tick, p50 3.62 ms, p99 4.33 ms, max 9.1 ms, and 351 s of
pause in a ~15 minute run: 39% of the wall time**. The mark is 97% of each
pause; the sweep is 52 us.

The frequency is the runtime's own accounting: the reclaim window is
`live/16 + 128` allocation units, and a minted hash table charges its bytes
(a 560-byte table is 35 units of 16 bytes) while a pair charges one. So a
tick that parses JSON and rebuilds a 60-key state hash crosses the window
faster than one that only allocates pairs. Measured with
`perf/probe-reclaim-rate.aura`, 20 000 iterations of the same two loops:

| loop | `a792cf81c` (Nov 29) | `238a665f0` (Dec 2) |
|---|---|---|
| pairs only (control) | 2000 reclaims | **2000 reclaims** |
| one parsed JSON object + one 60-key state hash | 13 334 reclaims | **20 001 reclaims** |

The control is identical, so the pair accounting did not change; the
hash-table path is what got more expensive, and on the newer nightly that
loop reclaims on *every* iteration.

### The resident growth moved into the runtime's arenas

```
/proc/<core>/smaps, two samples 60 s apart
  [anon]  (the runtime's arena)  152 376 kB -> 162 616 kB   +10.0 MB/min
  [heap]                          380 928 kB -> 385 024 kB   +4.0 MB/min
```

The core's resident size grows **+18.8 MB/min** (473 MB -> 743 MB in 14
minutes, no plateau). The November profile measured **+4.4 MB/min** and
said the growth was "entirely on the glibc malloc heap, the module arenas,
the string heap and the pair arena stay flat". It is the opposite now: the
heap is flat and the anonymous arena grows. That is a different mechanism,
not the same one that grew faster.

The file descriptors and the thread count are flat (6 and 2 over the run),
so [#67](https://github.com/cybrid-systems/aura-runner/issues/67) stays
fixed.

### The physics kernel did not move

`aura-perf autotune perf/spec.aura` on the new nightly: `intend-met=1`,
KEEP=2, ROLLBACK=4, **speedup-x=1.09 (2237ms -> 2040ms)** - the same
numbers as the November run, so the physics path is unchanged. The mined
class moved (`repeated-index-walk` / `collide` instead of `flat-hot` /
`step`), and the hotspots are `bench-kernel` 55%, `collide` 32%,
`over-gap?` 4%, `pxs` 2%, `pset` 2%.

`perf/probe-phys-alloc.aura` says the physics is not the GC's fuel: 2400
frames of the physics kernel cause **6** reclaims, while one tick of the
core (parse the tick JSON, build the state hash, encode it back) causes
**one**. The player list rebuilt on every write
([#63](https://github.com/cybrid-systems/aura-runner/issues/63)) was real
churn on that soak, and it is not what filled the reclaim window. The
player is now a 16-slot vector; the note is under "pset-share re-trial".

### What this run filed

| issue | where | what |
|---|---|---|
| [aura#5732](https://github.com/cybrid-systems/aura/issues/5732) | aura | the file-mode reclaim is 47% of a live server's CPU: it marks the whole live set on every tick (3.15 ms p50 pause, 4.2 pauses per tick) |
| [aura#5733](https://github.com/cybrid-systems/aura/issues/5733) | aura | a live server's resident size grows +18.8 MB/min, now in the runtime's anonymous arenas, and 39% of the wall time is the reclaim's mark |
| [aura-perf#62](https://github.com/cybrid-systems/aura-perf/issues/62) | aura-perf | **fixed**: the autotune looked for `perf` with a relative path, so the trial worker reported perf as missing and the mining fell back to the region timers |

### The artifacts

The soak's raw output is in `perf/out/soak/nightly-238a665f/` (git-ignored):
the per-minute resource CSV, the client's per-window latency log, the
runtime's GC pause trace and the native profiles.

```sh
bash perf/scripts/soak.sh ~/.aura/current/bin/aura nightly-238a665f 12 16
python3 perf/scripts/ab-live-tick.sh ~/.aura/current/bin/aura new 2000 16
```

## The profile on the nightly `a792cf81c` (2026-11-29): eight hours of live tick, and what is left after the env-index fix

**This section replaces the `8004cc70b` profile below; the numbers there are
kept for the record.** The repo's pin was `eab10a180` when this run
started. The numbers below were measured on `a792cf81c` (aura main HEAD,
2026-11-29T14:14Z), one step ahead of that pin. Later pin moves are not
re-measured here.

The run was an eight-hour long-stability soak, not a micro-benchmark: the
same process that a player talks to (`core/main.aura`, the Aura core) was
driven for eight hours and sampled with `aura-perf` along the way.

```sh
# the stack: the newest Aura runs the game core, the Node bridge serves the page
aura-perf profile --pid <core_pid> --seconds 60 --out out/core-001
# the load: perf/mine-run.aura (saturating) for the first hour,
#           a browser-paced client (one tick per 16 ms) for the other seven
```

### The eight-hour outcome

| what | first hour | last hour | verdict |
|---|---|---|---|
| tick round trip (p50, browser cadence) | 7.09 ms | 6.99 ms | **flat** (slope −0.0002 ms/min) |
| tick round trip (p99) | 49.03 ms | 50.87 ms | **flat** (slope +0.005 ms/min) |
| ticks delivered | — | **1 231 663** | 0 errors, 0 reconnects, 0 stalls |
| core RSS | 260 MB (boot) | **2 968 MB** | **grows without bound** (+4.4 MB/min) |
| core threads / file descriptors | 1 / 4 | 1 / 5 | stable |
| bridge file descriptors | 22 | **68** | one leaked socket pair per browser connection |

So the *timing* of eight hours of play is flat — no drift, no stalls, no
errors — and the *memory* is not: the core ends the run with 2.9 GB
resident that it never gives back.

### The CPU: the node decode and a discarded assertion

Self time of the live tick (60 s window, dwarf call graph, `cycles`, no
degradation; two consecutive windows agree to 0.2 points):

| symbol | self | what it is |
|---|---|---|
| `FlatAST::assemble_nodeview(unsigned int)` | **8.34% / 8.17%** | every node access rebuilds a fat `NodeView` (13 columns, 13 bounds checks) |
| `Env::lookup_cell_index(std::string_view)` | 4.25% / 4.64% | the name-based cell lookup behind `set!` |
| `__memcmpeq` | 4.59% / 4.47% | the string comparisons of that lookup |
| `let_bind_kind_cached(...)` | 3.12% / 3.00% | the let-kind memo |
| `try_eval_flat_hot(...)` | 3.07% / 2.90% | the flat-AST fast path |
| `eval_flat_prepare_visit(...)` | 2.86% / 2.94% | per-visit preparation |
| `file_reclaim_mark_value(...)` | 2.57% / 1.75% | the file-mode mark |
| `reclaim_tw_unreachable(...)` | 1.73% + 0.86% | the file-mode sweep |

The `#5654` fix (the per-call env index rebuild) is in this nightly, and it
moved: `_Hash_bytes` 6.12% → **1.03%**, `Env::rebuild_symid_index` 4.16% →
**gone**, `_Map_base<string,…>` 3.73% → **gone**. What is left on top is the
node decode.

Two of those are filed with the runtime:

- **[aura#5659](https://github.com/cybrid-systems/aura/issues/5659)** —
  `assemble_nodeview` is the top symbol of the live tick (8.2-8.3%), and
  the lean view `#5532` added (`FlatAST::get_core()`) has **no caller in the
  runtime** (only the benchmark uses it). The four columns the lean view
  drops (`line`, `col`, `name_line`, `name_col`) are read only on diagnostic
  paths.
- **[aura#5660](https://github.com/cybrid-systems/aura/issues/5660)** —
  `EnvFrame::ensure_dual_path_consistent()` runs after **every bind**,
  re-resolving every binding name of the frame (`StringPool::resolve` +
  string compare) and **throwing the verdict away** (only counters are
  bumped). With children it is **10.47%** of the live tick; the check is
  O(bindings) per bind, so a frame with n bindings pays O(n²).

The call graph says where the rest goes (same window, `--children`):

```
 84.70%  eval_flat_body            (the whole flat evaluation)
 45.43%   eval_flat_on_call
 36.69%    eval_flat_on_let_letrec -> let_bind_kind_cached 12.60%
 34.25%    eval_flat_on_closure
 32.01%   eval_flat_prepare_visit -> try_eval_flat_hot 25.63%
 17.49%   eval_flat_on_primitive
 12.12%   materialize_call_env     (the #5654 snapshot path)
  6.68%   eval_flat_on_set -> Env::lookup_cell_index 5.14%
 10.47%  EnvFrame::ensure_dual_path_consistent   (assertion, verdict dropped)
 10.28%  FlatAST::get -> assemble_nodeview 8.73%
```

### The memory: `json-parse` leaks a hash table per parsed object

The long-stability part of the soak is the memory curve. The core's
resident size grows without bound — **260 MB at boot, 2 968 MB after eight
hours (+4.4 MB/min, no plateau)** — and the growth is entirely on the
glibc malloc heap (the module arenas, the string heap and the pair arena
stay flat):

```
/proc/<core>/smaps, two samples 60 s apart
  [heap]          401 408 kB -> 417 792 kB   (+16.4 MB/min)
  anon mmap #1     91 492 kB ->  91 492 kB
  anon mmap #2     84 440 kB ->  84 440 kB
  anon mmap #3     34 820 kB ->  34 820 kB
```

The cause is in the runtime, not in this repository:
**[aura#5658](https://github.com/cybrid-systems/aura/issues/5658)** —
`json-parse` publishes its parsed object's hash table straight into the
process-global `g_hash_tables` instead of going through
`Evaluator::mint_hash_table` (`#4613`), so the file-mode reclaim never
releases it (the slot carries no owner stamp) and the next mint never
reuses the block. Measured, same nightly, same machine:

| loop (30 000 iterations) | RSS growth | per call |
|---|---|---|
| `(hash "a" 1)` | +2048 KB | 68 B |
| `(hash "a" 1 ... "l" 12)` | **0 KB** | 0 |
| `(json-parse <12-key object>)` | **+18432 KB** | **614 B** |
| `(stats:get "gc-heap-stats")` (20 000 iterations) | +22528 KB | 1126 B |

One tick of this game's core is exactly one `json-parse` of the client's
tick message, so the game pays 614 B per tick in the runtime's JSON path.
A standalone probe of that exact tick (parse the tick, build the 40-key
state hash, encode it back) grows **614 B per tick** and nothing else.

The rest of the core's growth (~1.5-3.6 KB/tick at the soak's 180 tick/s)
is this repository's own per-tick allocation churn. At the time that
was the 16-cell player list rebuilt on every write
([aura-runner#63](https://github.com/cybrid-systems/aura-runner/issues/63)).
The player is now a vector copied on a real write. The two must not
be booked on the same ticket.

### One more, in this repository: a silent client used to lose the run

**[aura-runner#65](https://github.com/cybrid-systems/aura-runner/issues/65)** —
the core used to read with `tcp-recv`. The accepted socket has
`SO_RCVTIMEO = 10 s`, and that primitive returns void for both the
deadline and a closed peer, so `read-msg` closed a quiet page. The
bridge then opened a new session and `hello` ran `reset-run!`. Measured
on this soak: a client that only said hello reconnected **5 times a
minute**. `read-msg` now waits on `tcp-recv-timeout` and treats only a
closed peer as the end of the session, so a silent stretch keeps the run.

### And the tick's own spikes: the evolution trials

Per-tick latency log of a four-minute run at the browser's cadence, lined
up against that run's evolution log:

```
ticks=12980 p50=4.79ms p90=7.16ms p99=47.81ms max=159.25ms
spikes over p99: 128 (one every 1.88 s)
  the spike is the tick that ran an evolution trial: 82 / 128 (64%)
```

The trials that cause it are the cosmetic arms (dress, biome, pals, tune):
the evolution log of that run holds 1.66 records per second, and the four
largest spikes (148-159 ms) sit 13-17 ms after a `dress TRIAL` record.
**[aura-runner#66](https://github.com/cybrid-systems/aura-runner/issues/66)**
is fixed. A play publish no longer `mutate:rebind`s those defines. Boot
rebinds each one to a cell reader, and a keep writes the cell. The
charter walk and the evolution record wait until after the snapshot, and
the garden check runs before the trial workspace. KEEP and ROLLBACK are
unchanged.

Re-measured the way the page sends ticks: one tick every 16 ms, gaps
between state packets, LLM off, 70 s. A gravity rebind every 125 ticks,
plus one pals, scene, and motif propose.

```
states=3699 packets=3671 decisions=35
n=3662 p50=19ms p90=22ms p99=24ms max=115ms
gaps >= 40 ms: 1, the boot gap 115 ms (states 17)
scene keep 36 ms, motif keep 31 ms, gravity keeps 28-34 ms
```

No 50-160 ms cluster. The page was not clicked; this machine has no
Chrome. The client pipelines ticks the way `sendTick` does.

### What this run filed

| issue | where | what |
|---|---|---|
| [aura#5658](https://github.com/cybrid-systems/aura/issues/5658) | aura | `json-parse` leaks one hash table per parsed object (614 B/call, unbounded) |
| [aura#5659](https://github.com/cybrid-systems/aura/issues/5659) | aura | `assemble_nodeview` is the top symbol of the live tick; the lean view `get_core()` has no runtime caller |
| [aura#5660](https://github.com/cybrid-systems/aura/issues/5660) | aura | `ensure_dual_path_consistent()` costs 10.5% per bind and throws its verdict away |
| [aura-runner#65](https://github.com/cybrid-systems/aura-runner/issues/65) | this repo | fixed: a silent client keeps the run (`tcp-recv-timeout`, a deadline is not EOF) |
| [aura-runner#66](https://github.com/cybrid-systems/aura-runner/issues/66) | this repo | fixed: cosmetic keeps stay under 40 ms (p50 19, p99 24; the only gap at or above 40 ms is boot) |
| [aura-runner#67](https://github.com/cybrid-systems/aura-runner/issues/67) | this repo | fixed: 100 page sessions leave the bridge fd count flat (19 before, 19 after; no CLOSE-WAIT or FIN-WAIT-2). The 8 h soak was not re-run |

### The artifacts

The soak's raw output is in `perf/out/soak8h/` (git-ignored): the
per-minute resource CSV, the per-window latency CSV, one `aura-perf`
profile every 10 (then 30) minutes, and the probes that isolate each
finding.

```sh
python3 perf/out/soak8h/analyze.py           # the curves
python3 perf/out/soak8h/analyze-profiles.py  # the hotspot drift
```

## The profile on the pinned nightly `8004cc70b` (2026-11-28): the feedback tax is gone, the IR interpreter is what is left

**This section replaces the `760246314` profile below; the numbers there are
kept for the record.** The pinned nightly moved
(`baseline/aura-baseline.json` now pins `8004cc70b`), and the first lever
of the old list — the feedback-entry tax — **is no longer in the nightly**:
`ir_enter_feedback` went from 29.64% to **0%** of the offline kernel.

Measured with the current `aura-perf` (`profile --json` for the samples,
`diff` for the comparison against the stored `760246314` sampling):

```sh
aura-perf profile --seconds 12 --out out/new --json -- \
  aura --preset dev perf/run-physics.aura
aura-perf diff out/old/profile.json out/new/profile.json --json
```

| symbol | `760246314` | `8004cc70b` (pinned) | delta |
|---|---|---|---|
| `aura::compiler::ir_enter_feedback` | 29.64% | **0** | −29.64 |
| `IRInterpreter::run_function` | 21.08% | **36.69%** | +15.61 |
| `std::__do_visit<…>` (EvalValue variant moves) | 5.74% | 7.58% | +1.84 |
| `std::__do_visit<void, …::_M_reset>` | 3.45% | 4.32% | +0.87 |
| `ir_exec_const` | 0 | 5.05% | +5.05 |
| `ir_exec_data` | 2.96% | 4.29% | +1.33 |
| `ir_exec_call` | 1.44% | 2.28% | +0.84 |
| `__aarch64_ldadd8_relax` (atomics) | 2.02% | 2.43% | +0.41 |
| `malloc` / `cfree` | 0 / 1.18% | 0.95% / 2.06% | — |

The physics kernel now runs **entirely on the IR interpreter**
(`ir-calls=1,491,707` / `tw-calls=20,880` for 2 courses), so its time is
"interpret one IR instruction + move one EvalValue": 36.69% in the
interpreter loop and ~12% in the variant moves. That is the JIT lever
([aura#5491](https://github.com/cybrid-systems/aura/issues/5491)), still
open.

The live server is the other path (file-mode → tree walker). Sampled the
same way (30 s native sampling of `core/main.aura` while
`perf/mine-run.aura` drove 3000 ticks, seed 42, LLM off):

| symbol | share |
|---|---|
| `std::_Hash_bytes` | 6.12% |
| `Env::rebuild_symid_index` | 4.16% |
| `std::__detail::_Map_base<string,…>` | 3.73% |
| `FlatAST::assemble_nodeview` | 3.91% |
| `file_reclaim_mark_value` + `reclaim_tw_unreachable` | 5.02% |

The first three are one thing: every `materialize_call_env` on the
tree-walker path rebuilds the frame's two hash indexes **wholesale**
(`rebuild_symid_index` + `replace_string_bindings`), re-hashing every
binding name per call — ~14% of the tick. The per-frame snapshot path
already builds those indexes once per frame; the legacy copy path does it
per call. Filed as
[aura#5654](https://github.com/cybrid-systems/aura/issues/5654) with the
perf call chains and the code locations.

Two `aura-perf` defects were found while measuring this and fixed
([aura-perf#59](https://github.com/cybrid-systems/aura-perf/issues/59)):
the symbolizer dropped ~15% of the sample weight (perf's srcline sort
loses the samples it cannot place on a line) and attributed the hotspot
to the outer frame instead of the function that ran.

### The profile on nightly `760246314` (2026-11-27): the bottleneck moved into the runtime

Re-mined on the pinned nightly (`aura-perf install` + `mine-tick.aura`,
`autotune perf/spec.aura`, `aura-perf profile` native sampling, and
`mine-run.aura` against a live `core/main.aura` server, seed 42, LLM off).
The #5388 IR-cap fix is in this nightly: the physics seed now IR-compiles
(`ir-calls=17.6M`, `tw-calls=0.67M` per two kernels; was `ir-calls=0`).
The hot leaf moved with it:

```
mine class=flat-hot hot-node=step site=bench-kernel   (was hot-node=collide on e174386808)
hotspot step         self-ms=2355 calls=1200 share=38
hotspot collide      self-ms=1260 calls=1200 share=20
hotspot bench-kernel self-ms=1999 calls=1    share=32
```

Native `perf record` of the same kernel (24921 samples, task-clock) says
where the time actually goes — the nightly binary has **no LLVM symbols,
the JIT is not linked in**, so "IR-compiled" means the IR *interpreter*:

| share | symbol | what it is |
|---|---|---|
| 29.6% | `ir_enter_feedback` | per-call type-feedback entry; the single-slot TLS cache misses on every alternation in the step→collide→road-height→… loop, so calls fall into `enter_slow` (global mutex + string-key hash lookup + shared_ptr atomics) |
| 21.1% | `IRInterpreter::run_function` | the IR interpreter loop itself |
| ~12% | `ir_exec_control/data/call` + `std::variant` visit/move | per-instruction dispatch and EvalValue moves |
| ~5% | `_Hash_bytes`, malloc/cfree, `__aarch64_ldadd8_relax` | hashing, allocation, atomics |

The gated round agrees the target-side wins are mostly spent:
`verdict intend-met=1 KEEP=2 ROLLBACK=4 speedup-x=1.09 (2237ms->2040ms)`
— the intend passes on the SITE floor only (`collide-slack`, collide
541→392 ms, -27%); the program floor (10%) is NOT met (`intend-met 0`
line). `collide-slack` stays evaluated-not-landed (its win does not
transfer to the live road, see below). Five old candidates are
negative-skipped from `memory.json`; `nudge-flyers-noop` is now
screen-pruned (its site is 32 ms, already noop-fast).

Two probe results bound the remaining target-side headroom:

- The `bench-kernel` self time (32-55%) is NOT the digest string:
  a no-digest twin of the kernel (same steps, no string-append) measured
  20730 ms/10 vs 18939 ms/10 with the digest. It is the untimed physics
  callees (`road-height`, `finish-step`, `pull-pickups`, …) plus
  allocation churn (region `alloc-pages=39618`).
- On that profile `pset` still rebuilt the whole 16-field player list
  per write (`list->vector` + `vector-set!` + `vector->list`), ~10
  writes per step. The later vector copy is under "pset-share re-trial".

The live server is a DIFFERENT path: `core/main.aura` (658 defines) is
file-loaded, not set-coded, so it runs on the file-mode tree-walker
(`ir-calls=0` in the server; the #5388 workspace pass caps at 512 and
does not apply to plain file loads). Native profile of the server under
6000 driven ticks (17.7 s CPU / 60 s):

| share | symbol |
|---|---|
| 9.4% | `FlatAST::assemble_nodeview` |
| 5.8% + 4.3% + 1.9% | `file_reclaim_mark_value` / `reclaim_tw_unreachable` (heap reclaim) |
| ~10% | `Env::lookup` / `lookup_cell_index` / `rebuild_symid_index` + `_Hash_bytes` (string-keyed env lookups) |
| ~9% | `try_eval_flat_hot` / `eval_flat_prepare_visit` / `let_bind_kind_cached` (flat eval dispatch) |

Live-tick windows (6000 ticks, 50 ms cadence): median 8-10 ms FLAT
across all 12 windows (growth median-x=0), p99 87-120 ms, 4-8 ticks over
100 ms per 500 — the residual spikes are the chunk installs and dream
seal already attributed below. Server RSS flat (~72 MB).

The autopilot target re-mined on the same nightly: `hot-node=step`,
`autopilot-kernel` self 77% (the physics it leans on), its own scans
(`autopilot-press`, `next-hazard`) ~4% — same shape as before, and it
too now IR-compiles (`ir-calls=27.3M`).

**Where the next wins are, in order:**

1. ~~Runtime: the feedback-entry tax (~30% of the offline kernel).~~
   **Landed in aura `e7b3526d5`** ("perf(compiler): multi-function TLS
   enter cache for type feedback"). The single-slot TLS enter cache is
   now a 16-function per-thread cache (pointer-compare scan, epoch
   invalidation on rebind/reset; `AURA_FEEDBACK_TLS_CACHE=0` restores
   the single slot). Measured on this physics kernel, same binary
   cache off/on:

   | measure | cache off | cache on |
   |---|---|---|
   | kernel 10x2 courses (ms) | 21418 / 20060 | 14312 / 14093 |
   | mine-tick `step` self (ms) | 2268 | 1568 |
   | mine-tick `collide` self (ms) | 1208 | 662 |
   | `enter_slow` inclusive CPU | 2.40% | 0.41% |
   | `run_function` self CPU | 51.8% | 35.6% |

   **1.46x on the whole kernel**, golden digests byte-identical
   (on/off and vs `golden.txt`), `test_type_feedback_4568` pass,
   `aura test` 35/35 + check-sim 42 lines on the new binary. The
   nightly release still carries the single slot until the next
   nightly roll; the numbers above are from a Release build of aura
   main with the fix.
   **Update 2026-11-28: the pinned nightly `8004cc70b` now carries the
   fix** — `ir_enter_feedback` is 0% of the kernel's samples (was 29.64%).
   This lever is done in the nightly; the remaining offline-kernel cost is
   the IR interpreter loop (36.69%) plus the EvalValue variant moves
   (~12%) — lever 2.
2. Runtime: ship the JIT in the nightly (this binary has no LLVM). The
   local `build-jit2` build ran the same probe at the same wall time
   (82.5 s vs 81.8 s) with `run_function` still 51% — the set-code
   mutation workspace does not reach the JIT tiers today; that path
   needs the runtime-side work, not a target edit.
   **Update 2026-11-28: this is now the FIRST offline-kernel lever.** The
   pinned nightly's kernel is 36.69% `run_function` + ~12% EvalValue
   moves, because the physics now runs on the IR interpreter
   (`ir-calls=1,491,707`). Both costs are the same execution layer, and
   both disappear when the IR reaches native code. See
   [aura#5491](https://github.com/cybrid-systems/aura/issues/5491).
3. ~~Runtime: the file-mode server path onto IR.~~ — **attempted,
   REVERTED (see below).** IR-izing the required modules is correctness-
   safe but SLOWER than the tree walker for this workload; the IR
   interpreter's per-call cost exceeds TW's optimized `eval_flat`.
4. Target: ~~re-trial `pset-share`~~ — **done, ROLLBACK (see below).** The
   per-write full-list rebuild is NOT a win on the IR nightly: the native
   `list->vector`/`vector->list` primitives beat a Scheme-level walk.
5. Runtime: the live server rebuilds the frame's env hash indexes per
   call — `rebuild_symid_index` 4.16% + `_Hash_bytes` 6.12% + the string
   map 3.73%, ~14% of the tick. The per-frame snapshot path already
   builds those indexes once per frame; the tree-walker legacy copy path
   does it per call. Filed as
   [aura#5654](https://github.com/cybrid-systems/aura/issues/5654).

**Filed as issues (2026-11-28):**

| repo | issue | what |
|---|---|---|
| aura | [#5488](https://github.com/cybrid-systems/aura/issues/5488) | cache_module IR 化三个前置缺陷（FnCheck named-let/值定义、disk-hit 安全门）|
| aura | [#5489](https://github.com/cybrid-systems/aura/issues/5489) | IR 解释器每调用税：宽调用图模块 IR 化慢 1.75x（lever 3 数据）|
| aura | [#5490](https://github.com/cybrid-systems/aura/issues/5490) | IR TopCellStore 不 bump cell-store generation（失效协议缺口）|
| aura | [#5491](https://github.com/cybrid-systems/aura/issues/5491) | nightly 未链接 LLVM，file-mode/workspace 到不了 JIT（lever 2）|
| aura | [#5654](https://github.com/cybrid-systems/aura/issues/5654) | tree-walker 每次 materialize_call_env 整份重建两个 env 哈希索引（在线服务器 ~14% 的 tick）|
| aura-perf | [#34](https://github.com/cybrid-systems/aura-perf/issues/34) | install 用 sh 调 bash 脚本，dash 系统必挂 |
| aura-perf | [#35](https://github.com/cybrid-systems/aura-perf/issues/35) | profile launch-mode 误判 workload 非零退出，丢已采数据 |
| aura-perf | [#36](https://github.com/cybrid-systems/aura-perf/issues/36) | workload 根 self 主导时 hot-node 误归因，negative memory 键失真 |
| aura-perf | [#59](https://github.com/cybrid-systems/aura-perf/issues/59) | profile 符号化丢 ~15% 样本权重、热点归错函数（perf 符号列给的是外层帧）|
| aura-runner | [#63](https://github.com/cybrid-systems/aura-runner/issues/63) | player 是 16 格向量；写入先复制，调用方的格子不变 |
| aura-runner | [#64](https://github.com/cybrid-systems/aura-runner/issues/64) | done: profile 段已按 `8004cc70b` 重写（feedback 税已消失），其上是 `a792cf81c` 的 8 小时长稳 |

### pset-share re-trial on `760246314`: behavior-preserving, but 3x slower

The standing memory negative-keys `pset-share` on `hot-node=collide` (the
old IR-cap-bound profile). A focused fresh-memory run
(`perf/spec-pset-share.aura`, pset-share-first, separate out-dir) measured
it on the current nightly against the null of `pset`:

```
candidate pset-share ROLLBACK reason=screen-pruned mismatches=0
site pset base-ms=85 cand-ms=254 floor-pct=20
candidate wrong-scale ROLLBACK reason=checksum mismatches=2   (negative control)
```

The checksum passes (`mismatches=0`) — the candidate returns the same
values. But the pset site is **3x slower** (85 -> 254 ms), so the screen
prunes it before the held-out. An equal-workload micro-benchmark confirms
it is real, not a screen artifact (1M writes, same call sequence):

| pset body | ms / 1M writes |
|---|---|
| current vector-rebuild (`list->vector` + `vector-set!` + `vector->list`) | 9592, 9699 |
| candidate prefix-share (Scheme walk + `equal?` + front-list + rebuild) | 28451, 27802 |

Why: on the IR nightly the vector rebuild is three native primitives over
the 16-field list; the candidate replaces them with an interpreted Scheme
loop that conses a `front` list, calls generic `equal?` per write, and
conses the tail again. The same-value noop saves one rebuild but the walk
to slot `i` plus `equal?` costs more than the native rebuild it skips.
This is the same lesson as `collide-slack`: a gate-era win does not
survive the runtime change. **Not landed.**

Behavior-preservation proven independently: a differential of the two
bodies over 19 live player states x 16 fields x 19 value kinds (5776
checks) gave **0 mismatches**; the gate's golden checksum also passed.
Player lists are functional by design (`lib/phys.aura` header: "every
step returns new lists"; no `set-car!`/`set-cdr!` on players), so the
prefix sharing would have been safe — it is simply slower.

The remaining target-side allocation lever in `step` was the player
representation itself. It has since landed: the player is a 16-slot
vector. `pset` returns that vector when the slot is already the new
value, and otherwise `vector-copy` plus `vector-set!` on the copy. The
caller's vector is not written, so a trial child does not leak the
slot into the parent. The web twin was already a mutable array; the
checksum compares motion, not the spine.

A 200000-write probe on pin `ff9f51b` (this machine, sandbox
restricted, not an aura-perf site gate): prefix-share list change
11112 ms then 10890 ms, vector-copy change 1144 ms then 1152 ms;
same-value writes 9565/7356 ms versus 921 ms; a read of every slot
626 ms versus 606 ms. The site gate above was not re-run.

### Lever 3 (file-mode modules onto IR): attempted, REVERTED — IR is slower here

The server's required modules (`lib/phys`, `lib/gen`, `lib/coins`, …) run on
the tree walker: the ctor passed `module_env=nullptr` to `cache_module`, so
the IR cache filled but no module env was ever bound to an IR closure
(the #5420 sibling-mis-binding hold). Three changes were tried together:

1. ctor: pass `module_env` so a required export binds its IR closure (the
   #5420 identity check — func name + param count — is exact now).
2. `cache_module`: two passes (forward refs resolve once the callee is
   cached) + a body-safety gate (`module_define_body_ir_unsafe_`: refuse
   #4618 non-local `set!` and #4372 lambda-`while`, on BOTH the lowering
   and the disk-cache-hit bind paths).
3. `cache_module` FnCheck: bind nested-lambda params (a named-let desugars
   to `(letrec ((loop (lambda (xs n) …))) …)`; the old walker treated
   `xs`/`n` as unresolved) and accept module-env-bound free names (value
   defines like `PHYS-DT`, `road-memo-on` lower to a late-bound `top-ref`).

Correctness held: `aura test` 35/35, check-sim 42 lines, recordq hold/queue
semantics intact (the disk-hit guard was essential — a stale `.abfc` bundle
written before the guard existed carried a dropped-store `record-hold!`).

But it is a **performance regression**, measured two ways:

| measure | tree walker | modules on IR |
|---|---|---|
| `step-live` 20k steps (ms) | 13564 / 13848 | 23697 / 23860 |
| `step-live` ir-calls / tw-calls | 0 / 2.6M | 3.38M / 0.12M |
| live server, 3000 ticks, median (ms) | 10 | 14 |
| live server p99 (ms) / >100ms per 3000 | 123 / ~24 | 165 / 62 |
| live server CPU (task-clock, 50s) | 0.776 | 0.934 |

The IR interpreter pays per-call EvalValue vector marshaling +
`ir_enter_feedback` + cross-binding dispatch on every call; the physics is
many small calls (`piece-x`, `pxs`, `road-query`, …), so that overhead
dominates and IR loses to TW's optimized `eval_flat` hot path. The offline
kernel win (lever 1, 1.46x) came from removing the feedback tax on a tight
self-recursive loop — not from IR-izing a wide call graph.

**Reverted** (no aura commit). The live-tick lever is therefore NOT
"move file-mode defines onto the IR interpreter" — it is either the JIT
(lever 2: native code, no per-call interpreter tax) or making the TW hot
path itself cheaper. The IR interpreter is a correctness/fallback face,
not a speed face, for call-graph-heavy module code on this nightly.

Artifacts: `perf/out/report.txt` + `evidence.json` (the gated round),
`perf/out/native-760246314/` (offline kernel perf.data),
`perf/out/native-server2-760246314/` (live server perf.data + counters).
Throwaway probes (`native-probe`, `digest-split`, `mine-autopilot-probe`)
ran under the ignored `perf/out/` and were deleted after the measurement.

| file | what it is |
|---|---|
| `workload.aura` | the seeded course, the kernel, the strategy and the worldline measurement; appended to the seed |
| `spec.aura` | the aura-perf spec: regions, inputs, oracle, catalog, intend, genes |
| `golden.txt` | the expected digest of a run; the oracle reads it |
| `make-golden.aura` | writes `golden.txt`; run it after `lib/phys.aura` changes |
| `candidates/` | the genomes the runtime trials |

The checksum is a digest of the run: the runner's state and the event of
every fifth frame. It comes from `golden.txt`, which the harness wrote
with the code under test, so the oracle does not follow a mutation. A
candidate that changes the physics by one float is rejected.

Three float literals of `lib/phys.aura` are written as their exact
quotients in the seed (`0.0001` -> `(/ 1.0 10000.0)` and two more).
The Aura runtime unparses a float whose shortest spelling is scientific
(`0.0001` -> `1e-04`) as `1e-04.0`, which is not a number, and the
mutation path re-parses that text. See
<https://github.com/cybrid-systems/aura/issues/5295>. Each replacement
is the same double, bit for bit.

## The profile

On aarch64 (no perf binary, so the region timer), one course of 60
pieces and 600 frames:

```
hotspot bench-kernel  self-ms=636 calls=1     share=47 stack=bench-kernel
hotspot collide       self-ms=373 calls=600   share=27 stack=bench-kernel>collide
hotspot step-poppers  self-ms=94  calls=600   share=6  stack=bench-kernel>step-poppers
hotspot nudge-flyers  self-ms=91  calls=600   share=6  stack=bench-kernel>nudge-flyers
hotspot over-gap?     self-ms=73  calls=600   share=5  stack=bench-kernel>over-gap?
hotspot pxs           self-ms=45  calls=18000 share=3  stack=bench-kernel>pxs
hotspot pset          self-ms=41  calls=7800  share=3  stack=bench-kernel>pset
```

`collide` is still the hot leaf. `step-poppers` and `nudge-flyers` are
next: both rebuild the whole piece list every frame, even when the
stretch has no popper and no flyer in it.

## The candidates

- `nudge-flyers-noop`: the piece list comes back unchanged when nothing
  moved, so a stretch without a flyer does not rebuild it. **Landed** in
  `lib/phys.aura` (gated round on nightly `e174386808`, intend-met=1,
  held-out 2036 ms against its own null's 3090 ms; see below).
- `step-poppers-noop`: the same for the poppers.
- `collide-slack`: the metre of slack around the body is more than the
  geometry needs. **Evaluated, NOT landed** — safe but no live gain (see
  below).
- `wrong-scale`: the score is doubled on the way in; the checksum has to
  reject it.

## The run on the float-pool-fixed nightly (`e174386808`)

The runtime leak that made a long run stutter is fixed upstream
(`f92517b79`, "reclaim: recycle the boxed-float pool"): the same 40M-op
general-TW float loop now holds RSS flat (was 144MB->461MB linear). What
remains is the steady tree-walker cost, so the gated round re-runs on the
fixed nightly with the bus on (`AURA_PERF_BUS_WORKSPACE`, aura-harness
attaches during the linger window):

```
verdict intend-met=1 KEEP=2 ROLLBACK=3 speedup-x=1.15 (2349ms->2036ms n=5)
mined class=flat-hot hot-node=collide site=bench-kernel
candidate collide-nocopy    PASS gate-pass heldout-ms=2236 ref-ms=3067 ref-target=collide
candidate nudge-flyers-noop PASS gate-pass heldout-ms=2036 ref-ms=3090 ref-target=nudge-flyers
kernel KEEP id=nudge-flyers-noop
```

Each candidate is judged against the null of the define it rebinds,
measured in the same child process (the rebind tax is on both sides).
`nudge-flyers-noop` is the winner and is now the library's body. The
checksum is byte-identical (it returns the SAME list when no flyer moved),
and check-sim, play-review (11/11), `aura test` (28/28) and check-play
(ten minutes, minAhead 1) are unchanged after landing.

`collide-nocopy` also passes the gate, but the library already carries the
nocopy structure (`4023894`) with per-coin worth (`62cc758`); the candidate
file is an older snapshot (`pickup-worth`), so there is nothing new to land.

### Why the physics is still on the tree-walker

`closure:stats` reads `ir-calls=0` for the whole physics graph. On this
nightly it is NOT `cond`/`and`/`or`/`let*`/`hash-ref`/`string=?` — isolated
probes show all of those IR-compile. The one hot-path form that forces the
walker is a **variadic (dotted-rest) define**, and it poisons its callers:
a clean fixed-arity define that calls a variadic define also falls back
(the variadic callee is not IR-cached, so the call-site resolves to
"unknown"). `lib/phys.aura`'s `piece` is variadic
(`(define (piece k x w h y . rest)`), and every hot define builds or reads
pieces, so `piece` drags the whole graph onto the walker. A fixed-arity
`piece` twin is the next lever; it is a cross-cutting change (27 call
sites) and must pass the same checksum gate, so it is recorded, not landed.

### The harness side of the cycle (bus)

`scripts/perf-harness-cycle.py` is the aura-harness coordinator: it waits
for the round's report, attaches the harness server as role 2
(read|publish) DURING the linger window, reads the committed image
(hypothesis metrics, trial worldlines, shared audit), cross-checks each
worldline's bus state against the gate's verdict, and publishes the
harness's release/reject + held-out evidence (910000/920000/930000 + wl).
It never opens trials and never KEEPs — KEEP stays with perf under the
coordinator's constraint gate.

The perf process must keep stdin OPEN for the window to stay up
(aura-perf#28: "EOF on stdin ends the window"). Run it with a held-open
stdin, e.g. a FIFO whose writer outlives the round:

```sh
mkfifo /tmp/perf-fifo
setsid bash -c 'sleep 900 > /tmp/perf-fifo' </dev/null >/dev/null 2>&1 &
AURA_PATH=~/aura/lib AURA_PERF_BUS_WORKSPACE=5391 AURA_PERF_BUS_LINGER_S=240 \
  aura-perf autotune perf/spec.aura < /tmp/perf-fifo
# then, while it lingers:
AURA_BIN=... AURA_LIB=~/aura/lib python3 scripts/perf-harness-cycle.py --ws 5391
```

Measured (ws=5391): harness attached, hypothesis keys match the report,
both worldline states agree with the gate, 2 release verdicts published,
20 shared audit events read, clean detach. `std/bus` lives in the source
tree's `lib` (`AURA_PATH=~/aura/lib`); the nightly's bundled lib does not
ship it, though the binary has the bus primitives.

### The continuous loop (multi-round)

`scripts/perf-continuous.py` is the outer scheduler: it drives N perf rounds
on a spec, runs the harness coordinator inside each round's linger window,
and runs the runner's own regression suite (`aura test` + `check-sim`) between
rounds as the independent gate. perf's `memory.json` carries the negative
examples across rounds, so each round's candidate set shrinks
(`negative-skip`); the loop stops on a regression failure or when a round
tries nothing new and keeps nothing (search exhausted).

```sh
AURA_BIN=... AURA_LIB=~/aura/lib python3 scripts/perf-continuous.py \
    --spec perf/spec.aura --rounds 3 --ws-base 5400 --linger-s 150
```

Per-round artifacts land in `perf/out/continuous/` (`roundN.perf.txt`,
`roundN.harness.json`, `roundN.auratest.txt`, `roundN.checksim.txt`,
`summary.json`). Roles are unchanged: perf proposes/trials/KEEPS under the
constraint gate, the harness only reads and publishes verdicts, the driver
schedules and gates — it is not a path around the gate. `--fresh-memory`
starts from an empty negative memory (the prior one is saved beside the
summary); `--no-regression` skips the between-round suite.

### collide-slack: safe, but the gate's win does not transfer to the road

After the #5388 IR-cap fix the gated round PASSed `collide-slack` on the
site floor (collide 472 -> 338 ms). Evaluated for landing on the fixed
runtime; **not landed** — it is behavior-preserving but buys nothing on
the live road.

Safety (proven, not just gate-checked): `collide-far?` is a pure skip; the
web twin `web/sim.mjs` has no skip and checks every piece, so it is the
parity ground truth. A collision span can poke past the authored box only
for a narrow gate: `gate-span` floors depth at 0.45 and thick at 0.22, so
the span extends at most 0.11 m past the box (w -> 0); production gates are
width-validated to [0.35, 2.0] (`lib/gen.aura`), where the span sits fully
inside the box. 0.25 m slack therefore clears the worst case with margin.
Differential test of collide output (player + event + pieces) for slack
1.0 vs 0.25 vs no-skip: 3805 checks over every kind incl. gates at w=0.2
and 0.05, plus 2093 adversarial body-edge sweeps across the 0.25 m
boundary at w=0..0.12 — **0 mismatches**.

Gain (where the gate's win comes from, and why it does not transfer):

| workload | slack 1.0 | slack 0.25 | delta |
|---|---|---|---|
| perf course, ground+coin 1 m spacing, fixed px | 46570 ms/30k | 41353 ms/30k | -11% |
| real road (mixed chunks), fixed px=80 | 21472 ms/30k | 21480 ms/30k | ~0 |
| real road, moving player, 3000 steps | 10360 ms | 10298 ms | ~0 (digest equal) |

The perf course is dense overlapping ground (6 m wide, 1 m apart), so the
0.25-1.0 m band around the body holds piece edges the tighter slack skips.
The live road spreads pieces across ~8-30 m chunks; that band is empty
almost everywhere, so the skip decision is the same. The gate measures the
perf course, not the road — a site-floor PASS there is not a live win.
Keeping the metre of slack costs nothing and leaves more geometry margin.

## The run remembers

Every run writes the ideas that failed on the hot leaf into
`perf/out/memory.json`, and the next run reads them back: a candidate
that already failed there is skipped (`negative-skip`) and the budget
goes to something else. Delete `perf/out/memory.json` to start over.

```
memory-loaded 4 path=perf/out/memory.json
negative-skip nudge-flyers-noop class=flat-hot hot-node=collide
negative-skip step-poppers-noop class=flat-hot hot-node=collide
budget-used 0
```

## The run on aura v0.2.5 with the LLVM JIT

The runtime under test is a **release build of the current `main`** with
the LLVM JIT (23.1.6, from the `aura-ci:latest` root) linked in:

```sh
cd ~/aura && git pull
export PATH=$HOME/.local/cmake/bin:$HOME/mamba/envs/aura/bin:$PATH
export CC=$HOME/mamba/envs/aura/bin/aarch64-conda-linux-gnu-gcc
export CXX=$HOME/mamba/envs/aura/bin/aarch64-conda-linux-gnu-c++
export CPLUS_INCLUDE_PATH=$HOME/mamba/envs/aura/include
export LIBRARY_PATH=$HOME/mamba/envs/aura/lib
cmake -S . -B build-jit -G Ninja -DCMAKE_BUILD_TYPE=Release \
      -DCMAKE_PREFIX_PATH="$HOME/mamba/envs/aura;$HOME/cache/aura-ci-root/usr;$HOME/cache/aura-ci-root/usr/lib/aarch64-linux-gnu" \
      -DLLVM_DIR=$HOME/cache/aura-ci-root/usr/local/lib/cmake/llvm
cmake --build build-jit --target aura -j 12
```

The JIT matters for the profile: the physics is compiled, so the
per-define times are the compiled ones.

The profile (600 frames of one course):

```
hotspot bench-kernel self-ms=1622 calls=1     share=56
hotspot collide       self-ms=584  calls=600   share=20
hotspot step-poppers  self-ms=177  calls=600   share=6
hotspot nudge-flyers  self-ms=172  calls=600   share=6
hotspot over-gap?     self-ms=130  calls=600   share=4
hotspot pset          self-ms=113  calls=7800  share=3
hotspot pxs           self-ms=48   calls=18000 share=1
```

`collide` is the hot leaf, and it copied the whole piece list every
frame: a cons, a reverse and an append per piece. The candidate
`perf/candidates/collide-nocopy.aura` keeps the list when no coin was
picked up — a bump, a spring and a death change the player and the event,
not the pieces — and rebuilds it once, when a coin was picked up:

```
candidate collide-nocopy PASS reason=gate-pass heldout-ms=1883 ref-ms=3118 ref-target=collide
site collide base-ms=779 cand-ms=397 floor-pct=20
verdict intend-met=1 KEEP=2 ROLLBACK=3 speedup-x=1.17 (2207ms->1883ms n=5)
```

The collide site halves and the whole path is 17% faster. The body was
checked against the old one over every frame of three courses (1800
frames): the same player, the same piece list and the same event every
time. It is now the library's body (`lib/phys.aura`).

## The run on aura v0.2.5

Both targets were re-run on **aura v0.2.5** (tag `v0.2.5`, `21ec25bd`, the release
tarball) with the runtime probe passing (the named-let reentrancy of
cybrid-systems/aura#5116 is fixed there).

| target | report | verdict |
|---|---|---|
| the physics (`perf/spec.aura`) | `perf/out/report-physics-v025.txt` | `intend-met=1 KEEP=2 ROLLBACK=3 speedup-x=1.40` |
| the autopilot (`perf/spec-autopilot.aura`) | `perf/out/report-autopilot-v025.txt` | `intend-met=0 KEEP=2 ROLLBACK=7` |

The numbers move with the machine's load: on a quiet run the same round
measured `speedup-x=1.38` (`nudge-flyers-noop` 1728 ms against its own
null's 2349 ms), on a busy one `1.04`. The verdict line in the saved
report is the one from the run that produced it.

The physics round judges every candidate against the null of the define
it rebinds, and the site floor reads the same define:

```
candidate nudge-flyers-noop PASS reason=gate-pass heldout-ms=1654 ref-ms=2244 ref-target=nudge-flyers site-floor=0
site nudge-flyers base-ms=162 cand-ms=169 floor-pct=20
candidate step-poppers-noop PASS reason=gate-pass heldout-ms=1701 ref-ms=2289 ref-target=step-poppers site-floor=0
site step-poppers base-ms=152 cand-ms=66 floor-pct=20
```

Both candidates are kept on the **program** floor (`site-floor=0`): they
are real wins on the whole path, 27% and 26%. `step-poppers-noop` (the
piece list comes back unchanged when the stretch has no popper in it)
also wins on its own site — `157 ms → 62 ms`.

The reference each candidate is judged against is the null of the define
it rebinds, measured in the same child process right before the
candidate is applied ([aura-perf#25](https://github.com/cybrid-systems/aura-perf/issues/25)):
the two numbers then differ by the candidate and by nothing else.

This target's defines live in the **seed**, so the interleaved
measurement (A B B A) is not available here: a target that measures its
own tree replaces the define with `set!` and puts it back, and
`mutate:rebind` changes the *body* — after three rebinds the program
quietly computes something else
([aura#5318](https://github.com/cybrid-systems/aura/issues/5318)).

The autopilot round keeps nothing: `hazard-window`, `lane-clear-once`
and `gap-window` are all `no-speedup`, and `wrong-scale` is
`no-speedup` too — the autopilot's digest is the runner's position and
lane, so it does **not** cover the score and the checksum cannot see
that candidate. The physics digest does cover it, and there the same
candidate is rejected by the checksum. A checksum only sees what the
target's own digest covers.

From aura-perf `25b6460` on, the reference of a candidate is the null
of the define **that candidate** rebinds, so the report names it:

```
null-candidate heldout-ms 1379 rebound=1 target=pset
null-candidate target=step-poppers heldout-ms=1367 rebound=1
candidate step-poppers-noop ROLLBACK reason=no-speedup heldout-ms=1466 ref-ms=1365 ref-target=step-poppers
```

## A candidate cannot be judged yet

A `mutate:rebind` inside an `evo:trial` loses the variadic parameter
list, so `lib/phys.aura`'s

```scheme
(define (piece k x w h y . rest) ...)
```

breaks the trial: the kernel raises `car: not a pair` and every
candidate fails its checksum. The same rebind outside a trial keeps the
digest equal to the golden, so the candidates themselves are sound. See
<https://github.com/cybrid-systems/aura/issues/5296>.

## The autopilot target

    aura-perf autotune perf/spec-autopilot.aura

The fairness gate's own path: `lib/gen.aura` (the seeded stretches, the
layout and the autopilot) on top of `lib/phys.aura` and `lib/sexp.aura`,
flattened into one module so a candidate can rebind `next-hazard`,
`dodge-flyer` or `over-gap?`.

The checksum is the autopilot's own trace: the runner's position and lane
every tenth frame of every seeded stretch, then the verdict. It is the
play-review output and more, so a candidate that plays a stretch
differently is rejected.

The profile (aarch64, region timer):

```
hotspot autopilot-kernel self-ms=6858 calls=1   share=77
hotspot step             self-ms=872  calls=900 share=9
hotspot autopilot-press  self-ms=336  calls=900 share=3
hotspot collide          self-ms=280  calls=900 share=3
hotspot next-hazard      self-ms=157  calls=900 share=1
hotspot dodge-flyer      self-ms=82   calls=900 share=0
hotspot dodge-block      self-ms=81   calls=900 share=0
hotspot flyer-blocking?  self-ms=72   calls=900 share=0
hotspot block-ahead?     self-ms=67   calls=900 share=0
```

Two things fall out of it. The autopilot's own scans are about 12% of its
time; the rest is the physics step, the same code the server tick runs.
And a single define can only win a few percent of the target, so a gate
with a program-wide floor can never pass it - see
<aura-perf/docs/roadmap.md>.

## The coin-course target (long-run growth)

    AURA_PATH=~/aura-perf:~/.aura/current/lib AURA_SANDBOX=off \
      aura --preset dev perf/spec-coins.aura

The physics and autopilot targets measure STEADY-STATE cost. The reported
symptom — frames stutter after the run has been up a while — is time-dependent,
so this target measures the part that grows: the coin course. The seed is
`lib/coins.aura` on `lib/phys.aura` + `lib/sexp.aura` + `lib/gen.aura`,
flattened (`seed-source-coins.aura`), so `coin-open-level!` lives in the
mutated module. The kernel lays coins across 120 levels; the checksum is the
digest of every coin's `(x, lane, worth)` (`golden-coins.txt`).

`coin-closed` was appended once per level and never trimmed, while
`coin-window-counts` reads only `(coin-last coin-closed 1)` / `(... 2)`. Every
older entry was walked by `coin-len` / `coin-drop-n` on every coin placed but
never summed: O(levels) per coin, unbounded over a long run. The candidate
`coin-window-trim` keeps just the two-level window. It is provably
behavior-preserving (the 180-level placement digest is byte-identical) and
wins its own site 4.3x:

```
null-site coin-window-counts ms=308 calls=1358
candidate coin-window-trim checksum ok=1 heldout-ms=3405
  site coin-window-counts ms=72 calls=1358
  site-floor base=308 cand=72 floor-pct=20 site-ok=1
  PASS reason=gate-pass
candidate coin-wrong-scale checksum ok=0 ROLLBACK reason=checksum
```

The whole 120-level kernel only drops 6.3% (3635->3405ms), below the 20%
program floor, so the candidate is kept on the SITE floor — the per-define
bar aura-perf added for exactly this shape. The fix is now the library's body
(`lib/coins.aura`).

Two seed-only transforms make the target rebindable on this nightly, both
behavior-preserving (the golden is unchanged):
- the three scientific-notation float literals of `lib/phys.aura` are written
  as exact quotients (`#5295`), as in `spec.aura`;
- `coin-open` is `#f` or a list; the post-mutate typechecker reads the `#f`
  init as `Bool` and rejects `car`/`cdr` on it (`expected (? -> ?), got Bool`),
  which blocks EVERY rebind in the seed. The guards are narrowed to
  `(pair? coin-open)` — a list is the only truthy value `coin-open` takes, so
  the running program's values do not change.

### The stutter, attributed

`perf/mine-tick.aura` drives the aura-perf mining core (`perf:collect` +
`perf:mine`) over the tick's own defines on this nightly. The full autotune
loop needs `std/bus` (the `bus-call` kernel primitive), which this nightly
(`9e2b4ecd`) does not ship; the mining core loads without it.

```
mine class=flat-hot hot-node=step site=bench-kernel prefix=(bench-kernel step)
hotspot step    self-ms=2898 share=35   stack=bench-kernel>step
hotspot collide self-ms=1047 share=12   stack=bench-kernel>step>collide
```

The physics runs entirely on the tree-walker (`closure:stats`: ~13M tw-calls,
0 ir-calls per kernel) — `main.aura`'s `set!`/`cond`/`while`/`json-encode`
force the fallback, and the physics defines are reached as TW closures.

The time-dependent part was a runtime leak, not a target define: every float
op on the general TW path boxes a double into the process-global
`g_float_pool` (`aura_alloc_float`), which was append-only and cleared only at
session reset. The TW/IR heap reclaim freed pairs/cells/vectors/strings but
never the float pool. A float loop that defeats the `#5302` raw-double fast
path (list accumulator + `or` test + helper call — the physics shape) leaked
~16MB RSS per 2M ops with the evaluator pair heap flat; over 40M ops RSS
climbed 144MB->461MB linearly. The `#5302` fast path keeps a bare-comparison
float accumulator unboxed and does NOT leak — the physics loops miss it
because of their list accumulators and `or`/`and` tests.

**Fixed in the Aura runtime** (commit `f92517b791`, "reclaim: recycle the
boxed-float pool"): the file-mode and tree-walker reclaims now mark the live
float boxes and release the dead ones onto a pool free list `aura_alloc_float`
reuses, the same shape as the string-heap and hash-table slot reclaim.
Ownership is stamped per slot at mint so a serve session only frees its own
boxes; a mint-serial handshake protects newborns; the float-literal intern is
rooted. After the fix the same 40M-op loop stays flat (RSS 100MB->106MB, was
144MB->461MB), and a 20k-box drop loop grows the pool by 0 slots. The physics
golden, play-review, coin digest, the `#4525` burst ACs, AC7 float-churn, the
TW park reclaim, and the JIT L1/L2 float-pool growth tests are all unchanged.
Rebuild the runtime with LLVM (`build-jit2`) to run the JIT-path checks.

The recurring 100-300ms spikes were the level gate and chunk spawn, every
~5s; the boot stall is the deferred module compile (`load-slow-one`, ~7.7s).

**The gate spike is now amortized** (`core/main.aura`). A sub-step probe
showed `finish-level!` cost ~120-276ms on the crossing tick, dominated by
three COSMETIC `evo:trial`s that do not touch physics / fairness / score:
the biome evolve (`consider-edsl!` ~85ms), the roster evolve
(`roster-evolve!`/`keep-pals!` ~60-130ms), and the tune (`tune-commit!`
~50ms, already deferred via `tune-due`). The gameplay-critical work
(`gate-cross`, `advance-pace!`, `begin-level!`, banner, coins, chase queue)
is only ~10-40ms.

The fix queues the biome and roster evolves as thunks on `gate-followups`
and drains ONE per tick in `maybe-gate-followup!` (after `maybe-tune!`),
the same slice convention the dream / card / chase already use. The gate
still rotates the biome inline (cheap, keeps the banner correct); the
evolve trial KEEPs/ROLLBACKs a tick or two later with the identical verdict.
The drainer waits while a chat POST or another trial holds the slot, so it
never wedges an in-flight call. `reset-run!` and `clear-slices!` empty the
queue. Measured on the instrumented probe (same seed): the crossing-tick
`finish-level!` drops 276ms -> 69ms, the worst per-tick spike 454ms -> 304ms,
and >150ms buckets 14 -> 10 over 150s. The deferred trials still cost their
own ~60-100ms when they run, but on later frames, spread one per tick
instead of stacked on the gate. check-sim golden, play-review (11/11),
check-run, check-edsl-e2e (offline + voice biome KEEP), check-setcode,
check-music, check-world, check-voice, check-contrast all unchanged.

**The chunk-spawn spike is now amortized too** (`core/main.aura`).
`ensure-ahead!` fills the road to `road-horizon` (six seconds of road,
72-160 m) in a loop of up to 12 spawns; a pace step that widens the horizon
used to lay several ~30-45ms chunks (`spawn-chunk!` -> `pattern-chunk` +
`string-pickups`/`coin-lay`) in one frame. `ensure-ahead!` now takes a
spawn budget: the live tick passes 1, so at most one chunk lands per frame
and the rest follow on later ticks. The setup callers (reset / resume /
rewind) pass no budget and fill the whole horizon synchronously, so hello
and resync still carry a complete road. The buffer is safe: six seconds of
road (72-160 m) far exceeds one chunk (~8-30 m) and the per-tick advance
(~1.4 m worst case at pace 14), so the picture never reaches the tail while
the fill catches up. `check-play` confirms it: ten simulated minutes,
`minAhead 1` (road always ahead), watchdog ok. On the instrumented probe
(same seed) the worst per-tick spike drops 304ms -> 268ms and >200ms buckets
6 -> 5 over 150s, on top of the gate fix. check-sim golden, play-review
(11/11), check-edsl-e2e, smoke all unchanged.

**The live prune compaction is now a head move** (`lib/phys.aura`).
The live road used to compact its static vector whenever the first piece
fell behind: one `vector-set!` per surviving piece. Inside the set-code
workspace every `vector-set!` takes a `MutationBoundaryGuard` whose exit
probes all loaded module arenas, so a ~35-slot compaction (once per second,
at the ground-segment cadence) cost 30-44ms. The `state` timers showed the
whole spike inside `live-prune`; the loop itself was ~36 iterations and a
standalone microbenchmark of the same loop took 0.16ms.

The vector now keeps dead pieces behind a `head` index. `maybe-prune`
advances the head by one slot per physics step, a state-list rebuild and no
vector write; the packed slab/gap tables stay valid because everything
before the head is behind the `x - 8` cut, and the next chunk install
replaces them anyway. `live-grow` compacts the live range only when the
vector fills; `lower-x`, `near-pieces`, `live-ahead`, `pack-slabs` and
`pack-gaps` start at the head.

Measured on the same 300-tick / 20Hz probe (seed 42, LLM off): p50
10.0ms, p95 **17.7ms**, avg 12.4ms, down from p50 10.1 / p95 49.9 /
avg 14.2 on the parent commit. The remaining >50ms ticks are chunk
installs (`live-absorb`, ~20ms, once per chunk) and the dream proving
slice (~40ms); the next step is to slice those. Verified: check-sim golden
42 lines, `aura test` 32/32, `check-play` ten minutes with minAhead 1 and
watchdog ok.

The boot compile (`load-slow-one`, ~7.7s) remains; that is a one-time
startup cost, not a per-frame spike.

**The per-tick `state-msg` scan is now window-first** (`core/main.aura`).
`obstacles-ahead` walks the whole world (pruned to ~8 m behind + the
72-160 m horizon) but only counts obstacles in `[x0, x0+40]`. Measured on
a 120-piece road it is ~92% of `state-msg` (1.10 ms/call; the
`json-encode` of the ~60-field hash is 0.007 ms — negligible). The old
walk tested `obstacle-kind?` (six `=` comparisons) before the x-range, so
every piece paid the kind test even far outside the window. The walk now
tests the cheap x-range first (two comparisons short-circuit the kind
test for the ~80% of pieces outside the window) and reads `piece-x` once
per piece: 35% faster (1.07 -> 0.70 ms/call), same count. Verified equal
over 19k seed/position/motion combinations. An early-exit past the window
was tried and rejected: flyers/rivals/poppers move backward, so no fixed
margin is provably safe over a long run. check-sim, play-review (11/11),
`aura test` (28/28), smoke and check-play unchanged.

**The physics tree-walker cost is a runtime cap, not a target form.**
`lib/phys.aura` (95 defines) runs wholly on the tree-walker because the
runtime IR-caches at most ~63 defines per module — a module with >=64
defines falls back wholesale (bisected: the flip is exactly at 64,
content-independent; `force-soa` does not override). A fixed-arity
`piece` rewrite is behavior-preserving but gives no gain (still
`ir-calls=0`). Filed upstream as aura#5388; the fix is runtime-side.

| file | what it is |
|---|---|
| `workload-coins.aura` | the coin-course kernel, digest, and worldline measurement |
| `seed-source-coins.aura` | flattens phys+sexp+gen+coins+workload; the two seed-only transforms |
| `spec-coins.aura` | the gated target: null vs candidate, checksum, program + site floor |
| `make-golden-coins.aura` | writes `golden-coins.txt`; run after `lib/coins.aura` changes |
| `golden-coins.txt` | the expected coin-placement digest |
| `mine-tick.aura` | drives `perf:collect` + `perf:mine` over the tick's defines |
| `candidates/coin-window-trim.aura` | the kept fix: trim `coin-closed` to the window |
| `candidates/coin-wrong-scale.aura` | negative control: shift coin x; checksum rejects |

## The live-tick target (continuous tracking)

    AURA_BIN=~/aura/build-jit2/aura AURA_PATH=~/aura-perf:~/aura/lib \
      AURA_SANDBOX=off aura --preset dev --grant network perf/mine-run.aura

`mine-run.aura` drives the real server (`core/main.aura` on a socket) for
thousands of ticks and samples the per-tick wall cost in windows, with the
runtime heap counters and the server RSS beside each window. Knobs:
`RUN_TICKS`, `RUN_WINDOW`, `RUN_TICK_MS` (the browser's 50 ms send cadence; the
loop sleeps to hold it), `RUN_SATURATE` (1 sends immediately — the old
overload mode), `RUN_PORT`, `RUN_SEED`, `RUN_SERVER_PID` (reads the server's
`/proc` RSS).
Start the server first, then run the probe against its port.

Measured before the pacing default (seed 42, 6000 ticks / 300 s simulated,
LLM off; reproduce with `RUN_SATURATE=1`): the tick median
is **flat** (13–21 ms across every window), p99 90–140 ms, >100 ms buckets
6–13 per 500 — no upward trend. The server RSS climbs ~3 MB/min, but the
live heap is flat (jemalloc `Allocated` ~1.8 MB): the climb is freed pages
the allocator retains (glibc brk free chunks / jemalloc retained), not a
live leak, and it does not move the tick median.

### The stutter, attributed (client side)

The time-dependent frame cost is in the **browser renderer**, not the
server tick. `web/render.mjs` keeps `roadKeys` — one entry per bend change
— and `integrateRoad` walks every key behind the runner on each of the
~230 `sample()` calls a frame makes. Only a gap-rescue rebase (>8 m jump)
ever dropped keys, so in normal play the list grows for the whole run:

| distance run | roadKeys | road cost / frame |
|---|---|---|
| 1000 m | 41 | 0.31 ms |
| 5000 m | 201 | 1.53 ms |
| 10000 m | 401 | 3.00 ms |

`trimRoadKeys` folds the keys behind the camera window (`shownS - 16`) into
the anchor each frame, keeping the world pose exact (`poseOnRoad` continues
the first key backward for `s < anchor.s`). The list stays at ≤2 keys and
the road cost stays ~0.015 ms/frame regardless of distance. Verified: pose
error < 1.5e-11 over 10000 m with bend changes and gap rescues;
`check-lanes` carries the parity + bounded-key regression.

The periodic server spike at each level gate was three cosmetic trials
stacking on the crossing frame: `finish-level!` armed the tune (`tune-due`),
queued the roster restyle (`gate-followups`), and ran `consider-coins!`
inline, while a chase/dream slice could seal on the same tick. Measured
crossing ticks: 307 / 265 / 255 ms (pump + chase-seal + tune + follow-up).

**Fixed** (`core/main.aura`): a tick-local `gate-tick` flag, set by
`finish-level!` inside `pump!` and cleared at the top of the next `on-tick`.
On that one tick the cosmetic trial drainers stand down — `maybe-tune!`,
`maybe-gate-followup!`, and every slice seal (`step-dream!` / `step-hold!` /
`step-cards!` / `step-primer!` / `step-chase!`). `consider-coins!` moved into
the `gate-followups` queue (with the gate-time pace captured so its verdict
is unchanged), so the drainer runs it a tick later, one per tick. Crossing
ticks drop to ~160 / 149 / 142 ms; the tune+follow-up stack goes 6 → 0; the
worst tick 307 → 204 ms. Differential check (seed 42, 1500 ticks): the state
trace is byte-identical and the decision verdict bag matches exactly
(60 = 60, 15 types, 0 diff) — only the timing shifts, no verdict changes.

The remaining spikes are the physics sub-step loop (`pump`, gameplay, not
deferrable) and the dream proving walk. The boot spikes (ticks 7–71) are the
deferred module compile (`load-slow-one`), one-time.

### The dream walk, attributed (budget 12 → 3, landed)

Instrumenting `step-dream!` separates the walk from the seal: the walk
(`autopilot-slice`, 12 physics steps) was p50 ~116 ms / max 157; the seal
(`seal-sliced!`) is ~58 ms, of which the sub-steps are cheap
(`layout-form` 3 ms, `remember-hint!` 4 ms, `phrase-search` 1 ms) — the rest
is the `evo:trial` workspace machinery and the rebind. The walk runs wholly
on the tree-walker (`closure:stats` ir-calls=0, ~7 ms/step), the same
runtime-bound physics cost as the live tick.

**Landed: the slice budget is 3, not 12.** The live tick later dropped this to 1 step, and the chase walk to 2, once the physics pump itself was most of the 50 ms budget. Controlled back-to-back (same
machine, seed 42, 2500 ticks, instrumented `pump` + walk):

| budget | walk p50 / max | pump p50 / p90 | >80 ms frames |
|---|---|---|---|
| 12 | 116 / 157 ms | 47 / 57 ms | 534 |
| 4 | 38 / 67 ms | 46 / 56 ms | 779 |
| **3** | **29 / 49 ms** | 46 / 57 ms | **500** |

Three, not four: the walk and the physics `pump` share the frame, so the
slice must keep walk + pump under the frame budget. Three's 29 + 46 = 75 ms
stays below 80; four's 38 + 46 = 84 crossed it on more ticks (779 > 534),
trading a smaller spike for more threshold crossings. Three cuts the walk
spike 75% and the >80 ms frame count 534 → 500, with pump unchanged. The
same total walk spreads over more ticks, so the dream finishes in ~6 s
instead of ~1.5 s — still well inside the 22 s `next-dream` gap, and the
dream/chase windows rarely overlap.

The trade (accepted): the dream seal installs `motif-now`, which shapes the
chunks spawned afterwards. The seal's `run-ms` is `start + (K/budget)*dt`,
so the smaller budget seals later in simulated time, the road ahead differs,
and the seeded run's bumps shift with it. Differential (seed 42, 1500 ticks,
LLM off): budget 4 vs 12 gave stateDiff 487 and a changed verdict bag
(BUMP/run/bump 15 → 18, ROLLBACK/motif/geometry 4 → 3). The road stays
autopilot-proven fair; the cosmetic phrase simply lands later, and the
seeded run is no longer bit-identical to the budget-12 run. This is a
gameplay-visible timing shift, not a verdict-preserving optimization like
the gate-tick fix above (which defers a seal by at most one tick and keeps
the tested run verdict-identical). It was landed with that trade explicit.

The deeper fix — the walk itself getting cheaper — still waits on the
physics autopilot running on IR/JIT (runtime-side, aura#5388 + the variadic
`piece` form).

| file | what it is |
|---|---|
| `mine-run.aura` | continuous live-tick tracking: per-window wall cost + heap counters + server RSS |
