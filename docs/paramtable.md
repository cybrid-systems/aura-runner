# S-expr recipe to compact parameter table

`lib/paramtable.aura` is the only compiler. Aura still decides what a
coin, a friend, a law, a physics rule or a world is; the compiler
serialises the already-parsed values. It has no theme switch.

## Layout

All words are doubles. Little endian, same as the kernel ABI.

| word | meaning |
| --- | --- |
| 0 | magic `0x4c554d45` |
| 1 | table version (`1`) |
| 2 | word count |
| 3 | sequence |
| 4 | effective frame |
| 5 | flags |
| 6 | reserved (`0`) |
| 7 | checksum (`sum((i+1)*round(v*1e6)) mod 1e9+7`) |
| 8 | physics count (`30`) |
| 9..38 | physics words, kernel `LUMEN_R_*` order |
| 39 | row count |
| 40.. | rows, `PARAM-STRIDE` = 16 words |

A row is `[kind id-lo id-hi p0 .. p12]`. Kinds 0..99 are physical pieces
(kind = the existing piece kind); 100 pals, 101 laws, 102 coin spread,
103 popper spread. Odd numbers use the generic p slots. The compiler
sorts rows by `(kind, id-lo)`, so hash-order cannot change the bytes.

## Determinism and bounds

`node scripts/check-paramtable.mjs` compiles one recipe 2000 times and
requires one byte identity and one hash. It also refuses `g = 99`
(the world bound is 18..40) instead of clamping, and proves a different
`g` changes the hash.

The swap budget is 4 ms avg, not 1 ms. Profile of the 129-word table on
2026-12-14 (arm64 shared host, load1 ~16, `out/kernel/param-profile.aura`):
stamping words 3/4 is now 0 ms (the old walk rebuilt all 129 conses, ~1 ms),
the publish loop is ~3 ms. Most of that is one `c-view-set!` per word
(8-25 us) plus a list walk; `lumen_table_check` and the double-buffer copy
are native and sub-0.1 ms. The 0.63 ms figure recorded when d37c1ca landed
was a quieter host, and that commit's own gate already missed the 1 ms
line. The publish runs on a fiber and a step reads the old front until the
flip, so this cost never delays a tick; the 4 ms bound still catches an
O(n^2) or a per-frame publish.

The compile runs on a `fiber:spawn`; the tick drains the result in
`param-drain!` and publishes it. The table is stamped with the revision
and sent to the page in `rules`/`welcome` as `pt`, `pt-rev`, `pt-seq`.
`web/paramtable.mjs` validates the header before keeping it.

## Double buffering

The kernel keeps two table buffers. `lumen_table_publish` copies into
the back buffer and flips the front sequence with release ordering; a
step reads the current front. The same table is written into the
worldline snapshot as `pt` and restored before the next step.

A rejected recipe is not installed: the last good table and the kernel
front stay as they were, and the caller does not mark the rules dirty.

## Why the FFI publish runs on a fiber

`core/main.aura` installs hot readers with `set-code`. On this Aura
nightly a foreign call made from a flat main closure fails with
`eval_flat: foreign call failed`. The compile and the publish therefore
run in the normal fiber environment; the main thread only receives the
result over a channel. This is also where the "background, next frame"
promise lives.
