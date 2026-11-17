# Design：Necro-Jockey（搓盘赶尸人：死灵黑胶）完整可玩 Demo

- **文档状态**：已冻结（v1）
- **版本**：v1
- **关联需求文档**：[requirements.md](./requirements.md)（v1）
- **基线代码库**：`KiroWeen`（`exec/necro-jockey-day2` 工作区）

---

## 1. 推荐方案与架构演进

### 1.1 关键设计取舍
1. **复用音频与时间轴内核，解除 Day 2 锁定约束**：
   - Day 2 的 `.kiro/steering/necro-jockey-day2.md` 禁止改 `src/core/`、`src/input/`、`src/record/` 等文件是因为要配合当轮形式化验证；而本轮目标是打造完整可玩的垂直 Demo，**在确认冻结进入新阶段分支开发后**，保留 `public/scratch-processor.js`、`src/audio/song.ts` 与 `src/core/timeline.ts` 的无 bug 数学底层，解除对其余文件的功能锁，直接在 `src/input/`、`src/core/`、`src/record/` 上演进并新增 `src/combat/` 模块。
   - **替代方案及代价**：若强行把马达、新输入和 AI 全塞在外部补丁层而不改 `game-state.ts` / `turntable-input.ts`，会导致多套坐标系并存、输入延迟增加且状态同步极易出错，因此推荐直接干净地演进核心状态与输入层。
2. **一维水平推拉为主的混合搓盘输入（代替纯极坐标画圈）**：
   - 大拇指在手机屏幕底部最自然的搓盘动作是“水平左右抹动”；在桌面端用鼠标左右横拉也远比绕圆心画 360° 圆轻松。因此默认采用**切向/水平主导的混合角位移算法**，既保留圆周拖动的视觉直观性，又让左右小幅抖动（Baby Scratch）变得毫不费力。

### 1.2 模块架构与数据流

```mermaid
flowchart TB
    Input["src/input/turntable-input.ts\n全转盘区抓盘 · 水平/圆周混合角位移 · 触控板 wheel"]
    Main["src/main.ts\n主循环 (dt) · 马达自转 · 选牌暂停 · 结算重开"]
    Core["src/core/game-state.ts & timeline.ts\n唱机马达 · 12帧四扇区状态 · 摩擦过热 Heat · 烧断锁定"]
    Combat["src/combat/\nenemy.ts (3波敌人AI/距离/弹反/破盾/红圈)\nroguelike.ts (6张黑胶贴片 & 3选1修正器)"]
    Audio["src/audio/audio-engine.ts & combat-sfx.ts\n背景曲闪避 · Worklet 搓盘同步 · 5种程序化战斗音效"]
    Render["src/render/\nturntable-view.ts (4色扇区/温度环/贴片/火花)\nrenderer.ts & combat-hud.ts (敌人/预警/紫电/选牌/结算)"]

    Input -->|"dTheta, grabbing"| Main
    Main -->|"applyRotation / tickMotor"| Core
    Core -->|"ActionEvent (slash/saw/rip/parry/overload)"| Combat
    Combat -->|"BattleResult & EnemyFeedback"| Audio
    Combat -->|"RenderSnapshot"| Render
    Core -->|"T, theta, heat, burnout"| Audio
    Core -->|"theta, frameIndex, x, heat"| Render
```

---

## 2. 核心数学模型与数据结构

### 2.1 唱机马达与混合输入公式

#### (1) 唱机恒速马达（`tickMotor`）
当对局处于 `playing`、未抓盘（`!state.grabbing`）且未处于波间选牌暂停时，每帧按帧间隔 $\Delta t$（秒，建议限制 `dt <= 0.05` 防切后台跳帧）推进：
$$\omega_0 = \frac{\text{BPM}}{60 \times 4} \times 2\pi = \frac{130}{240} \times 2\pi \approx 3.4034\text{ rad/s}$$
$$\Delta\theta_{\text{motor}} = \omega_0 \cdot \Delta t$$
> **音频同步注意点（基于对 `public/scratch-processor.js` 的实际代码核查）**：
> `ScratchProcessor` 在收到 `release` 后会将 `targetPos = readPos` 并把 `gate` 衰减至 0（松手无声）；而在马达自转期间 `!grabbing`，背景音轨 `in-a-heartbeat.mp3` 正常播放，此时**不应调用 `audio.setTarget()`**，否则马达自转会持续发出搓盘杂音。
> 但为了防止玩家松手一段时间、马达转过半圈后再次按下抓盘瞬间 `targetPos` 与 `readPos` 距离过大产生瞬时爆音，需在 `ScratchProcessor`（或通过发送轻量消息 `type: 'sync'`）支持**静默对齐指针**，或在 `onGrab` 时先同步当前位置再开始响应搓盘增量。

