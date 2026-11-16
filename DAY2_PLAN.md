# Day 2 计划：Necro-Jockey 30 秒垂直切片

规划方：Kiro。本文件只是规划，今天不执行任何一步。
基线：`exec/necro-jockey-day1` @ `a2135b8`（锁帧相关代码最后一次改动在 `d24c71d` T16）。
Day 1 状态：自动验收 A1–A4 两轮复核通过，`npm test` 22/22；用户试玩判定手感通过。

## 0. Day 2 目标与总验收

做一个完整的 30 秒切片，用来判断最终效果。只做切片，不加新内容种类。

| 编号 | 验收项 | 通过标准 |
|---|---|---|
| B0 | 核心手感没被破坏 | 见 §4「核心回归门」，全部满足 |
| B1 | 音乐 | 1 首真实音乐完整播放 30 秒；搓盘音效仍跟转盘同步（音画偏差 < 0.12 帧，同 Day 1 R6）；命中判定用的歌曲时钟误差 p95 ≤ 5ms |
| B2 | 分数、连击、打击感 | 每次命中同一帧出现：伤害数字 + 命中音效 + 分数/连击变化；`drawP95 ≤ 4ms` |
| B3 | 一波内节奏变化 | 30 秒分 4 段，每段要求的操作和节拍密度不同，画面上能看出当前段落 |
| B4 | 胜负结算 | 30 秒结束必出「胜」或「败」结算；同一输入序列结果确定；`auto=round-good` 必胜、`auto=round-idle` 必败 |
| B5 | 人类 30 秒试玩 | 用户玩一局，判断「能不能看出最终效果」。这一项只能人判 |

## 1. 明确不做

第二只僵尸、Boss、额外扇区或圆环交互、三轨切针、唱片切换、多首歌或选歌、肉鸽切片、
标题页/菜单/设置页、存档、排行榜、网络请求、外部 API、分析统计、终稿美术、唱片马达自转、松手惯性、摩擦发热玩法。

另外两条护栏：

- 不做任何会推迟帧显示的打击感效果，例如 hit-stop（命中停顿）或慢动作。转盘到帧 1:1 是 Day 1 验证过的核心，停顿会直接破坏它。
- 不改锁帧参数：`lockMs = 50`、`boundary = 7`、`framesPerRevolution = 12`、`ANIM_FPS = 6`、`INTERP_MAX_GAP_MS`、`LOCK_EPS_MS` 都保持原值。
- Day 1 复核留下的非阻塞观察（390px 竖屏提示截断、竖屏僵尸比例偏大、HUD 挡锯片）不在本轮范围内，除非你另外要求。新增的 UI 本身必须在 390×844 下不截断。

## 2. 已拍板的决定

| 编号 | 问题 | 决定 |
|---|---|---|
| D1 | 音乐 | 用户给了 4 首候选，Kiro 选定 **In a Heartbeat**（Kevin MacLeod），理由和使用方式见 §2.1 |
| D2 | 候选性质「frameIndex 永远在 [0, WALK_FRAMES) 内」与设计矛盾 | 用户同意按默认改：`frameIndex ∈ [0, FRAMES_PER_REV)`，另加「x 只在行走段移动」（见 P3）。原因：`WALK_FRAMES = 6` 只是行走段，第 6–11 帧是挥砍段，第 7 帧是判定帧 |
| D3 | 安装 Java 和 TLC | 用户已同意。V 阶段开工时安装，今天不装：Java 用 `brew install openjdk@21`；`tla2tools.jar` 固定一个版本，把 sha256 记进 `verification/tools.lock`，jar 放在 `verification/.tools/`，不进仓库。statechart 工具首次运行也要联网（它用 mise 装依赖），同样在这项同意范围内 |
| D4 | 节奏变化怎么落地 | 用户确认：§5 S03–S04 的「4 段 + 节拍判定」方案，段落按小节划分（见 §2.1） |
| D5 | 一局怎么开始 | 用户确认：第一次抓住唱片时开始 30 秒倒计时和音乐，不另做开始页 |
| D6 | 形式化验证由谁做 | 用户确认：Kiro 做（TASKBOOK「下一步」第 2 条）。verify skill 放在 `.kiro/skills/verify-lock-frame/SKILL.md`，agy 可以读和运行，但不能修改 |

