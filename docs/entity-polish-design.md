# Hero、NPC 与障碍物系统化打磨设计及迭代计划

> 本文档基于 `cybrid-systems/aura-runner` 当前渲染管线（`web/render.mjs`、`web/hero.mjs`、`web/thing.mjs`、`web/portal.mjs`）与物理/生成逻辑（`lib/phys.aura`、`lib/chase.aura`、`lib/pals.aura`、`lib/dress.aura`、`lib/gen.aura`），并结合 5 组四画家实拍渲染帧（Default Mix、Leonardo、Picasso、Raphael、Van Gogh）的视觉审视结果，给出可落地的精修设计、性能预算与分波次迭代排期。

---

## 1. 现状诊断（代码 + 实拍视觉）

### 1.1 渲染管线与风格割裂
- **远景与前景着色器脱节**：天空与远山着色器（`SKY_FS`）已接入 `uniform vec4 uPaint`，能够呈现达芬奇晕涂、毕加索几何分面、拉斐尔冷暖光晕与梵高笔触；但主物体着色器（`MESH_FS`）尚未接入 `uPaint`，导致前景 Hero、NPC 与障碍物仍呈现统一的塑料感 Blinn-Phong 高光，与油画远景存在明显割裂。
- **SDF 图元能力未充分利用**：`MESH_FS` 已支持 6 种单 pass 实例化图元（`0=box`、`1=sphere`、`2=octahedron`、`3=cylinder`、`4=cone`、`5=torus`），但大部分 NPC 与障碍物仍停留在 `box + sphere` 积木拼接，缺乏圆柱轮毂/立柱、圆锥耳/尖顶、圆环警示光圈等立体层次。

### 1.2 Hero（主角）短板
1. **Dressed（非 Keeper）形态静态僵硬**：当 `st.hero.plan !== "keeper"`（例如 `bunny`、`fox`、`car`）时，`render.mjs` 走 `drawBody()`，完全没有步态摆动、跳跃拉伸、滑铲压低、落地 squash-and-stretch 缓冲，且部件偏移直接使用世界轴 `x/z` 而未按道路航向 `spin` 旋转，在弯道上甚至会出现部件错位。
2. **Keeper 动作状态机与背部剪影细节不足**：`web/hero.mjs` 已有较扎实的人体工学骨架（`buildHeroPose`、`solveLeg`、`solveArm`、`stepChain`、5 套基础风格与 8 种 EDSL 装饰），但在第三人称追尾视角下，仍缺少：
   - 变道侧倾时的不对称交叉步与肩髋反向扭转；
   - 擦边险过（`near`）时的瞬时侧闪姿态与边缘流光；
   - 受击（`hurt` / 护盾破碎）时的微踉跄反馈；
   - 二段跳/高空滞空收腿与 Fever 冲刺前倾姿态；
   - 脊柱/肩胛与膝踝护件的过渡连贯性，减少 `bone()` 珠串感。

### 1.3 NPC（Rival 追击者 + Pals 路边伙伴与载具）短板
1. **路边载具视觉喧宾夺主且坐标未旋**：`drawCar / drawVan / drawRacer / drawTaxi / drawWagon` 将 `kind` 误传为 `5`（在 `MESH_FS` 中 `vKind ∈ (4.5, 5.5)` 是奖励道具去雾/高亮特权槽位），导致前景路边车辆比障碍物更抢眼；同时轮子用黑球 `shape=1`、部件偏移未按 `spin` 旋转，且缺少挡风玻璃、尾灯、保险杠与悬架起伏。
2. **Rival（`piece-k = 10`）缺乏威胁可读性与动态**：目前 `drawRival` 仅复用静态 `drawBody`（fox/bird/bee），远距离剪影与 Popper 炸弹球易混淆，缺少奔跑/振翅步态、车道锁定预警脉冲与超越/迫近反馈。
3. **路边伙伴缺乏生命感**：动物伙伴与车辆在玩家高速掠过、跳跃或进入 Fever 时完全静止，缺少欢呼小跳、尾气/车灯闪烁或受气流微晃的生态互动。