#### (2) 单指水平 + 圆周混合搓盘（`turntable-input.ts`）
- **抓盘热区放宽**：只要 `y >= layout.bfH`（且未点中右上角静音按钮或其它 UI 按钮），即可按下抓盘。
- **混合增量算法**：设上次采样点相对屏幕坐标为 $(x_0, y_0)$，本次为 $(x_1, y_1)$，转盘中心 $(c_x, c_y)$，半径 $R$：
  - 水平推拉分量：$\Delta\theta_x = \frac{x_1 - x_0}{0.45 R}$（往右推为顺时针 `+`，往左拉为逆时针 `-`）
  - 极坐标切向分量（仅在距圆心 $r \ge 0.20 R$ 时计入）：$\Delta\theta_{\text{ang}} = \text{normalizeDelta}(\text{atan2}(y_1 - c_y, x_1 - c_x) - \text{atan2}(y_0 - c_y, x_0 - c_x))$
  - **切向优先融合策略**：若指针主要在转盘上半部分左右拖拽（`y <= cy`），$\Delta\theta_x$ 与 $\Delta\theta_{\text{ang}}$ 同向；若用户在转盘下半部分（`y > cy`）习惯性左右晃动拇指（而非绕圆心逆向走弧），若强行用极坐标会导致方向与直觉相反！因此直接采用**水平主导 + 垂直辅助切线**或**纯水平映射为主（在垂直切向显著大于水平时才平滑切入垂直辅助）**：
    - 推荐默认公式（最直觉、零方向反转陷阱）：
      $$\Delta\theta = \frac{\Delta x}{0.45 R} + \text{sign}(x - c_x) \cdot \frac{\Delta y}{0.90 R} \cdot w_{\text{edge}}$$
      其中 $w_{\text{edge}} = \text{clamp}\left(\frac{|x - c_x| - 0.35 R}{0.45 R}, 0, 1\right)$。
    - 物理直觉验证：无论手指按在唱片上半圆还是下半圆，**向右搓永远顺时针前进、向左搓永远逆时针倒带**；当手指放在唱片最右侧边缘上下搓动时（传统 DJ 右手位），向下拉是顺时针、向上推是逆时针，完美符合人体工学！
- **触控板双指 `wheel` 支持**：
  - 在 `canvas` 上监听 `{ passive: false }` 的 `wheel` 事件（仅鼠标光标位于转盘区或全局对局中时 `preventDefault()`）：
  - $\Delta\theta = \frac{-e.\text{deltaX} + e.\text{deltaY}}{220}$（或结合灵敏度常量调优，支持正负双向连续搓盘）；
  - 触发一次 `wheel` 后开启 `grabbing = true` 并在 `140ms` 无新 `wheel` 事件后自动调用 `onRelease()` 恢复马达自转。

---

### 2.2 12 帧四扇区状态机与越线判定

定义 `FRAMES_PER_REV = 12`，连续帧坐标 $T = \frac{\theta}{2\pi} \times 12$，当前格索引 `frameIndex = ((Math.floor(T) % 12) + 12) % 12`。

