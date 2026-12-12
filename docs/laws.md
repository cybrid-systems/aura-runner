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

## Law EDSL (S2)

`lib/law.aura` is the only source of law values. A card is data:

```
(law feather
  (tier 2)
  (rule gravity -4.0)
  (rule jump 1.2)
  (icon feather)
  (tags air soft))
```

- The whitelist reader never eval's. Quotes, backslashes, newlines, and
  `(define`, `(collide`, `(finish-step`, `(road-`, `(launch-jump` refuse
  the whole form. The rules must match the archetype/tier table; an
  unknown icon or tag, a bad tier, or a forged value refuses it.
- Canonical id is `ARCHETYPE.TIER.1`. `light.1`, `double.1`, and
  `magnet.1` are aliases for the ancestor cards and keep `cards-spec`
  values (g 22, air 1, magnet 2.4) on any baseline.
- The table has 10 archetypes, each three tiers: feather, boot, spring,
  magnet, slide, cushion, pocket, bounce, plus the ancestors light and
  double. Values live in one table; the ten faces are zh/en.
- `law-compose` adds the deltas, applies the legacy absolute overrides,
  then clamps: g 18–40, jump 9–16, slide 0.2–1.0, magnet 0–3, air 0–1,
  pad 0–0.5, coyote/jump-buffer/slide-buffer 0.10–0.20. One slot per
  archetype, highest tier wins, at most three slots in table order, so
  the result is independent of input order.
- `law-offer seed level bucket active band` uses `evolve-ant` over the
  six style axes, then a seeded ordering for the other two archetypes.
  `evolve-pso` sets the tier. Same inputs return the same three ids;
  the first fits the bucket's strongest axis, the second prefers an
  archetype not in `active`, and the third prefers different tags. A
  deterministic fallback triple always exists.
- `web/law.mjs` is the JS twin for parse/compose/face; `scripts/check-law.mjs`
  compares 14 sets and all 30 ids against the Aura output.

## Gate, transaction, and protocol (S3)

- `?evolver=1` starts a proposal every `LUMEN_LAW_EVERY` levels (default 2).
- The last 28 m of a proposal level is a ground-only plaza. The offer's
  `at` is `level-x1`; the lane the runner crosses is the pick.
- Preverify runs in the idle tail from 8 m into the level: one
  `layout-form` + a bounded autopilot slice per candidate, with a
  fallback triple when a candidate is not fair.
- `offer` = `{op:"offer", level, at, cards:[{id,lane,label,icon,say,tier}]}`;
  `laws` = `{op:"laws", active:[{id,ttl}], choice}`. The page sends
  `{op:"laws", action:"pick", idx|id}` or `{op:"laws", action:"export"}`.
- The selected law runs `evo:trial`; KEEP writes the cell readers and
  sends rules on the same tick. The active list is capped at 3, upgrades
  one archetype slot, and a law lives two proposals (`ttl` 2).
- World snapshots carry `laws`; the JS `snapOk`/`lawsOf` twin validates
  it. A rewind restores the active list with the saved cells.
- `?evolver=0` sends no offer and changes no cell; all existing goldens
  stay byte-identical.

## Portal HUD (S4)

- `#laws` is a pure HUD overlay; no draw pass or texture. Three cards
  align with lanes 0/1/2; clicking a card or pressing 1/2/3 sends
  `{op:"laws",action:"pick",idx}` without pausing. Running into a lane
  still lets the core pick by the crossed lane.
- Active laws are small chips above the cards. `?evolver=0` leaves the
  node hidden; `?kids=1` raises a card to 88 px; reduce-motion uses
  colour only. Low quality adds no effect.
- Labels/say come from the server's `law-face` in the child's language;
  the page does not invent item text.

## Resonance, trail, and share (S5)

- `lib/resonance.aura` maps active-law tags to titles (zh/en): pairs,
  triples, and a tier-3 "××大师"; three distinct archetypes add
  "彩虹跑者". Titles give a banner/world mark only, never numbers.
- `laws` messages carry `titles`; the page keeps a local
  `lumen-laws-found` set (law ids + titles) and shows
  "已发现 N/总数" on the end card. No streak, timer, or rarity.
- The end card reads world-line KEEP nodes with arm `laws` and draws a
  pure DOM icon/label/cue trail; no image, no render pass.
- `?laws=id,id` installs the same active laws at hello (max 3, validated);
  `shareText` adds `&laws=` to the seed link. Old `?cards=` is unchanged.
- `scripts/check-law-replay.mjs` runs the same seed + laws trace twice
  and compares rules/state.
