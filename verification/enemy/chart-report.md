# EnemyFSM 状态图报告

由 `verification/enemy/chart.mjs` 对 `chart.cfg` 生成，不手改。`npm run verify` 会重新生成并与本文件和 `chart.mmd` 比对。

TLC 生成 861612 个状态，去重后 60039 个，导出 581370 条迁移（按起点、终点、动作去重）。
图画 29 个节点、79 条箭头。
不改变 `phase`、蓄势、选牌或胜负的迁移没有画，文字相同的箭头合并成一条。

## 成立的性质
TypeOK、ResourcesInBounds、MeleeAtMostOnce、MeleeValidOutcome、AoeExactOnce、ChannelHealInterruptComplete、HealMeleeNoOverlap、StunNoStackOrRefresh、VulnMultValid、FrozenAfterOutcome、DraftOnlyAfterWave12、FrozenWhileDrafting、EquippedValid、ChooseSpliceEffect、CritReadyValid、CritConsumedOnlyByHit、SeamArcKeepsPhase、无死锁