### 1.4 障碍物（Hurdle / Gate / Block / Popper / Finish）短板
1. **Jump vs Slide 语义模糊**：例如 `drawHurdle` `look === 1` 是一根横跨赛道的棕色木条，缺少顶部跳跃引导线、两端落地支架与底部连续阴影；`drawGate` 下方净空区域缺少地面滑铲通道引导与横梁下缘安全线，高速下难以在 0.2s 内本能分辨“跳”与“滑铲”。
2. **深度判断与接地感不足**：宽跨栏 `contactShadow` 仅在赛道中心放了一小块阴影，横杆两端悬空；Popper 炸弹球缺少清晰的高度投影与倒计时脉冲环。
3. **碰撞箱与视觉对齐存在误差**：部分外观变体（如 `hurdle look=1/3`、`block look=1..7`）视觉顶高或边缘与物理 `piece` 碰撞盒（`q[2], q[3], q[4]`）存在偏差。
4. **提前预告（Telegraph）不足**：除 Popper/Rival 的静态地面亮条外，Hurdle/Gate 缺少临近距离（8–14m）的温和边缘提亮预警与擦边闪光反馈。

---

## 2. 设计原则与性能预算

| 维度 | 约束与目标 |
| :--- | :--- |
| **帧率与 CPU 预算** | 保持 60+ FPS，单帧 JS work P99 ≤ 1.0 ms，零新增 WebGL draw pass（全部复用 `push()` 实例化缓冲） |
| **实例预算** | Hero ≤ 96 instances/帧；单个障碍物 ≤ 16 instances；单个 NPC ≤ 14 instances |
| **人体工学与物理规律** | 脚掌贴合路面、重心随速度/坡度前倾、落地能量吸收（squash & knee flex）、布料/尾羽惯性滞后、弯道部件严格按道路切线旋转 |
| **0.2s 玩法可读性** | 障碍物与 Rival 永远高于路边装饰的视觉层级；Jump（上缘亮带+落地底座）与 Slide（高悬横梁+下方净空地面引导）一眼可辨 |
| **四画家风格融合** | 玩法语义色恒定可读；通过 `MESH_FS` 的轻量 `uPaint` 调和边缘光、明暗过渡与微几何折光，消除前后端风格割裂 |
| **测试与向后兼容** | 不破坏现有 `aura test`、`check-sim.mjs`、`check-hero.mjs`、`check-contrast.mjs` 等全量门禁，为新增逻辑补充确定性单测 |

---

## 3. Hero 精修设计

### 3.1 人体工学骨架与动作状态机增强（`web/hero.mjs`）
- **新增姿态输入**：向 `buildHeroPose` 透传 `nearFlash`（擦边险过衰减 0..1）、`hurtFlash`（受击衰减 0..1）、`fever`（Fever 冲刺强度 0..1）、`jumpCount`（一段跳/二段跳区分）。
- **动作细化**：
  - **变道交叉步与侧倾**：当 `|leanLat|` 增大时，内侧肩微降、外侧髋轻微补偿，摆臂幅度呈现不对称平衡；
  - **二段跳收腿姿态**：`air && jumpCount >= 2` 时强化屈膝收腿（tuck）与前倾旋转张力，一眼区分二段跳；
  - **擦边闪避（Near-miss Evade）**：`nearFlash > 0` 时上身向安全侧微倾并触发短暂边缘提亮；
  - **受击踉跄（Hurt Stagger）**：`hurtFlash > 0` 时触发短暂后仰与肩部微抖（不破坏脚底接地）；
  - **Fever 冲刺姿态**：前倾角适度加深、步频紧凑、背部与核心发光微提亮。
- **背部剪影与关节连贯性**：
  - 使用圆柱（`shape=3`）与紧凑过渡关节优化背部脊柱/肩胛/膝踝轮廓，减少球珠串接感；
  - 严格控制总实例数 ≤ 96（现有基准 89），确保 `scripts/check-hero.mjs` 全绿。

