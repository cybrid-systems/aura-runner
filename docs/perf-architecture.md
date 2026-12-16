# Lumen Run 高性能演进：实测对比与架构红线审查

本文件汇总 HP-M1 到 HP-M4 的可复现数字。每一行都在本机
（Debian arm64，14 核，headless Chrome/SwiftShader）测得；共享机负载
一并写出。负载高的运行标为 **invalid**，不作为通过依据。

## 架构

- **Aura（S-expr）= 大脑**：语音、自进化、`evo:trial` 决策、世界线、
  规则/EDSL 全在 Aura。`lib/paramtable.aura` 把已解析的 recipe 编成
  紧凑表；`lib/proto.aura` 把 props 编成原型表。
- **确定性内核 = 肌肉**：`kernel/lumen_kernel.c` 一份源码构建
  `out/kernel/<arch>/liblumen_kernel.so` 与 `out/kernel/lumen_kernel.wasm`
  （无编译器的回退是已提交的 `web/lumen_kernel.wasm`）。
  只做道路/车道/跳跃/碰撞/移动物/轨迹/力场/跟随/槽位/PRNG。
- **WebGL2 = 皮肤**：一整场景一次 `drawArraysInstanced`；静态景物按
  chunk 缓存实例行；环境 uniform 按 1.6 s 定时补间。

## 前后对比

| 指标 | HP-M1 基线（2026-12-13，load 16→21） | 当前（load 见行） |
| --- | --- | --- |
| 页面 frame work p50 / p95 / p99 | 1.1 / 30.7 / 74.6 ms | 0.6 / **1.4** / 3.1 ms（90 s，load 1.51→11.72） |
| 页面 frame work p95（其他运行） | — | 1.7 ms（load 3.62→6.81）；8.8 ms（load 2.96→7.51） |
| `>33 ms` 帧 | 4.2% | **0%**（90 s）/ 0%（1.7 ms 那次）/ 1.0%（8.8 ms 那次） |
| state 包 | 10.73 Hz | 16.1 Hz（1.7 ms 那次） |
| state gap p95 / p99 / max | 159.9 / 890.1 / 2142.3 ms | 63–73 / **72.7** / 79.1 ms（90 s） |
| 每 state 下行 | 719 B | 132–155 B |
| 单物理 step（4 courses/2400 步/60 pieces） | 12647 ms（Aura） | **2062 ms（kernel，6.13x）** |
| 单候选 autopilot（600 步） | — | **1 ms** |
| 32 候选 autopilot | — | **10 ms** |
| 空 FFI step | — | **1.89 µs/call**（189 ms/100000） |
| 内核确定性 | — | wasm 1000×90 步单一哈希；so/wasm `7e488687819d6ebb` |
| JS/内核物理一致性 | — | 200 场景/60000 步逐位一致 |
| 语音换世界过渡 | 无统一约定 | **1.6 s**，shader compiles/links **0** |
| 热路径插值行分配 | 每个移动物每帧 `slice` | 1471 帧仅 **7** 条（新物体首帧） |

90 s 门禁的六项阈值全部为 true（含 120 Hz 参考 p95≤10 ms），但结束
load 11.72 超过 2.0，所以状态仍是 **invalid**，不是 pass。页面数字来自
`scripts/perf-baseline.mjs`；物理数字来自
`scripts/check-physics-kernel.mjs`；批量来自
`scripts/check-kernel-batch.mjs`；确定性来自 `scripts/check-kernel.mjs`；
一致性来自 `scripts/check-kernel-sim.mjs`；门禁来自
`scripts/check-frame-gate.mjs`。共享机 30 s 门禁最近一次为
**invalid**（p95 48.0 ms，load 1.16→7.47），因此不作为通过结论。

## 长跑与热切

`scripts/check-hotswap-soak.mjs` 通过本地 mock LLM 连续发语音，evolver
默认开启，20 Hz tick，采样核心/桥 RSS，并记录每次 rules rev 切换前后
±1 s 的 state 间隔。2 分钟试跑（load 3.38→2.56）：

- 912 states（7.6 Hz），8 次热切；
- state gap p95 228.1 / p99 283.9 / max 493.5 ms；
- 热切窗口 max 493.5 ms；
- core RSS 470160 → 663256 kB（+193 MB）。

30 分钟同一脚本（load 2.78→3.15）：

- 5289 states（2.9 Hz，20 Hz tick 没有跟上），44 次热切；
- state gap p50/p95/p99/max = 346.2 / 606.8 / 733.1 / 1017.9 ms；
- 热切窗口 p50/p95/p99/max = 360.3 / 597.4 / 716.3 / 818.0 ms；
- mock LLM 81 次回答，30 条语音；
- core RSS 492336 → 851416 kB（+359 MB），bridge 62628 → 62668 kB（+40 kB）。

2 小时同一脚本（load 2.82→1.26）：

- 7301 states（1.0 Hz），63 次热切；
- state gap p50/p95/p99/max = 436.3 / 846.3 / 1031.6 / 1224.7 ms；
- 热切窗口 p50/p95/p99/max = 483.1 / 880.5 / 1006.6 / 1038.4 ms；
- mock LLM 108 次回答，120 条语音；
- core RSS 471972 → 902800 kB（+431 MB），bridge 62768 → 61488 kB（−1.3 MB）。

