------------------------------ MODULE LockFrame ------------------------------
(***************************************************************************)
(* Lock-frame hit rule of Necro-Jockey (Day 1 core).                       *)
(*                                                                         *)
(* Covers src/core/game-state.ts applyRotation / beginGrab / setBounds and *)
(* src/core/timeline.ts crossingLines / frameIndexOf / walkOverlap, driven *)
(* the way src/main.ts drives them. MAPPING.md maps every line below to    *)
(* code. One applyRotation call is one atomic step (it is synchronous JS). *)
(*                                                                         *)
(* Abstractions (see REPORT.md "Scope"):                                   *)
(*  - Angles are integer ticks, 1 tick = 1/Q frame. theta and T share the  *)
(*    tick unit, so thetaToT is the identity here.                         *)
(*  - Times are integer ms, constants scaled down (lockMs, gap, window).   *)
(*  - The float interpolation of tc is not computed. When the code can    *)
(*    interpolate, tc is any integer in [lastSampleTime, time], and the tc  *)
(*    of one sample are non-decreasing in crossing order. conformance.     *)
(*    test.ts checks that the real float tc obeys exactly this.            *)
(*  - With integer times, "< lockMs - LOCK_EPS_MS" equals "< lockMs".      *)
(*  - hitsNormal / hitsCrit / damage are not modelled: applyRotation only  *)
(*    increments them, nothing in the rule reads them.                     *)
(***************************************************************************)
EXTENDS Integers, Sequences, FiniteSets, TLC

CONSTANTS
  Q,                  \* ticks per frame
  FPR,                \* BONE_SAW_SECTOR.framesPerRevolution (12)
  WALK_FRAMES,        \* config.ts WALK_FRAMES (6)
  BOUNDARY,           \* keyframeHitboxes[0].boundary (7)
  lockMs,             \* keyframeHitboxes[0].lockMs (50, scaled)
  INTERP_MAX_GAP_MS,  \* config.ts INTERP_MAX_GAP_MS (100, scaled)
  WINDOW_MS,          \* the 1000 ms window of hitTimes pruning (scaled)
  MaxStep,            \* max |dTheta| per sample, in ticks
  ThetaMax,           \* exploration bound on |theta|
  MaxTime,            \* exploration bound on time
  XLo, XHi,           \* range for xMin / xMax chosen by setBounds
  STRIDE,             \* x pixels per walked tick (stridePx / Q)
  DtForward,          \* non-negative timestamp steps between two events
  ALLOW_BACKWARD_TIME,\* may a timestamp also be 1 ms earlier than the previous one
  MUTANT              \* "none" or "M1".."M8", see mutants/README.md

ASSUME Q \in Nat \ {0} /\ lockMs > 0 /\ INTERP_MAX_GAP_MS > 0 /\ WINDOW_MS > 0
ASSUME XLo <= XHi
ASSUME MUTANT \in {"none", "M1", "M2", "M3", "M4", "M5", "M6", "M7", "M8"}

P == FPR * Q            \* ticks per revolution
B == BOUNDARY * Q       \* hit line, in ticks
W == WALK_FRAMES * Q    \* walk segment length, in ticks

NegInf == -1000000      \* lastHitTime = -Infinity   (createGameState)
NaN    == -2000000      \* lastSampleTime = NaN      (createGameState)

Min(a, b) == IF a < b THEN a ELSE b
Max(a, b) == IF a > b THEN a ELSE b

\* Math.floor(a / p) for integer a and p > 0, independent of TLC's \div on negatives.
FloorDiv(a, p) == IF a >= 0 THEN a \div p ELSE -((-a + p - 1) \div p)
CeilDiv(a, p)  == -FloorDiv(-a, p)
\* JavaScript's %, which keeps the sign of the dividend.
JSMod(a, n) == IF a >= 0 THEN a % n ELSE -((-a) % n)

\* game-state.ts clamp(v, min, max) = Math.max(min, Math.min(max, v))
Clamp(v, lo, hi) == Max(lo, Min(hi, v))

\* timeline.ts frameIndexOf: ((Math.floor(T) % fpr) + fpr) % fpr
FrameIndexOf(t) ==
  LET f == FloorDiv(t, Q) IN
  IF MUTANT = "M3" THEN JSMod(f, FPR)                       \* M3: no positive mod
  ELSE JSMod(JSMod(f, FPR) + FPR, FPR)