### 3.2 Dressed（非 Keeper）皮肤动态化（`web/render.mjs`）
- 抽离通用局部坐标放置器 `localPut(origin, yaw, lx, ly, lz, ...)`，所有 `drawBody` 皮肤按道路航向 `spin` 精确旋转；
- 为 `dressed` 主角接入统一的运动变换包装：
  - 奔跑周期的上下弹跳与前后俯仰（bob + pitch）；
  - 跳跃拉伸（stretch）与落地压扁（squash/widen）；
  - 滑铲时压低车身/伏低身姿并前倾；
  - 变道侧倾（bank）与微尘/脚印同步。

---

## 4. NPC 精修设计

### 4.1 Rival 追击者（`piece-k = 10`，`web/render.mjs`）
- **局部坐标系旋转**：Rival 的头部、躯干、四肢/翅膀、尾迹与警示标记严格按 `face = here.psi + Math.PI`（或同向追击航向）旋转。
- **专属动态步态**：
  - `fox`：四足奔跑周期（前后肢交替摆动 + 身体俯仰 + 蓬松摆尾）；
  - `bird`：高频振翅 + 俯冲翼展倾角；
  - `bee`：高频悬停微振 + 双翼残影 + 尾刺脉冲。
- **追击预警（Telegraph）与反馈**：
  - 地面警示圆环（`torus` `shape=5`）随距离迫近（< 18m）加快呼吸脉冲；
  - 车道预警条升级为带节奏高亮的分段流光，帮助玩家提前预判变道或起跳时机。

### 4.2 Pals 路边伙伴与载具（`web/render.mjs`）
- **修复视觉层级喧宾夺主**：移除车辆对 `kind = 5`（奖励专属高亮槽）的误用，改回普通 `kind = 0`，并应用温和的边缘降噪，使路边生态退居二线、突出赛道主体。
- **局部坐标对齐弯道**：`axles`、`lamps`、`eyes` 与所有动物/载具子部件统一通过局部旋转 helper 放置，彻底消除弯道轮子错位。
- **造型 SDF 升级**：
  - 载具：圆柱轮胎+浅色轮毂（`shape=3`）、倾斜风挡玻璃、暖白前灯 + 暗红尾灯、前保险杠与轻微行驶悬架弹跳；
  - 动物伙伴（`bunny/kitten/fox/puppy/panda/dragon/...`）：圆锥耳朵（`shape=4`）替代生硬方块耳、补齐四肢/尾巴过渡与呼吸起伏。
- **环境微交互**：当玩家高速掠过路边伙伴（距离 < 5m）或处于 Fever 时，触发轻快的欢呼小跳（cheer hop）或车灯轻闪（遵守 `reduced` 无障碍降动开关）。

---

## 5. 障碍物精修设计

### 5.1 Jump vs Slide 0.2s 视觉语义体系
- **Hurdle（跨栏 — Jump 语义）**：
  - 无论何种主题变体（木栏/围栏/花丛/鼓桶/默认光栏），统一保证：
    1. **落地底座/支架**贴合路面，消除悬空感；
    2. **顶部高亮安全跨越边条**（与真实碰撞顶高 `hh = q[3] * sc` 1:1 对齐），形成明确“向上越过”的视觉提示；
    3. **连续宽接触阴影**：跨道宽栏（`lane < 0`）沿左/中/右三点或连续宽影贴合路面；
    4. **临近预警（Telegraph）**：距离主角 6–14m 时，顶部引导条柔和提亮（不刺眼）。
- **Gate（滑铲门 — Slide 语义）**：
  - 两侧立柱底部增加稳固基座（`cylinder/box`）接地；
  - 横梁下缘（`bottom * sc`）增加清晰的**低空警示光带**，精确标示碰撞下边界；
  - 门下地面铺设低对比度**浅色净空引导条**（clearance lane cue），让玩家一眼识别“底部可滑铲通过”。

### 5.2 Popper（炸弹球）与 Block（障碍柱）精修
- **Popper**：
  - 地面增加随引信/距离脉冲缩放的 **Torus 警戒环（`shape=5`）**；
  - 临近引爆前（距离 < 10m 或引信尾段）加入轻微高频震颤与火花提亮；
  - 引爆瞬间增加扩散冲击波环，增强空间层次。
