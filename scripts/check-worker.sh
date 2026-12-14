#!/usr/bin/env bash
# Off-process worker gate (#142). core/work.aura stopped parsing at a8eddae
# because one closing paren was missing. The bridge saw the child exit, the
# core fell back to running law proofs and evolution on its own read loop,
# and the default game dropped from ~15 state Hz to ~6 Hz.
#
# This gate checks all three things that let that through:
#   1. every core/*.aura is paren-balanced (quote/comment aware);
#   2. every core/*.aura parses through the Aura reader;
#   3. core/work.aura boots and prints the work-ready line the bridge waits for.
#
# Aura has no parse-only switch that leaves the tree alone (--fmt/--unparse
# write <file>.fmt), so the parse step copies the sources into a temp dir.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
BIN="${AURA_BIN:-aura}"
if ! command -v "$BIN" >/dev/null 2>&1 && [[ ! -x "$BIN" ]]; then
  echo "no aura binary: set AURA_BIN" >&2
  exit 1
fi
limit="${WORKER_LIMIT_S:-90}"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/core"
cp core/*.aura "$tmp/core/"

fail=0

# 1. Paren balance. Strings, character literals, ';' line comments and
# nested '#| |#' block comments are skipped so an authored "(" or ")" in
# text cannot hide an unbalanced form.
python3 - core/*.aura << 'PY' || fail=1
import sys

def scan(path):
    depth = 0
    line = 1
    i = 0
    s = open(path, encoding="utf-8", errors="replace").read()
    n = len(s)
    block = 0
    while i < n:
        c = s[i]
        if c == "\n":
            line += 1
            i += 1
            continue
        if block:
            if s.startswith("#|", i):
                block += 1
                i += 2
            elif s.startswith("|#", i):
                block -= 1
                i += 2
            else:
                i += 1
            continue
        if c == ";":
            while i < n and s[i] != "\n":
                i += 1
            continue
        if s.startswith("#|", i):
            block = 1
            i += 2
            continue
        if c == '"':
            i += 1
            while i < n:
                if s[i] == "\\":
                    i += 2
                elif s[i] == '"':
                    i += 1
                    break
                else:
                    if s[i] == "\n":
                        line += 1
                    i += 1
            continue
        if c == "#" and i + 1 < n and s[i + 1] == "\\":
            # Character literal: #\( #\) #\" #\space.
            i += 2
            if i < n and s[i].isalpha():
                while i < n and s[i].isalpha():
                    i += 1
            else:
                i += 1
            continue
        if c == "(":
            depth += 1
        elif c == ")":
            depth -= 1
            if depth < 0:
                print(f"{path}:{line}: extra ')'", file=sys.stderr)
                return False
        i += 1
    if block:
        print(f"{path}: unclosed '#|' comment", file=sys.stderr)
        return False
    if depth != 0:
        print(f"{path}: {depth} unclosed '('", file=sys.stderr)
        return False
    return True

ok = True
for path in sys.argv[1:]:
    ok = scan(path) and ok
sys.exit(0 if ok else 1)
PY
if (( fail )); then
  echo "FAIL worker: unbalanced parentheses in core/" >&2
  exit 1
fi

# 2. Parse every core source. --fmt exits non-zero on a reader error and
# writes a .fmt beside the copy, never the tracked file.
for f in "$tmp"/core/*.aura; do
  if ! "$BIN" --fmt "$f" >/dev/null 2>"$tmp/parse.err"; then
    echo "FAIL worker: $(basename "$f") does not parse" >&2
    cat "$tmp/parse.err" >&2
    exit 1
  fi
done

# 3. Boot the worker exactly as the bridge does and wait for work-ready.
unset AURA_SANDBOX || true
"$BIN" --quiet --preset dev --grant network core/work.aura \
  >"$tmp/ready.out" 2>"$tmp/ready.err" </dev/null &
pid=$!
start=$SECONDS
ready=0
while (( SECONDS - start < limit )); do
  if grep -q '"op"[[:space:]]*:[[:space:]]*"work-ready"' "$tmp/ready.out" 2>/dev/null; then
    ready=1
    break
  fi
  if ! kill -0 "$pid" 2>/dev/null; then
    break
  fi
  sleep 0.1
done
kill "$pid" 2>/dev/null
wait "$pid" 2>/dev/null
if (( ! ready )); then
  echo "FAIL worker: core/work.aura never printed work-ready" >&2
  tail -20 "$tmp/ready.err" >&2 || true
  head -20 "$tmp/ready.out" >&2 || true
  exit 1
fi
echo "worker ready: all core sources parse and core/work.aura prints work-ready"
