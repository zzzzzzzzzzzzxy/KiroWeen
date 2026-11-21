------------------------------ MODULE EnemyFSM ------------------------------
(***************************************************************************)
(* Formal model of src/combat/enemy.ts (Wave 1 penitent, Wave 2            *)
(* shield_knight, Wave 3 executioner at commit 82e18fe).                   *)
(*                                                                         *)
(* Models createBattle, applyPlayerActions, and tickBattle as atomic       *)
(* synchronous steps matching JavaScript execution.                        *)
(* See verification/enemy/MAPPING.md for line-by-line code correspondence. *)
(***************************************************************************)
EXTENDS Integers, Sequences, FiniteSets, TLC

CONSTANTS
  ZOMBIE_MAX_HP,
  PENITENT_MAX_HP,
  PENITENT_MELEE_DAMAGE,
  PENITENT_WINDUP_MS,
  PENITENT_ATTACK_INTERVAL_MS,
  SHIELD_KNIGHT_MAX_HP,
  SHIELD_KNIGHT_SHIELD,
  SHIELD_KNIGHT_MELEE_DAMAGE,
  SHIELD_KNIGHT_WINDUP_MS,
  SHIELD_KNIGHT_ATTACK_INTERVAL_MS,
  SHIELD_KNIGHT_HEAL_INTERVAL_MS,
  SHIELD_KNIGHT_HEAL_DURATION_MS,
  SHIELD_KNIGHT_HEAL_PER_TICK,
  SHIELD_KNIGHT_HEAL_INTERRUPT_DMG,
  EXECUTIONER_MAX_HP,
  EXECUTIONER_MELEE_DAMAGE,
  EXECUTIONER_MELEE_WINDUP_MS,
  EXECUTIONER_ATTACK_INTERVAL_MS,
  EXECUTIONER_MELEE_COMBO_COUNT,
  EXECUTIONER_AOE_WINDUP_MS,
  EXECUTIONER_AOE_DAMAGE,
  EXECUTIONER_VULNERABLE_MS,
  DEFLECT_DAMAGE,
  SHATTER_STUN_MS,
  PARRY_STUN_MS,
  OVERLOAD_STUN_MS,
  SLASH_DAMAGE,
  RIP_DAMAGE,
  OVERLOAD_DAMAGE,
  DtSet,
  ALLOW_MULTI_EVENT,
  MUTANT

VULN_NORMAL == 100
VULN_VULN   == 125
VULN_PARRY  == 150
NULL_CD     == -1

ASSUME ZOMBIE_MAX_HP > 0 /\ PENITENT_MAX_HP > 0 /\ SHIELD_KNIGHT_MAX_HP > 0 /\ EXECUTIONER_MAX_HP > 0
ASSUME SHIELD_KNIGHT_SHIELD > 0 /\ SHIELD_KNIGHT_HEAL_INTERRUPT_DMG > 0
ASSUME PENITENT_MELEE_DAMAGE > 0 /\ SHIELD_KNIGHT_MELEE_DAMAGE > 0 /\ EXECUTIONER_MELEE_DAMAGE > 0
ASSUME EXECUTIONER_AOE_DAMAGE > 0 /\ EXECUTIONER_MELEE_COMBO_COUNT = 2
ASSUME PARRY_STUN_MS > OVERLOAD_STUN_MS /\ OVERLOAD_STUN_MS >= SHATTER_STUN_MS
ASSUME DtSet \subseteq Nat \ {0}
ASSUME ALLOW_MULTI_EVENT \in BOOLEAN
ASSUME MUTANT \in {"none", "M1", "M2", "M3", "M4", "M5", "M6", "M7", "M8", "M9", "M10"}

Min(a, b) == IF a < b THEN a ELSE b
Max(a, b) == IF a > b THEN a ELSE b
ClampZero(v) == IF MUTANT = "M1" THEN v ELSE Max(0, v)

SpecMeleeDamage(id) ==
  CASE id = "shield_knight" -> SHIELD_KNIGHT_MELEE_DAMAGE
    [] id = "executioner"   -> EXECUTIONER_MELEE_DAMAGE
    [] OTHER                -> PENITENT_MELEE_DAMAGE

SpecWindupMs(id) ==
  CASE id = "shield_knight" -> SHIELD_KNIGHT_WINDUP_MS
    [] id = "executioner"   -> EXECUTIONER_MELEE_WINDUP_MS
    [] OTHER                -> PENITENT_WINDUP_MS

SpecAttackIntervalMs(id) ==
  CASE id = "shield_knight" -> SHIELD_KNIGHT_ATTACK_INTERVAL_MS
    [] id = "executioner"   -> EXECUTIONER_ATTACK_INTERVAL_MS
    [] OTHER                -> PENITENT_ATTACK_INTERVAL_MS

BaseDamage(ev) ==
  CASE ev = "slash"    -> SLASH_DAMAGE
    [] ev = "rip"      -> RIP_DAMAGE
    [] ev = "overload" -> OVERLOAD_DAMAGE
    [] OTHER           -> 0

