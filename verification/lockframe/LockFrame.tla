----------------------------- MODULE LockFrame -----------------------------
\* Formal specification of necromancer turntable rotation, hit detection, lock
\* frames, heat / Burnout, Overload Burst, double_edge_saw (7.5), and seam_arc
\* (9.0) in src/core/game-state.ts (applyDemoRotation / stepDemoRotation /
\* beginGrab / endGrab) and src/core/timeline.ts (thetaToT, frameIndexOf,
\* walkOverlap, crossingLines).

EXTENDS Integers, Sequences, FiniteSets, TLC

CONSTANTS
  Q,                     \* sub-frames per frame (Q = 2 encodes 7.5 as 15)
  FPR,                   \* frames per revolution (FRAMES_PER_REV = 12)
  DEMO_MOVE_FRAMES,      \* walk sector length in frames (DEMO_MOVE_FRAMES = 5)
  INIT_WALK_FRAMES,      \* initial X offset in frames (WALK_FRAMES = 6)
  BOUNDARY,              \* primary red hit boundary (7 * Q = 14)
  SECOND_BOUNDARY,       \* double_edge_saw boundary (7.5 * Q = 15)
  DISCHARGE_BOUNDARY,    \* discharge / overload / seam_arc boundary (9 * Q = 18)
  RIP_ARM_T,             \* scaled rip arm threshold in (SECOND_BOUNDARY, DISCHARGE_BOUNDARY)
  RIP_TRIGGER_T,         \* scaled rip trigger threshold in (6 * Q, BOUNDARY)
  lockMs,                \* 7.0 / 7.5 lock window (LOCK_MS)
  SEAM_ARC_COOLDOWN_MS,  \* 9.0 seam_arc cooldown (SEAM_ARC_COOLDOWN_MS)
  INTERP_MAX_GAP_MS,     \* max sample gap to interpolate crossing timestamps
  WINDOW_MS,             \* sliding hit-rate window (1000 ms in code)
  BURNOUT_MS,            \* burnout duration
  OVERLOAD_HEAT,         \* overload heat threshold (0.75 * scale)
  MAX_HEAT,              \* burnout heat threshold (1.0 * scale)
  MaxStep,               \* max |dTheta| per step in 1/Q-frame units
  ThetaMax,              \* state-space bound on |theta|
  MaxTime,               \* state-space bound on timestamp
  XLo, XHi,              \* SetBounds range for xMin, xMax
  STRIDE,                \* stridePx scaling for x movement
  DtForward,             \* non-negative time steps (ms)
  ALLOW_BACKWARD_TIME,   \* TRUE allows a -1 ms backward PointerEvent sample
  TRACK_7,               \* TRUE enables 7.0 lock and rip state
  HAS_SECOND_SAW,        \* TRUE enables 7.5 double_edge_saw lock state
  SEAM_ARC_ENABLED,      \* TRUE enables 9.0 seam_arc cooldown state
  TRACK_HEAT,            \* TRUE enables red heat / Burnout / Overload tracking
  TRACK_HIT_SET,         \* TRUE tracks pruned hitTimes set
  TRACK_HIT_SEQ,         \* TRUE tracks pruned hitTimes sequence (runs <= 2)
  CHECK_WIDE,            \* TRUE branches true crossing timestamps even when ~canInterp
  MUTANT                 \* "none" or "M1".."M16"

ASSUME Q \in Nat /\ Q >= 1
ASSUME FPR \in Nat /\ FPR >= 1
ASSUME DEMO_MOVE_FRAMES \in 1..FPR
ASSUME INIT_WALK_FRAMES \in 1..FPR
ASSUME BOUNDARY = 7 * Q
ASSUME SECOND_BOUNDARY \in (7 * Q)..(DISCHARGE_BOUNDARY - 1)
ASSUME DISCHARGE_BOUNDARY = 9 * Q
ASSUME RIP_TRIGGER_T \in (6 * Q + 1)..(BOUNDARY - 1)
ASSUME RIP_ARM_T \in (SECOND_BOUNDARY + 1)..(DISCHARGE_BOUNDARY - 1)
ASSUME MaxStep < FPR * Q
ASSUME DtForward \subseteq Nat /\ ALLOW_BACKWARD_TIME \in BOOLEAN
ASSUME TRACK_7 \in BOOLEAN /\ HAS_SECOND_SAW \in BOOLEAN /\ SEAM_ARC_ENABLED \in BOOLEAN
ASSUME TRACK_HEAT \in BOOLEAN /\ TRACK_HIT_SET \in BOOLEAN /\ TRACK_HIT_SEQ \in BOOLEAN
ASSUME CHECK_WIDE \in BOOLEAN