\* timeline.ts walkPrefix / walkOverlap
WalkPrefix(v) ==
  LET k == FloorDiv(v, P)
      rem == v - k * P
  IN k * W + Min(rem, W)
WalkOverlap(a, b) == WalkPrefix(b) - WalkPrefix(a)

\* timeline.ts crossingLines(a, b, boundary, fpr), in time order.
\* b > a : lines with a < line <= b, dir +1, ascending.
\* b < a : lines with b < line <= a, dir -1, descending.
\* M1 closes the interval: a <= line <= b (and b <= line <= a).
CrossingLines(a, b) ==
  IF a = b THEN << >>
  ELSE IF b > a THEN
    LET kStart == IF MUTANT = "M1" THEN CeilDiv(a - B, P) ELSE FloorDiv(a - B, P) + 1
        kEnd   == FloorDiv(b - B, P)
        n      == Max(0, kEnd - kStart + 1)
    IN [i \in 1..n |-> [dir |-> 1, line |-> B + P * (kStart + i - 1)]]
  ELSE
    LET kStart == IF MUTANT = "M1" THEN CeilDiv(b - B, P) ELSE FloorDiv(b - B, P) + 1
        kEnd   == FloorDiv(a - B, P)
        n      == Max(0, kEnd - kStart + 1)
    IN [i \in 1..n |-> [dir |-> -1, line |-> B + P * (kEnd - i + 1)]]

\* Every hit line the exploration can reach (for the ghost counter net).
Lines == { B + P * k : k \in FloorDiv(-ThetaMax - MaxStep - B, P)..FloorDiv(ThetaMax + MaxStep - B, P) + 1 }

\* 1 when position t is on or past line L.
Past(t, L) == IF t >= L THEN 1 ELSE 0

\* Non-decreasing integer sequences of length n with values in lo..hi.
NonDecSeqs(n, lo, hi) ==
  { s \in [1..n -> lo..hi] : \A i \in 1..(n - 1) : s[i] <= s[i + 1] }

ASSUME DtForward \subseteq Nat /\ ALLOW_BACKWARD_TIME \in BOOLEAN
DtSet == DtForward \cup (IF ALLOW_BACKWARD_TIME THEN {-1} ELSE {})

VARIABLES
  \* GameState fields (game-state.ts)
  theta, T, frameIndex, x, xMin, xMax,
  lastHitTime, lastSampleTime, hitTimes, grabbing,
  \* ghost variables, used only by the properties
  net,          \* net[L] = sum of dir over every crossing of line L that crossingLines reported
  lastHitTc,    \* tc of the latest hit actually emitted (unaffected by mutants)
  lastHitTrue,  \* true crossing time of that hit
  step          \* what the latest action did, as flags read by the properties

vars == << theta, T, frameIndex, x, xMin, xMax, lastHitTime, lastSampleTime,
           hitTimes, grabbing, net, lastHitTc, lastHitTrue, step >>

\* Latest timestamp seen; the next event is relative to it.
Now == IF lastSampleTime = NaN THEN 0 ELSE lastSampleTime

NoStep == [kind |-> "init", lost |-> FALSE, lostWide |-> FALSE, tooClose |-> FALSE, slid |-> FALSE]

\* Flags for one applyRotation call, from the per-crossing records of Loop.
Lost(out)     == \E i \in 1..Len(out) : out[i].interp /\ out[i].tc - out[i].prevHitTc >= lockMs /\ ~out[i].hit
LostWide(out) == \E i \in 1..Len(out) : out[i].trueTc - out[i].prevHitTrue >= lockMs /\ ~out[i].hit
TooClose(out) == \E i \in 1..Len(out) : out[i].hit /\ out[i].tc - out[i].prevHitTc < lockMs

\* Sum of dir over the reported crossings of line L (lines in one call are distinct).
DirAt(cs, L) ==
  LET idx == { i \in 1..Len(cs) : cs[i].line = L }
  IN IF idx = {} THEN 0 ELSE cs[CHOOSE i \in idx : TRUE].dir

