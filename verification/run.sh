#!/usr/bin/env bash
# Formal verification runner (lock-frame + enemy FSM). Usage:
#   npm run verify                                      # TLC baseline + mutants + expected counterexamples + conformance tests
#   npm run verify -- --mutate-code                     # also break the real code with each mutants/*.patch and expect tests to fail
#   npm run verify -- --quick                           # skip the slow lock-frame hit-timing baseline (about 75 s)
#   npm run verify -- --only lockframe|enemy            # run only lock-frame or only enemy FSM checks
#   npm run verify -- --only enemy --shard i/n          # shard enemy mutants (baseline, chart, conformance run only for i=1)
#   npm run verify -- --list                            # print the cfg files that would run without invoking TLC
#   TLA2TOOLS_JAR=/path/to/tla2tools.jar npm run verify # use a shared jar (still sha256-checked against tools.lock)
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LF="$ROOT/verification/lockframe"
EN="$ROOT/verification/enemy"
EN_OUT="${TMPDIR:-/tmp}/necro-jockey-enemy-out"
TOOLS="$ROOT/verification/.tools"
JAR="${TLA2TOOLS_JAR:-$TOOLS/tla2tools.jar}"
LOCK="$ROOT/verification/tools.lock"

MUTATE_CODE=0
QUICK=0
LIST=0
ONLY=""
SHARD_I=""
SHARD_N=""

set_only() {
  case "$1" in
    lockframe|enemy) ONLY="$1" ;;
    *) echo "invalid --only value: $1 (expected lockframe|enemy)" >&2; exit 2 ;;
  esac
}

set_shard() {
  if [[ ! "$1" =~ ^[0-9]+/[0-9]+$ ]]; then
    echo "invalid --shard value: $1 (expected i/n)" >&2
    exit 2
  fi
  SHARD_I="$((10#${1%/*}))"
  SHARD_N="$((10#${1#*/}))"
  if [ "$SHARD_N" -lt 1 ] || [ "$SHARD_I" -lt 1 ] || [ "$SHARD_I" -gt "$SHARD_N" ]; then
    echo "invalid --shard range: $1 (require 1 <= i <= n)" >&2
    exit 2
  fi
}

while [ $# -gt 0 ]; do
  case "$1" in
    --mutate-code) MUTATE_CODE=1; shift ;;
    --quick) QUICK=1; shift ;;
    --list) LIST=1; shift ;;
    --only)
      [ $# -ge 2 ] || { echo "missing value for --only" >&2; exit 2; }
      set_only "$2"
      shift 2
      ;;
    --only=*)
      set_only "${1#*=}"
      shift
      ;;
    --shard)
      [ $# -ge 2 ] || { echo "missing value for --shard" >&2; exit 2; }
      set_shard "$2"
      shift 2
      ;;
    --shard=*)
      set_shard "${1#*=}"
      shift
      ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
done

run_lockframe() {
  [ -z "$ONLY" ] || [ "$ONLY" = "lockframe" ]
}

run_enemy() {
  [ -z "$ONLY" ] || [ "$ONLY" = "enemy" ]
}

run_enemy_full() {
  [ -z "$SHARD_N" ] || [ "$SHARD_I" -eq 1 ]
}

in_enemy_shard() {
  local idx="$1"
  [ -z "$SHARD_N" ] && return 0
  [ $(( (idx % SHARD_N) + 1 )) -eq "$SHARD_I" ]
}

LC_COLLATE=C

