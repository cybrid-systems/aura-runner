# HP2 验收：实时管线对照（Epic #144）

日期 2026-12-14。机器：Linux arm64 14 核共享 VM（无 GPU），Aura pin 从
19adf7a5b 升到 99f6db3ec，再升到 56edca00b（含 aura#5951，见 #149），seed 42，evolver on，
临时端口，不碰 8080/18912。VM 在多数验收时段被外部编译占满
（load1 10–21），所有标“污染”的数字只作趋势，不作通过结论。

## 1. 版本对照

| 版本 | 方法 | state Hz | gap p50/p95/p99/max (ms) | CPU | 来源 |
|---|---|---|---|---|---|
| 2286887（HP-M1 前） | box 实玩 300 s | 14.81 | 67.6/107.4/130.4/530.8 | 33.6% | Epic #144 |
| 3e5e175（回退） | box 实玩 300 s | 5.90–6.07 | 163/253–276/291–301/409–491 | ~97% | Epic #144 |
| 4f66ec4 | tick-load 120 s | 19.66 | 49.6/90.6/100.8/188.8 | 27.2% | #145 |
| 4f66ec4 + #158 | tick-load 300 s | 19.83 | 49.8/61.6/66.0/243 | 17.6% | #158 |
| + #146 | tick-load 120 s | 19.67 | 50.0/54.5/57.7/153 | 15.4% | #146 |
| + #147 | tick-load 120 s | 20.00 | 50.0/54.5/57.4/145 | 14.2% | #147 |
| + #148（10 s 杀 worker） | tick-load 300 s | 19.77 | 50.0/64.5/74.5/572.9 | 39.7%（load 3→14） | #148 |
| + #150/#151（页面） | perf-baseline 300 s | 16.84 | 56.3/71.9/74.3/79.6 | 13.4%（load 2→13） | #146 跑 |
| 当前 live 页面 60 s | --live | 19.67 | 50.2/73.0/98.5/833 | 33.5%（load 14→21） | 本报告 |

## 2. tick-load 20/30/60 Hz（无渲染）

| Hz | state Hz | gap p50/p95/p99/max | pump p50/p99 | step p50 | bytes/state | 备注 |
|---|---|---|---|---|---|---|
| 20 | 19.67–20.0 | 50.0/54.5/57.7/153 | 2/6–9 | 0.67 | 73–89 B | #146/#147 跑 |
| 30 | 25.58 | 32.7/54.8/99.9/164 | 8/36 | 2.67 | 85 B | load 17，污染 |
| 60 | 50.10 | 16.3/34.1/49.4/116 | 4/23 | 1.33 | 81 B | load 16，污染 |

20 Hz 的 p50 50±3 达标；30/60 Hz 档在污染机上未达到 30/60 稳定
（state 25.6/50.1），60 Hz 的 p99 ≤25 ms 未证明。

## 3. 分阶段目标

| 步 | issue | 目标 | 结果 |
|---|---|---|---|
| 1 | #145 | 无渲染测量 + 300 s 门禁 | 完成；3e5e175 全项 FAIL，4f66ec4 全项 PASS |
| 2 | #146 | 打包+回写 ≤0.3 ms/步；pump p99 ≤3 ms/tick；CPU ≤15% | 打包+回写约 0.05 ms/步（0.45 ms/step 总，内核 0.40）；pump p99 9 ms **未达**；CPU 15.4%→14.2% |
| 3 | #147 | 回退物理 ≤3 ms/步；每 tick 分配减半 | 回退 2.0 ms/step 达标；分配无引擎计数，RSS 不能证明减半 |
| 4 | #148 | 实玩 max ≤150 ms、>8 ms 切片 0 | worker 重启/状态隔离完成；杀 worker 300 s max 572.9、>8 ms 切片 1969，**未达** |
| 5 | #149 | 含 #5951 的 pin、回退 ≤1.5 ms/步 | 完成：pin 56edca00b；空闲 120 s kernel-off step p50 **1.333 ms**，非 pump 1.05 ms；688 lowered / 35 compiled |
| 6 | #150 | 20 Hz p50 50±3、p99 ≤65；页面 p99 ≤80 | tick-load p50 50.0/p99 57.7；页面 live p50 50.2、p99 98.5（污染） |
| 7 | #151 | send p99 ≤0.5 ms、state ≤96 B | 稳态 73 B（p95 76）达标；send p50 2/p99 14 ms（load 15）未证明 |
| 8 | #152 | 真机 60 fps p99 ≤20；SwiftShader p50 ≤33 | HUD 计数完成（draws 7、instances 312、passes 0）；SwiftShader live p50 83 ms（污染）；真机无 GPU，待测 |
| 9 | #153 | 上限对照 + 红线 | 本文件 |

## 4. 与理论估算的差距

- 服务端单 tick 理论 5–6 ms；实测 20 Hz pump p50 2 ms + 非 pump（input/road/send）约 1–2 ms，已接近，剩余是 chunk install 和 publish/rebind 的空闲切片。
- 打包从 33 ms/步降到约 0.05 ms/步（Aura 侧）；内核 C 步仍是 0.4 ms/step（240 pieces 基准）。#149 新 pin 下 kernel-off 回退 p50 1.333 ms，已达标；热包装函数仍因 `set!`、nested lambda 或 pair/closure 分配不进 tier（见第 8 节）。
- 页面侧：tick 已与 rAF 解耦，state 频率跟随 20 Hz 定时器；SwiftShader 渲染仍 12–15 fps，真机帧预算没有数据。
- 长尾：dress/pals-bind 的 publish/rebind 140–542 ms 仍是 >8 ms 切片主因（#148 未达）。