2 分钟、30 分钟和 2 小时都出现 >33 ms 的热切窗口，所以 #123 的
“无 >33 ms 额外帧”在本机未达标；不能把该条件写成通过。热切耗时没有
随运行时长线性增长（30 min swap p50 360 ms，2 h p50 483 ms），2 小时
RSS 增量 +431 MB 小于 30 分钟 +359 MB 的两倍，说明不是每 tick 线性
泄漏；但安静机 RSS 上限仍未证明。

## 测试环境与复现

```
uname -srm            # Linux 6.12.121+deb13-arm64 aarch64
nproc                 # 14
# Aura binary: nightly 18645dcd (cached); baseline pin: 19adf7a5b
node scripts/build-kernel.sh
node scripts/check-kernel.mjs
node scripts/check-kernel-sim.mjs
node scripts/check-physics-kernel.mjs
node scripts/check-kernel-batch.mjs
node scripts/perf-baseline.mjs --seconds 90 --out out/base.json
node scripts/check-frame-gate.mjs --seconds 90
node scripts/check-hotswap-soak.mjs --minutes 30
```

最终 `aura test --preset dev --grant ffi`（`LUMEN_KERNEL=1
LUMEN_TRIAL_KERNEL=1`）为 **46 passed / 2 failed**：`advance_test` 在干净
pin 上同样失败，`trial_test` 是 pin 契约环境失败；两项与本次演进无关。
`node scripts/check-kernel.mjs`、`check-kernel-sim.mjs`、
`check-physics-kernel.mjs`、`check-kernel-batch.mjs`、`check-paramtable.mjs`、
`check-interp/juice/quality/sky/contrast/grade/edsl/dress.mjs` 全部通过。

`perf/golden-coins.txt` 没有重新生成：本机缓存二进制是 18645dcd，
仓库 pin 是 19adf7a5b；内核开/关在该二进制下字节一致，差异来自 pin。
`perf/golden-autopilot.txt` 在本机同样因 `set-code` / pin 差异无法重生成，
已保留原文件。

## 架构红线审查

| 红线 | 结论 | 证据 |
| --- | --- | --- |
| 内核不含主题/NPC/金币/法则常量 | 通过（注释除外） | `rg -i '\b(coin|pal|biome|law|dress|sky|city|garden|npc|feather|magnet|kitten|tulip)\b' kernel/` 只命中文件头注释与 `LUMEN_EV_COIN` 事件名 |
| 所有玩法仍由 Aura S-expr 决定 | 通过 | `core/main.aura` 的 `param-recipe-now` 从 `motif-pieces`/`pals-rows`/`law-active`/`coin-params`/`bomb-params` 编译；`core/work.aura` 仍生成候选并做 KEEP/ROLLBACK |
| 参数表来源 | `lib/paramtable.aura`（规则/金币/pals/law/道具）、`lib/proto.aura`（props 原型） | 表随 `welcome`/`rules` 的 `pt`/`proto` 下发；页面只校验与保存 |
| 环境/光照/雾/色温由 Shader uniform 渐变 | 通过 | `web/main.mjs` 的 `startSceneTween`/`lerpScene`；`__lumenSceneInfo`；shader compiles 0 |
| 内核不可用回退 | 通过 | `lib/kernel.aura` 返回 `#f` 时 `lib/phys.aura` 走 `step-aura`；`web/sim.mjs` 走 `stepJS`；无编译器 `build-kernel.sh` 退出 0 |
| 渲染器无主题硬编码 | **未完全通过** | `web/render.mjs` 仍有既有的 `CITY_STYLES`、`prop.kind` 分支和天空/城市造型代码；M3 新增的 `proto` 表只驱动 density/scale/shape/material 槽，未替换这些既有绘制分支 |

## 未达标与后续

1. **安静机 60/120 fps 门禁未认证**：本机 load 始终在 2 以上，30 s 门禁
   为 invalid。120 Hz p95≤10 ms 只打印参考值，未在真实 120 Hz 屏上测。
2. **每帧 JS 分配 ≤1 KB 未证明**：30 s 的 heap growth 5.31 MB；插值行
   计数为 7，但 Chrome/WebGL 预热和协议解析仍在增长。需要安静机 90 s。
3. **30 分钟/2 小时 soak 未达标**：2/30/120 分钟均有 >33 ms 热切窗口；
   2 小时 state 间隔退化到 1 Hz，core RSS +431 MB。数据在
   `out/soak-*.json` 与 `docs/soak.md`；不能写成通过。
4. **渲染器红线**：既有主题绘制分支仍在 JS；若后续要求“渲染器完全
   数据驱动”，需要把 `prop.kind` 的网格分支也编译成原型表。
5. **物理引擎 FFI 发布路径依赖 fiber**：`set-code` 后 main 的 flat 闭包
   调用外部库会失败，代码已在 fiber 中发布；这是运行时限制，不是设计目标。