### 2.1 选曲：In a Heartbeat

四首候选的数据来自 incompetech 官方曲目元数据（`incompetech.com/music/royalty-free/pieces.json`）：

| 曲目 | BPM | 时长 | 官方描述的风格 | 16 小节时长 | 30 秒能放下几小节 |
|---|---|---|---|---|---|
| **In a Heartbeat** | 130 | 3:38 | 工业舞曲，快、硬、凶 | **29.54s** | 16.25 |
| Club Diver | 140 | 2:26 | 欧陆俱乐部 + 工业吸血鬼，暗黑律动 | 27.43s | 17.5 |
| Chase Pulse | 135 | 1:57 | 低音区匀速推进，一直不停 | 28.44s | 16.9 |
| Pop Goes the Weasel | 108 | 1:09 | 弦乐恐怖童谣，结尾有八音盒 | 35.56s | 13.5 |

选 In a Heartbeat 的理由：

1. **16 小节正好约 30 秒。** 130 BPM 下 1 小节 = 1.846 秒，16 小节 = 29.54 秒，4 个段落各 4 小节（7.38 秒），段落切换都落在小节线上。其他三首都会让段落切在小节中间，或者 30 秒里剩半截小节。
2. **1 小节约等于转盘自然速度的 1 圈。** Day 1 的 `ANIM_FPS = 6` 下 1 圈是 2 秒，也就是 1 刀，和 1.846 秒很接近。玩家按自然手速正搓，基本就是每小节一刀，不用改核心参数就能对上拍。
3. **Baby Scratch 和 16 分音符接近。** 130 BPM 的 16 分音符是 8.67 Hz，Day 1 锁帧连斩的往复是 9.25 Hz，连斩段听起来会像在跟着打 16 分。
4. **曲风合适。** 快、硬、凶，最能压住「单调」；3:38 的长度可以从中挑出最激烈的 30 秒。

落选原因：Chase Pulse 官方描述就是「匀速、一直不停」，正好是要去掉的单调感。Club Diver 是备选第一，30 秒放 17.5 小节，段落切分会乱一点，如果 In a Heartbeat 试听后不合适就换它。Pop Goes the Weasel 是 108 BPM 的弦乐，打击点不清楚，判拍和搓盘音色都更难做。

使用方式：

- **授权**：incompetech 的曲目按 CC BY 4.0 授权，需要署名。署名文字写进 `public/audio/LICENSE.md` 和 `DELIVERY-day2.md`，并在结算浮层底部用小字显示（S07）。
- **文件（已到位）**：用户已提交 `public/audio/in-a-heartbeat.mp3` 和 `public/audio/LICENSE.md`（提交 `fb83205`）。这是官方原文件，未剪辑：320kbps，44.1kHz 双声道，时长 217.91 秒，sha256 `0e39d5aea608dea7b3ca041c1999d33db98f0747b9062eac1757bb299b95b7e9`。S01 直接使用，不再下载，也不改这两个文件。
- **截取 30 秒（已定）**：用户试听后选定从第 41 小节开始，这是全曲能量最高的 16 小节。按 130 BPM 计算，名义偏移为 `EXCERPT_OFFSET_S = 40 × 240 / 130 = 73.846` 秒（1:13.85），播到 103.846 秒（1:43.85）。其中 16 小节到 103.385 秒结束，后面约 0.46 秒是收尾余量。不剪文件，播放时用 `AudioBufferSourceNode.start(when, EXCERPT_OFFSET_S, 30)`。
- **对拍**：mp3 解码有编码器延迟（约几十毫秒），曲子的第 1 拍也未必正好在 0 秒，所以 73.846 只是名义值。S01 要对解码后的音频在 73.846 秒附近做起音检测，测出第 41 小节第 1 拍的实际位置，误差 ≤ 5ms，再把实测值写进 `EXCERPT_OFFSET_S`。谱面拍点从这个实测值起按 130 BPM 推算。

