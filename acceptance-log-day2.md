# Acceptance Log — Day 2

## S01 音乐加载和歌曲时钟

- `measuredDownbeatS`: `73.866`s（`EXCERPT_OFFSET_S = 73.860`，偏差 `+0.006`s ≤ `0.010`s）
- SHA-256 校验：一致时正常解码并输出 `[song] measuredDownbeatS 73.866`；改错 1 位时控制台输出 1 行 `[song] sha256 mismatch: ...` 且页面仍可正常搓盘。

## S02 音频图：音乐、闪避、搓盘音色

- CDP trusted 输入抓唱片搓 3 秒 + 按 `P` 试播：
  - 搓盘中 `audioDriftFrames`: `0.023` 帧（< `0.12` 帧），松手后 `0.000` 帧
  - `peakDbfs`: `-3.7 dBFS`（< `0` dBFS）
- 人工试听项（待用户确认）：
  - 搓盘声是否为 `in-a-heartbeat.mp3` 选段开头的声音
  - 正搓正放、反搓倒放、手停无声是否正确
  - 抓盘时音乐是否闪避变小（-6dB）、松手恢复
