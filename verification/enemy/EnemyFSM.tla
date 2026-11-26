------------------------------ MODULE EnemyFSM ------------------------------
(***************************************************************************)
(* Formal model of src/combat/enemy.ts (Wave 1 penitent, Wave 2            *)
(* shield_knight, Wave 3 executioner, plus the M3 splice draft, dodge,     *)
(* seam_arc and free overload rules, synced to commit 8a83e14).            *)
(*                                                                         *)
(* Models createBattle, applyPlayerActions, tickBattle and chooseSplice    *)
(* as atomic synchronous steps matching JavaScript execution.              *)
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
  SAW_DAMAGE,
  RIP_DAMAGE,
  OVERLOAD_DAMAGE,
  SEAM_ARC_DAMAGE,
  SPLICE_HEAL_HP,
  SPLICE_DODGE_CRIT_MULT,
  SpliceIds,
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
ASSUME SPLICE_HEAL_HP > 0 /\ SPLICE_DODGE_CRIT_MULT > 1
ASSUME {"recoil_spring_boots", "charged_iron_maiden", "seam_arc_splice"} \subseteq SpliceIds
ASSUME Cardinality(SpliceIds) >= 4
ASSUME MUTANT \in {"none", "M1", "M2", "M3", "M4", "M5", "M6", "M7", "M8", "M9", "M10",
                   "M11", "M12", "M13", "M14", "M15", "M16", "M17", "M18", "M19", "M20", "M21"}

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
    [] ev = "saw"      -> SAW_DAMAGE
    [] ev = "rip"      -> RIP_DAMAGE
    [] ev = "overload" -> OVERLOAD_DAMAGE
    [] ev = "seam_arc" -> SEAM_ARC_DAMAGE
    [] OTHER           -> 0