## 3. 阶段 V：锁帧规则形式化验证（先做，切片的前置条件）

流程参考 pstack 的 `create-formal-verification-skill` 和 `statechart` 两个 skill。
验证对象：`src/core/game-state.ts` 的 `applyRotation` 命中判定，加上 `src/core/timeline.ts` 的 `crossingLines`。
工具选 TLA+/TLC：问题是「任意顺序的输入样本下，锁帧是否会多算、漏算」，适合用模型检查器穷举一个小模型。

阶段 V 的提交前缀为 `V0x:`，只新增 `verification/`、`.kiro/skills/verify-lock-frame/` 和 `package.json` 里的 `verify` 脚本，不改 `src/`。

### V01 建立代码与模型的对照表

- 产出：`verification/lockframe/MAPPING.md`。
- 内容：模型里的每个变量、常量、动作都对应到一个可以打开的代码位置（文件 + 函数）。
  - 变量用仓库真名：`theta`、`T`、`frameIndex`、`x`、`xMin`、`xMax`、`lastHitTime`、`lastSampleTime`、`hitTimes`、`hitsNormal`、`hitsCrit`、`grabbing`。
  - 常量：`lockMs`（`BONE_SAW_SECTOR.keyframeHitboxes[0].lockMs`）、`boundary`、`framesPerRevolution`、`WALK_FRAMES`、`INTERP_MAX_GAP_MS`。
  - 动作及其对应代码：
    - `BeginGrab`：`main.ts` 里的 `onGrab`，调用 `beginGrab`。
    - `ApplyRotation`：`main.ts` 里的 `onSample`，每个 coalesced 样本调用一次 `applyRotation`。
    - `Release`：`main.ts` 里的 `onRelease`。
    - `SetBounds`：`main.ts` 里的 `resize`，调用 `setBounds`。
- 原子性：一次 `applyRotation` 调用在 JS 里同步执行完，所以在模型里是一个不可分的步骤。`ApplyRotation` 只在 `grabbing` 为真时可以发生，因为 `turntable-input.ts` 只在抓取期间发样本。
- 验收：对照表里没有找不到代码位置的条目；Kiro 自查一遍，确认每个动作的执行顺序与代码一致（先更新 `theta`/`T`/`frameIndex`，再更新 `x`，再按顺序处理越线，最后写 `lastSampleTime`、剪枝 `hitTimes`）。

### V02 写 TLA+ 模型

- 产出：`verification/lockframe/LockFrame.tla`、`LockFrame.cfg`。
- 抽象方式（每条都要写进模型注释和报告）：
  - 角度离散化：`theta` 用整数 tick 表示，1 tick = 1/Q 帧，默认 Q = 2，所以「恰好停在判定线上」和「停在两线之间」两种位置都能到达。`T` 与 `theta` 同单位，`frameIndex = floor(T/Q) mod 12`，用正模，和 `frameIndexOf` 一致。
  - 每个样本的 `dTheta ∈ [-MaxStep, MaxStep]`，`MaxStep` 大于 1 圈，用来覆盖一个样本里跨越多条判定线的情况。
  - 时间用整数毫秒。每个样本的时间间隔 `dt` 可以取 0、1…`INTERP_MAX_GAP_MS + 1`。是否允许时间倒退（`dt < 0`）由开关 `ALLOW_BACKWARD_TIME` 控制，默认打开跑一次。
  - 常量按比例缩小，控制状态数：`lockMs = 2`，`INTERP_MAX_GAP_MS = 4`（保持 2 倍关系），1 秒窗口缩到 `WINDOW_MS = 8`。真实比例 50 : 100 : 1000 没有保留。报告里要说明为什么各条性质不依赖这个比例。
  - 插值时刻 `tc`：模型不计算浮点插值。可以插值时（`canInterp` 成立），`tc` 在 `[lastSampleTime, time]` 内非确定地取整数，并且同一样本里按越线顺序不递减；不能插值时 `tc = time`。这个抽象比真实代码宽，模型能通过就覆盖了真实插值。「真实插值确实落在这个区间内且有序」这一前提由 V05 的测试保证。
  - `LOCK_EPS_MS`：模型里时间是整数，`1e-6` 的容差不起作用，判定写成 `tc - lastHitTime < lockMs`。浮点边界（Q1）靠已有的 T16 单元测试覆盖。
  - 哨兵值：`lastHitTime = -Infinity` 和 `lastSampleTime = NaN` 用模型里的哨兵值表示。
  - `SetBounds` 非确定地选新的 `xMin ≤ xMax`。这个前提来自 `layout.ts` 第 49 行：`xMin > xMax` 时会被设为 `xMin = xMax`。
  - 用 `CONSTRAINT` 限制 `|theta|` 和 `time` 的上界，保证 TLC 能跑完。