ActionSeqs ==
  { <<"slash">>, <<"rip">>, <<"overload">> }
  \cup (IF ALLOW_MULTI_EVENT
        THEN { <<"slash", "overload">>, <<"rip", "slash">> }
        ELSE {})

VARIABLES
  wave,
  zombieHp,
  enemyId,
  hp,
  maxHp,
  shield,
  maxShield,
  phase,
  phaseElapsedMs,
  phaseDurationMs,
  aoeZone,
  vulnMult,
  healInterruptAccDmg,
  comboPatternIdx,
  outcome,
  meleeCooldownMs,
  healCooldownMs,
  distStep,
  stunReason,
  windupResolved,
  aoeResolved,
  step

vars == << wave, zombieHp, enemyId, hp, maxHp, shield, maxShield,
           phase, phaseElapsedMs, phaseDurationMs, aoeZone, vulnMult,
           healInterruptAccDmg, comboPatternIdx, outcome,
           meleeCooldownMs, healCooldownMs, distStep,
           stunReason, windupResolved, aoeResolved, step >>

ChartView == << wave, zombieHp, enemyId, hp, shield, phase, phaseElapsedMs,
                phaseDurationMs, aoeZone, vulnMult, healInterruptAccDmg,
                comboPatternIdx, outcome, meleeCooldownMs, healCooldownMs,
                distStep, stunReason >>

NoStep == [
  kind |-> "init",
  action |-> "none",
  doubleWindup |-> FALSE,
  invalidMeleeOutcome |-> FALSE,
  invalidAoeOutcome |-> FALSE,
  missedHealInterrupt |-> FALSE,
  preemptedHealOrMelee |-> FALSE,
  stunMutated |-> FALSE,
  mutatedAfterOutcome |-> FALSE,
  isParrying |-> FALSE
]

Init ==
  /\ wave = 1
  /\ zombieHp = ZOMBIE_MAX_HP
  /\ enemyId = "penitent"
  /\ hp = PENITENT_MAX_HP
  /\ maxHp = PENITENT_MAX_HP
  /\ shield = 0
  /\ maxShield = 0
  /\ phase = "approaching"
  /\ phaseElapsedMs = 0
  /\ phaseDurationMs = 0
  /\ aoeZone = "null"
  /\ vulnMult = VULN_NORMAL
  /\ healInterruptAccDmg = 0
  /\ comboPatternIdx = 0
  /\ outcome = "ongoing"
  /\ meleeCooldownMs = PENITENT_ATTACK_INTERVAL_MS
  /\ healCooldownMs = NULL_CD
  /\ distStep = 2
  /\ stunReason = "none"
  /\ windupResolved = FALSE
  /\ aoeResolved = FALSE
  /\ step = NoStep

HandleEnemyDefeated(st) ==
  LET s0 == [st EXCEPT !.aoeZone = "null"]
  IN IF s0.wave = 1 THEN
       [s0 EXCEPT !.wave = 2,
                  !.enemyId = "shield_knight",
                  !.hp = SHIELD_KNIGHT_MAX_HP,
                  !.maxHp = SHIELD_KNIGHT_MAX_HP,
                  !.shield = SHIELD_KNIGHT_SHIELD,
                  !.maxShield = SHIELD_KNIGHT_SHIELD,
                  !.phase = "approaching",
                  !.phaseElapsedMs = 0,
                  !.phaseDurationMs = 0,
                  !.aoeZone = "null",
                  !.vulnMult = VULN_NORMAL,
                  !.healInterruptAccDmg = 0,
                  !.comboPatternIdx = 0,
                  !.meleeCooldownMs = SHIELD_KNIGHT_ATTACK_INTERVAL_MS,
                  !.healCooldownMs = NULL_CD,
                  !.distStep = 2,
                  !.stunReason = "none",
                  !.windupResolved = FALSE,
                  !.aoeResolved = FALSE]
     ELSE IF s0.wave = 2 THEN
       [s0 EXCEPT !.wave = 3,
                  !.enemyId = "executioner",
                  !.hp = EXECUTIONER_MAX_HP,
                  !.maxHp = EXECUTIONER_MAX_HP,
                  !.shield = 0,
                  !.maxShield = 0,
                  !.phase = "approaching",
                  !.phaseElapsedMs = 0,
                  !.phaseDurationMs = 0,
                  !.aoeZone = "null",
                  !.vulnMult = VULN_NORMAL,
                  !.healInterruptAccDmg = 0,
                  !.comboPatternIdx = 0,
                  !.meleeCooldownMs = EXECUTIONER_ATTACK_INTERVAL_MS,
                  !.healCooldownMs = NULL_CD,
                  !.distStep = 2,
                  !.stunReason = "none",
                  !.windupResolved = FALSE,
                  !.aoeResolved = FALSE]
     ELSE
       [s0 EXCEPT !.outcome = "victory"]

StartHealCycleIfBroken(st, shieldBefore) ==
  IF shieldBefore > 0 /\ st.shield <= 0 /\ st.enemyId = "shield_knight" /\ st.healCooldownMs = NULL_CD THEN
    [st EXCEPT !.healCooldownMs = SHIELD_KNIGHT_HEAL_INTERVAL_MS]
  ELSE
    st