P            == FPR * Q
B7           == BOUNDARY
B75          == SECOND_BOUNDARY
B9           == DISCHARGE_BOUNDARY
W            == DEMO_MOVE_FRAMES * Q
IW           == INIT_WALK_FRAMES * Q
ATTACK_START == 7 * Q
ATTACK_LEN   == 2 * Q

NegInf == -1000000
NaN    == -2000000

Min(a, b) == IF a < b THEN a ELSE b
Max(a, b) == IF a > b THEN a ELSE b

\* Integer floor(a / p) and ceil(a / p) for p > 0.
FloorDiv(a, p) == IF a >= 0 THEN a \div p ELSE -((-a + p - 1) \div p)
CeilDiv(a, p)  == -FloorDiv(-a, p)

\* JavaScript % operator: remainder keeps dividend sign.
JSMod(a, n) == IF a >= 0 THEN a % n ELSE -((-a) % n)
ModP(v) == JSMod(JSMod(v, P) + P, P)
Clamp(v, lo, hi) == Max(lo, Min(hi, v))

\* timeline.ts frameIndexOf(T, fpr)
FrameIndexOf(t) ==
  LET f == FloorDiv(t, Q) IN
  IF MUTANT = "M3" THEN JSMod(f, FPR)
  ELSE JSMod(JSMod(f, FPR) + FPR, FPR)

\* timeline.ts walkPrefix / walkOverlap
WalkPrefix(v, len) ==
  LET k == FloorDiv(v, P)
      rem == v - k * P
  IN k * len + Min(rem, len)

WalkOverlap(a, b) == WalkPrefix(b, W) - WalkPrefix(a, W)

\* game-state.ts redRadOverlap (absolute overlap with attack sector [7, 9))
RedTickOverlap(a, b) ==
  LET raw == WalkPrefix(b - ATTACK_START, ATTACK_LEN) - WalkPrefix(a - ATTACK_START, ATTACK_LEN)
  IN IF raw < 0 THEN -raw ELSE raw

\* timeline.ts crossingLines(a, b, boundary, fpr), in chronological order.
CrossingLines(a, b, bound) ==
  IF a = b THEN << >>
  ELSE IF b > a THEN
    LET kStart == IF MUTANT = "M1" THEN CeilDiv(a - bound, P) ELSE FloorDiv(a - bound, P) + 1
        kEnd   == FloorDiv(b - bound, P)
        n      == Max(0, kEnd - kStart + 1)
    IN [i \in 1..n |-> [dir |-> 1, line |-> bound + P * (kStart + i - 1)]]
  ELSE
    LET kStart == IF MUTANT = "M1" THEN CeilDiv(b - bound, P) ELSE FloorDiv(b - bound, P) + 1
        kEnd   == FloorDiv(a - bound, P)
        n      == Max(0, kEnd - kStart + 1)
    IN [i \in 1..n |-> [dir |-> -1, line |-> bound + P * (kEnd - i + 1)]]

LinesOf(bound) ==
  { bound + P * k : k \in FloorDiv(-ThetaMax - MaxStep - bound, P)..FloorDiv(ThetaMax + MaxStep - bound, P) + 1 }

Lines7  == LinesOf(B7)
Lines75 == LinesOf(B75)
Lines9  == LinesOf(B9)

Past(t, L) == IF t >= L THEN 1 ELSE 0

RECURSIVE NonDecSeqs(_, _, _)
NonDecSeqs(n, lo, hi) ==
  IF n = 0 THEN { << >> }
  ELSE UNION { { << v >> \o s : s \in NonDecSeqs(n - 1, v, hi) } : v \in lo..hi }

DtSet == DtForward \cup (IF ALLOW_BACKWARD_TIME THEN {-1} ELSE {})