- `Next` 写成各动作的析取，并加上终止动作，避免 TLC 报假死锁。
- 验收：`LockFrame.cfg` 上 TLC 能跑完，单 worker 时间 ≤ 60 秒，报告里写明状态数。

### V03 性质（全部写成 INVARIANT 或 PROPERTY）

| 编号 | 名称 | 大白话 | 坏了的后果 |
|---|---|---|---|
| P1 | `OneHitPerCrossing` | 同一次越线最多算一次命中；同一条判定线不会连续两次同向越线；每条线的净越线次数等于 `[T ≥ line] − [T₀ ≥ line]` | 手指停在线上抖动或停在线上再继续搓时，一刀被算成两刀 |
| P2 | `NoLostHit` | 能插值的样本里，如果某次越线的 `tc` 与上次命中相隔 ≥ `lockMs`，这次越线一定产生命中 | 连斩被吞，Day 1 F1 那种问题回来 |
| P3 | `FrameInRange` + `WalkOnlyMovesX` | `frameIndex ∈ [0, 12)`；x 只在样本与行走段 `[0, WALK_FRAMES)` 有重叠时移动（按 D2 修正后的写法） | 帧图越界或画错帧；挥砍时僵尸滑动 |
| P4 | `XInBounds` | 包括窗口缩放之后，任何时刻都满足 `xMin ≤ x ≤ xMax` | 僵尸出屏，棘轮离合失效 |
| P5 | `HitTimesOrdered` + `HitTimesWindowed` | `hitTimes` 严格递增；每次 `applyRotation` 返回后，所有元素都在 `(time − 1000, time]` 内（模型里窗口为 `WINDOW_MS`） | 命中率读数错，Baby Scratch 验收失真 |
| P6（新增候选） | `MinHitGap` | 相邻两次命中的 `tc` 相差至少 `lockMs`。这条就是锁帧规则本身，你给的候选里没有，建议加上 | 锁帧失效，命中率超过约 20 次/秒 |

预计会出现的两个反例。它们需要你来定是「设计如此」还是 bug，Kiro 只报告，不改代码：

- **P2 宽版本**：如果去掉「能插值」这个前提，`dt > INTERP_MAX_GAP_MS` 的样本里所有越线都取 `tc = time`，同一样本只有第一次越线能命中。这是 design.md §3.2 的写法。计划里两个版本都写：窄版本作为正式性质，宽版本单独跑，结果写进报告。
- **P5 的上界**：如果 PointerEvent 时间戳倒退（`dt < 0`），旧的 `hitTimes` 元素可能大于当前 `time`。`ALLOW_BACKWARD_TIME` 打开时可能出现这个反例。真实浏览器里同一指针的时间戳一般单调，但报告要写清楚。

### V04 每个性质都要在故意改坏的变体上抓到一次

- 产出：模型里加常量 `MUTANT`，每个变体一个配置文件 `verification/lockframe/mutants/M*.cfg`；同时为每个变体写一个对真实代码的补丁 `M*.patch`，供 V05 使用。