- **Block**：
  - 严格对齐碰撞盒高度与宽度，底座加厚接地阴影，利用圆柱/圆锥/圆环丰富花盆/石柱/灯柱等变体的几何层次。

---

## 6. 四画家 `uPaint` 实体材质统一（`web/render.mjs`）

在 `MESH_FS` 中新增 `uniform vec4 uPaint;`（从 `paintMix` 传入，零额外 draw call）：
- **Van Gogh (`uPaint.x`)**：为实体边缘光注入极轻微的暖金笔触韵律（沿世界坐标低频调制），增强星夜与向日葵暖色呼应；
- **Picasso (`uPaint.y`)**：轻微强化法线转折处的几何面对比，让折纸/机甲/障碍体块更具立体主义雕塑感；
- **Leonardo (`uPaint.z`)**：柔和阴影过渡（sfumato 暖棕暗部 + 柔化高光膝点），让主体自然融入空气透视远景；
- **Raphael (`uPaint.w`)**：平衡冷暖受光（受光面微暖金、背光面微天蓝），提升整体明快协调感。
- **可读性红线**：总调制幅度严格克制（≤ 12%），且不改变障碍物/奖励的高对比玩法语义色，确保 `scripts/check-contrast.mjs` 全量通过。

---

## 7. 分波次迭代计划与 Issue 拆分

| 波次 | 优先级 | Issue 范围 | 核心改动文件 | 验收标准 |
| :--- | :--- | :--- | :--- | :--- |
| **Wave 1** | P0 | **W1-A**: Hurdle & Gate 视觉语义、连续阴影、碰撞箱对齐与临近 Telegraph | `web/render.mjs`、新增 `scripts/check-obstacles.mjs` | 跨栏顶缘与滑铲下缘 1:1 对齐碰撞盒；宽栏连续阴影；`check-obstacles.mjs` + `check-contrast.mjs` 全绿 |
| **Wave 1** | P0 | **W1-B**: Popper 警戒脉冲环/临爆震颤与 Block 几何层次精修 | `web/render.mjs`、`scripts/check-obstacles.mjs` | Popper 带地面 Torus 脉冲环与引爆冲击波；Block 落地基座与尺寸对齐；实例数受控 |
| **Wave 2** | P0 | **W2-A**: Hero 人体工学状态机增强（变道交叉步、二段跳收腿、擦边/受击/Fever 姿态与背部剪影） | `web/hero.mjs`、`web/render.mjs`、`scripts/check-hero.mjs` | 新增姿态单测全绿；最大实例数 ≤ 96；`hero_edsl_test.aura` + `check-hero.mjs` 全绿 |
| **Wave 2** | P0 | **W2-B**: Dressed 非 Keeper 主角皮肤动态化与道路切线旋转 | `web/render.mjs`、`scripts/check-hero.mjs` | 所有非 Keeper 皮肤具备步态、跳跃拉伸、滑铲压低与弯道旋转对齐 |
| **Wave 3** | P1 | **W3-A**: Rival 追击者动态步态、局部旋转与追击预警精修 | `web/render.mjs`、新增 `scripts/check-npc.mjs` | fox/bird/bee 拥有专属动态与航向对齐；迫近脉冲环可读；`chase_test.aura` 全绿 |
| **Wave 3** | P1 | **W3-B**: Pals 路边载具/伙伴造型升级、修复 `kind=5` 误用与掠过微交互 | `web/render.mjs`、`scripts/check-npc.mjs` | 载具移除 `kind=5` 误用、轮子/灯/玻璃按航向旋转；动物圆锥耳/四肢+欢呼微交互 |
| **Wave 4** | P1 | **W4-A**: `MESH_FS` 接入四画家 `uPaint` 风格协调与全量回归门禁 | `web/render.mjs`、`scripts/check-contrast.mjs`、`scripts/check-render-perf.mjs` | 4 画家风格实体响应可测、不破坏对比度与 60 FPS 预算；全量 `aura test` 与前端检查全绿 |