#### (1) 四扇区定义表
| 帧区间 | 扇区 ID | 颜色 | 关键判定阈值 / 行为 |
| :--- | :--- | :--- | :--- |
| `0 ~ 4` | `move`（铁靴行进） | `#2ea043` 绿 | 通过 `walkOverlap(a, b, 5, 12)` 计算位移：正重叠 `× 1.0 * stridePx`，负重叠 `× 0.7 * stridePx * moveBackMult`。 |
| `5 ~ 6` | `parry`（骨锯架盾） | `#388bfd` 蓝 | 处于该扇区且满足 `grabbing && (Math.abs(omega) < 0.8 || timeInSectorMs <= 150)`，则 `isParrying = true`（若马达自动转过通常不触发招架，必须玩家手动按住/停稳才算主动弹反）。 |
| `7 ~ 8` | `attack`（链锯处刑） | `#da3633` 红 | 1. **顺劈**：`dir === +1` 越过 `7.0` 且上一击非红区短间隔触发，基础伤害 `12`。<br>2. **鬼畜电锯**：越过 `7.0`（或贴片副线 `7.5`），`lockMs = 50`，基础伤害 `6`。<br>3. **逆向拔刀**：当在红区推进到 `T_peak >= 7.8`（标记 `sawEmbedded = true`）后，逆向拉回越过 `6.2`（或 `T <= 6.2`）时触发，消耗 `sawEmbedded` 标记，造成基础伤害 `30` + 破盾！ |
| `9 ~ 11` | `discharge`（伽伐尼散热） | `#8957e5` 紫 | 1. 进入该区间时冷却速度为正常的 `3.0` 倍。<br>2. 正向越过 `9.0`（从红区进入紫区）时若 `heat >= 0.75 && heat < heatMax`（正常上限 `1.0`），立即清空 `heat = 0` 并触发【过载尸电爆发】（`45` 伤 + `1.0s` 麻痹）。 |

#### (2) 摩擦过热（Heat）与烧断状态机
```ts
export interface HeatState {
  heat: number;           // 当前热量 0.0 ~ maxHeat (默认 1.0，超导尸油贴片为 1.2)
  maxHeat: number;
  burnoutUntilMs: number; // > nowMs 表示处于 1500ms 肌腱烧断硬直
}
```
- **升温（在红区 `frameIndex ∈ {7, 8}` 搓动时）**：
  $$\Delta H_{\text{gain}} = |\Delta \theta| \times 0.16$$
  （约在红区来回搓动 `6.25 rad`，即高频往复约 `1.6~2.0 秒` 达到 `1.0` 烧断阈值；`0.75` 甜点区约 `1.2 秒` 即可攒满。）
- **降温（随时间 `dt` 衰减）**：
  - 在 `discharge`（`9~11` 格）紫区：$\Delta H_{\text{cool}} = 0.75 \cdot \Delta t$
  - 在其它非红区（`0~6` 格）：$\Delta H_{\text{cool}} = 0.25 \cdot \Delta t$
  - 在红区静止按住不搓时仅极慢降温：$\Delta H_{\text{cool}} = 0.05 \cdot \Delta t$
- **烧断判定**：一旦 `heat >= maxHeat`，立即设置 `heat = maxHeat`、`burnoutUntilMs = nowMs + 1500`，锁定红区伤害与逆向拔刀，直至冷却结束 `heat = 0`。

---

### 2.3 敌人 AI 与战斗状态机（`src/combat/enemy.ts`）

```ts
export type EnemyId = 'penitent' | 'shield_knight' | 'executioner';

export type EnemyPhase =
  | 'approaching'   // 向僵尸逼近
  | 'idle_ready'    // 处于攻击距离内，等待技能 CD
  | 'windup_melee'  // 头顶黄条近战蓄力（可蓝区弹反）
  | 'windup_aoe'    // 地面圣火红圈蓄力（不可格挡，必须后撤离开）
  | 'channel_heal'  // 圣光回血吟唱（Wave 2，累计受40伤或紫电可打断）
  | 'stunned'       // 被弹反/麻痹眩晕（易伤）
  | 'vulnerable';   // Boss 圣火后拔锤硬直（易伤）

export interface EnemyState {
  id: EnemyId;
  name: string;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  x: number;
  attackRangePx: number; // 僵尸可命中该敌人的最大水平距离
  phase: EnemyPhase;
  phaseElapsedMs: number;
  phaseDurationMs: number;
  aoeZone: { centerX: number; halfWidth: number } | null;
  vulnMult: number;       // 易伤倍率（常规 1.0，弹反晕 1.5，Boss硬直 1.25）
  healInterruptAccDmg: number;
  comboPatternIdx: number; // 用于 Boss 二连锤计数
}
```