if [ "$LIST" = 1 ]; then
  if run_lockframe; then
    echo "verification/lockframe/moves.cfg"
    if [ "$QUICK" != 1 ]; then
      echo "verification/lockframe/hits.cfg"
      echo "verification/lockframe/saw75.cfg"
      echo "verification/lockframe/seam_arc.cfg"
      echo "verification/lockframe/window.cfg"
      echo "verification/lockframe/nondec.cfg"
    fi
    for cfg in "$LF"/mutants/M*.cfg; do
      [ -e "$cfg" ] || continue
      echo "verification/lockframe/mutants/$(basename "$cfg")"
    done
    for cfg in "$LF"/expected/*.cfg; do
      [ -e "$cfg" ] || continue
      echo "verification/lockframe/expected/$(basename "$cfg")"
    done
  fi
  if run_enemy; then
    if run_enemy_full; then
      echo "verification/enemy/baseline.cfg"
    fi
    idx=0
    for cfg in "$EN"/mutants/M*.cfg; do
      [ -e "$cfg" ] || continue
      if in_enemy_shard "$idx"; then
        echo "verification/enemy/mutants/$(basename "$cfg")"
      fi
      idx=$((idx + 1))
    done
  fi
  exit 0
fi

# ---- tools (never downloads anything) -------------------------------------
JAVA_BIN="${JAVA:-}"
if [ -z "$JAVA_BIN" ]; then
  for c in /opt/homebrew/opt/openjdk@21/bin/java /usr/local/opt/openjdk@21/bin/java; do
    [ -x "$c" ] && JAVA_BIN="$c" && break
  done
fi
if [ -z "$JAVA_BIN" ] && command -v java >/dev/null && java -version >/dev/null 2>&1; then
  JAVA_BIN="$(command -v java)"
fi
if [ -z "$JAVA_BIN" ] || ! "$JAVA_BIN" -version >/dev/null 2>&1; then
  echo "verify: no Java runtime. Install one (Java 11+), e.g. 'brew install openjdk@21', or set JAVA=/path/to/java." >&2
  exit 3
fi

want_url="$(sed -n 's/^url=//p' "$LOCK")"
want_sha="$(sed -n 's/^sha256=//p' "$LOCK")"
if [ ! -f "$JAR" ]; then
  echo "verify: missing $JAR" >&2
  echo "  download it once:  mkdir -p '$TOOLS' && curl -fL -o '$JAR' '$want_url'" >&2
  exit 3
fi
JAR="$(cd "$(dirname "$JAR")" && pwd)/$(basename "$JAR")"
got_sha="$(shasum -a 256 "$JAR" | cut -d' ' -f1)"
if [ "$got_sha" != "$want_sha" ]; then
  echo "verify: $JAR sha256 is $got_sha, tools.lock wants $want_sha" >&2
  exit 3
fi

FAIL=0
fail() { echo "FAIL  $*"; FAIL=1; }
pass() { echo "ok    $*"; }

# Run TLC on one config. Prints the violated invariant name, "pass", or "error".
tlc_in() {
  local dir="$1" mod="$2" out_dir="$3" cfg="$4" workers="$5" out
  out="$(cd "$dir" && "$JAVA_BIN" -XX:+UseParallelGC -cp "$JAR" tlc2.TLC -workers "$workers" \
          -metadir "$(mktemp -d)" -config "$cfg" "$mod" 2>&1)"
  printf '%s\n' "$out" > "$out_dir/$(echo "$cfg" | tr '/' '_' | sed 's/\.cfg$//').out"
  if grep -q "Model checking completed. No error has been found." <<<"$out"; then
    echo pass
  elif inv="$(sed -n 's/^Error: Invariant \([A-Za-z0-9_]*\) is violated.*/\1/p' <<<"$out" | head -1)" && [ -n "$inv" ]; then
    echo "$inv"
  else
    echo error
  fi
}

