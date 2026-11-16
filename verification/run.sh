#!/usr/bin/env bash
# Lock-frame verification. Usage:
#   npm run verify                  # TLC baseline + mutants + expected counterexamples + conformance test
#   npm run verify -- --mutate-code # also break the real code with each mutants/*.patch and expect the test to fail
#   npm run verify -- --quick       # skip the slow hit-timing baseline (about 75 s)
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LF="$ROOT/verification/lockframe"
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
tlc() {
  local cfg="$1" workers="$2" out
  out="$(cd "$LF" && "$JAVA_BIN" -XX:+UseParallelGC -cp "$JAR" tlc2.TLC -workers "$workers" \
          -metadir "$(mktemp -d)" -config "$cfg" LockFrame.tla 2>&1)"
  printf '%s\n' "$out" > "$LF/out/$(echo "$cfg" | tr '/' '_' | sed 's/\.cfg$//').out"
  if grep -q "Model checking completed. No error has been found." <<<"$out"; then
    echo pass
  elif inv="$(sed -n 's/^Error: Invariant \([A-Za-z0-9_]*\) is violated.*/\1/p' <<<"$out" | head -1)" && [ -n "$inv" ]; then
    echo "$inv"
  else
    echo error
  fi
}
mkdir -p "$LF/out"

echo "== TLC baseline (every formal property must hold)"
for cfg in moves.cfg hits.cfg; do
  if [ "$cfg" = hits.cfg ] && [ "$QUICK" = 1 ]; then echo "skip  hits.cfg (--quick)"; continue; fi
  r="$(tlc "$cfg" auto)"
  if [ "$r" = pass ]; then pass "$cfg"; else fail "$cfg -> $r (see verification/lockframe/out/)"; fi
done

echo "== TLC mutants (each must break its property)"
for cfg in "$LF"/mutants/M*.cfg; do
  name="$(basename "$cfg" .cfg)"
  want="$(sed -n 's/^\\\* Must violate \([A-Za-z0-9_]*\)\..*/\1/p' "$cfg")"
  r="$(tlc "mutants/$name.cfg" auto)"
  if [ "$r" = "$want" ]; then pass "$name breaks $want"; else fail "$name: wanted $want violated, got $r"; fi
done

echo "== TLC expected counterexamples (report only, the user decides design vs bug)"
for cfg in "$LF"/expected/*.cfg; do
  name="$(basename "$cfg" .cfg)"
  r="$(tlc "expected/$name.cfg" auto)"
  case "$r" in
    "$name") echo "note  $name: counterexample found as expected (verification/lockframe/out/expected_$name.out)" ;;
    pass)    echo "note  $name: no counterexample this time (the model changed?)" ;;
    *)       fail "expected/$name -> $r" ;;
  esac
done

echo "== conformance test on the real code"
if (cd "$ROOT" && npx vitest run verification/lockframe/conformance.test.ts >"$LF/out/conformance.out" 2>&1); then
  pass "conformance.test.ts"
else
  fail "conformance.test.ts (see verification/lockframe/out/conformance.out)"
fi

if [ "$MUTATE_CODE" = 1 ]; then
  echo "== real-code mutants (conformance test must fail on each patch)"
  if [ -n "$(cd "$ROOT" && git status --porcelain -- src)" ]; then
    fail "src/ has uncommitted changes; refusing to patch it"
  else
    for patch in "$LF"/mutants/M*.patch; do
      name="$(basename "$patch" .patch)"
      if ! (cd "$ROOT" && git apply "$patch"); then fail "$name.patch does not apply"; continue; fi
      if (cd "$ROOT" && npx vitest run verification/lockframe/conformance.test.ts >"$LF/out/code-$name.out" 2>&1); then
        fail "$name.patch: conformance test still passes"
      else
        pass "$name.patch caught"
      fi
      (cd "$ROOT" && git apply -R "$patch") || { fail "could not revert $name.patch"; break; }
    done
  fi
fi

if [ "$FAIL" = 0 ]; then echo "verify: all checks as expected"; else echo "verify: FAILED"; fi
exit "$FAIL"
