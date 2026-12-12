# World laws (evolver)

The evolver is introduced behind `?evolver=1`. The page sends `evolver`,
`daily`, and `bench` with `hello` and `restart`; the core keeps the
observer off unless the query asks and `LUMEN_SKIP_EVOLVER` is unset.

## Style bucket (S1)

`lib/style.aura` is a read-only observer. It never changes the player,
the rules, or the road.

- Six axes: `hop`, `slide`, `weave`, `dare`, `gather`, `steady`.
- Each raw count is a rate per 100 m. The seal window is the current
  level at weight 1 and the previous level at weight 0.5.
- Each axis is 0/1/2. A 0.5 rate band above each line keeps the
  previous bucket, so a level that sits on a line does not flap.
- `steady` is inverted: no bumps is 2, one bump per 100 m is 1.
- `primary` is the first axis with the highest bucket in the fixed
  order above.
- The serial form is `h<hop>s<slide>w<weave>d<dare>g<gather>t<steady>`.
  It is the key S2's generator consumes.
- `?daily=1` overwrites the seal with `h1s1w1d1g1t1`.
- `?bench=1` makes the core send `{op:"style",bucket,primary}` when
  the bucket changes. It never rides the state hash.

The tick path adds O(1) counters with `set!` on a flat list. It does not
`hash-set!` a shared table. `reset-run!`, a restart, and a rewind all
return the blank state.