if run_lockframe; then
  mkdir -p "$LF/out"
  echo "== lockframe: TLC baseline (every formal property must hold)"
  for cfg in moves.cfg hits.cfg saw75.cfg seam_arc.cfg window.cfg nondec.cfg; do
    if [ "$cfg" != moves.cfg ] && [ "$QUICK" = 1 ]; then echo "skip  $cfg (--quick)"; continue; fi
    r="$(tlc_in "$LF" LockFrame.tla "$LF/out" "$cfg" auto)"
    if [ "$r" = pass ]; then pass "lockframe/$cfg"; else fail "lockframe/$cfg -> $r (see verification/lockframe/out/)"; fi
  done

  echo "== lockframe: state chart (regenerated from the model, must match the committed files)"
  LF_CHART_OUT="$LF/out/chart"
  mkdir -p "$LF_CHART_OUT"
  if node "$LF/chart.mjs" --java "$JAVA_BIN" --jar "$JAR" --out "$LF_CHART_OUT/chart.mmd" --report "$LF_CHART_OUT/chart-report.md" >"$LF_CHART_OUT/chart.log" 2>&1; then
    if cmp -s "$LF_CHART_OUT/chart.mmd" "$LF/chart.mmd" && cmp -s "$LF_CHART_OUT/chart-report.md" "$LF/chart-report.md"; then
      pass "lockframe/chart.mmd and chart-report.md match the model"
    else
      fail "lockframe/chart.mmd or chart-report.md is stale; run 'node verification/lockframe/chart.mjs' and commit (compare with $LF_CHART_OUT/)"
    fi
  else
    fail "lockframe/chart.mjs failed (see $LF_CHART_OUT/chart.log)"
  fi

  echo "== lockframe: TLC mutants (each must break its property)"
  for cfg in "$LF"/mutants/M*.cfg; do
    [ -e "$cfg" ] || continue
    name="$(basename "$cfg" .cfg)"
    want="$(sed -n 's/^\\\* Must violate \([A-Za-z0-9_]*\)\..*/\1/p' "$cfg")"
    r="$(tlc_in "$LF" LockFrame.tla "$LF/out" "mutants/$name.cfg" auto)"
    if [ "$r" = "$want" ]; then pass "lockframe/$name breaks $want"; else fail "lockframe/$name: wanted $want violated, got $r"; fi
  done

  echo "== lockframe: TLC expected counterexamples (report only, the user decides design vs bug)"
  for cfg in "$LF"/expected/*.cfg; do
    [ -e "$cfg" ] || continue
    name="$(basename "$cfg" .cfg)"
    r="$(tlc_in "$LF" LockFrame.tla "$LF/out" "expected/$name.cfg" auto)"
    case "$r" in
      "$name") echo "note  lockframe/$name: counterexample found as expected (verification/lockframe/out/expected_$name.out)" ;;
      pass)    echo "note  lockframe/$name: no counterexample this time (the model changed?)" ;;
      *)       fail "lockframe/expected/$name -> $r" ;;
    esac
  done

  echo "== lockframe: conformance test on the real code"
  if (cd "$ROOT" && npx vitest run verification/lockframe/conformance.test.ts >"$LF/out/conformance.out" 2>&1); then
    pass "lockframe/conformance.test.ts"
  else
    fail "lockframe/conformance.test.ts (see verification/lockframe/out/conformance.out)"
  fi
fi

if run_enemy; then
  mkdir -p "$EN_OUT"
  if run_enemy_full; then
    echo "== enemy: TLC baseline (every formal property must hold)"
    r="$(tlc_in "$EN" EnemyFSM.tla "$EN_OUT" baseline.cfg auto)"
    if [ "$r" = pass ]; then pass "enemy/baseline.cfg"; else fail "enemy/baseline.cfg -> $r (see $EN_OUT/)"; fi

    echo "== enemy: state chart (regenerated from the model, must match the committed files)"
    CHART_OUT="$EN_OUT/chart"
    mkdir -p "$CHART_OUT"
    if node "$EN/chart.mjs" --java "$JAVA_BIN" --jar "$JAR" --out "$CHART_OUT/chart.mmd" --report "$CHART_OUT/chart-report.md" >"$CHART_OUT/chart.log" 2>&1; then
      if cmp -s "$CHART_OUT/chart.mmd" "$EN/chart.mmd" && cmp -s "$CHART_OUT/chart-report.md" "$EN/chart-report.md"; then
        pass "enemy/chart.mmd and chart-report.md match the model"
      else
        fail "enemy/chart.mmd or chart-report.md is stale; run 'node verification/enemy/chart.mjs' and commit (compare with $CHART_OUT/)"
      fi
    else
      fail "enemy/chart.mjs failed (see $CHART_OUT/chart.log)"
    fi
  fi

  echo "== enemy: TLC mutants (each must break its property)"
  idx=0
  for cfg in "$EN"/mutants/M*.cfg; do
    [ -e "$cfg" ] || continue
    if in_enemy_shard "$idx"; then
      name="$(basename "$cfg" .cfg)"
      want="$(sed -n 's/^\\\* Must violate \([A-Za-z0-9_]*\)\..*/\1/p' "$cfg")"
      r="$(tlc_in "$EN" EnemyFSM.tla "$EN_OUT" "mutants/$name.cfg" auto)"
      if [ "$r" = "$want" ]; then pass "enemy/$name breaks $want"; else fail "enemy/$name: wanted $want violated, got $r"; fi
    fi
    idx=$((idx + 1))
  done

  if run_enemy_full; then
    echo "== enemy: conformance test on the real code"
    if (cd "$ROOT" && npx vitest run verification/enemy/conformance.test.ts >"$EN_OUT/conformance.out" 2>&1); then
      pass "enemy/conformance.test.ts"
    else
      fail "enemy/conformance.test.ts (see $EN_OUT/conformance.out)"
    fi
  fi
fi

if [ "$MUTATE_CODE" = 1 ]; then
  echo "== real-code mutants (conformance tests must fail on each patch)"
  if [ -n "$(cd "$ROOT" && git status --porcelain -- src)" ]; then
    fail "src/ has uncommitted changes; refusing to patch it"
  else
    if run_lockframe; then
      for patch in "$LF"/mutants/M*.patch; do
        [ -e "$patch" ] || continue
        name="$(basename "$patch" .patch)"
        if ! (cd "$ROOT" && git apply "$patch"); then fail "lockframe/$name.patch does not apply"; continue; fi
        if (cd "$ROOT" && npx vitest run verification/lockframe/conformance.test.ts >"$LF/out/code-$name.out" 2>&1); then
          fail "lockframe/$name.patch: conformance test still passes"
        else
          pass "lockframe/$name.patch caught"
        fi
        (cd "$ROOT" && git apply -R "$patch") || { fail "could not revert lockframe/$name.patch"; break; }
      done
    fi

    if run_enemy; then
      idx=0
      for patch in "$EN"/mutants/M*.patch; do
        [ -e "$patch" ] || continue
        if in_enemy_shard "$idx"; then
          name="$(basename "$patch" .patch)"
          if ! (cd "$ROOT" && git apply "$patch"); then fail "enemy/$name.patch does not apply"; idx=$((idx + 1)); continue; fi
          if (cd "$ROOT" && npx vitest run verification/enemy/conformance.test.ts -t "model-trace replay|randomized sessions" >"$EN_OUT/code-$name.out" 2>&1); then
            fail "enemy/$name.patch: conformance test still passes"
          else
            pass "enemy/$name.patch caught"
          fi
          (cd "$ROOT" && git apply -R "$patch") || { fail "could not revert enemy/$name.patch"; break; }
        fi
        idx=$((idx + 1))
      done
    fi
  fi
fi

if [ "$FAIL" = 0 ]; then echo "verify: all checks as expected"; else echo "verify: FAILED"; fi
exit "$FAIL"
