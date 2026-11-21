# EnemyFSM

TLC reached 396 states and 1730 steps. The chart draws 19 states and 55 arrows.
The view hides 1079 steps, so the chart does not draw them.
With VIEW, TLC keeps one representative for each group of states that it counts as the same. An arrow can lead to the representative rather than to the state that the step reaches.

## Rules that hold
TypeOK, ResourcesInBounds, MeleeAtMostOnce, MeleeValidOutcome, AoeExactOnce, ChannelHealInterruptComplete, HealMeleeNoOverlap, StunNoStackOrRefresh, VulnMultValid, FrozenAfterOutcome, NoDeadlock
