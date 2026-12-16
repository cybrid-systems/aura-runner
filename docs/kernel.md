# Deterministic kernel

`kernel/lumen_kernel.c` is one C source. It builds into

- `out/kernel/liblumen_kernel.so` (server, `std/ffi`), and
- `out/kernel/lumen_kernel.wasm` (browser, fixed memory, no imports).

`web/lumen_kernel.wasm` is the checked-in fallback for a checkout without
a wasm compiler; the bridge serves the `out/` build when it exists, and
`scripts/build-kernel.sh` never writes a tracked file.

`scripts/build-kernel.sh` builds both with `-ffp-contract=off -fno-fast-math`
so a multiply-add is never fused on one target and not the other. It also
cross-builds the other Linux arch as a freestanding `.so` when clang and
lld are present. Without a compiler the script prints a note and exits 0;
the game then keeps `lib/phys.aura` and `web/sim.mjs`.

## What the kernel is allowed to know

The C file has no theme, level, NPC, coin, law, biome or wish name. It
implements road slabs, lanes, gravity/jump/slide, collision boxes, moving
flyers, poppers, rivals, pickups, trajectories, force fields, follow
springs, slots and a seeded PRNG. Every value arrives in a compact
parameter table compiled by Aura from an S-expr. `grep -nE
'(coin|pal|biome|law|dress|sky|city|garden|npc)' kernel/` finds only the
generic `LUMEN_EV_COIN` event name, which describes a pickup, not a theme.

## ABI 1

`kernel/lumen_kernel.h` is the contract. Important pieces:

- `lumen_abi_version() -> uint32` must equal `LUMEN_ABI_VERSION` (1).
- `lumen_table_check(table, words)` refuses a wrong magic, table
  version, length, or a non-zero reserved header word.
- `lumen_table_publish` writes the back buffer and flips the front
  sequence; a step reads one consistent front table.
- `lumen_step(player, pieces, n, lens, rules, n_rules, dt, held,
  max_x, road_scale)` runs one fixed step and returns `LUMEN_EV_*`.
- `lumen_pieces_changed` says whether any piece word changed;
  `lumen_changed_count` / `lumen_changed_row` list the slots the last
  step wrote (more than 64 writes reports overflow). These are row
  indices only; the kernel attaches no gameplay meaning to them.
- `lumen_state_hash[_lo|_hi]` is the bitwise replay digest.

Piece rows are 12 doubles: `k x w h y lane phase vx vy fuse look
bounce`. `lens[i]` is the authored field count, so a six-field ground
slab stays six fields after a step unless the kernel extends it.

Rules words are listed in `lumen_kernel.h` (`LUMEN_R_*`). Missing words
keep the documented fallback. Feel values (`grace`, `drag`,
`drag-scale`, `takeoff`, lane width/accel/speed, bump cost) are data in
the table, not constants in a gameplay module.

## Loading and fallback

`lib/kernel.aura` loads the `.so` through `std/ffi` only when
`LUMEN_KERNEL` is not `0` and the sandbox was granted `effect:ffi`.
`./run.sh` adds `ffi` to the grant only when `out/kernel/liblumen_kernel.so`
exists. A missing library, a wrong ABI, a denied grant, a piece list over
2048 rows, or a rule that still needs the Aura latch (`var-jump`, a
magnet) makes `kernel-step` return `#f`; `lib/phys.aura` then runs
`step-aura`. The browser path is the same idea (see `web/sim.mjs`).

The Aura wrapper copies the player and pieces into native buffers, calls
one step, and reads back only the rows the kernel reports. The input
vector and input lists are never written, so a trial child cannot leak
into its parent.

## Verification

`node scripts/check-kernel.mjs` builds both targets and checks:

1. one fixed 90-step scenario repeated 1000 times in wasm has one
   bitwise hash;
2. the same scenario through `.so`/Aura has the same hash (90 kernel
   steps, no fallback);
3. a `-DLUMEN_ABI_VERSION=2` library is refused as `abi-mismatch`;
4. the empty FFI call.

On 2026-12-13, Debian arm64, load1 7.05 (shared host):

| check | result |
| --- | --- |
| wasm determinism | 1000 × 90 steps, one hash, 33 ms |
| so/wasm parity | `7e488687819d6ebb` both |
| ABI 2 | refused, Aura path |
| empty FFI step (`lumen_integrate`) | **1920 ns/call** (192 ms / 100000) |
| `aura test --preset dev` | identical to the Aura-only run; the two known `trial_test` pin-contract failures are environmental and unchanged |

