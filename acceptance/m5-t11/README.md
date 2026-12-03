# M5-T11 无头整局兜底录屏说明

- **本地路径**：`acceptance/m5-t11/demo-full-run.webm`
- **时长**：`44.04 s`（`0:44.04` ≤ `3:00`）
- **分辨率**：`1280x720`
- **文件大小**：`5282507 bytes`（`5.04 MB`，阈值 `20 MB`，超限忽略：`False`）
- **选取贴片**：`superconduct_oil, double_edge_saw`
- **通关战绩**：`elapsedActiveMs=31430.699999999975`、`maxStreak=66`、`parries=4`、`rips=2`、`overloads=4`、`creditShown=True`
- **录制方式**：`python3 tests/e2e/record_demo_m5_t11.py`（基于 Playwright 无头 Chromium `1280×720` 实时自动搓盘，经由 `?debug=1&hud=0` 全流程跑完标题屏 → 三波战斗与两次选牌 → 胜利结算 → 一键重开）。