#### 三波数值与交互表
| 波次 | 敌人名称 | HP / Shield | 核心状态循环 | 反制手段（对应搓盘手势） |
| :--- | :--- | :--- | :--- | :--- |
| **Wave 1** | 教廷苦修者 | `200 / 0` | 接近 -> 每 `3.5s` 蓄力 `800ms` 挥锤（`15` 伤） | **按停蓝区（`5~6` 格）触发【完美弹反】**：免伤 + `1.5s` 眩晕（`1.5x` 易伤）+ 降热 `0.3` |
| **Wave 2** | 圣银重盾卫 | `380 / 100` | 带 `100` 盾接近 -> 蓄力锤（`18` 伤）；破盾后每 `5s` 吟唱 `2.5s` 回血（`+20 HP/s`） | **先推过 `8` 格再猛拉回 `6` 格【逆向拔刀】**：一击破盾；破盾后**狂搓红区或放紫电**打断回血 |
| **Wave 3** | 断头台处刑官（Boss） | `750 / 0` | **二连重锤**（2次 `700ms` 蓄力，每次 `18` 伤）-> **地面红圈圣火**（僵尸当前位置 `±70px`，`1000ms` 后 `35` 伤）-> **拔锤硬直** `2500ms`（`1.25x` 易伤） | 重锤用**蓝区弹反**；看到地面红圈必须**逆搓 `0~4` 格太空步倒退**逃出红圈；硬直期全力贴脸狂锯+紫电爆发 |

#### 真实攻击距离判定
- 在水平像素坐标中，敌人站位在僵尸右侧（`enemy.x > zombie.x`）。
- 近战有效判定：`const dist = enemy.x - zombie.x; const inRange = dist <= layout.attackRangePx;`（其中 `attackRangePx ≈ 0.36 * layout.Hz` 左右，随画布缩放自适应，与僵尸伸出骨锯的视觉长度完全一致）。
- 若 `!inRange`：顺劈、电锯、逆向拔刀均判定为“挥空”（飘灰色 `MISS/空挥` 小字，无伤害、无受击闪白）。

---

### 2.4 黑胶采样贴片修正器（`src/combat/roguelike.ts`）

```ts
export type SpliceId =
  | 'double_edge_saw'     // 双刃链锯片：新增 7.5 副判定线
  | 'barbed_soul_hook'    // 倒刺夺魂钩：拔刀伤害×2 + 吸血12
  | 'seam_arc_splice'     // 交界电弧贴片：9.0 边界来回搓每次触发 15 伤闪电链
  | 'recoil_spring_boots' // 反冲弹簧靴：倒退速度 +80%，躲开攻击后下一刀×3
  | 'charged_iron_maiden' // 带电铁处女：弹反直接充能至 85% 并自动放一次紫电
  | 'superconduct_oil';   // 超导尸油：heat 上限 1.2，heat>=0.5 时全斩击伤害 +50%

export interface SpliceModifiers {
  hasSecondSawLine: boolean;       // 7.5 判定线
  ripDamageMult: number;           // 默认 1.0 -> 2.0
  ripHealHp: number;               // 默认 0 -> 12
  seamArcEnabled: boolean;         // 9.0 交界往复小闪电
  backstepMult: number;            // 默认 1.0 -> 1.8
  dodgeCritBuff: boolean;          // 躲避后赋予下次顺劈/拔刀 3.0x
  parryAutoDischarge: boolean;     // 弹反自动充能放紫电
  maxHeat: number;                 // 默认 1.0 -> 1.2
  highHeatDamageMult: number;      // 默认 1.0 -> 1.5 (当 heat >= 0.5)
}
```

---

## 3. 四阶段文件改动与验证计划

### Stage 1：操控重塑与四扇区过热底座
- **涉及文件**：
  - `src/config.ts`：新增马达角速度 `MOTOR_RAD_PER_S`、四扇区帧边界、过热参数常量。
  - `src/input/turntable-input.ts`：放开下半屏全区抓盘、实现水平+切向混合推拉算法、接入 `wheel` 触控板输入。
  - `src/core/game-state.ts`：新增 `tickMotor(state, dt, now)`、`heat` 状态与烧断锁定、四扇区动作事件分发（`ActionEvent[]`：`slash`/`saw`/`rip`/`discharge`/`burnout`）以及 `isParrying` 状态计算。
  - `public/scratch-processor.js` / `src/audio/audio-engine.ts`：增加抓盘瞬间静默对齐机制，保证马达自转时安静放伴奏、按下立刻零跳变搓盘。
  - `src/render/turntable-view.ts`：绘制绿/蓝/红/紫四色扇区、中心温度环与 75% 甜点刻度。
  - `src/main.ts`：剥离 Day 2 `JUDGE_POINTS` 与抢拍惩罚逻辑，接通马达循环。