The empty-call number is the cost of crossing FFI, not a gameplay step;
a 60-piece step is measured in #117.

## Physics path (M2c)

The same `lumen_step` runs fixed-step body physics, collision, flyers,
poppers, rivals and pickups. `lib/phys.aura` keeps static pieces in an
immutable vector and movers in a short list; `kernel-step-live` packs the
static prefix only when the vector identity (plus its head and used
slots) changes, the mover tail only when its count changes, and reads
back only the rows in `lumen_changed_row`. The JavaScript twin calls the
wasm kernel when `web/kernel.mjs` finishes loading; `web/sim.mjs` keeps
`stepJS` as the fallback and default in Node checks.

That is the difference between the first live port and this one. The
first port rebuilt the all-pieces list and live vector every step, and
its pack cache compared list identity, which a freshly consed list never
matches: 240 pieces × 12 words every step, plus a full rebuild of the
pieces list. `perf/bench-live-step.aura` (240 pieces, 600 steps) measured
**69.7 ms/step** on `3e5e175` and **0.95 ms/step** after #142/#143, with
one static pack in 630 steps. The Aura path on the same bench was
1.5-1.6 ms/step.

Verification on 2026-12-13, arm64 shared host, load1 ~7:

| gate | result |
| --- | --- |
| `node scripts/check-kernel-sim.mjs` | 200 random scenes, 60000 steps, every player slot and piece field bitwise equal |
| `LUMEN_SIM_KERNEL=1 node scripts/check-sim.mjs` | `sim matches aura golden (69 lines)` |
| `node scripts/check-physics-kernel.mjs` | Aura 12647 ms -> kernel 2062 ms (**6.13x**), identical 19558-byte trace (4 courses, 2400 steps, 60 pieces) |
| `tests/phys_test.aura` kernel on/off | `tests/phys_test.golden` equal |
| `tests/varjump_test.aura`, `slice_test`, `road_fast_test` | equal with kernel on/off |
| `aura test --preset dev --grant ffi` (kernel on) | 46 passed / 2 failed; `advance_test` and `trial_test` also fail on the clean pin with this cached binary (environment/pin contract), unchanged by this work |

`perf/golden-coins.txt` was **not** regenerated: the cached binary here is
`nightly 18645dcd`, while `baseline/aura-baseline.json` pins `19adf7a5b`.
The committed coin golden came from the pin, so regenerating it here would
record a binary difference, not a kernel difference. Kernel on/off both
produce the same 18645dcd bytes; the diff against the file is the pin.

## Batch trials (M2d)

`lumen_batch` takes one road snapshot, N candidate rule tables and a
six-word generic policy (jump window, slide window, lane look, lead).
It runs the same `lumen_step_inner` without the per-step change hash and
returns `[pass, x, score, event, steps]` per candidate. `lib/kernel.aura`
exposes it as `kernel-batch`; `lib/gen.aura` has
`autopilot-clear-batch?`, and `core/work.aura` / `lib/thing.aura` use it
when `LUMEN_TRIAL_KERNEL=1`. Aura still builds candidates, lays the road
and makes KEEP/ROLLBACK; only the fairness walk moves.

`./run.sh` and the image set `LUMEN_TRIAL_KERNEL=1` when the kernel is
built. Tests and golden runs without the env keep the exact Aura walk.

Measured 2026-12-13, arm64 shared host (load1 11.75 at the batch gate):

| check | result |
| --- | --- |
| `node scripts/check-kernel-batch.mjs` | 1 candidate **1 ms**, 32 candidates **10 ms**, 600 steps, 32 rows |
| `tests/law_test.aura` kernel batch on/off | identical output |
| `tests/thing_test.aura` kernel batch on/off | identical output |
| `aura test` with `LUMEN_KERNEL=1 LUMEN_TRIAL_KERNEL=1` | 46 passed / 2 failed, same `advance_test`/`trial_test` pin failures |

The batch policy is a generic greedy window, not a copy of every
`autopilot-press` branch. The law and thing tests above are the
acceptance evidence for the shapes they cover; a future phrase that
needs a finer dodge still has the Aura walk and can be added as a
policy word without naming a theme in C.
