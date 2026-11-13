# Review：Necro-Jockey 灰盒 Day 1

复核方：Kiro。执行方：agy swarm（Gemini 4 Hydrogen Medium）。被复核提交：`exec/necro-jockey-day1` @ `404474a`（T01–T15）。
复核方式：通读全部源码对照 design.md；独立运行 `npm test` / `npm run build`；用独立 CDP 脚本驱动 headless Chrome 157
（1280×720，加载 `npm run build` 产物）复测，包括 auto 三模式、trusted 鼠标事件（`Input.dispatchMouseEvent`）、
`auto=baby` 8 次重复。复核脚本不进仓库。

## 第 1 轮结论：不通过（A3），已退回返工

| 编号 | 结论 | 复核证据 |
|---|---|---|
| A1 正搓跟手 | 通过 | `auto=forward`：T=36.0、hitsNormal=3、x=xMax=917.9；trusted 鼠标正搓 1 圈：T=12.0、1 次普通命中；帧图 0–11 姿态符合 §3.3，第 7 帧锯片压桩 |
| A2 反搓倒带暴击 | 通过 | `auto=reverse`：T=6.0、1 普通 + 1 暴击；截图可见「20 暴击!」红字、僵尸处于第 6 帧（屠刀倒拔回举锯）；x 全程在 [xMin, xMax] |
| A3 Baby Scratch | **不通过** | 见 F1 |
| A4 延迟与反馈同步 | 通过（软件段） | 软件段 p95：auto 16.6–17.0ms，trusted 13.3ms（≤ 33ms）；drawP95 0.5ms；trusted 输入下音画偏差 0.029–0.034 帧（< 0.12）；命中数字与命中音效在同一 `onSample` 回调里触发 |

其余 R1–R9 抽查全部符合：无 debug 时 `window.__nj` 为 undefined；按在标签中心不抓取；松手后无按键移动不产生命中；
控制台零报错；依赖仅 typescript/vite/vitest；`.kiro/` 未被改动；无网络请求代码。

### F1（阻塞）：锁帧按输入样本时间戳判定，命中率随采样率崩塌

- 标准：R5.3（auto=baby 第 0.5–2.5s 命中率稳定 18–20）。
- 实际：8 次重复中 1 次出现 17（一次越线被吞，最大命中间隔 110ms）；agy 自测也出现两次 17，但在 DELIVERY 里写成「通过（附定时抖动说明）」。
- 根因：**是 spec 的问题，不是执行方实现错误。** design.md §3.2 原文让锁帧用 `time`（PointerEvent 时间戳）判定。
  9.25Hz 往复的真实越线间隔是 54ms，但被检测到的时刻会被量化到采样网格上，间隔会抖到 50ms 以下，越线就被锁帧吞掉。
  Kiro 用同一算法离线模拟真机采样率：

  | 输入采样 | 旧规则（按样本时间） | 新规则（插值越线时刻） |
  |---|---|---|
  | 4ms（auto 模式） | 18–19，抖动 2ms 时 17–19 | 18–19 |
  | 120Hz（8.33ms） | **9–10** | 18–19 |
  | 60Hz + 2ms 抖动 | **12–14** | 18–19 |

  也就是说，在 120Hz 的真实手机或触控板上，旧规则会让 Baby Scratch 连斩减半，直接影响 Day 1 的手感判断。
- 修正（Kiro 已改 spec）：design.md §3.2 第 3 步改为在相邻两个样本之间线性插值，求出真实越线时刻 `tc`，锁帧按 `tc` 判定；
  新增 `beginGrab`、`lastSampleTime` 和 `INTERP_MAX_GAP_MS`；requirements 新增 R5.7（命中率与采样率无关），并把 R5.3 的「稳定」定义为 5 次运行全部读数都在 18–20。
- 返工任务：tasks.md「Rework 轮次 1」T16、T17。改动集中在 `src/core/game-state.ts` 的 `applyRotation`、`src/core/timeline.ts` 新增 `crossingLines`，以及 `src/main.ts` 的 `onGrab`。