| 变体 | 改坏的地方（对应真实代码） | 必须失败的性质 |
|---|---|---|
| M1 | `crossingLines` 区间改成两端闭合（`kStart` 用 `ceil` 代替 `floor + 1`） | P1 |
| M2 | 被锁帧跳过的越线也更新 `lastHitTime` | P2 |
| M3 | `frameIndexOf` 去掉正模，只用 `%` | P3 `FrameInRange` |
| M4 | x 的移动改成 `b − a` 而不是 `walkOverlap` | P3 `WalkOnlyMovesX` |
| M5 | 去掉 `applyRotation` 里 x 的 clamp | P4 |
| M6 | 删掉 `hitTimes` 剪枝 | P5 `HitTimesWindowed` |
| M7 | 命中时不更新 `lastHitTime` | P5 `HitTimesOrdered` |
| M8 | 删掉锁帧的 `continue` | P6 |

- 验收：基线配置下，所有正式性质通过，或者只在 V03 列出的预计反例上失败；每个变体都恰好让表里那条性质失败，并给出反例路径。任何一个变体没被抓到，就修模型，不修变体。

### V05 模型到真实代码的桥：一致性测试

模型里写的是模型，不是代码。需要一层测试证明真实代码也满足同样的性质，并且改坏真实代码时测试会失败。

- 产出：`verification/lockframe/conformance.test.ts`（vitest）。
  - 用仓库已有的 `mulberry32`（`src/audio/sample-gen.ts`）生成带种子的随机样本序列，覆盖这些情况：恰好停在线上、单个样本跨多圈、`dt` 大于 `INTERP_MAX_GAP_MS`、正反交替、`setBounds` 穿插。
  - 在真实 `applyRotation` 的浮点结果上检查 P1–P6。
  - 检查插值前提（也就是 V02 的抽象假设）：`tc ∈ [lastSampleTime, time]`，同一样本内 `tc` 按越线顺序不递减。
- `npm test` 默认会收集这个文件。这只是新增测试，Day 1 原有的 22 个测试不改。
- 验收：在当前代码上通过；依次对真实代码打上 M1–M8 的补丁，每个补丁都让这个测试失败；撤销补丁后恢复通过。

### V06 一条命令重跑

- 产出：`verification/run.sh`，以及 `package.json` 里的 `"verify": "bash verification/run.sh"`。这只是新增脚本，不新增依赖。
- `npm run verify` 依次执行：
  1. 检查 Java 和 `tla2tools.jar`，并核对 sha256。缺少时打印安装说明后退出，不自动联网。
  2. 跑基线配置。
  3. 跑 M1–M8，并断言每个变体都在预期的性质上失败。
  4. 跑一致性测试。
- `npm run verify -- --mutate-code`：在干净的工作区上依次 `git apply` 每个补丁，跑一致性测试，再 `git apply -R` 撤销补丁。工作区不干净时拒绝执行。
- 验收：全部通过时退出码为 0；任何一项不符合预期时退出码非 0，并打印是哪一项。总时长 ≤ 2 分钟。

### V07 状态图、报告和 verify skill

- `verification/lockframe/chart.mmd`：按 statechart skill 的方法生成的 Mermaid 状态图，用玩家能看懂的话标注，不出现变量名。约 20 条箭头以内。
  - 状态示例：「没抓唱片」「搓盘中·锁帧冷却」「搓盘中·可以出刀」。
  - 箭头示例：「你正搓越过第 7 帧线 [冷却已过] → 普通命中」「你反搓越线 → 暴击」「越线但还在冷却 → 不算」「你松手」「窗口改变大小」。
  - statechart 工具如果因为 D3 没装上，就用 TLC 的状态导出手工整理，并在图上注明是手工整理的。
- `verification/lockframe/REPORT.md`，用大白话写：
  - 每条性质一句话，加上坏了的后果；
  - 用了什么工具、为什么选它，边界和常量，状态数；
  - 每个反例用代码里的名字写成几步操作；
  - 明确不覆盖的范围：浮点插值本身（靠 V05 测试）、`turntable-input.ts` 的角度计算和死区、`hitsPerSecond` 在另一个 `now` 下的读数、渲染、音频、真实比例 50 : 100 : 1000。