## 5. 红线审查

- `kernel/lumen_kernel.c`/`lumen_kernel.h`：只处理数值记录、碰撞、road、springs、slots；主题/名字/coin 布局/law 只在注释里说明“在 Aura S-expr”，代码无玩法分支。事件枚举 `LUMEN_EV_COIN` 是通用结果码，不是玩法判断。
- `web/kernel.mjs`：wasm 包装只映射同一事件码和数值行，不含玩法。
- 本次新增的 `web/main.mjs` tick 时钟、`web/render.mjs` draw/pass 计数、`web/post` 未引入玩法判断；compact state 只是数值字段裁剪，页面保留缺失字段。
- #169 删掉的只是 `step-live` 的旧守卫：磁铁/var-jump 的数值积分一直在 `kernel/lumen_kernel.c`，本次没有把任何玩法判断搬进 C/WASM/JS。
- 玩法、法则、NPC、自我演化仍在 core/hot.aura、lib/edsl.aura、lib/law.aura、lib/coins.aura、lib/pals.aura、lib/dress.aura 等 Aura S-expr；性能改动没有把判断搬进 C/WASM/JS。

## 6. 门禁

- `baseline/tick-load.json` 按 #158 后实测收紧（state ≥16 Hz、gap p99 ≤90、pump p99 ≤30、step p95 ≤8、CPU ≤25%、后 1/3 drift）。
- `scripts/check-tick-gate.mjs` 默认 20 Hz **600 s（12000 tick）**：第一段仍是旧 300 s 门禁覆盖的 0–4000 tick，最后一段 8000–12000 tick 专门看 #169 那种第 4000 tick 后才出现的漂移。nightly perf-gate 运行并上传 `out/tick-gate.json`。
- 3e5e175 与修复前 4f66ec4 的实测 JSON 均会让该门禁 FAIL。

## 7. #169：磁铁规则把热路径切回 Aura

`step-live` 在 `var-jump` 开或磁铁半径 >0 时整条 tick 走 `live-aura-full`。C 内核早已实现这两项通用数值机制（`var_gravity`、`pull_pickups`/`rule_magnet`），trial batch 也一直在用，守卫是旧的。随机机器人打到一张磁铁 law 后，每步从内核约 0.5 ms 变成 Aura 约 10–20 ms，表现为 pump 从 3 ms 涨到 74 ms、state 从 20 Hz 掉到 12.5 Hz。

VM 安静窗口（起始 load1 <3，结束 load1 包含被测量的 60 fps SwiftShader 浏览器）：

| 版本 | load1 | state Hz | gap p99 | pump p50 三段 | CPU | 三段 drift p50/Hz/gap |
| --- | --- | --- | --- | --- | --- | --- |
| 13e6d6c | 1.74 -> 13.51 | 16.80 | 116.4 | 3 / 6 / 74 | 62.3% | 24.67 / 1.000 / 1.63 |
| 修复后 | 2.64 -> 13.12 | 19.99 | 69.0 | 2 / 2 / 2 | 23.5% | 1.00 / 1.000 / 1.01 |

修复前 `KTRACE` 最后一行是 `step=7800`（tick 2600）且 `why=aura-rule`，之后没有内核 step；修复后跑到 `step=18000`（tick 6000），`fall=0`，`ns` 37–65、`head` 1–11、`used` 39–54、`cap=512`、movers 0–7、slabs 17–27，全程稳定。新增 `scripts/check-live-kernel.mjs` 用磁铁路和 var-hop 同时跑 `step`/`step-live`，并检查 `live-steps` 增量，防止守卫回归。

## 8. #149：Aura pin 56edca00b 与 JIT tier

nightly 从 99f6db3ec 升到 56edca00b（含 aura#5951 与后续 7 个提交），
`repin-nightly.py` 的 round-trip 和 sha256 校验通过。同机空闲
（load1 <3）20 Hz 120 s kernel-off：

| pin | load1 | state Hz | gap p99 | step p50/p95 (ms) | pump p50 | CPU |
| --- | --- | --- | --- | --- | --- | --- |
| 99f6db3ec（旧，load 3.74 起，污染） | 3.74 -> 15.43 | 19.56 | 84.5 | 4.333 / 10.333 | 13 | 44.6% |
| 56edca00b（新，干净） | 1.88 -> 2.09 | 19.67 | 56.9 | **1.333 / 3.0** | 4 | 20.5% |

非 pump：input 0.552 + road 0.195 + send 0.298 = 1.045 ms/mean，
tail 0.427 ms，均 ≤2 ms。`AURA_TIER_JIT_TRACE=1` 120 s：
688 个 define lowered，35 个 compiled（唯一）。热路径：

| 函数 | 结果 | 原因 |
| --- | --- | --- |
| `live-kernel-step` / `live-kernel-static` / `live-kernel-due` | lowered, ineligible | 无原因行；函数体返回 list/构造 pair，超出当前 tier 形状 |
| `maybe-prune` | ineligible | more than one body (nested lambdas): out of scope |
| `pump!` / `one-step!` / `state-msg` / `emit-chunks` / `send-flush!` | ineligible | sets a nonlocal |
| `state-compact-msg` / `prune-chunks-fast` | ineligible | opcode 29 |
| `state-slim-msg` / `send-new-chunks` | lowered, ineligible | 无原因行 |

已 compiled 的叶子包括 `abs-num`、`clamp` 系列、`nth`、`lref`、
`mover-kind?`、`mover?`、`lane-id?`、`hazard-kind?`、`flyer-speed`、
`take-n`、`ease-obstacle-kind?`。热包装仍不进 tier 是 Aura 运行时的
形状限制，未在 runner 里绕过。