ActionSeqs ==
  { <<"slash">>, <<"saw">>, <<"rip">>, <<"overload">>, <<"seam_arc">> }
  \cup (IF ALLOW_MULTI_EVENT
        THEN { <<"slash", "overload">>, <<"rip", "slash">>, <<"saw", "rip">>, <<"seam_arc", "slash">> }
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
  windupStartedInRange,
  equipped,
  draftChoices,
  dodgeCritReady,
  step

vars == << wave, zombieHp, enemyId, hp, maxHp, shield, maxShield,
           phase, phaseElapsedMs, phaseDurationMs, aoeZone, vulnMult,
           healInterruptAccDmg, comboPatternIdx, outcome,
           meleeCooldownMs, healCooldownMs, distStep,
           stunReason, windupResolved, aoeResolved,
           windupStartedInRange, equipped, draftChoices, dodgeCritReady, step >>

StepFlags == [ f \in DOMAIN step \ {"kind", "action", "isParrying"} |-> step[f] ]

CheckView == << wave, zombieHp, enemyId, hp, maxHp, shield, maxShield,
                phase, phaseElapsedMs, phaseDurationMs, aoeZone, vulnMult,
                healInterruptAccDmg, comboPatternIdx, outcome,
                meleeCooldownMs, healCooldownMs, distStep,
                stunReason, windupResolved, aoeResolved,
                IF phase = "windup_melee" THEN windupStartedInRange ELSE FALSE,
                equipped, draftChoices, dodgeCritReady, StepFlags >>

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
  isParrying |-> FALSE,
  mutatedWhileDrafting |-> FALSE,
  invalidChoose |-> FALSE,
  chooseWrong |-> FALSE,
  critMisuse |-> FALSE,
  seamPhaseDrift |-> FALSE,
  seamPhaseChanged |-> FALSE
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
  /\ windupStartedInRange = FALSE
  /\ equipped = {}
  /\ draftChoices = {}
  /\ dodgeCritReady = FALSE
  /\ step = NoStep

EquippedSet(st) == st.equipped
BootsEquipped(st) == "recoil_spring_boots" \in EquippedSet(st)
MaidenEquipped(st) == "charged_iron_maiden" \in EquippedSet(st)
SeamArcEquipped(st) == "seam_arc_splice" \in EquippedSet(st)
Drafting(st) == st.draftChoices # {}
Pool(st) == SpliceIds \ EquippedSet(st)

Cur == [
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
  windupStartedInRange |-> windupStartedInRange,
  equipped |-> equipped,
  draftChoices |-> draftChoices,
  dodgeCritReady |-> dodgeCritReady
]

Ghost0 == [
  stunMutated |-> FALSE,
  missedHealInterrupt |-> FALSE,
  invalidAoeOutcome |-> FALSE,
  doubleWindup |-> FALSE,
  invalidMeleeOutcome |-> FALSE,
  preemptedHealOrMelee |-> FALSE,
  critMisuse |-> FALSE,
  seamPhaseDrift |-> FALSE,
  seamPhaseChanged |-> FALSE
]

SpawnNext(st) ==
  IF st.wave = 1 THEN
    [st EXCEPT !.wave = 2,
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
               !.aoeResolved = FALSE,
               !.windupStartedInRange = FALSE]
  ELSE
    [st EXCEPT !.wave = 3,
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
               !.aoeResolved = FALSE,
               !.windupStartedInRange = FALSE]

HandleEnemyDefeated(st) ==
  LET s0 == [st EXCEPT !.aoeZone = "null"]
  IN IF s0.wave = 3 /\ MUTANT # "M21" THEN
       [s0 EXCEPT !.outcome = "victory"]
     ELSE
       [s0 EXCEPT !.draftChoices = Pool(s0),
                  !.dodgeCritReady = IF MUTANT = "M18" THEN s0.dodgeCritReady ELSE FALSE]

RegisterDodge(st) ==
  IF MUTANT = "M16" \/ BootsEquipped(st)
  THEN [st EXCEPT !.dodgeCritReady = TRUE]
  ELSE st

Strike(st, ev) ==
  LET consumes == st.dodgeCritReady /\ (ev # "saw" \/ MUTANT = "M17")
      mult == IF consumes THEN SPLICE_DODGE_CRIT_MULT ELSE 1
  IN [dmg |-> (BaseDamage(ev) * mult * st.vulnMult) \div 100,
      ready |-> IF consumes THEN FALSE ELSE st.dodgeCritReady]

ExpectedMelee(dist, started, parrying) ==
  IF dist = 2 THEN (IF started THEN {"dodge"} ELSE {})
  ELSE IF parrying THEN {"perfect_parry"}
  ELSE {"zombie_hit"}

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
             !.windupResolved = FALSE,
             !.windupStartedInRange = (st.distStep <= 1)]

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

OverloadHit(st) ==
  LET dmg == (OVERLOAD_DAMAGE * st.vulnMult) \div 100
      shieldBefore == st.shield
      shieldDmg == Min(st.shield, dmg)
      newShield == ClampZero(st.shield - shieldDmg)
      remDmg == dmg - shieldDmg
      newHp == ClampZero(st.hp - remDmg)
      s1 == [st EXCEPT !.shield = newShield, !.hp = newHp]
  IN IF newHp <= 0 THEN HandleEnemyDefeated(s1)
     ELSE
       LET s2 == StartHealCycleIfBroken(s1, shieldBefore)
       IN IF s2.phase = "channel_heal" THEN
            IF MUTANT = "M7" THEN
              [s2 EXCEPT !.missedHealInterrupt = TRUE]
            ELSE
              LET s3 == [s2 EXCEPT !.healInterruptAccDmg = 0,
                                   !.healCooldownMs = SHIELD_KNIGHT_HEAL_INTERVAL_MS]
              IN EnterStunned(s3, OVERLOAD_STUN_MS, VULN_NORMAL, "overload")
          ELSE IF s2.phase = "windup_aoe" /\ MUTANT = "M9" THEN
            [EnterStunned(s2, OVERLOAD_STUN_MS, VULN_NORMAL, "overload")
             EXCEPT !.aoeZone = "null", !.invalidAoeOutcome = TRUE]
          ELSE
            LET canStun == s2.phase \in {"approaching", "idle_ready", "windup_melee"}
                           \/ (MUTANT = "M4" /\ s2.phase = "stunned")
                stMut == s2.stunMutated \/ (s2.phase = "stunned" /\ canStun)
            IN IF canStun THEN
                 [EnterStunned(s2, OVERLOAD_STUN_MS, VULN_NORMAL, "overload")
                  EXCEPT !.stunMutated = stMut]
               ELSE
                 s2

SeamArc(st) ==
  LET dmg == (SEAM_ARC_DAMAGE * st.vulnMult) \div 100
      shieldBefore == st.shield
      shieldDmg == Min(st.shield, dmg)
      newShield == ClampZero(st.shield - shieldDmg)
      remDmg == dmg - shieldDmg
      hpDmg == Min(st.hp, remDmg)
      newHp == ClampZero(st.hp - remDmg)
      s1 == [st EXCEPT !.shield = newShield, !.hp = newHp]
  IN IF newHp <= 0 THEN HandleEnemyDefeated(s1)
     ELSE
       LET s2 == StartHealCycleIfBroken(s1, shieldBefore)
           acc == s2.healInterruptAccDmg + hpDmg
           interrupted == s2.phase = "channel_heal" /\ acc >= SHIELD_KNIGHT_HEAL_INTERRUPT_DMG
           s3 == IF s2.phase = "channel_heal" THEN
                   IF interrupted THEN
                     EnterIdleReadyOrApproach([s2 EXCEPT !.healInterruptAccDmg = 0,
                                                         !.healCooldownMs = SHIELD_KNIGHT_HEAL_INTERVAL_MS])
                   ELSE
                     [s2 EXCEPT !.healInterruptAccDmg = acc]
                 ELSE IF MUTANT = "M19" /\ s2.phase \in {"approaching", "idle_ready", "windup_melee"} THEN
                   EnterStunned(s2, OVERLOAD_STUN_MS, VULN_NORMAL, "overload")
                 ELSE
                   s2
       IN [s3 EXCEPT !.seamPhaseChanged = st.seamPhaseChanged \/ (s3.phase # st.phase),
                     !.seamPhaseDrift = st.seamPhaseDrift \/ (s3.phase # st.phase /\ ~interrupted)]

(***************************************************************************)
(* applyPlayerActions(battle, events, zombie, _nowMs)                      *)
(***************************************************************************)
RECURSIVE ActionLoop(_, _, _)
ActionLoop(evs, i, st) ==
  IF i > Len(evs) THEN st
  ELSE IF MUTANT # "M6" /\ st.outcome # "ongoing" THEN st
  ELSE IF MUTANT # "M11" /\ Drafting(st) THEN st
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
               sk == Strike(st, ev)
               newHp == ClampZero(st.hp - sk.dmg)
               s1 == [st EXCEPT !.shield = 0, !.hp = newHp, !.dodgeCritReady = sk.ready]
           IN IF newHp <= 0 THEN ActionLoop(evs, i + 1, HandleEnemyDefeated(s1))
              ELSE
                LET s2 == StartHealCycleIfBroken(s1, shieldBefore)
                    s3 == IF s2.phase # "stunned" \/ MUTANT = "M4"
                          THEN EnterStunned(s2, SHATTER_STUN_MS, VULN_NORMAL, "shatter")
                          ELSE s2
                    stMut == st.stunMutated \/ (s2.phase = "stunned" /\ MUTANT = "M4")
                IN ActionLoop(evs, i + 1, [s3 EXCEPT !.stunMutated = stMut])
         ELSE
           LET sk == Strike(st, ev)
               dmg == sk.dmg
               hpDmg == Min(st.hp, dmg)
               newHp == ClampZero(st.hp - dmg)
               misuse == st.critMisuse \/ (ev = "saw" /\ st.dodgeCritReady /\ ~sk.ready)
               s1 == [st EXCEPT !.hp = newHp, !.dodgeCritReady = sk.ready, !.critMisuse = misuse]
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
       ELSE IF ev = "seam_arc" THEN
         IF SeamArcEquipped(st) THEN ActionLoop(evs, i + 1, SeamArc(st))
         ELSE ActionLoop(evs, i + 1, st)
       ELSE IF ev = "overload" THEN
         ActionLoop(evs, i + 1, OverloadHit(st))
       ELSE
         ActionLoop(evs, i + 1, st)

DraftMutated(st0, st1) ==
  \/ st1.hp # st0.hp \/ st1.shield # st0.shield \/ st1.phase # st0.phase
  \/ st1.phaseElapsedMs # st0.phaseElapsedMs \/ st1.phaseDurationMs # st0.phaseDurationMs
  \/ st1.vulnMult # st0.vulnMult \/ st1.outcome # st0.outcome
  \/ st1.wave # st0.wave \/ st1.enemyId # st0.enemyId
  \/ st1.aoeZone # st0.aoeZone \/ st1.comboPatternIdx # st0.comboPatternIdx
  \/ st1.zombieHp # st0.zombieHp \/ st1.draftChoices # st0.draftChoices
  \/ st1.equipped # st0.equipped \/ st1.dodgeCritReady # st0.dodgeCritReady
  \/ st1.meleeCooldownMs # st0.meleeCooldownMs \/ st1.healCooldownMs # st0.healCooldownMs

ApplyPlayerActions ==
  \E evs \in ActionSeqs :
    IF (MUTANT # "M6" /\ outcome # "ongoing") \/ (MUTANT # "M11" /\ draftChoices # {}) THEN
      /\ step' = [NoStep EXCEPT !.kind = "actions_frozen", !.action = evs[1]]
      /\ UNCHANGED << wave, zombieHp, enemyId, hp, maxHp, shield, maxShield,
                      phase, phaseElapsedMs, phaseDurationMs, aoeZone, vulnMult,
                      healInterruptAccDmg, comboPatternIdx, outcome,
                      meleeCooldownMs, healCooldownMs, distStep,
                      stunReason, windupResolved, aoeResolved,
                      windupStartedInRange, equipped, draftChoices, dodgeCritReady >>
    ELSE
      LET st0 == Cur @@ Ghost0
          st1 == ActionLoop(evs, 1, st0)
          mutAfter == (outcome # "ongoing") /\
                      (st1.hp # hp \/ st1.shield # shield \/ st1.phase # phase
                       \/ st1.phaseElapsedMs # phaseElapsedMs
                       \/ st1.phaseDurationMs # phaseDurationMs
                       \/ st1.vulnMult # vulnMult \/ st1.outcome # outcome
                       \/ st1.wave # wave \/ st1.enemyId # enemyId
                       \/ st1.aoeZone # aoeZone \/ st1.comboPatternIdx # comboPatternIdx)
          mutDraft == (draftChoices # {}) /\ DraftMutated(st0, st1)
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
         /\ windupStartedInRange' = st1.windupStartedInRange
         /\ equipped' = st1.equipped
         /\ draftChoices' = st1.draftChoices
         /\ dodgeCritReady' = st1.dodgeCritReady
         /\ step' = [NoStep EXCEPT !.kind = "actions",
                                   !.action = evs[1],
                                   !.stunMutated = st1.stunMutated,
                                   !.missedHealInterrupt = st1.missedHealInterrupt,
                                   !.invalidAoeOutcome = st1.invalidAoeOutcome,
                                   !.mutatedAfterOutcome = mutAfter,
                                   !.mutatedWhileDrafting = mutDraft,
                                   !.critMisuse = st1.critMisuse,
                                   !.seamPhaseDrift = st1.seamPhaseDrift,
                                   !.seamPhaseChanged = st1.seamPhaseChanged]
         /\ UNCHANGED << zombieHp >>

(***************************************************************************)
(* tickBattle(battle, dtMs, zombie, _nowMs)                                *)
(***************************************************************************)
RECURSIVE TickLoop(_, _)
TickLoop(remMs, st) ==
  IF remMs <= 0 \/ (MUTANT # "M6" /\ st.outcome # "ongoing") \/ (MUTANT # "M11" /\ Drafting(st)) THEN st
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
             expected == ExpectedMelee(s0.distStep, s0.windupStartedInRange, s0.isParrying)
         IN IF s0.distStep = 2 /\ MUTANT # "M3" THEN
              LET emitted == IF s0.windupStartedInRange THEN {"dodge"} ELSE {}
                  inv == s0.invalidMeleeOutcome \/ (emitted # expected)
                  s1a == [s0 EXCEPT !.comboPatternIdx = nextCombo,
                                    !.meleeCooldownMs = iv,
                                    !.windupResolved = TRUE,
                                    !.doubleWindup = dup,
                                    !.invalidMeleeOutcome = inv]
                  s1 == IF s0.windupStartedInRange THEN RegisterDodge(s1a) ELSE s1a
              IN IF s1.enemyId = "executioner" THEN
                   TickLoop(newRem, EnterIdleReadyOrApproach(s1))
                 ELSE
                   TickLoop(newRem, [s1 EXCEPT !.phase = "idle_ready",
                                               !.phaseElapsedMs = 0,
                                               !.phaseDurationMs = iv])
            ELSE IF s0.isParrying THEN
              LET emitted == IF MUTANT = "M14" THEN {"perfect_parry", "dodge"} ELSE {"perfect_parry"}
                  inv == s0.invalidMeleeOutcome \/ (emitted # expected)
                  s1a == EnterStunned([s0 EXCEPT !.comboPatternIdx = nextCombo], PARRY_STUN_MS, VULN_PARRY, "parry")
                  s1b == [s1a EXCEPT !.windupResolved = TRUE,
                                     !.doubleWindup = dup,
                                     !.invalidMeleeOutcome = inv]
                  s1 == IF MUTANT = "M14" THEN RegisterDodge(s1b) ELSE s1b
                  s2 == IF MaidenEquipped(s0) THEN OverloadHit(s1) ELSE s1
                  restun == MUTANT = "M20" /\ MaidenEquipped(s0) /\ s2.outcome = "ongoing" /\ ~Drafting(s2)
                  s3 == IF restun
                        THEN [EnterStunned(s2, OVERLOAD_STUN_MS, VULN_NORMAL, "overload")
                              EXCEPT !.stunMutated = TRUE]
                        ELSE s2
              IN TickLoop(newRem, s3)
            ELSE
              LET newZhp == ClampZero(s0.zombieHp - mdmg)
                  emitted == {"zombie_hit"}
                  inv == s0.invalidMeleeOutcome \/ (emitted # expected)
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
                             ELSE IF s1.distStep = 0 THEN EnterIdleReady(s1)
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
             emitted == (IF hitPlayer THEN {"zombie_hit"} ELSE {})
                        \cup (IF hadZone /\ ~st.inAoeZone THEN {"dodge"} ELSE {})
                        \cup (IF MUTANT = "M15" /\ hitPlayer THEN {"dodge"} ELSE {})
             expected == IF st.inAoeZone THEN {"zombie_hit"} ELSE {"dodge"}
             invAoe == st.invalidAoeOutcome \/ st.aoeResolved \/ (~hadZone) \/ (emitted # expected)
             newZhp == IF hitPlayer THEN ClampZero(st.zombieHp - EXECUTIONER_AOE_DAMAGE) ELSE st.zombieHp
             s1a == [st EXCEPT !.aoeZone = "null",
                               !.aoeResolved = TRUE,
                               !.zombieHp = newZhp,
                               !.invalidAoeOutcome = invAoe]
             s1 == IF "dodge" \in emitted THEN RegisterDodge(s1a) ELSE s1a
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
    IF (MUTANT # "M6" /\ outcome # "ongoing") \/ (MUTANT # "M11" /\ draftChoices # {}) THEN
      /\ step' = [NoStep EXCEPT !.kind = "tick_frozen", !.isParrying = isParrying]
      /\ UNCHANGED << wave, zombieHp, enemyId, hp, maxHp, shield, maxShield,
                      phase, phaseElapsedMs, phaseDurationMs, aoeZone, vulnMult,
                      healInterruptAccDmg, comboPatternIdx, outcome,
                      meleeCooldownMs, healCooldownMs, distStep,
                      stunReason, windupResolved, aoeResolved,
                      windupStartedInRange, equipped, draftChoices, dodgeCritReady >>
    ELSE
      LET st0 == Cur @@ Ghost0 @@ [isParrying |-> isParrying, inAoeZone |-> inAoeZone]
          st1 == TickLoop(dtMs, st0)
          mutAfter == (outcome # "ongoing") /\
                      (st1.zombieHp # zombieHp \/ st1.hp # hp \/ st1.phase # phase
                       \/ st1.phaseElapsedMs # phaseElapsedMs
                       \/ st1.phaseDurationMs # phaseDurationMs
                       \/ st1.vulnMult # vulnMult \/ st1.outcome # outcome
                       \/ st1.aoeZone # aoeZone \/ st1.comboPatternIdx # comboPatternIdx)
          mutDraft == (draftChoices # {}) /\ DraftMutated(st0, st1)
      IN /\ zombieHp' = st1.zombieHp
         /\ wave' = st1.wave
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
         /\ windupStartedInRange' = st1.windupStartedInRange
         /\ equipped' = st1.equipped
         /\ draftChoices' = st1.draftChoices
         /\ dodgeCritReady' = st1.dodgeCritReady
         /\ step' = [NoStep EXCEPT !.kind = "tick",
                                   !.doubleWindup = st1.doubleWindup,
                                   !.invalidMeleeOutcome = st1.invalidMeleeOutcome,
                                   !.invalidAoeOutcome = st1.invalidAoeOutcome,
                                   !.preemptedHealOrMelee = st1.preemptedHealOrMelee,
                                   !.stunMutated = st1.stunMutated,
                                   !.mutatedAfterOutcome = mutAfter,
                                   !.mutatedWhileDrafting = mutDraft,
                                   !.isParrying = isParrying]

ZombieMove ==
  /\ outcome = "ongoing"
  /\ draftChoices = {}
  /\ \E dz \in {0, 1, 2} :
       /\ dz # distStep
       /\ distStep' = dz
       /\ step' = [NoStep EXCEPT !.kind = "move"]
       /\ UNCHANGED << wave, zombieHp, enemyId, hp, maxHp, shield, maxShield,
                       phase, phaseElapsedMs, phaseDurationMs, aoeZone, vulnMult,
                       healInterruptAccDmg, comboPatternIdx, outcome,
                       meleeCooldownMs, healCooldownMs, stunReason, windupResolved, aoeResolved,
                       windupStartedInRange, equipped, draftChoices, dodgeCritReady >>

ChooseSplice ==
  \E sid \in SpliceIds :
    LET isCandidate == sid \in draftChoices
        accepted == outcome = "ongoing" /\ (isCandidate \/ MUTANT = "M12")
        st0 == Cur
        healed == IF MUTANT = "M13" THEN zombieHp ELSE Min(ZOMBIE_MAX_HP, zombieHp + SPLICE_HEAL_HP)
        st1 == SpawnNext([st0 EXCEPT !.equipped = equipped \cup {sid},
                                     !.draftChoices = {},
                                     !.zombieHp = healed])
        wrong == st1.zombieHp # Min(ZOMBIE_MAX_HP, zombieHp + SPLICE_HEAL_HP)
                 \/ st1.phase # "approaching" \/ st1.distStep # 2
                 \/ st1.wave # wave + 1 \/ st1.hp # st1.maxHp
    IN IF ~accepted THEN
         /\ step' = [NoStep EXCEPT !.kind = "choose_rejected"]
         /\ UNCHANGED << wave, zombieHp, enemyId, hp, maxHp, shield, maxShield,
                         phase, phaseElapsedMs, phaseDurationMs, aoeZone, vulnMult,
                         healInterruptAccDmg, comboPatternIdx, outcome,
                         meleeCooldownMs, healCooldownMs, distStep,
                         stunReason, windupResolved, aoeResolved,
                         windupStartedInRange, equipped, draftChoices, dodgeCritReady >>
       ELSE
         /\ wave' = st1.wave
         /\ zombieHp' = st1.zombieHp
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
         /\ windupStartedInRange' = st1.windupStartedInRange
         /\ equipped' = st1.equipped
         /\ draftChoices' = st1.draftChoices
         /\ dodgeCritReady' = st1.dodgeCritReady
         /\ step' = [NoStep EXCEPT !.kind = "choose",
                                   !.invalidChoose = ~isCandidate,
                                   !.chooseWrong = wrong]

Next == ApplyPlayerActions \/ TickBattle \/ ZombieMove \/ ChooseSplice

Spec == Init /\ [][Next]_vars

(***************************************************************************)
(* Invariants (m2-plan.md section 4 and m3-plan.md section 4)              *)
(***************************************************************************)
TypeOK ==
  /\ wave \in {1, 2, 3}
  /\ enemyId \in {"penitent", "shield_knight", "executioner"}
  /\ phase \in {"approaching", "idle_ready", "windup_melee", "windup_aoe", "channel_heal", "stunned", "vulnerable"}
  /\ outcome \in {"ongoing", "victory", "defeat"}
  /\ distStep \in {0, 1, 2}
  /\ windupStartedInRange \in BOOLEAN
  /\ dodgeCritReady \in BOOLEAN
  /\ draftChoices \subseteq SpliceIds
  /\ equipped \subseteq SpliceIds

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

DraftOnlyAfterWave12 ==
  draftChoices # {} => (outcome = "ongoing" /\ wave \in {1, 2} /\ hp = 0)

FrozenWhileDrafting == ~step.mutatedWhileDrafting

EquippedValid ==
  /\ ~step.invalidChoose
  /\ Cardinality(equipped) = wave - 1
  /\ draftChoices \cap equipped = {}

ChooseSpliceEffect == ~step.chooseWrong

CritReadyValid ==
  /\ (dodgeCritReady => "recoil_spring_boots" \in equipped)
  /\ (draftChoices # {} => ~dodgeCritReady)

CritConsumedOnlyByHit == ~step.critMisuse

SeamArcKeepsPhase == ~step.seamPhaseDrift

SeamArcKeepsPhaseLiteral == ~step.seamPhaseChanged

=============================================================================