EnterStunned(st, durationMs, newVuln, reason) ==
  [st EXCEPT !.phase = "stunned",
             !.phaseElapsedMs = 0,
             !.phaseDurationMs = durationMs,
             !.vulnMult = newVuln,
             !.meleeCooldownMs = SpecAttackIntervalMs(st.enemyId),
             !.stunReason = reason,
             !.windupResolved = FALSE]

StartWindupMelee(st) ==
  [st EXCEPT !.phase = "windup_melee",
             !.phaseElapsedMs = 0,
             !.phaseDurationMs = SpecWindupMs(st.enemyId),
             !.meleeCooldownMs = SpecAttackIntervalMs(st.enemyId),
             !.windupResolved = FALSE]

StartWindupAoe(st) ==
  [st EXCEPT !.phase = "windup_aoe",
             !.phaseElapsedMs = 0,
             !.phaseDurationMs = EXECUTIONER_AOE_WINDUP_MS,
             !.vulnMult = VULN_NORMAL,
             !.aoeZone = "active",
             !.stunReason = "none",
             !.aoeResolved = FALSE]

StartVulnerable(st) ==
  [st EXCEPT !.phase = "vulnerable",
             !.phaseElapsedMs = 0,
             !.phaseDurationMs = EXECUTIONER_VULNERABLE_MS,
             !.vulnMult = IF MUTANT = "M10" THEN VULN_NORMAL ELSE VULN_VULN,
             !.comboPatternIdx = 0,
             !.stunReason = "none"]

StartChannelHeal(st) ==
  [st EXCEPT !.phase = "channel_heal",
             !.phaseElapsedMs = 0,
             !.phaseDurationMs = SHIELD_KNIGHT_HEAL_DURATION_MS,
             !.healInterruptAccDmg = 0]

EnterApproaching(st) ==
  [st EXCEPT !.phase = "approaching",
             !.phaseElapsedMs = 0,
             !.phaseDurationMs = 0]

EnterIdleReady(st) ==
  LET s0 == [st EXCEPT !.vulnMult = VULN_NORMAL, !.stunReason = "none"]
  IN IF s0.enemyId = "executioner" /\ s0.comboPatternIdx >= EXECUTIONER_MELEE_COMBO_COUNT THEN
       StartWindupAoe(s0)
     ELSE IF s0.meleeCooldownMs <= 0 THEN
       StartWindupMelee(s0)
     ELSE IF s0.healCooldownMs # NULL_CD /\ s0.healCooldownMs <= 0 THEN
       StartChannelHeal(s0)
     ELSE
       LET iv == SpecAttackIntervalMs(s0.enemyId)
       IN [s0 EXCEPT !.phase = "idle_ready",
                     !.phaseDurationMs = iv,
                     !.phaseElapsedMs = Max(0, iv - s0.meleeCooldownMs)]

EnterIdleReadyOrApproach(st) ==
  IF st.enemyId = "executioner" /\ st.comboPatternIdx >= EXECUTIONER_MELEE_COMBO_COUNT THEN
    StartWindupAoe(st)
  ELSE
    LET maxDist == IF st.enemyId = "executioner" THEN 1 ELSE 0
    IN IF st.distStep <= maxDist THEN EnterIdleReady(st) ELSE EnterApproaching(st)

AdvanceHealCooldown(st, stepMs) ==
  IF st.healCooldownMs # NULL_CD /\ st.phase # "channel_heal" THEN
    [st EXCEPT !.healCooldownMs = Max(0, st.healCooldownMs - stepMs)]
  ELSE
    st

