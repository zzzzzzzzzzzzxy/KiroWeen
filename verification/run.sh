#!/usr/bin/env bash
# Formal verification runner (lock-frame + enemy FSM). Usage:
#   npm run verify                  # TLC baseline + mutants + expected counterexamples + conformance tests
#   npm run verify -- --mutate-code # also break the real code with each mutants/*.patch and expect tests to fail
#   npm run verify -- --quick       # skip the slow lock-frame hit-timing baseline (about 75 s)
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LF="$ROOT/verification/lockframe"
EN="$ROOT/verification/enemy"
EN_OUT="${TMPDIR:-/tmp}/necro-jockey-enemy-out"
TOOLS="$ROOT/verification/.tools"
JAR="$TOOLS/tla2tools.jar"
LOCK="$ROOT/verification/tools.lock"

MUTATE_CODE=0
QUICK=0
for arg in "$@"; do
  case "$arg" in
    --mutate-code) MUTATE_CODE=1 ;;
    --quick) QUICK=1 ;;
    *) echo "unknown option: $arg" >&2; exit 2 ;;
  esac
done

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

mkdir -p "$LF/out" "$EN_OUT"

echo "== lockframe: TLC baseline (every formal property must hold)"
for cfg in moves.cfg hits.cfg; do
  if [ "$cfg" = hits.cfg ] && [ "$QUICK" = 1 ]; then echo "skip  hits.cfg (--quick)"; continue; fi
  r="$(tlc_in "$LF" LockFrame.tla "$LF/out" "$cfg" auto)"
  if [ "$r" = pass ]; then pass "lockframe/$cfg"; else fail "lockframe/$cfg -> $r (see verification/lockframe/out/)"; fi
done

echo "== lockframe: TLC mutants (each must break its property)"
for cfg in "$LF"/mutants/M*.cfg; do
  name="$(basename "$cfg" .cfg)"
  want="$(sed -n 's/^\\\* Must violate \([A-Za-z0-9_]*\)\..*/\1/p' "$cfg")"
  r="$(tlc_in "$LF" LockFrame.tla "$LF/out" "mutants/$name.cfg" auto)"
  if [ "$r" = "$want" ]; then pass "lockframe/$name breaks $want"; else fail "lockframe/$name: wanted $want violated, got $r"; fi
done

echo "== lockframe: TLC expected counterexamples (report only, the user decides design vs bug)"
for cfg in "$LF"/expected/*.cfg; do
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

echo "== enemy: TLC mutants (each must break its property)"
for cfg in "$EN"/mutants/M*.cfg; do
  name="$(basename "$cfg" .cfg)"
  want="$(sed -n 's/^\\\* Must violate \([A-Za-z0-9_]*\)\..*/\1/p' "$cfg")"
  r="$(tlc_in "$EN" EnemyFSM.tla "$EN_OUT" "mutants/$name.cfg" auto)"
  if [ "$r" = "$want" ]; then pass "enemy/$name breaks $want"; else fail "enemy/$name: wanted $want violated, got $r"; fi
done

echo "== enemy: conformance test on the real code"
if (cd "$ROOT" && npx vitest run verification/enemy/conformance.test.ts >"$EN_OUT/conformance.out" 2>&1); then
  pass "enemy/conformance.test.ts"
else
  fail "enemy/conformance.test.ts (see $EN_OUT/conformance.out)"
fi

if [ "$MUTATE_CODE" = 1 ]; then
  echo "== real-code mutants (conformance tests must fail on each patch)"
  if [ -n "$(cd "$ROOT" && git status --porcelain -- src)" ]; then
    fail "src/ has uncommitted changes; refusing to patch it"
  else
    for patch in "$LF"/mutants/M*.patch; do
      name="$(basename "$patch" .patch)"
      if ! (cd "$ROOT" && git apply "$patch"); then fail "lockframe/$name.patch does not apply"; continue; fi
      if (cd "$ROOT" && npx vitest run verification/lockframe/conformance.test.ts >"$LF/out/code-$name.out" 2>&1); then
        fail "lockframe/$name.patch: conformance test still passes"
      else
        pass "lockframe/$name.patch caught"
      fi
      (cd "$ROOT" && git apply -R "$patch") || { fail "could not revert lockframe/$name.patch"; break; }
    done

    for patch in "$EN"/mutants/M*.patch; do
      name="$(basename "$patch" .patch)"
      if ! (cd "$ROOT" && git apply "$patch"); then fail "enemy/$name.patch does not apply"; continue; fi
      if (cd "$ROOT" && npx vitest run verification/enemy/conformance.test.ts -t "model-trace replay|randomized sessions" >"$EN_OUT/code-$name.out" 2>&1); then
        fail "enemy/$name.patch: conformance test still passes"
      else
        pass "enemy/$name.patch caught"
      fi
      (cd "$ROOT" && git apply -R "$patch") || { fail "could not revert enemy/$name.patch"; break; }
    done
  fi
fi

if [ "$FAIL" = 0 ]; then echo "verify: all checks as expected"; else echo "verify: FAILED"; fi
exit "$FAIL"
