# Lumen Run

A kid-friendly 3D runner whose worlds, runner, and phrases are evolved live by [Aura](https://github.com/cybrid-systems/aura). The hero runs on autopilot. Voice switches worlds; each new world is an Aura Biome EDSL form that passes `evo:trial` (KEEP/ROLLBACK) and is rebound live, with no restart.

![Lumen Run demo poster: Garden, Beijing, Space, and Aurora Ice](docs/media/lumen-run-demo.jpg)

## Quick start

```bash
git clone https://github.com/cybrid-systems/aura-runner.git && cd aura-runner
./play.sh              # Docker or OrbStack, also on a Mac
./run.sh deepseek      # Linux, with DeepSeek
```

`./play.sh` asks for a DeepSeek key; press Enter to play with AI features off. The game opens in the browser. On Linux, `./run.sh` alone uses the offline generator. Details: [guide](docs/guide.md#quick-start).

## Live worlds

Hold Space, speak, and release. A tap of Space does not jump. Say 花园, 去火山, or 下雨的东京. A world is an Aura form, proposed while the run stays up:

```lisp
(biome garden (label Garden)
  (sky 0.55 0.72 0.95 0.86 0.91 0.98)
  (fog 0.78 0.86 0.94 0.22) (body sun)
  (road 0.93 0.78 0.52) (curb 0.45 0.32 0.22) (ground 0.42 0.68 0.38)
  (surface grass) (light 0.82) (mood 0.55)
  (particles fireflies 0.18)
  (props (tree 0.30 1.00) (bush 0.18 0.95) (fern 0.14 0.85) (mushroom 0.08 0.75))
  (recipe garden))
```

`evo:trial` returns KEEP or ROLLBACK; only KEEP rebinds, live. Say 记住这个世界 / save this world to keep an evolved world as Aura source. How it evolves: [evolution](docs/evolution.md).

W / ↑ jumps, A / ← and D / → change lane, S / ↓ slides. Full controls: [guide](docs/guide.md#controls).

Soundtrack: [aura-runner-symphony](https://pan.baidu.com/s/1Q29ODh9y82TKNZaxG1RBww?pwd=hwwu) (提取码: hwwu).

## Docs

- [Guide](docs/guide.md) — Docker and Linux start, DeepSeek and `lumen.toml`, controls, voice, music, picture, layout
- [Evolution](docs/evolution.md) — levels and sky, swarm steps, divergent worlds, saving worlds, learned motifs, live rendering
- [Checks](docs/checks.md) — tests, sandbox, nightly pin
- [World laws](docs/laws.md) — evolver observer
- [Learned motifs](docs/motifs-learned.md)
- [Performance](docs/perf-architecture.md) · [tick load](docs/perf-tick-load.md) · [baseline](docs/perf-baseline.md)
