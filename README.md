# Lumen Run

A kid-friendly 3D runner whose worlds, runner, and phrases are evolved live by [Aura](https://github.com/cybrid-systems/aura).

![Lumen Run demo poster: Garden, Beijing, Space, and Aurora Ice](docs/media/lumen-run-demo.jpg)

Hero on autopilot, voice switches worlds, each new world is an Aura Biome EDSL form gated by `evo:trial` KEEP/ROLLBACK, rebound live with no restart.

## Quick start

Linux x86_64 or arm64, Node.js 22, `bash`, `curl`, and `python3`. No C compiler, CMake, or Docker.

```bash
./run.sh
```

Each run installs the verified nightly pinned in [`baseline/aura-baseline.json`](baseline/aura-baseline.json), the same build the hourly gate runs. It checks the pinned sha256 and reuses `~/.cache/aura-pinned` when that build is already stored. Those archives are not stored in git. `AURA_OFFLINE=1` uses the cached pin and does not ask the network. `AURA_VERSION=nightly` follows the rolling [Aura nightly](https://github.com/cybrid-systems/aura/releases/tag/nightly) alias instead; that alias can move to a build that has not passed the gate. It prints the version, where it came from (`download`, `cache`, `offline`, or `vendor`), and the URL. Open that URL. The page retries until the core is listening. Ctrl-C stops both. If 8080 or 8765 is taken, `./run.sh` prints the next free port. `AURA_RUNNER_WEB` and `AURA_RUNNER_PORT` pin one.

`AURA_BIN=/path/to/aura` uses a binary you already have. `AURA_VERSION=nightly` follows the rolling alias; `AURA_VERSION=v0.2.7` pins a release. `AURA_OFFLINE=1` does not touch the network. A file already in `vendor/aura` whose sha256 matches the CI pin in `baseline/aura-baseline.json` is unpacked only when the cache is empty and the network is off. `AURA_VENDOR_DIR` replaces `vendor/aura`. The nightly release publishes Linux x86_64 and arm64. On a Mac, install [OrbStack](https://orbstack.dev) or Docker Desktop and run `./run.sh` again: it uses the prebuilt image `ghcr.io/cybrid-systems/aura:nightly` and does not compile. To play without installing Node, use [Run it with Docker](#run-it-with-docker-easiest).

## Run it with Docker (easiest)

On a Mac this is the short path. Docker Desktop and OrbStack both run the linux/arm64 image on Apple Silicon. You do not need Node or a compiler.

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) or [OrbStack](https://orbstack.dev) and open it.
2. Get this folder: `git clone https://github.com/cybrid-systems/aura-runner.git` and `cd aura-runner`, or download the ZIP from GitHub and unzip it.
3. Run `./play.sh`. Paste a DeepSeek API key, or press Enter to play with AI features off. The key is not shown. It is saved in `.env` (mode 0600, and git ignores it). The next question is an optional folder of your own songs. `./play.sh --setup` asks both again.
4. When the game is ready, it opens in the browser. The script prints the URL and a `docker run` command. If port 8080 is taken, it picks another one.

The image is `ghcr.io/cybrid-systems/aura-runner`. If that download is not available yet, `./play.sh` builds it from the same Aura nightly `./run.sh` downloads, and does not compile Aura. The next start uses that copy and does not build again.

## Settings

`./play.sh --config` prints the settings that are in effect. The API key is shown only as a character count.

Copy [`lumen.toml.example`](lumen.toml.example) to `lumen.toml` in this directory, next to `./run.sh`. Git ignores that copy. Edit it by hand. A value already exported in the terminal wins, then `lumen.toml`, then `.env`, then the built-in default. The key is the exception: the terminal wins, then `.env`, then `lumen.toml`, so `./play.sh --setup` replaces a key left in the config. Keep the key in `.env`.

DeepSeek V4.1 Flash (`deepseek-flash`, `https://api.deepseek.com/v1`) is the preset. For another OpenAI-compatible service, set `base_url` and `model` in `lumen.toml`, or export `LLM_BASE_URL`, `LLM_MODEL`, and `LLM_API_KEY`.

An old `.env` that still names MiniMax prints one line and keeps going. A saved `LLM_API_KEY` still works. Otherwise the game stays offline.

## Controls

| Key | Action |
| --- | --- |
| W / ↑, or a tap | Jump |
| A / ← | Lane toward screen-left |
| S / ↓ | Slide |
| D / → | Lane right |
| Hold Space, then release | Speak. A tap of Space does not jump. |
| R, or Restart | Start this run over |
| Space or Enter | Start over after the run settles (0 hearts). This is not a jump. |

A page load starts the run at once. `?ready=1` waits on a "Ready?" card until the first jump, slide, lane, tap, or the Run! button, and that move does not also jump. A restart does not wait. `?go=1` skips the card even with `?ready=1`. `?lang=zh` or `?lang=en` picks the language of the card, the HUD, the toasts, and the end-of-run card; otherwise the browser language does.

Space stays the talk key during a run, and the settled restart on the over screen. A 250 ms tap-to-jump was not adopted. That cut has not been playtested, and Space is already the voice key. The over screen still ignores Space and Enter for 400 ms, then one Space starts the next run. That guard does not take Space away while the run is live.

A gamepad uses A to jump, B or down to slide, and the d-pad or stick for lanes. Two lane changes in one frame both apply, in order. A left swipe matches A.

`?kids=1` widens a tap from 24 CSS pixels to 32 and a sideways swipe from 36 to 28. Those cuts have not been playtested. The default stays 28 / 36 / 24. The same physical millimetres choose the same gesture when a panel's pixel size and diagonal are known. The page does not guess a diagonal, so a live touch still uses the CSS-pixel thresholds.

`?assist=0` turns the quiet assist off. While it is on, three hits or pit falls inside 60 seconds widen one of forgive, coyote, or a buffer by 0.02, up to 0.20. Eight obstacle passes step that number back by 0.01, and never under the value the run started with. Those counts and steps have not been playtested. The run does not show a new line for it. The garden notes panel lists the old value, the new value, and the reason. Speed and the course stay put.

`?varjump=1` asks the server for a variable jump. Releasing the key raises gravity after 0.06 s, a held key keeps half gravity near the top, and the fall is a little faster. The defaults are a cut of 3 and a fall of 1.45. Those multipliers have not been playtested. The switch stays off unless the page asks, so a normal hop does not move.

`?evolver=0` turns the evolver off; it is on by default. `LUMEN_SKIP_EVOLVER=1` forces it off for a golden run. The read-only observer seals six axes (hop, slide, weave, dare, gather, steady) from each level and keeps the last two at 1 and 0.5 weight. `?daily=1` keeps the observer on but seals the neutral bucket. With no `?seed=`, that same flag also starts today's UTC-seed run. The bucket is only exposed under `?bench=1`. Details are in [`docs/laws.md`](docs/laws.md).

## Voice

Hold Space, speak, and release. Built-in lines apply at once and the combo stays. A custom world uses its themed recipe immediately when no LLM key is set. The lines in this table are examples, not a whitelist. A sentence that names a place can become that place.

| Say | What changes |
| --- | --- |
| 花园 / garden, 城市 / city, 太空 / space, 海边 / coast | Venue |
| 夜晚 / night, 白天 / day, 日落 / sunset, 霓虹 / neon | Mood |
| 去北京 / paris, 下一个城市 / 换城市 / next city | World tour |
| 去火山 / volcano, 糖果 / candy, 珊瑚 / coral | New world |
| 去沙漠 / 海底城市 / 下雨的东京 | A place, and its weather |

## Evolution

A world, the runner, or a phrase is proposed while the run stays up. `evo:trial` returns KEEP or ROLLBACK. Only KEEP rebinds, live, with no restart. With no LLM key, a themed recipe takes that same gate. A clear steps the venue with the level (garden, city, space, coast) and the garden scene follows how that level went. A clear that keeps a built-in venue also steps its sky: sun, moon, stars and aurora take turns with the mood, the disc crosses the sky, the pickup becomes a star, gem, blossom or apple, and the venue's props rotate. A spoken or painted world keeps the sky it was given. A city the child names stays until they ask again. A clear, or saying 换一个, can recombine two kept worlds into one new place. That child still has to pass the same gate, and a world is not dreamed on a clock.

The sky step is `lib/sky.aura`: a pure function of `(seed, level)`, so the same run repeats and a resume or a rewind lands on the level's own look without saving it.

Obstacles, friends, the runner, things, and the world each take one seeded swarm step on their own turn. PSO nudges a phrase's hurdle height and gap width. An ant retunes a friend's motion or picks the runner's look. An ant picks a bright thing. A world still moves light, fog, and density by PSO, and particle kind, surface, and props stay ant credits. With a key, that turn also asks several fibers. Each fiber sees the local child and answers on its own. One ant step then picks among those replies and the local child. The search reads the local check only, one generation at a time, and leaves the physics step alone. One `evo:trial` still decides what is installed. A city the child named is left alone. The garden scene is still not asked on a clock. Without a key, the obstacle step stays on the offline dream, and the other four still take their local step.

The form in [`lib/edsl.aura`](lib/edsl.aura):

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

KIND is tree, tower, arch, crystal, rock, coral, ring, pagoda, palace-gate, pearl-tower, spire, bridge-tower, eiffel-tower, clock-tower, colonnade, bamboo, palm, stone-bridge, battlement, willow, cypress, sakura, pine, bush, fern, mushroom, cactus, or reed.
A proposal is kept only after evo:trial (edsl-gate).

## Music

With no `music_dir`, a single recording plays on a loop, and several recordings in that same folder (mp3, ogg, wav, m4a, flac, or mp4) become the playlist. Set `music_dir` in `lumen.toml` (the file next to `./run.sh`, or paste the folder when `./play.sh` asks) to play a different folder. One file loops. Several files use `music_order`: `shuffle` (the default) opens on any of the tracks, and when a track ends it starts a different one; `ordered` keeps the file-name order from the first file. Hold Space and say 下一首, 下一首歌, 换一首, 切歌, or next song to start another track under those same rules. `./play.sh` mounts that folder read-only at `/music` in the container. `./run.sh` reads the same path on this computer. The files stay on your machine: the bridge serves them, and nothing is uploaded or added to git. An empty folder, or one with no supported files, keeps the synthesized tune and prints a short message.

The official soundtrack, aura-runner-symphony, is on [Baidu Netdisk](https://pan.baidu.com/s/1Q29ODh9y82TKNZaxG1RBww?pwd=hwwu) (提取码: hwwu). Download the folder and set `music_dir` to it, or paste that path when `./play.sh` asks.

A single file in `LUMEN_MUSIC` still plays when no folder is set. A missing file is HTTP 204, and a play error does the same. The first key, tap, or click starts the sound. Mute and the volume slider sit in the corner.

The tune is a `(tune ...)` form in [`lib/music.aura`](lib/music.aura). `evo:trial` keeps a fair phrase and rolls a harsh one back. A kept phrase starts on the next bar. A rollback before that bar stays on the current phrase; after the bar, the previous phrase returns on the next one. Speed and level raise the tempo and add a layer. A combo or a near miss plays a fill. A hit ducks the filter, a shield plays a short brighter note, and a level-up lifts the key. Everything lands on the beat.

After a click or a key, the console can fire each of those:

| Call | What you hear |
| --- | --- |
| `__musicState()` | Phrase, tempo, bed (`synth` or `file`), and whether a swap is waiting |
| `__musicEvent("combo")` or `"near"` | A drum fill on the next eighth |
| `__musicEvent("hit")` | Filter duck and a short pitch dip, then the phrase returns |
| `__musicEvent("shield")` | A brighter stinger, then the phrase returns |
| `__musicEvent("level")` | A stinger now, and a key lift on the next bar |
| `__musicTrial(form)` | The same bounds as the gate. A fair form waits for the next bar |
| `__musicRollback()` | Drops a phrase that has not started, or queues the previous one |

`document.documentElement.dataset` mirrors the bed, phrase, key, bpm, layers, and pending swap.

## LLM

With no key, the offline generator still builds the run. These are the `LLM_*` variables the repo reads.

| Variable | Role |
| --- | --- |
| `LLM_API_KEY` | API key. When it is already set, `./run.sh` leaves it in place |
| `LLM_BASE_URL` | OpenAI-compatible base URL |
| `LLM_MODEL` | Model id |
| `LLM_TIMEOUT` | HTTP timeout in seconds (default 120). When unset, the core reads `AURA_HTTP_TIMEOUT` |

Wished-object calls with no provider selected fill an empty `LLM_BASE_URL` with `https://api.deepseek.com/v1` and an empty `LLM_MODEL` with `deepseek-flash`.

With no `LLM_API_KEY`, `./run.sh` fills those three from `~/code/keys/deepseek` (`DEEPSEEK_KEY_FILE`). The key-file model is `deepseek-flash`. `./run.sh deepseek` selects that preset. `./run.sh minimax` prints one line and then uses DeepSeek or stays offline.

## Picture

Auto starts on Low and moves to Medium or High only after frames stay under budget, then steps back if they miss. Low is the original single pass, with the round contact shadows. Medium and High add a sun shadow, bloom, ACES tonemapping, a scene colour grade, and a light edge pass. The finish puts a little contrast back on quiet frames and dithers by less than one colour step, so sky and fog do not band. The scene buffer is filtered linearly, so bloom does not show the pixel grid. High also keeps that edge pass off the runner, and adds a speed blur that leaves the runner sharp, light shafts, a small ambient occlusion pass, a softer shadow edge, haze toward the horizon, and a brighter trail that grows with speed and combo. A wet city road and an ice road pick up a short reflection. On High the path picks up flagstones, asphalt, ice, sand, planks, lava crust, or cloud, and the lawn and tree tops pick up the same kind of shift. Up close that is a fine continuous grain and a small glint. On the road they hold to about 14 m, and they drop sooner once a mark shrinks to a pixel. Round lawn still fades by about 7 m. The chase camera sits about two metres up and looks a few degrees down the road, so the horizon stays in the upper third and the runner's feet stay in frame. A broader tint remains and fades by 20 m. Road slabs share one lighting direction, so a new slab does not start its own highlight, and neighbouring slabs stay within a few percent of each other. Garden petals, city dust, snow, and space dust drift on High only. A near miss nudges the camera and flashes the obstacle that was passed. A world change on High opens as a coloured ring instead of a white wash. On those tiers the camera eases a lane change and kicks the field of view with speed. A kept scene or hero pulses the bloom. A rollback cools the frame. The score stays in the page, so it stays sharp. A browser without WebGL2 draws a flat garden and says so.

The budgets live in [`lib/quality.aura`](lib/quality.aura). The page carries the same numbers, because it does not ask Aura to run them. Quality is not an `evo:trial`. A world, the runner, and a phrase still are. Pick Auto, Low, Medium, or High from the corner control. The browser remembers the choice.

## Layout

```
core/      Aura entry (core/main.aura): simulation, wishes, evo:trial
web/       WebGL2 view. Low is one pass; Medium and High add shadow, bloom, grade, and FXAA
lib/       Biome EDSL, physics, voice, pals, hearts, race
scripts/   Checks, seeded play-review, LLM probe, lumen.toml loader
bridge/    Static page, music folder, and the WebSocket bridge. ./run.sh starts it
docker/    Container entrypoint. ./play.sh starts the image and mounts a music folder
docs/      Demo poster
lumen.toml.example   Commented settings. Copy to lumen.toml.
```

## Checks

`./run.sh` uses the verified Aura nightly pin and does not compile. `AURA_VERSION=nightly` follows the rolling alias. Play leaves the sandbox on. `./run.sh` and the container pass `AURA_SANDBOX` through only when it is already set. Setting it to `off` is a debug escape, not normal play. Preset `dev` grants mutate, read, and write. This nightly does not path-scope `write:out/`, so the game itself only writes under `out/`. `aura test` needs `AURA_SANDBOX=off` and a nightly binary on `PATH`; that CI job pins the nightly in `baseline/aura-baseline.json` and installs it over `ghcr.io/cybrid-systems/aura-ci` ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)). The smoke job installs the same release on a runner without build tools and plays with the sandbox left on.

CI pins an immutable nightly in `baseline/aura-baseline.json`. [`.github/workflows/nightly.yml`](.github/workflows/nightly.yml) runs hourly, gates a moved nightly with `aura test` and the seeded play review, and commits the new pin only when both pass. `./run.sh` starts that pin; `AURA_VERSION=nightly` follows the rolling alias. `python3 scripts/repin-nightly.py` moves the pin by hand the same way.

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

Performance and architecture: [docs/perf-architecture.md](docs/perf-architecture.md).
Server tick cost without a browser: [docs/perf-tick-load.md](docs/perf-tick-load.md) (`node scripts/tick-load.mjs`, gate `node scripts/check-tick-gate.mjs`).