(***************************************************************************)
(* applyPlayerActions(battle, events, zombie, _nowMs)                      *)
(***************************************************************************)
RECURSIVE ActionLoop(_, _, _)
ActionLoop(evs, i, st) ==
  IF i > Len(evs) THEN st
  ELSE IF MUTANT # "M6" /\ st.outcome # "ongoing" THEN st
  ELSE
    LET ev == evs[i]
    IN IF ev \in {"slash", "saw", "rip"} THEN
         IF st.distStep = 2 THEN
           ActionLoop(evs, i + 1, st)
         ELSE IF ev \in {"slash", "saw"} /\ st.shield > 0 THEN
           LET newHp == ClampZero(st.hp - DEFLECT_DAMAGE)
               s1 == [st EXCEPT !.hp = newHp]
           IN IF newHp <= 0 THEN ActionLoop(evs, i + 1, HandleEnemyDefeated(s1))
              ELSE ActionLoop(evs, i + 1, s1)
         ELSE IF ev = "rip" /\ st.shield > 0 THEN
           LET shieldBefore == st.shield
               dmg == (BaseDamage(ev) * st.vulnMult) \div 100
               newHp == ClampZero(st.hp - dmg)
               s1 == [st EXCEPT !.shield = 0, !.hp = newHp]
           IN IF newHp <= 0 THEN ActionLoop(evs, i + 1, HandleEnemyDefeated(s1))
              ELSE
                LET s2 == StartHealCycleIfBroken(s1, shieldBefore)
                    s3 == IF s2.phase # "stunned" \/ MUTANT = "M4"
                          THEN EnterStunned(s2, SHATTER_STUN_MS, VULN_NORMAL, "shatter")
                          ELSE s2
                    stMut == st.stunMutated \/ (s2.phase = "stunned" /\ MUTANT = "M4")
                IN ActionLoop(evs, i + 1, [s3 EXCEPT !.stunMutated = stMut])
         ELSE
           LET dmg == (BaseDamage(ev) * st.vulnMult) \div 100
               hpDmg == Min(st.hp, dmg)
               newHp == ClampZero(st.hp - dmg)
               s1 == [st EXCEPT !.hp = newHp]
           IN IF newHp <= 0 THEN ActionLoop(evs, i + 1, HandleEnemyDefeated(s1))
              ELSE IF s1.phase = "channel_heal" THEN
                LET acc == s1.healInterruptAccDmg + hpDmg
                IN IF acc >= SHIELD_KNIGHT_HEAL_INTERRUPT_DMG /\ MUTANT # "M7" THEN
                     LET s2 == [s1 EXCEPT !.healInterruptAccDmg = 0,
                                          !.healCooldownMs = SHIELD_KNIGHT_HEAL_INTERVAL_MS]
                     IN ActionLoop(evs, i + 1, EnterIdleReadyOrApproach(s2))
                   ELSE
                     LET missed == s1.missedHealInterrupt \/ (acc >= SHIELD_KNIGHT_HEAL_INTERRUPT_DMG)
                     IN ActionLoop(evs, i + 1,
                          [s1 EXCEPT !.healInterruptAccDmg = acc,
                                     !.missedHealInterrupt = missed])
              ELSE
                ActionLoop(evs, i + 1, s1)
       ELSE IF ev = "overload" THEN
         LET dmg == (BaseDamage(ev) * st.vulnMult) \div 100
             shieldBefore == st.shield
             shieldDmg == Min(st.shield, dmg)
             newShield == ClampZero(st.shield - shieldDmg)
             remDmg == dmg - shieldDmg
             newHp == ClampZero(st.hp - remDmg)
             s1 == [st EXCEPT !.shield = newShield, !.hp = newHp]
         IN IF newHp <= 0 THEN ActionLoop(evs, i + 1, HandleEnemyDefeated(s1))
            ELSE
              LET s2 == StartHealCycleIfBroken(s1, shieldBefore)
              IN IF s2.phase = "channel_heal" THEN
                   IF MUTANT = "M7" THEN
                     ActionLoop(evs, i + 1, [s2 EXCEPT !.missedHealInterrupt = TRUE])
                   ELSE
                     LET s3 == [s2 EXCEPT !.healInterruptAccDmg = 0,
                                          !.healCooldownMs = SHIELD_KNIGHT_HEAL_INTERVAL_MS]
                     IN ActionLoop(evs, i + 1, EnterStunned(s3, OVERLOAD_STUN_MS, VULN_NORMAL, "overload"))
                 ELSE IF s2.phase = "windup_aoe" /\ MUTANT = "M9" THEN
                   ActionLoop(evs, i + 1,
                     [EnterStunned(s2, OVERLOAD_STUN_MS, VULN_NORMAL, "overload")
                      EXCEPT !.aoeZone = "null", !.invalidAoeOutcome = TRUE])
                 ELSE
                   LET canStun == s2.phase \in {"approaching", "idle_ready", "windup_melee"}
                                  \/ (MUTANT = "M4" /\ s2.phase = "stunned")
                       stMut == s2.stunMutated \/ (s2.phase = "stunned" /\ canStun)
                   IN IF canStun THEN
                        ActionLoop(evs, i + 1,
                          [EnterStunned(s2, OVERLOAD_STUN_MS, VULN_NORMAL, "overload")
                           EXCEPT !.stunMutated = stMut])
                      ELSE
                        ActionLoop(evs, i + 1, s2)
       ELSE
         ActionLoop(evs, i + 1, st)