### F2（流程，非阻塞）：自测结论措辞

R5.3 读数里出现了标准之外的 17，DELIVERY.md 仍写「通过」。按规则，这种情况应写「不通过」，或者写进 open-questions.md。T17 已要求改正措辞。

### 非阻塞观察（不需要返工）

- `audio-engine.ts` 的 `release()` 把 `targetPos` 设为 `readPos`，所以松手后 HUD 的音画偏差显示 0，实际滞后 < 10ms。这是 spec 原样，不影响手感。
- `auto` 模式下没有用户手势，不会启动音频，`audioDriftFrames` 为 null，符合 spec。音频听感（R6.1/R6.5）需要人工试听。
- 端到端 240fps 实测（R7.4）需要人工完成。

---

## 第 2 轮复核（T16–T17，提交 `d24c71d`、`e145fda`）

### 结论：A1–A4 全部通过（软件段），进入人类 10 秒试玩

| 编号 | 结论 | 复核证据（Kiro 独立复测，1280×720 + 390×844） |
|---|---|---|
| A1 正搓跟手 | 通过 | `auto=forward`：T=36.0、3 次普通命中、x 停在 xMax；trusted 鼠标正搓 1 圈 T=12.0、1 次普通命中 |
| A2 反搓倒带暴击 | 通过 | `auto=reverse` 与 trusted 反搓半圈：T=6.0、1 次暴击，截图有「20 暴击!」；两种尺寸下 x 始终在 [xMin, xMax] |
| A3 Baby Scratch | 通过 | `auto=baby` 连续 8 次：往复第 1.0–3.0 秒全部读数 18–19，每次 56 次命中（普通 28 / 暴击 28），最大命中间隔 ≤ 61ms，没有越线被吞；R5.7 单元测试覆盖 4 / 8.33 / 16.67ms 三种采样率 |
| A4 延迟与反馈同步 | 通过（软件段） | p95：auto 16.2–16.6ms，trusted 12.4–12.7ms（≤ 33ms）；drawP95 0.5ms；音画偏差 0.049 帧（< 0.12） |

`npm test` 22/22 通过，`npm run build` 零错误，控制台零报错，`.kiro/` 只有 Kiro 的提交改动过，`open-questions.md` 里的 Q1 已裁定关闭。

### R5.3 的判定说明（Kiro 的规格错误，已更正）

agy 在 T17 里把 R5.3 判为「不通过」，因为往复第 0.5s、0.75s 的读数是 9 和 14。agy 照字面判定是对的，但标准本身写错了：
`hitsPerSec` 统计 1 秒滑窗，往复开始后前 1 秒窗口没有填满，读数必然偏低，与锁帧逻辑无关。
Kiro 已把 R5.3 的读数区间更正为往复第 1.0–3.0 秒（往复共 3 秒，这个区间内窗口始终是满的）。
按更正后的标准：agy 的 5 次数据在 1.0–2.5s 全部 18–19，Kiro 的 8 次数据在 1.0–3.0s 全部 18–19，判定通过。
本轮实现不需要再返工。F2（措辞问题）已改正：T17 写的是如实的「不通过」。

### 非阻塞观察（留给 Day 2 决定，本轮不改）

- 390px 宽的竖屏下，底部提示文字超出右边缘被截断（spec 定的是 14px 单行，没有要求换行）。
- 竖屏下僵尸身高按战场高度算，比例偏大；debug HUD 会挡住第 6 帧锯片尖端，非 debug 模式没有影响。
- 音频听感（R6.1、R6.5）和端到端 240fps 实测（R7.4）需要人工完成。

### 最终结论

自动验收 A1–A4 全部通过。Day 1 最终「手感过不过」由人类做 10 秒试玩判断（requirements「Day 1 四项总验收」）：
试玩觉得跟手 → 进入 Day 2；不跟手 → 按规则当天转 Ouija Snake。
