# Guide

How to start Lumen Run, configure the model, play, and change music and picture quality. The short path is on the [README](../README.md).

A kid-friendly 3D runner whose worlds, runner, and phrases are evolved live by [Aura](https://github.com/cybrid-systems/aura).

![Lumen Run demo poster: Garden, Beijing, Space, and Aurora Ice](media/lumen-run-demo.jpg)

The hero runs on autopilot. Voice switches worlds. Each new world is an Aura Biome EDSL form that passes `evo:trial` (KEEP/ROLLBACK) and is rebound live, with no restart.

## Quick start

### Docker (easiest, also on a Mac)

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/) or [OrbStack](https://orbstack.dev). No Node or compiler.

1. `git clone https://github.com/cybrid-systems/aura-runner.git && cd aura-runner`
2. Run `./play.sh`. Paste a DeepSeek API key, or press Enter to play with AI features off. The key is hidden and saved in `.env` (mode 0600, gitignored). The next prompt is an optional folder of your own songs. `./play.sh --setup` asks again.
3. The game opens in the browser. If port 8080 is taken, another port is picked.

The image is `ghcr.io/cybrid-systems/aura-runner`. If it cannot be pulled, `./play.sh` builds it from the pinned Aura nightly without compiling Aura.

### Linux

Linux x86_64 or arm64, Node.js 22, `bash`, `curl`, `python3`.

```bash
./run.sh            # offline generator
./run.sh deepseek   # with DeepSeek
```

`./run.sh` installs the verified nightly pinned in [`baseline/aura-baseline.json`](../baseline/aura-baseline.json), checks its sha256, and reuses `~/.cache/aura-pinned`. It prints the URL to open; Ctrl-C stops the core and the page. If 8080 or 8765 is taken, the next free port is used.

| Variable | Effect |
| --- | --- |
| `AURA_BIN=/path/to/aura` | Use an existing binary |
| `AURA_VERSION=nightly` / `AURA_VERSION=v0.2.7` | Follow the rolling [nightly](https://github.com/cybrid-systems/aura/releases/tag/nightly) / pin a release |
| `AURA_OFFLINE=1` | Use the cached pin, no network |
| `AURA_RUNNER_WEB`, `AURA_RUNNER_PORT` | Pin the web / core port |
| `AURA_VENDOR_DIR` | Replace `vendor/aura` |

On a Mac, `./run.sh` uses the prebuilt image `ghcr.io/cybrid-systems/aura:nightly` through Docker or OrbStack.

## LLM (DeepSeek)

DeepSeek V4.1 Flash (`deepseek-flash`, `https://api.deepseek.com/v1`) is the preset. Without a key the offline generator still builds the run.

- `./run.sh deepseek` selects the preset. With no `LLM_API_KEY`, it reads the key from `~/code/keys/deepseek` (override with `DEEPSEEK_KEY_FILE`).
- Or set `LLM_API_KEY` yourself, or paste the key in `./play.sh`.
- For another OpenAI-compatible service, set `base_url` and `model` in `lumen.toml`, or export `LLM_BASE_URL`, `LLM_MODEL`, and `LLM_API_KEY`. `LLM_TIMEOUT` sets the HTTP timeout in seconds (default 120).

Settings: copy [`lumen.toml.example`](../lumen.toml.example) to `lumen.toml` (gitignored). Precedence is terminal, then `lumen.toml`, then `.env`, then the default; for the key, `.env` wins over `lumen.toml`. `./play.sh --config` prints the effective settings with the key masked.

## Controls

| Key | Action |
| --- | --- |
| W / ↑, or a tap | Jump |
| A / ← | Lane toward screen-left |
| S / ↓ | Slide |
| D / → | Lane right |
| Hold Space, then release | Speak. A tap of Space does not jump. |
| R, or Restart | Start this run over |
| Space or Enter | Start over after the run settles (0 hearts), ignored for 400 ms |

A gamepad uses A to jump, B or down to slide, and the d-pad or stick for lanes. A left swipe matches A.

| Query | Effect |
| --- | --- |
| `?ready=1` | Wait on a "Ready?" card before the run (`?go=1` skips it) |
| `?lang=zh` / `?lang=en` | UI language (default: browser language) |
| `?kids=1` | Larger tap and swipe thresholds (not playtested) |
| `?assist=0` | Turn off the quiet assist |
| `?varjump=1` | Variable jump (not playtested) |
| `?evolver=0` | Turn the evolver off (`LUMEN_SKIP_EVOLVER=1` for a golden run) |
| `?daily=1` | Today's UTC-seed run |

See [`docs/laws.md`](laws.md) for the evolver observer.

## Voice

Hold Space, speak, and release. Free-form sentences go to the model intent router, which returns structured intents for the world, runner, laws, music, drawn objects, pace, venue, mood, companions, or removals; there are no built-in keyword controls. Direct EDSL forms still work offline, while free speech waits for a connected model. The lines below are examples, not a whitelist.

| Say | What changes |
| --- | --- |
| 花园 / garden, 城市 / city, 太空 / space, 海边 / coast | Venue |
| 夜晚 / night, 白天 / day, 日落 / sunset, 霓虹 / neon | Mood |
| 去北京 / paris, 下一个城市 / next city | World tour |
| 去火山 / volcano, 糖果 / candy, 珊瑚 / coral, 下雨的东京 | New world, place, weather |
| 记住这个世界 / save this world | Save evolved worlds to source |

## Music

Without `music_dir`, a default recording (or the playlist in its folder) plays; with it, files (mp3, ogg, wav, m4a, flac, mp4) in that folder play. One file loops; several form a playlist ordered by `music_order` (`shuffle` default, or `ordered`). Say 下一首 / next song to skip. `./play.sh` mounts the folder read-only at `/music`; nothing is uploaded. `LUMEN_MUSIC` plays a single file. The first key or click starts the sound.

The official soundtrack, aura-runner-symphony, is on [Baidu Netdisk](https://pan.baidu.com/s/1Q29ODh9y82TKNZaxG1RBww?pwd=hwwu) (提取码: hwwu).

The synthesized tune is a `(tune ...)` form in [`lib/music.aura`](../lib/music.aura), gated by `evo:trial` and swapped on the next bar. Tempo, layers, fills, ducks, and key lifts follow speed, combo, hits, shields, and level-ups. The console helpers `__musicState()`, `__musicEvent(kind)`, `__musicTrial(form)`, and `__musicRollback()` inspect or trigger it.

## Picture

WebGL2 quality starts on Auto/Low and moves to Medium or High when frames stay in budget ([`lib/quality.aura`](../lib/quality.aura)). Higher tiers add shadows, bloom, tonemapping, grade, reflections, and speed effects. Pick Auto, Low, Medium, or High in the corner; the browser remembers it. Medium and High use the display's native pixel ratio up to 3x, while Low stays at 2x; an explicit tier keeps that ratio. Without WebGL2 the page draws a flat garden.

## Layout

```
core/      Aura entry (core/main.aura): simulation, wishes, evo:trial
web/       WebGL2 view and transitions
lib/       Biome EDSL, evolved worlds, physics, voice, pals, hearts, race
scripts/   Checks, seeded play-review, LLM probe, lumen.toml loader
bridge/    Static page, music folder, WebSocket bridge, biome persistence
docker/    Container entrypoint used by ./play.sh
docs/      Docs and demo poster
```