ApplyPlayerActions ==
  \E evs \in ActionSeqs :
    IF MUTANT # "M6" /\ outcome # "ongoing" THEN
      /\ step' = [NoStep EXCEPT !.kind = "actions_frozen", !.action = evs[1]]
      /\ UNCHANGED << wave, zombieHp, enemyId, hp, maxHp, shield, maxShield,
                      phase, phaseElapsedMs, phaseDurationMs, aoeZone, vulnMult,
                      healInterruptAccDmg, comboPatternIdx, outcome,
                      meleeCooldownMs, healCooldownMs, distStep,
                      stunReason, windupResolved, aoeResolved >>
    ELSE
      LET st0 == [
            wave |-> wave,
            zombieHp |-> zombieHp,
            enemyId |-> enemyId,
            hp |-> hp,
            maxHp |-> maxHp,
            shield |-> shield,
            maxShield |-> maxShield,
            phase |-> phase,
            phaseElapsedMs |-> phaseElapsedMs,
            phaseDurationMs |-> phaseDurationMs,
            aoeZone |-> aoeZone,
            vulnMult |-> vulnMult,
            healInterruptAccDmg |-> healInterruptAccDmg,
            comboPatternIdx |-> comboPatternIdx,
            outcome |-> outcome,
            meleeCooldownMs |-> meleeCooldownMs,
            healCooldownMs |-> healCooldownMs,
            distStep |-> distStep,
            stunReason |-> stunReason,
            windupResolved |-> windupResolved,
            aoeResolved |-> aoeResolved,
            stunMutated |-> FALSE,
            missedHealInterrupt |-> FALSE,
            invalidAoeOutcome |-> FALSE
          ]
          st1 == ActionLoop(evs, 1, st0)
          mutAfter == (outcome # "ongoing") /\
                      (st1.hp # hp \/ st1.shield # shield \/ st1.phase # phase
                       \/ st1.phaseElapsedMs # phaseElapsedMs
                       \/ st1.phaseDurationMs # phaseDurationMs
                       \/ st1.vulnMult # vulnMult \/ st1.outcome # outcome
                       \/ st1.wave # wave \/ st1.enemyId # enemyId
                       \/ st1.aoeZone # aoeZone \/ st1.comboPatternIdx # comboPatternIdx)
      IN /\ wave' = st1.wave
         /\ enemyId' = st1.enemyId
         /\ hp' = st1.hp
         /\ maxHp' = st1.maxHp
         /\ shield' = st1.shield
         /\ maxShield' = st1.maxShield
         /\ phase' = st1.phase
         /\ phaseElapsedMs' = st1.phaseElapsedMs
         /\ phaseDurationMs' = st1.phaseDurationMs
         /\ aoeZone' = st1.aoeZone
         /\ vulnMult' = st1.vulnMult
         /\ healInterruptAccDmg' = st1.healInterruptAccDmg
         /\ comboPatternIdx' = st1.comboPatternIdx
         /\ outcome' = st1.outcome
         /\ meleeCooldownMs' = st1.meleeCooldownMs
         /\ healCooldownMs' = st1.healCooldownMs
         /\ distStep' = st1.distStep
         /\ stunReason' = st1.stunReason
         /\ windupResolved' = st1.windupResolved
         /\ aoeResolved' = st1.aoeResolved
         /\ step' = [NoStep EXCEPT !.kind = "actions",
                                   !.action = evs[1],
                                   !.stunMutated = st1.stunMutated,
                                   !.missedHealInterrupt = st1.missedHealInterrupt,
                                   !.invalidAoeOutcome = st1.invalidAoeOutcome,
                                   !.mutatedAfterOutcome = mutAfter]
         /\ UNCHANGED << zombieHp >>

(***************************************************************************)
(* tickBattle(battle, dtMs, zombie, _nowMs)                                *)
(***************************************************************************)
RECURSIVE TickLoop(_, _)
TickLoop(remMs, st) ==
  IF remMs <= 0 \/ (MUTANT # "M6" /\ st.outcome # "ongoing") THEN st
  ELSE IF st.phase = "approaching" THEN
    IF st.enemyId = "executioner" /\ st.comboPatternIdx >= EXECUTIONER_MELEE_COMBO_COUNT THEN
      TickLoop(remMs, StartWindupAoe(st))
    ELSE IF st.distStep = 0 THEN
      LET s1 == [st EXCEPT !.meleeCooldownMs = SpecAttackIntervalMs(st.enemyId)]
      IN TickLoop(remMs, EnterIdleReady(s1))
    ELSE
      LET used == Min(remMs, st.distStep)
          newDist == st.distStep - used
          newRem == remMs - used
      IN IF newDist = 0 THEN
           LET s1 == AdvanceHealCooldown([st EXCEPT !.distStep = 0], used)
               s2 == [s1 EXCEPT !.meleeCooldownMs = SpecAttackIntervalMs(s1.enemyId)]
           IN TickLoop(newRem, EnterIdleReady(s2))
         ELSE
           AdvanceHealCooldown([st EXCEPT !.distStep = newDist], remMs)
  ELSE IF st.phase = "idle_ready" THEN
    IF st.enemyId = "executioner" /\ st.comboPatternIdx >= EXECUTIONER_MELEE_COMBO_COUNT THEN
      TickLoop(remMs, StartWindupAoe(st))
    ELSE
      LET maxReadyDist == IF st.enemyId = "executioner" THEN 1 ELSE 0
      IN IF st.distStep > maxReadyDist THEN
           TickLoop(remMs, EnterApproaching(st))
         ELSE IF st.meleeCooldownMs <= 0 THEN
           TickLoop(remMs, StartWindupMelee(st))
         ELSE IF st.healCooldownMs # NULL_CD /\ st.healCooldownMs <= 0 THEN
           TickLoop(remMs, StartChannelHeal(st))
         ELSE
           LET nextDue == IF st.healCooldownMs # NULL_CD
                          THEN Min(st.meleeCooldownMs, st.healCooldownMs)
                          ELSE st.meleeCooldownMs
               stepMs == Min(remMs, nextDue)
               newRem == remMs - stepMs
               newMeleeCd == Max(0, st.meleeCooldownMs - stepMs)
               s1 == AdvanceHealCooldown([st EXCEPT !.meleeCooldownMs = newMeleeCd], stepMs)
               iv == SpecAttackIntervalMs(s1.enemyId)
               s2 == [s1 EXCEPT !.phaseElapsedMs = Max(0, iv - newMeleeCd)]
               s3 == IF newMeleeCd <= 0 THEN StartWindupMelee(s2)
                     ELSE IF s2.healCooldownMs # NULL_CD /\ s2.healCooldownMs <= 0 THEN StartChannelHeal(s2)
                     ELSE s2
           IN TickLoop(newRem, s3)
  ELSE IF st.phase = "windup_melee" THEN
    LET remaining == Max(0, st.phaseDurationMs - st.phaseElapsedMs)
    IN IF remMs >= remaining THEN
         LET newRem == remMs - remaining
             s0 == AdvanceHealCooldown(st, remaining)
             dup == s0.doubleWindup \/ s0.windupResolved
             iv == SpecAttackIntervalMs(s0.enemyId)
             mdmg == SpecMeleeDamage(s0.enemyId)
             nextCombo == IF s0.enemyId = "executioner" THEN s0.comboPatternIdx + 1 ELSE s0.comboPatternIdx
         IN IF s0.distStep = 2 /\ MUTANT # "M3" THEN
              LET s1 == [s0 EXCEPT !.comboPatternIdx = nextCombo,
                                   !.meleeCooldownMs = iv,
                                   !.windupResolved = TRUE,
                                   !.doubleWindup = dup]
              IN IF s1.enemyId = "executioner" THEN
                   TickLoop(newRem, EnterIdleReadyOrApproach(s1))
                 ELSE
                   TickLoop(newRem, [s1 EXCEPT !.phase = "idle_ready",
                                               !.phaseElapsedMs = 0,
                                               !.phaseDurationMs = iv])
            ELSE IF s0.isParrying THEN
              LET inv == s0.invalidMeleeOutcome \/ (s0.distStep = 2)
                  s1 == EnterStunned([s0 EXCEPT !.comboPatternIdx = nextCombo], PARRY_STUN_MS, VULN_PARRY, "parry")
              IN TickLoop(newRem,
                   [s1 EXCEPT !.windupResolved = TRUE,
                              !.doubleWindup = dup,
                              !.invalidMeleeOutcome = inv])
            ELSE
              LET newZhp == ClampZero(s0.zombieHp - mdmg)
                  inv == s0.invalidMeleeOutcome \/ (s0.distStep = 2) \/ s0.isParrying
              IN IF newZhp <= 0 THEN
                   [s0 EXCEPT !.zombieHp = newZhp,
                              !.outcome = "defeat",
                              !.windupResolved = TRUE,
                              !.doubleWindup = dup,
                              !.invalidMeleeOutcome = inv]
                 ELSE IF MUTANT = "M2" THEN
                   TickLoop(newRem,
                     [s0 EXCEPT !.zombieHp = newZhp,
                                !.phaseElapsedMs = 0,
                                !.windupResolved = TRUE,
                                !.doubleWindup = dup,
                                !.invalidMeleeOutcome = inv])
                 ELSE
                   LET s1 == [s0 EXCEPT !.zombieHp = newZhp,
                                        !.comboPatternIdx = nextCombo,
                                        !.meleeCooldownMs = iv,
                                        !.windupResolved = TRUE,
                                        !.doubleWindup = dup,
                                        !.invalidMeleeOutcome = inv]
                       s2 == IF s1.enemyId = "executioner" THEN EnterIdleReadyOrApproach(s1)
                             ELSE IF s1.distStep < 2 THEN EnterIdleReady(s1)
                             ELSE [s1 EXCEPT !.phase = "idle_ready",
                                             !.phaseElapsedMs = 0,
                                             !.phaseDurationMs = iv]
                       preempt == s2.preemptedHealOrMelee \/ (s2.phase = "channel_heal" /\ s0.distStep = 2)
                   IN TickLoop(newRem, [s2 EXCEPT !.preemptedHealOrMelee = preempt])
       ELSE
         AdvanceHealCooldown([st EXCEPT !.phaseElapsedMs = st.phaseElapsedMs + remMs], remMs)
  ELSE IF st.phase = "windup_aoe" THEN
    LET remaining == Max(0, st.phaseDurationMs - st.phaseElapsedMs)
    IN IF remMs >= remaining THEN
         LET newRem == remMs - remaining
             hadZone == st.aoeZone = "active"
             hitPlayer == hadZone /\ st.inAoeZone /\ (MUTANT # "M9" \/ ~st.isParrying)
             invAoe == st.invalidAoeOutcome \/ st.aoeResolved \/ (~hadZone) \/ (st.inAoeZone /\ ~hitPlayer)
             newZhp == IF hitPlayer THEN ClampZero(st.zombieHp - EXECUTIONER_AOE_DAMAGE) ELSE st.zombieHp
             s1 == [st EXCEPT !.aoeZone = "null",
                              !.aoeResolved = TRUE,
                              !.zombieHp = newZhp,
                              !.invalidAoeOutcome = invAoe]
         IN IF newZhp <= 0 THEN
              [s1 EXCEPT !.outcome = "defeat"]
            ELSE
              TickLoop(newRem, StartVulnerable(s1))
       ELSE
         [st EXCEPT !.phaseElapsedMs = st.phaseElapsedMs + remMs]
  ELSE IF st.phase = "vulnerable" THEN
    LET remaining == Max(0, st.phaseDurationMs - st.phaseElapsedMs)
    IN IF remMs >= remaining THEN
         LET newRem == remMs - remaining
             s1 == [st EXCEPT !.vulnMult = VULN_NORMAL,
                              !.comboPatternIdx = 0,
                              !.meleeCooldownMs = SpecAttackIntervalMs(st.enemyId)]
         IN TickLoop(newRem, EnterIdleReadyOrApproach(s1))
       ELSE
         [st EXCEPT !.phaseElapsedMs = st.phaseElapsedMs + remMs]
  ELSE IF st.phase = "channel_heal" THEN
    LET remaining == Max(0, st.phaseDurationMs - st.phaseElapsedMs)
        stepMs == Min(remMs, remaining)
        newRem == remMs - stepMs
        newElapsed == st.phaseElapsedMs + stepMs
        newHp == Min(st.maxHp, st.hp + stepMs * SHIELD_KNIGHT_HEAL_PER_TICK)
        newMeleeCd == Max(0, st.meleeCooldownMs - stepMs)
        s1 == [st EXCEPT !.hp = newHp,
                         !.phaseElapsedMs = newElapsed,
                         !.meleeCooldownMs = newMeleeCd]
    IN IF newElapsed >= s1.phaseDurationMs THEN
         LET s2 == [s1 EXCEPT !.healInterruptAccDmg = 0,
                              !.healCooldownMs = SHIELD_KNIGHT_HEAL_INTERVAL_MS]
         IN TickLoop(newRem, EnterIdleReadyOrApproach(s2))
       ELSE IF MUTANT = "M8" /\ newMeleeCd <= 0 THEN
         TickLoop(newRem,
           [StartWindupMelee(s1) EXCEPT !.preemptedHealOrMelee = TRUE])
       ELSE
         TickLoop(newRem, s1)
  ELSE IF st.phase = "stunned" THEN
    LET remaining == Max(0, st.phaseDurationMs - st.phaseElapsedMs)
    IN IF remMs >= remaining THEN
         LET newRem == remMs - remaining
             s0 == AdvanceHealCooldown(st, remaining)
             newVuln == IF MUTANT = "M5" THEN s0.vulnMult ELSE VULN_NORMAL
             newReason == IF MUTANT = "M5" THEN s0.stunReason ELSE "none"
             s1 == [s0 EXCEPT !.vulnMult = newVuln,
                              !.stunReason = newReason,
                              !.meleeCooldownMs = SpecAttackIntervalMs(s0.enemyId)]
         IN IF newVuln # VULN_NORMAL THEN
              TickLoop(newRem, [s1 EXCEPT !.phase = "idle_ready",
                                          !.phaseElapsedMs = 0,
                                          !.phaseDurationMs = SpecAttackIntervalMs(s1.enemyId)])
            ELSE
              TickLoop(newRem, EnterIdleReadyOrApproach(s1))
       ELSE
         AdvanceHealCooldown([st EXCEPT !.phaseElapsedMs = st.phaseElapsedMs + remMs], remMs)
  ELSE
    st

TickBattle ==
  \E dtMs \in DtSet, isParrying \in BOOLEAN, inAoeZone \in BOOLEAN :
    IF MUTANT # "M6" /\ outcome # "ongoing" THEN
      /\ step' = [NoStep EXCEPT !.kind = "tick_frozen", !.isParrying = isParrying]
      /\ UNCHANGED << wave, zombieHp, enemyId, hp, maxHp, shield, maxShield,
                      phase, phaseElapsedMs, phaseDurationMs, aoeZone, vulnMult,
                      healInterruptAccDmg, comboPatternIdx, outcome,
                      meleeCooldownMs, healCooldownMs, distStep,
                      stunReason, windupResolved, aoeResolved >>
    ELSE
      LET st0 == [
            wave |-> wave,
            zombieHp |-> zombieHp,
            enemyId |-> enemyId,
            hp |-> hp,
            maxHp |-> maxHp,
            shield |-> shield,
            maxShield |-> maxShield,
            phase |-> phase,
            phaseElapsedMs |-> phaseElapsedMs,
            phaseDurationMs |-> phaseDurationMs,
            aoeZone |-> aoeZone,
            vulnMult |-> vulnMult,
            healInterruptAccDmg |-> healInterruptAccDmg,
            comboPatternIdx |-> comboPatternIdx,
            outcome |-> outcome,
            meleeCooldownMs |-> meleeCooldownMs,
            healCooldownMs |-> healCooldownMs,
            distStep |-> distStep,
            stunReason |-> stunReason,
            windupResolved |-> windupResolved,
            aoeResolved |-> aoeResolved,
            isParrying |-> isParrying,
            inAoeZone |-> inAoeZone,
            doubleWindup |-> FALSE,
            invalidMeleeOutcome |-> FALSE,
            invalidAoeOutcome |-> FALSE,
            preemptedHealOrMelee |-> FALSE
          ]
          st1 == TickLoop(dtMs, st0)
          mutAfter == (outcome # "ongoing") /\
                      (st1.zombieHp # zombieHp \/ st1.hp # hp \/ st1.phase # phase
                       \/ st1.phaseElapsedMs # phaseElapsedMs
                       \/ st1.phaseDurationMs # phaseDurationMs
                       \/ st1.vulnMult # vulnMult \/ st1.outcome # outcome
                       \/ st1.aoeZone # aoeZone \/ st1.comboPatternIdx # comboPatternIdx)
      IN /\ zombieHp' = st1.zombieHp
         /\ hp' = st1.hp
         /\ phase' = st1.phase
         /\ phaseElapsedMs' = st1.phaseElapsedMs
         /\ phaseDurationMs' = st1.phaseDurationMs
         /\ aoeZone' = st1.aoeZone
         /\ vulnMult' = st1.vulnMult
         /\ healInterruptAccDmg' = st1.healInterruptAccDmg
         /\ comboPatternIdx' = st1.comboPatternIdx
         /\ outcome' = st1.outcome
         /\ meleeCooldownMs' = st1.meleeCooldownMs
         /\ healCooldownMs' = st1.healCooldownMs
         /\ distStep' = st1.distStep
         /\ stunReason' = st1.stunReason
         /\ windupResolved' = st1.windupResolved
         /\ aoeResolved' = st1.aoeResolved
         /\ step' = [NoStep EXCEPT !.kind = "tick",
                                   !.doubleWindup = st1.doubleWindup,
                                   !.invalidMeleeOutcome = st1.invalidMeleeOutcome,
                                   !.invalidAoeOutcome = st1.invalidAoeOutcome,
                                   !.preemptedHealOrMelee = st1.preemptedHealOrMelee,
                                   !.mutatedAfterOutcome = mutAfter,
                                   !.isParrying = isParrying]
         /\ UNCHANGED << wave, enemyId, maxHp, shield, maxShield >>

ZombieMove ==
  /\ outcome = "ongoing"
  /\ \E dz \in {0, 1, 2} :
       /\ dz # distStep
       /\ distStep' = dz
       /\ step' = [NoStep EXCEPT !.kind = "move"]
       /\ UNCHANGED << wave, zombieHp, enemyId, hp, maxHp, shield, maxShield,
                       phase, phaseElapsedMs, phaseDurationMs, aoeZone, vulnMult,
                       healInterruptAccDmg, comboPatternIdx, outcome,
                       meleeCooldownMs, healCooldownMs, stunReason, windupResolved, aoeResolved >>

Next == ApplyPlayerActions \/ TickBattle \/ ZombieMove

Spec == Init /\ [][Next]_vars

(***************************************************************************)
(* Invariants (m2-plan.md section 4)                                       *)
(***************************************************************************)
TypeOK ==
  /\ wave \in {1, 2, 3}
  /\ enemyId \in {"penitent", "shield_knight", "executioner"}
  /\ phase \in {"approaching", "idle_ready", "windup_melee", "windup_aoe", "channel_heal", "stunned", "vulnerable"}
  /\ outcome \in {"ongoing", "victory", "defeat"}
  /\ distStep \in {0, 1, 2}

ResourcesInBounds ==
  /\ zombieHp \in 0..ZOMBIE_MAX_HP
  /\ hp \in 0..maxHp
  /\ shield \in 0..maxShield

MeleeAtMostOnce == ~step.doubleWindup

MeleeValidOutcome == ~step.invalidMeleeOutcome

AoeExactOnce ==
  /\ ~step.invalidAoeOutcome
  /\ (outcome = "ongoing" => ((phase = "windup_aoe") <=> (aoeZone = "active")))
  /\ (outcome # "ongoing" => aoeZone = "null")

ChannelHealInterruptComplete ==
  /\ ~step.missedHealInterrupt
  /\ (phase = "channel_heal" => healInterruptAccDmg < SHIELD_KNIGHT_HEAL_INTERRUPT_DMG)
  /\ (phase # "channel_heal" => healInterruptAccDmg = 0)

HealMeleeNoOverlap ==
  /\ ~step.preemptedHealOrMelee
  /\ ~(phase = "channel_heal" /\ phase = "windup_melee")

StunNoStackOrRefresh == ~step.stunMutated

VulnMultValid ==
  /\ (phase = "stunned" => vulnMult = (IF stunReason = "parry" THEN VULN_PARRY ELSE VULN_NORMAL))
  /\ (phase = "vulnerable" => vulnMult = VULN_VULN)
  /\ (phase \notin {"stunned", "vulnerable"} => vulnMult = VULN_NORMAL)

FrozenAfterOutcome == ~step.mutatedAfterOutcome

=============================================================================