- `.kiro/skills/verify-lock-frame/SKILL.md`：
  - frontmatter 包含 `name`，以及写明使用时机的 `description`。
  - 覆盖记录写到文件和函数：`game-state.ts` 的 `createGameState`、`beginGrab`、`setBounds`、`applyRotation`；`timeline.ts` 的 `crossingLines`、`frameIndexOf`、`thetaToT`、`walkOverlap`；`sector.ts` 的 `BONE_SAW_SECTOR`；`config.ts` 的 `WALK_FRAMES`、`INTERP_MAX_GAP_MS`、`LOCK_EPS_MS`；`main.ts` 的 `onGrab`、`onSample`、`onRelease`、`resize`；`layout.ts` 的 `xMin ≤ xMax` 保证。
  - 同步 commit：写 V 阶段完成时确认过的真实哈希，不留占位符。说明只有在确认模型仍然描述新 commit 的代码之后，才能把它往前移。
  - 写清楚怎么判断一个改动是否碰到被验证的代码（`git diff <同步 commit> -- <覆盖文件>`）、怎么跑 `npm run verify`、怎么区分真 bug 和建模错误（把反例在真实代码上复现一遍，复现不了先怀疑模型），以及有意改动时怎么同步模型。
  - 告诉读者用 `/statechart` skill 解读结果。只写这个名字，不抄它的命令和路径。
- 验收：按 skill 走一遍真实代码上的破坏演练（例如打 M1 补丁），skill 能抓到；撤销后恢复原状。V 阶段结束时 Kiro 把结果交给你：验证了什么、边界、发现了什么、怎么重跑、不覆盖什么。

**V 阶段的关口**：如果发现预计反例以外的真实违反，S 阶段里碰到核心代码的步骤全部暂停，等你裁定。只碰新文件的步骤（S01、S03、S04 的纯函数部分）可以继续。

## 4. 核心回归门（S 阶段每一步都要过）

1. `src/core/game-state.ts`、`src/core/timeline.ts`、`src/record/sector.ts` 的判定参数和 `applyRotation` 的行为不改。新玩法只读 `applyRotation` 返回的 `HitEvent[]`，写在新目录 `src/slice/` 里。
2. 如果确实需要改被覆盖的文件，先写进 `open-questions.md` 等 Kiro 裁定，改完必须跑 `npm run verify`，并按 skill 同步模型。
3. 每一步提交前：
   - `npm test` 全过（Day 1 的 22 个 + 新增）；
   - `npm run build` 零错误；
   - `npm run verify` 通过；
   - `auto=forward` 仍是 T=36、3 次普通命中、x = xMax；
   - `auto=reverse` 仍是 T=6、1 普通 + 1 暴击；
   - `auto=baby` 往复第 1.0–3.0 秒读数仍为 18–19、最终 28/28；
   - 软件段延迟 p95 ≤ 33ms，`drawP95 ≤ 4ms`，音画偏差 < 0.12 帧。

## 5. 阶段 S：30 秒切片

先由 Kiro 把本节写成正式 spec，再交给 agy 按顺序执行。每步一个提交，前缀 `D2-Sxx:`。下面的数值都是默认值，写 spec 时可以再调。

### S00 Kiro：正式 spec 和规则更新（等你确认本计划之后）

- 新建 `.kiro/specs/necro-jockey-slice-day2/` 下的 `requirements.md`、`design.md`、`tasks.md`。
- 新建 `.kiro/steering/necro-jockey-day2.md`。它要替换 Day 1 的部分禁令：Day 2 允许 1 个音乐文件、受击桩破坏值、画布内结算浮层。其余 Day 1 禁令保留。
- 更新根目录 `AGENTS.md` 的必读文件路径。
- 验收：spec 里每条需求都能对应到 §0 的 B0–B5；tasks.md 列出允许安装的包（预计为零新包）。

### S01 音乐播放和歌曲时钟