RECURSIVE InsertEv(_, _)
InsertEv(ev, seq) ==
  IF seq = << >> THEN << ev >>
  ELSE IF ev.time <= Head(seq).time THEN << ev >> \o seq
  ELSE << Head(seq) >> \o InsertEv(ev, Tail(seq))

RECURSIVE SortEvents(_)
SortEvents(seq) ==
  IF seq = << >> THEN << >>
  ELSE InsertEv(Head(seq), SortEvents(Tail(seq)))

PushRun2(seq, val) ==
  LET n == Len(seq) IN
  IF n >= 2 /\ seq[n] = val /\ seq[n - 1] = val THEN seq
  ELSE Append(seq, val)

RECURSIVE CollapseSeq(_, _, _)
CollapseSeq(acc, vals, i) ==
  IF i > Len(vals) THEN acc
  ELSE CollapseSeq(PushRun2(acc, vals[i]), vals, i + 1)

RECURSIVE NonBurnoutTimes(_, _)
NonBurnoutTimes(evs, i) ==
  IF i > Len(evs) THEN << >>
  ELSE IF evs[i].kind = "burnout" THEN NonBurnoutTimes(evs, i + 1)
  ELSE << evs[i].time >> \o NonBurnoutTimes(evs, i + 1)

VARIABLES
  \* GameState fields (src/core/game-state.ts)
  theta, T, frameIndex, x, xMin, xMax,
  lastBoundary7LockMs, lastBoundary75LockMs, lastSeamArcMs,
  lastDemoSampleTime, hitTimeSet, hitTimes, grabbing,
  heat, burnoutActive, burnoutUntilMs, sawEmbedded,
  \* ghost variables for formal properties
  net7, net75, net9,
  lastHit7Tc, lastHit7True,
  lastHit75Tc, lastHit75True,
  lastSeamArcTc, lastSeamArcTrue,
  step

vars == << theta, T, frameIndex, x, xMin, xMax,
           lastBoundary7LockMs, lastBoundary75LockMs, lastSeamArcMs,
           lastDemoSampleTime, hitTimeSet, hitTimes, grabbing,
           heat, burnoutActive, burnoutUntilMs, sawEmbedded,
           net7, net75, net9,
           lastHit7Tc, lastHit7True,
           lastHit75Tc, lastHit75True,
           lastSeamArcTc, lastSeamArcTrue,
           step >>

Now == IF lastDemoSampleTime = NaN THEN 0 ELSE lastDemoSampleTime

NoStep == [
  kind |-> "none",
  lost7 |-> FALSE, lostWide7 |-> FALSE, tooClose7 |-> FALSE,
  lost75 |-> FALSE, lostWide75 |-> FALSE, tooClose75 |-> FALSE,
  lost9 |-> FALSE, lostWide9 |-> FALSE, tooClose9 |-> FALSE,
  slid |-> FALSE, both9 |-> FALSE, redInBurnout |-> FALSE,
  unsortedEvents |-> FALSE
]

Init ==
  /\ theta = 0
  /\ T = 0
  /\ frameIndex = 0
  /\ xMin = XLo
  /\ xMax = XHi
  /\ x = Clamp(XHi - IW * STRIDE, XLo, XHi)
  /\ lastBoundary7LockMs = NegInf
  /\ lastBoundary75LockMs = NegInf
  /\ lastSeamArcMs = NegInf
  /\ lastDemoSampleTime = NaN
  /\ hitTimeSet = {}
  /\ hitTimes = << >>
  /\ grabbing = FALSE
  /\ heat = 0
  /\ burnoutActive = FALSE
  /\ burnoutUntilMs = 0
  /\ sawEmbedded = FALSE
  /\ net7  = [L \in Lines7  |-> 0]
  /\ net75 = [L \in Lines75 |-> 0]
  /\ net9  = [L \in Lines9  |-> 0]
  /\ lastHit7Tc = NegInf
  /\ lastHit7True = NegInf
  /\ lastHit75Tc = NegInf
  /\ lastHit75True = NegInf
  /\ lastSeamArcTc = NegInf
  /\ lastSeamArcTrue = NegInf
  /\ step = NoStep