Init ==
  /\ theta = 0
  /\ T = 0
  /\ frameIndex = 0
  /\ xMin = XLo
  /\ xMax = XHi
  /\ x = Clamp(XHi - W * STRIDE, XLo, XHi)
  /\ lastHitTime = NegInf
  /\ lastSampleTime = NaN
  /\ hitTimes = << >>
  /\ grabbing = FALSE
  /\ net = [L \in Lines |-> 0]
  /\ lastHitTc = NegInf
  /\ lastHitTrue = NegInf
  /\ step = NoStep

(***************************************************************************)
(* The for-loop over crossingLines in applyRotation, one crossing at a     *)
(* time. st carries lastHitTime and the ghosts through the loop.           *)
(***************************************************************************)
RECURSIVE Loop(_, _, _, _, _, _)
Loop(cs, tcs, ttcs, interp, i, st) ==
  IF i > Len(cs) THEN st
  ELSE
    LET tc     == tcs[i]
        locked == MUTANT # "M8" /\ tc - st.lastHitTime < lockMs   \* M8: no continue
        hit    == ~locked
        rec    == [dir |-> cs[i].dir, line |-> cs[i].line, tc |-> tc,
                   trueTc |-> ttcs[i], interp |-> interp, hit |-> hit,
                   prevHitTc |-> st.lastHitTc, prevHitTrue |-> st.lastHitTrue]
        newLastHitTime ==
          IF hit THEN (IF MUTANT = "M7" THEN st.lastHitTime ELSE tc)  \* M7: forget to set it
          ELSE (IF MUTANT = "M2" THEN tc ELSE st.lastHitTime)         \* M2: set it on a locked crossing
    IN Loop(cs, tcs, ttcs, interp, i + 1,
            [lastHitTime |-> newLastHitTime,
             lastHitTc   |-> IF hit THEN tc ELSE st.lastHitTc,
             lastHitTrue |-> IF hit THEN ttcs[i] ELSE st.lastHitTrue,
             pushed      |-> IF hit THEN Append(st.pushed, tc) ELSE st.pushed,
             out         |-> Append(st.out, rec)])

Prune(seq, cutoff) == SelectSeq(seq, LAMBDA h : h > cutoff)