- 使用已提交的 `public/audio/in-a-heartbeat.mp3` 和 `public/audio/LICENSE.md`（`fb83205`，不改这两个文件），新增 `src/audio/song.ts`。
- 歌曲时钟用 `AudioContext.getOutputTimestamp()` 把 `performance.now()` 换算到歌曲时间，用来对齐 `HitEvent.time`（`tc` 在 `performance.now` 时间域）。另做一个假时钟实现，给单元测试和 `auto` 模式用，因为没有用户手势时音频不会启动。
- 原来的程序化循环伴奏去掉，M 键改为静音音乐。
- 验收：
  - 第一次抓唱片时音乐从 `EXCERPT_OFFSET_S` 开始，30 秒时停止；
  - 加载前核对 mp3 的 sha256 与 §2.1 一致；
  - 起音检测得出的第 41 小节首拍实际位置与 `EXCERPT_OFFSET_S` 相差 ≤ 5ms；
  - 30 秒内歌曲时钟与 `ctx.currentTime` 的换算误差 p95 ≤ 5ms，数值显示在 debug HUD；
  - 核心回归门通过。

### S02 搓盘音效跟音乐同调

- 搓盘音色改为从同一首歌里截取的一小段（或同调的程序化音色）。读指针仍由 `T` 驱动，worklet 机制不变（`setTarget(T)`）。
- 抓盘时音乐压低约 6dB，松手恢复。
- 验收：音画偏差 < 0.12 帧（同 R6）；音乐、搓盘音效和命中音效同时响时不爆音，峰值 < 0 dBFS；人工试听由你确认。

### S03 段落和谱面数据

- 新增 `src/slice/chart.ts`，纯数据加纯函数：BPM = 130、首拍偏移（S01 实测值）、`EXCERPT_OFFSET_S`、4 个段落，以及每段的拍点列表。

| 段落 | 小节（时间） | 要求 | 判拍点 |
|---|---|---|---|
| ① 开路 | 第 1–4 小节（0–7.4s） | 正搓命中 | 每小节第 1 拍（约每 1.85 秒一刀，接近自然手速） |
| ② 倒带 | 第 5–8 小节（7.4–14.8s） | 受击桩「上甲」：只有反搓暴击能造成伤害，正搓命中显示「格挡」 | 每小节第 1、3 拍 |
| ③ 连斩 | 第 9–12 小节（14.8–22.2s） | Baby Scratch 段：不判拍，连续命中间隔 ≤ 120ms 算连斩链，伤害 ×2 | 不判拍 |
| ④ 收尾 | 第 13–16 小节（22.2–29.5s），之后到 30s 为收尾余量 | 正反都可以 | 每小节第 1、3 拍，最后一小节每拍 |

判拍点按小节而不是按 4 分音符设：正搓一刀要转一整圈，130 BPM 下每拍 0.46 秒出一刀需要约 4 倍自然手速，玩家做不到。

- 验收：单元测试覆盖段落边界、拍点生成、首拍偏移；画面上方显示当前段落名和进度条，390×844 下不截断。

### S04 判定、分数和连击

- 新增 `src/slice/scoring.ts`，全部是纯函数。
  - 判定：命中的歌曲时间与最近拍点相差 ±40ms 内为 Perfect，±90ms 内为 Good，其余为「抢拍」。拍点过了 90ms 还没有命中，记为 Miss。
  - 分数 = 伤害 × 判定倍率（Perfect 1.5 / Good 1.0 / 抢拍 0.5）× 连击倍率（每 10 连击 +0.1，上限 2.0）。
  - Perfect 和 Good 让连击 +1；抢拍、Miss、格挡让连击归零。段落③按连斩链计连击。
  - 判定偏移常量 `JUDGE_OFFSET_MS` 默认用 `outputLatency` 补偿。不做手动校准界面。
- 验收：单元测试覆盖每档判定的边界、连击归零、倍率上限、段落②的格挡；`auto` 用假时钟按拍正搓时，Perfect 比例 ≥ 90%。

### S05 一局的状态机和胜负规则

- 新增 `src/slice/round.ts`，纯函数状态机：`待开始 → 进行中(30s) → 结算 → 待开始`。
- 受击桩有破坏值，默认 1000。30 秒内打空为胜，否则为败。数值要调到「按拍打得好必胜、乱搓或不动必败」。
- 计时只用歌曲时钟，不用 `setTimeout`。
- 验收：单元测试覆盖状态转换、恰好 30.000 秒的边界、30 秒前打空提前胜利；同一输入序列重复跑 10 次，结果完全一致。

### S06 打击感