- **验证方法**：
  - **单元测试**：补充 `game-state.test.ts` 验证马达自转角速度、红区加热、75% 紫区清空放电、100% 烧断锁定、8->6 逆向拔刀判定。
  - **人工手感试玩**：浏览器实测鼠标/触屏/触控板在下半屏左右推拉的跟手度与“攒热->切紫电”的爽感。

### Stage 2：真战场与 3 波机制敌人 AI
- **涉及文件**：
  - `src/combat/enemy.ts`（新增）：3 波敌人配置、状态机 `tickEnemy()`、距离判定、玩家受击/弹反结算、破盾/打断回血/红圈判定。
  - `src/render/renderer.ts` & `src/render/zombie-frames.ts`：绘制距离位置、敌人剪影、头顶黄光蓄力条、白盾条、绿光回血特效、地面红圈预警倒计时与僵尸血条。
- **验证方法**：
  - **单元测试**：`enemy.test.ts` 验证 Wave 1 蓝区弹反免伤眩晕、Wave 2 白盾免伤及拔刀破盾、Wave 3 红圈不可格挡与倒退躲避。
  - **人工战斗试玩**：完整手打打通 Wave 1 -> Wave 2 -> Boss 3 波战斗。

### Stage 3：波间肉鸽「黑胶贴片 3 选 1」
- **涉及文件**：
  - `src/combat/roguelike.ts`（新增）：6 张贴片定义、随机 3 选 1 抽牌逻辑、修正器聚合 `computeModifiers(equipped)`。
  - `src/core/game-state.ts` & `src/combat/enemy.ts`：接入 `SpliceModifiers`（`7.5` 副判定线、`9.0` 交界小闪电、拔刀吸血、弹反紫电、高温增伤、躲避蓄势暴击）。
  - `src/render/splice-picker.ts`（新增）：Canvas 内自适应横竖屏的 3 选 1 卡片浮层（支持点击/触摸选择）与转盘贴片视觉标记。
- **验证方法**：
  - **单元测试**：`roguelike.test.ts` 验证 6 张贴片各自修正器计算与不重复抽样。
  - **人工构建试玩**：验证选牌流程及“接缝搓盘 / 双刃连斩”等流派涌现效果。

### Stage 4：视听反馈打磨与完整闭环
- **涉及文件**：
  - `src/audio/combat-sfx.ts`（新增）：Web Audio 合成 5 种战斗音效（弹反金属声、弹刀声、破盾碎裂声、紫电爆鸣声、烧断泄气声），接至 `AudioEngine` 的 `master` 压缩器。
  - `src/render/vfx.ts`（新增）：唱针火花粒子池、紫电折线闪电绘制、破盾/飙血粒子与受击反馈动画。
  - `src/render/combat-hud.ts`（新增/替换 `slice-hud.ts`）：波次标题、敌人状态提示、已装贴片徽章、最终胜负统计面板（总耗时/最高连斩/弹反/拔刀/紫电次数/CC BY 4.0 署名）及一键重开。
- **验证方法**：
  - **全自动回归**：`npm test` 与 `npm run build` 零报错；验证横屏（1280×720）与竖屏（390×844）下选牌浮层与结算面板无溢出；验证 `AudioEngine.peakDbfs < 0`。
  - **最终人类体验验收**：完整游玩一局（60–90 秒），确认从操控手感、见招拆招到肉鸽爆杀的完整爽感闭环。

---

## 4. 决定性假设与待验证项
- **假设 1（已从代码核实并待实测）**：水平位移映射 $\Delta\theta = \frac{\Delta x}{0.45 R}$ 在 390px 手机竖屏与 1280px 桌面屏下灵敏度需在 Stage 1 人类试玩时做微调确认（可能需要为桌面鼠标与移动端触屏设置轻微不同的灵敏度或确认统一手感度）。
- **假设 2（需在 Stage 1 验证）**：`ScratchProcessor` 在马达释放态（`!grabbing`）下不发出搓盘杂音、但在再次抓盘（`onGrab`）时需静默同步当前 `T` 对应的采样位置，避免马达推进半圈后按下手指产生“嘟”的一声跳变杂音。