(***************************************************************************)
(* main.ts onSample -> applyRotation(state, dTheta, time).                  *)
(* turntable-input.ts only sends samples while a pointer is grabbing.      *)
(***************************************************************************)
ApplyRotation ==
  /\ grabbing
  /\ \E dTheta \in -MaxStep..MaxStep, dt \in DtSet :
       LET time      == Now + dt
           a         == T
           b         == theta + dTheta                      \* s.T = thetaToT(s.theta)
           overlap   == WalkOverlap(a, b)
           moved     == IF MUTANT = "M4" THEN (b - a) * STRIDE ELSE overlap * STRIDE
           newX      == IF MUTANT = "M5" THEN x + moved ELSE Clamp(x + moved, xMin, xMax)
           cs        == CrossingLines(a, b)
           gap       == time - lastSampleTime
           canInterp == lastSampleTime # NaN /\ gap > 0 /\ gap <= INTERP_MAX_GAP_MS /\ b # a
           hasTrue   == lastSampleTime # NaN /\ gap > 0
           lo        == IF hasTrue THEN lastSampleTime ELSE time   \* closed: float tc can round onto lastSampleTime
       IN
       \E ttcs \in NonDecSeqs(Len(cs), lo, time) :
         LET tcs == IF canInterp THEN ttcs ELSE [i \in 1..Len(cs) |-> time]
             st0 == [lastHitTime |-> lastHitTime, lastHitTc |-> lastHitTc,
                     lastHitTrue |-> lastHitTrue, pushed |-> hitTimes, out |-> << >>]
             st  == Loop(cs, tcs, ttcs, canInterp, 1, st0)
         IN
         /\ theta' = b
         /\ T' = b
         /\ frameIndex' = FrameIndexOf(b)
         /\ x' = newX
         /\ lastHitTime' = st.lastHitTime
         /\ lastSampleTime' = time
         /\ hitTimes' = IF MUTANT = "M6" THEN st.pushed ELSE Prune(st.pushed, time - WINDOW_MS)
         /\ net' = [L \in Lines |-> net[L] + DirAt(cs, L)]
         /\ lastHitTc' = st.lastHitTc
         /\ lastHitTrue' = st.lastHitTrue
         /\ step' = [kind |-> "rotate", lost |-> Lost(st.out), lostWide |-> LostWide(st.out),
                     tooClose |-> TooClose(st.out), slid |-> (newX # x /\ overlap = 0)]
         /\ UNCHANGED << xMin, xMax, grabbing >>

(* main.ts onGrab: state.grabbing = true; beginGrab(state, e.timeStamp) *)
BeginGrab ==
  /\ ~grabbing
  /\ \E dg \in DtSet :
       /\ grabbing' = TRUE
       /\ lastSampleTime' = Now + dg
       /\ step' = [NoStep EXCEPT !.kind = "grab"]
       /\ UNCHANGED << theta, T, frameIndex, x, xMin, xMax, lastHitTime, hitTimes,
                       net, lastHitTc, lastHitTrue >>

(* main.ts onRelease: state.grabbing = false *)
Release ==
  /\ grabbing
  /\ grabbing' = FALSE
  /\ step' = [NoStep EXCEPT !.kind = "release"]
  /\ UNCHANGED << theta, T, frameIndex, x, xMin, xMax, lastHitTime, lastSampleTime,
                  hitTimes, net, lastHitTc, lastHitTrue >>

(* main.ts resize -> setBounds(state, layout). layout.ts guarantees xMin <= xMax.
   The ratio remap is abstracted to "any value v", followed by the real clamp. *)
SetBounds ==
  \E lo \in XLo..XHi, hi \in XLo..XHi, v \in (XLo - 1)..(XHi + 1) :
    /\ lo <= hi
    /\ xMin' = lo
    /\ xMax' = hi
    /\ x' = Clamp(v, lo, hi)
    /\ step' = [NoStep EXCEPT !.kind = "resize"]
    /\ UNCHANGED << theta, T, frameIndex, lastHitTime, lastSampleTime, hitTimes,
                    grabbing, net, lastHitTc, lastHitTrue >>

Next == ApplyRotation \/ BeginGrab \/ Release \/ SetBounds

Spec == Init /\ [][Next]_vars

\* Keep the state space finite. TLC still checks the invariants on states past it.
Bounds ==
  /\ theta \in -ThetaMax..ThetaMax
  /\ Now \in -1..MaxTime
  /\ x \in (XLo - 1)..(XHi + 1)

TypeOK ==
  /\ theta \in Int /\ T = theta
  /\ grabbing \in BOOLEAN
  /\ xMin <= xMax

(***************************************************************************)
(* Properties. REPORT.md states each one in plain words.                   *)
(***************************************************************************)

Rotated == step.kind = "rotate"

\* P1 One hit per crossing. For every hit line, the crossings that crossingLines
\* reported add up to the change of position relative to that line. So a
\* crossing is never reported twice, and never twice in a row in the same
\* direction. Each reported crossing goes through the loop once, so it gives
\* at most one hit.
OneHitPerCrossing == \A L \in Lines : net[L] = Past(T, L) - Past(0, L)

\* P2 No lost hit (formal, narrow): when the code interpolates, a crossing at
\* least lockMs after the previous emitted hit is a hit.
NoLostHit == ~step.lost

\* P2 wide (expected counterexample, report only): measured on true crossing
\* times, also in samples the code does not interpolate.
NoLostHitWide == ~step.lostWide

\* P3 frameIndex stays a valid frame (D2: [0, FRAMES_PER_REV), not [0, WALK_FRAMES)).
FrameInRange == frameIndex \in 0..(FPR - 1)

\* P3 x only moves when the sample overlaps the walk segment [0, WALK_FRAMES).
WalkOnlyMovesX == ~step.slid

\* P4 x stays inside the ratchet bounds, also after setBounds.
XInBounds == xMin <= x /\ x <= xMax

\* P5 hitTimes strictly increasing.
HitTimesOrdered == \A i \in 1..(Len(hitTimes) - 1) : hitTimes[i] < hitTimes[i + 1]

\* P5 after applyRotation returns (time = lastSampleTime), every entry is in the window.
HitTimesWindowed == Rotated => \A i \in 1..Len(hitTimes) : hitTimes[i] > lastSampleTime - WINDOW_MS

\* P5 upper end of the window (expected counterexample when time goes back, report only).
HitTimesNotFuture == Rotated => \A i \in 1..Len(hitTimes) : hitTimes[i] <= lastSampleTime

\* P6 two emitted hits are at least lockMs apart.
MinHitGap == ~step.tooClose

=============================================================================
