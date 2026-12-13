# 连续语音 + 自进化热切 soak（M4b）

`scripts/check-hotswap-soak.mjs` 用本地 OpenAI 兼容 mock LLM（无真实 key）
跑核心，`evolver:1`，每 50 ms 一个 tick，每 60 s 一条语音（城市/夜晚/
火山/太空/雨夜轮换）。每 10 s 采样 core 与 bridge 的 `VmRSS`；记录每次
`rules.rev` 变化前后 ±1 s 的 state 间隔，以及整段 state gap 分布。
浏览器不在这条链路里：帧工作与 shader 次数由 M4a 的
`perf-baseline`/`check-frame-gate` 负责。

```sh
AURA_BIN=... node scripts/check-hotswap-soak.mjs --minutes 30
AURA_BIN=... node scripts/check-hotswap-soak.mjs --minutes 120
```

结果写入 `out/soak-<minutes>m-<time>.json` 与同名 `.log`；`.json` 带
commit、load、states、swap、RSS 曲线。

## 2 分钟试跑（load 3.38→2.56）

- 912 states，7.6 Hz，8 次热切；
- state gap p95 228.1 / p99 283.9 / max 493.5 ms；
- 热切窗口 max 493.5 ms；
- core RSS 470160 → 663256 kB（+193 MB）。

## 30 分钟（load 2.78→3.15）

- 5289 states，2.9 Hz，44 次热切；
- state gap p50/p95/p99/max = 346.2 / 606.8 / 733.1 / 1017.9 ms；
- 热切窗口 p50/p95/p99/max = 360.3 / 597.4 / 716.3 / 818.0 ms；
- mock LLM 81 次回答，30 条语音；
- core RSS 492336 → 851416 kB（+359 MB）；bridge 62628 → 62668 kB（+40 kB）。

结论（如实）：本机共享负载下，热切窗口出现 >33 ms 的额外停顿，
RSS 在 30 分钟内仍增长约 359 MB。没有看到热切耗时随运行时长单调上升
（44 次 swap 的 p50 360 ms），但“无 >33 ms 窗口”和安静机 RSS 上限
尚未达标，不能写成通过。

## 2 小时（load 2.82→1.26）

- 7301 states，1.0 Hz，63 次热切；
- state gap p50/p95/p99/max = 436.3 / 846.3 / 1031.6 / 1224.7 ms；
- 热切窗口 p50/p95/p99/max = 483.1 / 880.5 / 1006.6 / 1038.4 ms；
- mock LLM 108 次回答，120 条语音；
- core RSS 471972 → 902800 kB（+431 MB）；bridge 62768 → 61488 kB（−1.3 MB）。

2 小时 RSS 增长（+431 MB）明显小于 30 分钟的 +359 MB 的两倍，说明不是
每 tick 线性泄漏；但热切窗口仍有 >33 ms 的停顿，且 state 间隔在共享
负载下退化到 1 Hz。这两项在本机 **未达标**，作为未达标项保留在
`docs/perf-architecture.md`。#123 的对照结论是“热切路径内核在毫秒级，
长跑下的 state 间隔与本机负载/核内 Aura publish 仍是瓶颈”，不是通过。
