# Checks

Local checks, the sandbox, and the Aura nightly pin.

## Checks

Play leaves the sandbox on; `AURA_SANDBOX=off` is a debug escape, and `aura test` needs it. CI pins the Aura nightly in `baseline/aura-baseline.json`; [`.github/workflows/nightly.yml`](../.github/workflows/nightly.yml) moves the pin hourly only when `aura test` and the seeded play review pass. `python3 scripts/repin-nightly.py` moves it by hand.

| Command | Checks |
| --- | --- |
| `aura test` | Core tests |
| `aura --quiet --preset dev scripts/play-review.aura` | Seeded stretch notes |
| `node scripts/check-sim.mjs` | Physics golden |
| `node scripts/check-lanes.mjs` | Screen-left lanes |
| `node scripts/check-contrast.mjs` | Obstacle contrast |
| `node scripts/check-quality.mjs` | Quality tiers, fallbacks, sim step |
| `node scripts/check-decay.mjs` | Camera ease at 30/60/120/144 Hz |
| `node scripts/check-shake.mjs` | Trauma shake length and angle cap |
| `node scripts/check-juice.mjs` | Hit stop, velocity squash, low-tier flash |
| `node scripts/check-latency.mjs` | Input lag software segment, touch commit |
| `node scripts/check-interp.mjs` | Fixed-step picture at 75–165 Hz |
| `node scripts/check-edsl.mjs` | Biome EDSL view |
| `node scripts/check-biome-persist.mjs` | Evolved worlds saved to source and reloaded |
| `node scripts/check-render-evolve.mjs` | Full-field world transition and mileage drift |
| `node scripts/check-run.mjs` | Multiplier, venues, voice |
| `node scripts/check-fever.mjs` | Flow bar, eight-second fever, mercy |
| `node scripts/check-risk.mjs` | Side-line daring mark and flow feed |
| `node scripts/check-daily.mjs` | UTC daily seed, midnight, text share |
| `node scripts/check-missions.mjs` | Three daily jobs and the run counts |
| `node scripts/check-meta.mjs` | Stardust save and the solid low trail |
| `node scripts/check-probe.mjs` | Startup model probe |
| `node scripts/check-config.mjs` | Settings precedence, masked key, music mount |
| `node scripts/check-musicdir.mjs` | Music folder discovery and local files |
| `node scripts/check-music.mjs` | Tune bounds, KEEP/ROLLBACK, tempo, playlist, missing file |
| `node scripts/check-voice.mjs` | Soft voice stays on 196 Hz |
| `node scripts/check-sky.mjs` | Sky body, disc, and venue props step per level |
| `bash scripts/check-install.sh` | Install from an empty cache, offline reuse |
| `bash scripts/check-runsh.sh` | `./run.sh` downloads the pinned nightly and serves the page |
| `bash scripts/check-play.sh` | `./play.sh` questions, hidden key, gitignored env and config |
| `bash scripts/check-docker.sh` | Image serves the page and the core with no LLM |
| `bash scripts/check-sandbox.sh` | Play leaves the sandbox on; a denied write does not land |
| `bash scripts/evo-report.sh` | Local evolution report, with no key and no home path |
| `node scripts/smoke.mjs` | Seeded end-to-end run |
| `node scripts/mock-llm-e2e.mjs` | Mock LLM rebind |
| `node scripts/check-edsl-e2e.mjs` | EDSL gate and voice switch |
| `node scripts/check-setcode.mjs` | Rebind falls back to `set-code` |
| `node scripts/check-play.mjs` | Long run with a hung model call |

Performance: [docs/perf-architecture.md](perf-architecture.md), [docs/perf-tick-load.md](perf-tick-load.md) (`node scripts/tick-load.mjs`, gate `node scripts/check-tick-gate.mjs`).
