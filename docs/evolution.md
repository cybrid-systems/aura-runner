# Evolution

How worlds, the runner, and phrases change while a run stays up. Player-facing voice examples are in the [guide](guide.md#voice).

## Evolution

A world, the runner, or a phrase is proposed while the run stays up. `evo:trial` returns KEEP or ROLLBACK; only KEEP rebinds, live. With no LLM key, local recipes and swarm steps take the same gate.

- **Levels and sky.** A clear steps the venue (garden, city, space, coast) and, for built-in venues, its sky, disc, pickup, and props. [`lib/sky.aura`](../lib/sky.aura) is a pure function of `(seed, level)`, so a resume lands on the same look.
- **Swarm steps.** Obstacles, friends, the runner, things, and the world each take a seeded PSO or ant step on their turn. With a key, several fibers propose in parallel and one ant step picks among them.
- **Divergent worlds (#183).** The world operators cover every biome field: sky, horizon, fog, road, curb, ground, sky body, mood, surface, particles, and props, with larger colour and light steps. `edsl-fit` rewards visual divergence. A child that fails the `edsl-check` contrast or budget gate is retried at 0.6 and 0.3 of the step (`edsl-backoff`) instead of being dropped.
- **Spoken places unlock (#184).** A place the player names is held for `BIOME-PIN-TTL` (2) level clears, then evolution resumes. A clear, or saying 换一个, can recombine two kept worlds; parents can come from already evolved worlds in the pool (`mix-step-pool`), and elite pairs rotate. Restarting resets the per-run offer count.
- **Saving worlds to source (#185).** [`lib/biomes-evolved.aura`](../lib/biomes-evolved.aura) stores evolved worlds as Aura source. They are saved when you say 记住这个世界 / save this world, send `save-biome`, or a run ends, and loaded at startup into the world pool. Only forms that pass `edsl-check` are kept (up to 32). The core sends the source to `bridge/server.mjs`, which writes it atomically, so the sandbox stays on. `LUMEN_BIOMES_FILE` changes the target file.
- **Self-discovered abstractions (#203–#207).** With `LUMEN_MOTIF_LEARN=1`, successful phrases feed `lib/pain.aura`, repeated windows are mined into parameterized motifs in [`lib/motifs-learned.aura`](../lib/motifs-learned.aura) (format in [docs/motifs-learned.md](motifs-learned.md)), kept/pruned by MDL gain and cross-scene reuse, and gated by `evo:trial` before `origin = learned` chunks appear. `motif-pin` / `motif-ban` / `motif-unban` are the human veto; the debug drawer lists the live ledger with source, gain, reuse and provenance.
- **Live rendering (#186).** [`web/render.mjs`](../web/render.mjs) compares all scenery fields, so any world change starts a 4.5 s linear-light transition and swaps props through the fog band, with no reload or shader recompile. Within a level, custom and evolved worlds drift in sky, fog, and light by mileage (`applyMileageDrift`), deterministically from seed and level.

The biome form in [`lib/edsl.aura`](../lib/edsl.aura):

```
(biome ID
  (label WORD)
  (sky ZR ZG ZB HR HG HB)
  (fog FR FG FB AMT)
  (body sun|moon|stars|aurora|none)
  (road R G B) (curb R G B) (ground R G B)
  (surface grass|stone|dust|sand|ice|cloud|lava|reef|plank)
  (light L) (mood M)
  (particles fireflies|stardust|snow|embers|rain|sparkles|none DENSITY)
  (props (KIND DENSITY SCALE) ...)
  (recipe garden|city|space|coast|mix))
```
