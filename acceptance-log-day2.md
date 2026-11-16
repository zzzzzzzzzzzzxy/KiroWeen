# Acceptance Log — Day 2

## S01 音乐加载和歌曲时钟

- `measuredDownbeatS`: `73.866`s（`EXCERPT_OFFSET_S = 73.860`，偏差 `+0.006`s ≤ `0.010`s）
- SHA-256 校验：一致时正常解码并输出 `[song] measuredDownbeatS 73.866`；改错 1 位时控制台输出 1 行 `[song] sha256 mismatch: ...` 且页面仍可正常搓盘。
