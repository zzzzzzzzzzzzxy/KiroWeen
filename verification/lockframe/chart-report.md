# Necro-Jockey 锁帧与判定状态图（applyDemoRotation / stepDemoRotation）

由 `verification/lockframe/chart.mjs` 对 `chart.cfg` 生成，不手改。`npm run verify` 会重新生成并与本文件和 `chart.mmd` 比对。

- 导出配置：`chart.cfg`
- TLC 展开：3916 个不同状态（生成 67582 个状态，原始迁移 18736 条）
- 状态图归并：7 个阶段节点，32 条跨阶段箭头

## 阶段分布

| 节点 ID | 说明 | 包含模型状态数 |
|---|---|---:|
| `walk` | 绿区行走段（0–4 帧） | 843 |
| `parry` | 蓝区弹反姿态（5–6 帧） | 608 |
| `red_ready` | 红区（7.0 / 7.5 判定就绪，>=7.8 嵌锯） | 208 |
| `red_cool` | 红区（7.0 / 7.5 50ms 锁帧冷却中） | 298 |
| `disch_ready` | 紫区卸力段（9–11 帧，9.0 过载/电弧就绪） | 204 |
| `disch_cool` | 紫区卸力段（9–11 帧，120ms 电弧冷却中） | 66 |
| `burnout` | 过热烧毁锁定（阻塞 7.0/7.5 与 Rip，保留 9.0 电弧） | 1689 |

## 阶段迁移

| 起点 | 终点 | 标签 | 原始迁移数 |
|---|---|---|---:|
| `burnout` | `disch_cool` | 烧毁期满恢复 | 144 |
| `burnout` | `disch_ready` | 烧毁期满恢复 | 489 |
| `burnout` | `parry` | 烧毁期满恢复 | 526 |
| `burnout` | `red_cool` | 烧毁期满恢复 | 500 |
| `burnout` | `red_ready` | 烧毁期满恢复 | 336 |
| `burnout` | `walk` | 烧毁期满恢复 | 1070 |
| `disch_cool` | `burnout` | 红区积热满槽 -> Burnout | 134 |
| `disch_cool` | `disch_ready` | 搓盘旋转 | 84 |
| `disch_cool` | `red_ready` | 搓盘旋转 | 48 |
| `disch_cool` | `walk` | 搓盘旋转 | 66 |
| `disch_ready` | `burnout` | 红区积热满槽 -> Burnout | 670 |
| `disch_ready` | `red_ready` | 搓盘旋转 | 240 |
| `disch_ready` | `walk` | 搓盘旋转 | 330 |
| `parry` | `burnout` | 红区积热满槽 -> Burnout | 480 |
| `parry` | `red_cool` | 越过 7.0/7.5 进入 50ms 锁帧 | 232 |
| `parry` | `red_ready` | 搓盘旋转 | 8 |
| `parry` | `walk` | 搓盘旋转 | 312 |
| `red_cool` | `burnout` | 红区积热满槽 -> Burnout | 322 |
| `red_cool` | `parry` | 回转入蓝区（可触发 Rip） | 184 |
| `red_cool` | `red_ready` | 50ms 锁帧期满 | 35 |
| `red_cool` | `walk` | 搓盘旋转 | 154 |
| `red_ready` | `burnout` | 红区积热满槽 -> Burnout | 883 |
| `red_ready` | `disch_cool` | 越过 9.0 触发交界电弧 | 36 |
| `red_ready` | `disch_ready` | 搓盘旋转 | 144 |
| `red_ready` | `parry` | 搓盘旋转 | 48 |
| `red_ready` | `red_cool` | 越过 7.0/7.5 进入 50ms 锁帧 | 12 |
| `red_ready` | `walk` | 搓盘旋转 | 102 |
| `walk` | `burnout` | 红区积热满槽 -> Burnout | 132 |
| `walk` | `disch_ready` | 搓盘旋转 | 318 |
| `walk` | `parry` | 搓盘旋转 | 294 |
| `walk` | `red_cool` | 越过 7.0/7.5 进入 50ms 锁帧 | 243 |
| `walk` | `red_ready` | 搓盘旋转 | 87 |