RECURSIVE Loop7(_, _, _, _, _, _, _, _)
Loop7(cs, tcs, ttcs, interp, suppressRev, i, st, burnoutNow) ==
  IF i > Len(cs) \/ (burnoutNow /\ MUTANT # "M14") \/ ~TRACK_7 THEN st
  ELSE
    LET dir == cs[i].dir
        tc == tcs[i]
        locked == MUTANT # "M8" /\ tc - st.lock < lockMs
        suppressed == dir = -1 /\ suppressRev
        hit == ~locked /\ ~suppressed
        rec == [tc |-> tc, trueTc |-> ttcs[i], interp |-> interp, hit |-> hit,
                suppressed |-> suppressed, prevTc |-> st.lastTc, prevTrue |-> st.lastTrue]
        newLock ==
          IF locked THEN (IF MUTANT = "M2" THEN tc ELSE st.lock)
          ELSE IF suppressed THEN st.lock
          ELSE (IF MUTANT = "M7" THEN st.lock ELSE tc)
    IN Loop7(cs, tcs, ttcs, interp, suppressRev, i + 1,
             [lock |-> newLock,
              lastTc |-> IF hit THEN tc ELSE st.lastTc,
              lastTrue |-> IF hit THEN ttcs[i] ELSE st.lastTrue,
              evs |-> IF hit THEN Append(st.evs, [time |-> tc, kind |-> "red7"]) ELSE st.evs,
              out |-> Append(st.out, rec)],
             burnoutNow)

RECURSIVE Loop75(_, _, _, _, _, _, _)
Loop75(cs, tcs, ttcs, interp, i, st, active) ==
  IF i > Len(cs) \/ ~active THEN st
  ELSE
    LET tc == tcs[i]
        locked == MUTANT # "M10" /\ tc - st.lock < lockMs
        hit == ~locked
        rec == [tc |-> tc, trueTc |-> ttcs[i], interp |-> interp, hit |-> hit,
                prevTc |-> st.lastTc, prevTrue |-> st.lastTrue]
        newLock ==
          IF locked THEN (IF MUTANT = "M9" THEN tc ELSE st.lock)
          ELSE IF MUTANT = "M10" THEN st.lock ELSE tc
    IN Loop75(cs, tcs, ttcs, interp, i + 1,
              [lock |-> newLock,
               lastTc |-> IF hit THEN tc ELSE st.lastTc,
               lastTrue |-> IF hit THEN ttcs[i] ELSE st.lastTrue,
               evs |-> IF hit THEN Append(st.evs, [time |-> tc, kind |-> "red75"]) ELSE st.evs,
               out |-> Append(st.out, rec)],
              active)

RECURSIVE Loop9(_, _, _, _, _, _, _)
Loop9(cs, tcs, ttcs, interp, i, st, burnoutNow) ==
  IF i > Len(cs) \/ (~TRACK_HEAT /\ ~SEAM_ARC_ENABLED) THEN st
  ELSE
    LET dir == cs[i].dir
        tc == tcs[i]
        doOverload == TRACK_HEAT /\ dir = 1 /\ ~burnoutNow /\ st.heat >= OVERLOAD_HEAT /\ st.heat < MAX_HEAT
        newHeat == IF doOverload THEN 0 ELSE st.heat
        discharged == doOverload
        doArc ==
          /\ SEAM_ARC_ENABLED
          /\ (MUTANT = "M13" \/ ~discharged)
          /\ (MUTANT = "M12" \/ tc - st.lock >= SEAM_ARC_COOLDOWN_MS)
        newLock ==
          IF doArc THEN tc
          ELSE IF (MUTANT = "M11" /\ SEAM_ARC_ENABLED /\ discharged) THEN tc
          ELSE st.lock
        rec == [tc |-> tc, trueTc |-> ttcs[i], interp |-> interp,
                overload |-> doOverload, arc |-> doArc,
                prevArcTc |-> st.lastArcTc, prevArcTrue |-> st.lastArcTrue]
        evs1 == IF doOverload THEN Append(st.evs, [time |-> tc, kind |-> "overload"]) ELSE st.evs
        evs2 == IF doArc THEN Append(evs1, [time |-> tc, kind |-> "seam_arc"]) ELSE evs1
    IN Loop9(cs, tcs, ttcs, interp, i + 1,
             [heat |-> newHeat,
              lock |-> newLock,
              lastArcTc |-> IF doArc THEN tc ELSE st.lastArcTc,
              lastArcTrue |-> IF doArc THEN ttcs[i] ELSE st.lastArcTrue,
              evs |-> evs2,
              out |-> Append(st.out, rec)],
             burnoutNow)

DirAt(cs, L) ==
  LET idx == { i \in 1..Len(cs) : cs[i].line = L }
  IN IF idx = {} THEN 0 ELSE cs[CHOOSE i \in idx : TRUE].dir

Lost7(out)  == \E i \in 1..Len(out) : out[i].interp /\ ~out[i].suppressed /\ out[i].tc - out[i].prevTc >= lockMs /\ ~out[i].hit
LostW7(out) == \E i \in 1..Len(out) : ~out[i].suppressed /\ out[i].trueTc - out[i].prevTrue >= lockMs /\ ~out[i].hit
Close7(out) == \E i \in 1..Len(out) : out[i].hit /\ out[i].tc - out[i].prevTc < lockMs

Lost75(out)  == \E i \in 1..Len(out) : out[i].interp /\ out[i].tc - out[i].prevTc >= lockMs /\ ~out[i].hit
LostW75(out) == \E i \in 1..Len(out) : out[i].trueTc - out[i].prevTrue >= lockMs /\ ~out[i].hit
Close75(out) == \E i \in 1..Len(out) : out[i].hit /\ out[i].tc - out[i].prevTc < lockMs

Lost9(out)  == \E i \in 1..Len(out) : out[i].interp /\ ~out[i].overload /\ out[i].tc - out[i].prevArcTc >= SEAM_ARC_COOLDOWN_MS /\ ~out[i].arc
LostW9(out) == \E i \in 1..Len(out) : ~out[i].overload /\ out[i].trueTc - out[i].prevArcTrue >= SEAM_ARC_COOLDOWN_MS /\ ~out[i].arc
Close9(out) == \E i \in 1..Len(out) : out[i].arc /\ out[i].tc - out[i].prevArcTc < SEAM_ARC_COOLDOWN_MS
Both9(out)  == \E i \in 1..Len(out) : out[i].overload /\ out[i].arc

UnsortedEv(evs) == \E i \in 1..(Len(evs) - 1) : evs[i].time > evs[i + 1].time

ApplyDemoRotation ==
  /\ grabbing
  /\ \E dTheta \in -MaxStep..MaxStep, dt \in DtSet :
       LET time == Now + dt
           b0 == TRACK_HEAT /\ burnoutActive /\ time >= burnoutUntilMs
           burn0 == IF b0 THEN FALSE ELSE burnoutActive
           heat0 == IF b0 THEN 0 ELSE heat
           burnUntil0 == IF b0 THEN 0 ELSE burnoutUntilMs
           a == T
           b == theta + dTheta
           dT == b - a
           overlap == WalkOverlap(a, b)
           effOverlap == IF MUTANT = "M4" THEN dT ELSE overlap
           moved == effOverlap * STRIDE
           newX == IF effOverlap # 0 THEN (IF MUTANT = "M5" THEN x + moved ELSE Clamp(x + moved, xMin, xMax)) ELSE x
           gap == time - lastDemoSampleTime
           canInterp == lastDemoSampleTime # NaN /\ gap > 0 /\ gap <= INTERP_MAX_GAP_MS /\ b # a
           hasTrue == lastDemoSampleTime # NaN /\ gap > 0
           lo == IF hasTrue THEN lastDemoSampleTime ELSE time
           redTicks == RedTickOverlap(a, b)
           heatGain == IF TRACK_HEAT /\ ~burn0 /\ redTicks > 0 THEN Min(MAX_HEAT, heat0 + redTicks) ELSE heat0
           trigBurn == TRACK_HEAT /\ ~burn0 /\ redTicks > 0 /\ (heat0 + redTicks >= MAX_HEAT)
           burn1 == IF trigBurn THEN TRUE ELSE burn0
           rawBurnUntil == time + BURNOUT_MS
           burnUntil1 == IF trigBurn THEN (IF rawBurnUntil > MaxTime THEN MaxTime + 1 ELSE rawBurnUntil) ELSE burnUntil0
           wasEmb == sawEmbedded
           emb0 == IF trigBurn THEN FALSE ELSE sawEmbedded
           emb1 == IF TRACK_7 /\ ~burn1 /\ dT > 0 /\ ((\E i \in 1..Len(CrossingLines(a, b, RIP_ARM_T)) : CrossingLines(a, b, RIP_ARM_T)[i].dir = 1) \/ (ModP(b) >= RIP_ARM_T /\ ModP(b) < B9))
                   THEN TRUE ELSE emb0
           ripCs == CrossingLines(a, b, RIP_TRIGGER_T)
           hasRipCross == \E i \in 1..Len(ripCs) : ripCs[i].dir = -1
           ripHit == TRACK_7 /\ ~burn1 /\ emb1 /\ dT < 0 /\ (hasRipCross \/ (ModP(b) <= RIP_TRIGGER_T /\ ModP(a) > RIP_TRIGGER_T))
           emb2 == IF ripHit THEN FALSE ELSE emb1
           emb3 == IF TRACK_7 /\ \E i \in 1..Len(CrossingLines(a, b, B9)) : CrossingLines(a, b, B9)[i].dir = 1 THEN FALSE ELSE emb2
           cs7  == CrossingLines(a, b, B7)
           cs75 == CrossingLines(a, b, B75)
           cs9  == CrossingLines(a, b, B9)
           n7   == IF TRACK_7 THEN Len(cs7) ELSE 0
           n75  == IF HAS_SECOND_SAW THEN Len(cs75) ELSE 0
           n9   == IF TRACK_HEAT \/ SEAM_ARC_ENABLED THEN Len(cs9) ELSE 0
           nRip == IF ripHit /\ hasRipCross THEN 1 ELSE 0
           total == n7 + n75 + n9 + nRip
           ttcChoices == IF canInterp \/ CHECK_WIDE
                         THEN NonDecSeqs(total, lo, time)
                         ELSE { [i \in 1..total |-> time] }
       IN
       \E ttcs \in ttcChoices :
         LET off7   == IF dT >= 0 THEN 0 ELSE n9 + n75
             off75  == IF dT >= 0 THEN n7 ELSE n9
             off9   == IF dT >= 0 THEN n7 + n75 ELSE 0
             offRip == n9 + n75 + n7
             tcs7   == [i \in 1..n7  |-> IF canInterp THEN ttcs[off7 + i] ELSE time]
             tt7    == [i \in 1..n7  |-> ttcs[off7 + i]]
             tcs75  == [i \in 1..n75 |-> IF canInterp THEN ttcs[off75 + i] ELSE time]
             tt75   == [i \in 1..n75 |-> ttcs[off75 + i]]
             tcs9   == [i \in 1..n9  |-> IF canInterp THEN ttcs[off9 + i] ELSE time]
             tt9    == [i \in 1..n9  |-> ttcs[off9 + i]]
             tcRip  == IF ~ripHit THEN NegInf ELSE IF hasRipCross THEN (IF canInterp THEN ttcs[offRip + 1] ELSE time) ELSE time
             burnEv == IF trigBurn THEN << [time |-> time, kind |-> "burnout"] >> ELSE << >>
             ripEv  == IF ripHit THEN << [time |-> tcRip, kind |-> "rip"] >> ELSE << >>
             st7  == Loop7(IF TRACK_7 THEN cs7 ELSE << >>, tcs7, tt7, canInterp, wasEmb \/ ripHit, 1,
                           [lock |-> lastBoundary7LockMs, lastTc |-> lastHit7Tc, lastTrue |-> lastHit7True, evs |-> << >>, out |-> << >>],
                           burn1)
             st75 == Loop75(IF HAS_SECOND_SAW THEN cs75 ELSE << >>, tcs75, tt75, canInterp, 1,
                            [lock |-> lastBoundary75LockMs, lastTc |-> lastHit75Tc, lastTrue |-> lastHit75True, evs |-> << >>, out |-> << >>],
                            HAS_SECOND_SAW /\ (~burn1 \/ MUTANT = "M14"))
             st9  == Loop9(IF TRACK_HEAT \/ SEAM_ARC_ENABLED THEN cs9 ELSE << >>, tcs9, tt9, canInterp, 1,
                           [heat |-> heatGain, lock |-> lastSeamArcMs, lastArcTc |-> lastSeamArcTc, lastArcTrue |-> lastSeamArcTrue, evs |-> << >>, out |-> << >>],
                           burn1)
             rawEvs == burnEv \o ripEv \o st7.evs \o st75.evs \o st9.evs
             sortedEvs == IF MUTANT = "M15" THEN rawEvs ELSE SortEvents(rawEvs)
             newHitTimes == NonBurnoutTimes(sortedEvs, 1)
             newHitSet == { newHitTimes[i] : i \in 1..Len(newHitTimes) }
             pushedSet == hitTimeSet \cup newHitSet
             pushedSeq ==
               IF ~TRACK_HIT_SEQ THEN << >>
               ELSE IF MUTANT = "M16" THEN CollapseSeq(newHitTimes, hitTimes, 1)
               ELSE CollapseSeq(hitTimes, newHitTimes, 1)
             prunedSeq ==
               IF ~TRACK_HIT_SEQ THEN << >>
               ELSE IF MUTANT = "M6" THEN pushedSeq
               ELSE CollapseSeq(<< >>, SelectSeq(pushedSeq, LAMBDA h : h > time - WINDOW_MS), 1)
         IN
         /\ theta' = b
         /\ T' = b
         /\ frameIndex' = FrameIndexOf(b)
         /\ x' = newX
         /\ lastBoundary7LockMs' = st7.lock
         /\ lastBoundary75LockMs' = st75.lock
         /\ lastSeamArcMs' = st9.lock
         /\ lastDemoSampleTime' = time
         /\ hitTimeSet' = IF ~TRACK_HIT_SET THEN {} ELSE IF MUTANT = "M6" THEN pushedSet ELSE { h \in pushedSet : h > time - WINDOW_MS }
         /\ hitTimes' = prunedSeq
         /\ heat' = st9.heat
         /\ burnoutActive' = burn1
         /\ burnoutUntilMs' = burnUntil1
         /\ sawEmbedded' = emb3
         /\ net7'  = [L \in Lines7  |-> net7[L]  + DirAt(cs7, L)]
         /\ net75' = [L \in Lines75 |-> net75[L] + DirAt(cs75, L)]
         /\ net9'  = [L \in Lines9  |-> net9[L]  + DirAt(cs9, L)]
         /\ lastHit7Tc' = st7.lastTc
         /\ lastHit7True' = IF CHECK_WIDE THEN st7.lastTrue ELSE NegInf
         /\ lastHit75Tc' = st75.lastTc
         /\ lastHit75True' = IF CHECK_WIDE THEN st75.lastTrue ELSE NegInf
         /\ lastSeamArcTc' = st9.lastArcTc
         /\ lastSeamArcTrue' = IF CHECK_WIDE THEN st9.lastArcTrue ELSE NegInf
         /\ step' = [
              kind |-> "rotate",
              lost7 |-> Lost7(st7.out), lostWide7 |-> LostW7(st7.out), tooClose7 |-> Close7(st7.out),
              lost75 |-> Lost75(st75.out), lostWide75 |-> LostW75(st75.out), tooClose75 |-> Close75(st75.out),
              lost9 |-> Lost9(st9.out), lostWide9 |-> LostW9(st9.out), tooClose9 |-> Close9(st9.out),
              slid |-> (newX # x /\ overlap = 0),
              both9 |-> Both9(st9.out),
              redInBurnout |-> (burn1 /\ (Len(st7.evs) > 0 \/ Len(st75.evs) > 0 \/ ripHit)),
              unsortedEvents |-> UnsortedEv(sortedEvs)
            ]
         /\ UNCHANGED << xMin, xMax, grabbing >>

BeginGrab ==
  /\ ~grabbing
  /\ \E dg \in DtSet :
       /\ grabbing' = TRUE
       /\ lastDemoSampleTime' = Now + dg
       /\ step' = NoStep
       /\ UNCHANGED << theta, T, frameIndex, x, xMin, xMax,
                       lastBoundary7LockMs, lastBoundary75LockMs, lastSeamArcMs,
                       hitTimeSet, hitTimes, heat, burnoutActive, burnoutUntilMs, sawEmbedded,
                       net7, net75, net9,
                       lastHit7Tc, lastHit7True, lastHit75Tc, lastHit75True,
                       lastSeamArcTc, lastSeamArcTrue >>

Release ==
  /\ grabbing
  /\ grabbing' = FALSE
  /\ step' = NoStep
  /\ UNCHANGED << theta, T, frameIndex, x, xMin, xMax,
                  lastBoundary7LockMs, lastBoundary75LockMs, lastSeamArcMs,
                  lastDemoSampleTime, hitTimeSet, hitTimes, heat, burnoutActive, burnoutUntilMs, sawEmbedded,
                  net7, net75, net9,
                  lastHit7Tc, lastHit7True, lastHit75Tc, lastHit75True,
                  lastSeamArcTc, lastSeamArcTrue >>

SetBounds ==
  /\ XLo < XHi
  /\ \E lo \in XLo..XHi, hi \in XLo..XHi, v \in (XLo - 1)..(XHi + 1) :
       /\ lo <= hi
       /\ xMin' = lo
       /\ xMax' = hi
       /\ x' = Clamp(v, lo, hi)
       /\ step' = NoStep
       /\ UNCHANGED << theta, T, frameIndex,
                       lastBoundary7LockMs, lastBoundary75LockMs, lastSeamArcMs,
                       lastDemoSampleTime, hitTimeSet, hitTimes, grabbing,
                       heat, burnoutActive, burnoutUntilMs, sawEmbedded,
                       net7, net75, net9,
                       lastHit7Tc, lastHit7True, lastHit75Tc, lastHit75True,
                       lastSeamArcTc, lastSeamArcTrue >>

Next == ApplyDemoRotation \/ BeginGrab \/ Release \/ SetBounds
Spec == Init /\ [][Next]_vars

Bounds ==
  /\ theta \in -ThetaMax..ThetaMax
  /\ Now \in -1..MaxTime
  /\ x \in (XLo - 1)..(XHi + 1)

TypeOK ==
  /\ theta \in Int /\ T = theta
  /\ frameIndex \in Int
  /\ x \in Int /\ xMin \in Int /\ xMax \in Int
  /\ lastBoundary7LockMs \in Int /\ lastBoundary75LockMs \in Int /\ lastSeamArcMs \in Int
  /\ lastDemoSampleTime \in Int
  /\ grabbing \in BOOLEAN
  /\ xMin <= xMax

Rotated == step.kind = "rotate"

ActiveHitSet ==
  IF TRACK_HIT_SEQ THEN { hitTimes[i] : i \in 1..Len(hitTimes) } ELSE hitTimeSet

\* Formal properties
OneHitPerCrossing ==
  /\ \A L \in Lines7  : net7[L]  = Past(T, L) - Past(0, L)
  /\ \A L \in Lines75 : net75[L] = Past(T, L) - Past(0, L)
  /\ \A L \in Lines9  : net9[L]  = Past(T, L) - Past(0, L)

NoLostHit ==
  /\ (TRACK_7 => ~step.lost7)
  /\ (HAS_SECOND_SAW => ~step.lost75)
  /\ (SEAM_ARC_ENABLED => ~step.lost9)

NoLostHitWide ==
  /\ (TRACK_7 => ~step.lostWide7)
  /\ (HAS_SECOND_SAW => ~step.lostWide75)
  /\ (SEAM_ARC_ENABLED => ~step.lostWide9)

FrameInRange == frameIndex \in 0..(FPR - 1)
WalkOnlyMovesX == ~step.slid
XInBounds == xMin <= x /\ x <= xMax
HitTimesWindowed == Rotated => \A h \in ActiveHitSet : h > lastDemoSampleTime - WINDOW_MS
HitTimesNotFuture == Rotated => \A h \in ActiveHitSet : h <= lastDemoSampleTime
HitTimesNonDecreasing == \A i \in 1..(Len(hitTimes) - 1) : hitTimes[i] <= hitTimes[i + 1]
HitTimesOrdered == \A i \in 1..(Len(hitTimes) - 1) : hitTimes[i] < hitTimes[i + 1]
EventsNonDecreasing == ~step.unsortedEvents
MinHitGap == ~step.tooClose7
MinSecondSawGap == ~step.tooClose75
MinSeamArcGap == ~step.tooClose9
SeamArcExcludesOverload == ~step.both9
BurnoutBlocksRed == ~step.redInBurnout
=============================================================================