- 改 `src/render/damage-numbers.ts`，新增 `src/render/slice-hud.ts`：
  - 伤害数字按判定分颜色和字号，命中瞬间放大后回弹；
  - 连击数字显示在战场右上；
  - 受击桩闪白约 60ms，屏幕抖动 ≤ 4px、约 80ms（只移动战场层，不移动转盘）；
  - 破坏值条和段落切换横幅。
- 禁止 hit-stop 和任何推迟僵尸帧显示的效果。
- 验收：
  - 命中当帧同时出现数字、音效、分数和连击变化（同一个 `onSample` 回调里触发，同 Day 1）；
  - 32 个数字同屏时 `drawP95 ≤ 4ms`；
  - 转盘区域在抖动期间位置不变（截图对比）。

### S07 结算浮层和重开

- 画布内浮层，不是独立页面：显示胜/败、分数、最大连击、Perfect 比例，底部小字显示音乐署名（CC BY 4.0 要求）。再次抓唱片开始新一局，状态全部重置。
- 验收：结算期间转盘输入不计分；重开后分数、连击、破坏值、`hitTimes` 全部归零；390×844 下不截断。

### S08 调试和自动验收扩展

- `auto` 新增两种模式：
  - `round-good`：假时钟，按拍完成 4 段；
  - `round-idle`：只在开头抓一下，然后不动。
- `window.__nj.snapshot()` 增加 `score`、`combo`、`section`、`stakeHp`、`roundState`、`songClockErrP95`。
- 验收：`round-good` 结果为胜，`round-idle` 结果为败，各连续跑 5 次结果一致；无 debug 参数时 `window.__nj` 仍为 undefined。

### S09 自测和交付

- 产出：`acceptance-log-day2.md`（B0–B4 逐条原始读数）、`DELIVERY-day2.md`（改动文件清单、自测结论、未解决问题）。
- 结论措辞按 Day 1 F2 的教训：读数不在标准内就写「不通过」，或者写进 `open-questions.md`。
- 然后 Kiro 复核写 `review-day2.md`（只改 `.kiro/`），最后你做 B5 的 30 秒试玩。

## 6. 顺序和依赖

```
D1–D6 全部拍板，音乐文件已到位（fb83205）
  └─ V01 → V02 → V03 → V04 → V05 → V06 → V07  （Kiro）
        └─ 关口：无意外违反
              └─ S00（Kiro）→ S01 → S02 → S03 → S04 → S05 → S06 → S07 → S08 → S09（agy）
                    └─ Kiro 复核 → B5 人类试玩
```

S03 和 S04 只是新文件里的纯函数，V 阶段关口卡住时也可以先做。

## 7. 分支和提交

- 全部工作在 `exec/necro-jockey-day2` 上进行，这个分支从 `exec/necro-jockey-day1` @ `a2135b8` 拉出。
- 提交前缀：V 阶段为 `V0x:`，S 阶段为 `D2-Sxx:`，复核为 `review:`。
- `.kiro/` 只有 Kiro 改。agy 只读 `.kiro/`，包括 verify skill。

## 8. 风险

| 风险 | 影响 | 对策 |
|---|---|---|
| 选段在游戏里玩起来不合适 | S01、S02 返工 | S03–S05 先用 130 BPM 程序化节拍器跑通；不合适就换 Club Diver（140 BPM，段落改为 4/4/4/5.5 小节），只改谱面数据 |
| 时钟换算不准，判拍感觉「不准」 | B1、B5 不过 | S01 先把误差测出来显示在 HUD；`JUDGE_OFFSET_MS` 集中成一个常量 |
| TLC 状态爆炸 | V02 跑不完 | 先 Q = 2、MaxStep = 1 圈多一点；还不够就加 `CONSTRAINT`，并在报告里写明边界 |
| Java/TLC 安装失败 | V 阶段只能完成 V05 | V05 一致性测试不依赖 Java，至少保住代码层的回归；报告里写明模型没跑 |
| 段落②「只认暴击」让玩家困惑 | B5 不过 | 横幅文字 + 格挡音效；试玩不过就换成「暴击 ×3」这类不拦路的规则 |
