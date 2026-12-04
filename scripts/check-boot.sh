#!/usr/bin/env bash
# The core has to boot the way ./run.sh and the image start it: the
# default sandbox, --preset dev --grant network. A nightly that loads
# under AURA_SANDBOX=off but not under the sandbox is not playable.
# Prints the elapsed seconds; fails when the core exits or stays silent.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
unset AURA_SANDBOX || true
port="${AURA_RUNNER_PORT:-18796}"
limit="${BOOT_LIMIT_S:-120}"
mkdir -p out
log="out/boot-check.log"
: > "$log"
AURA_RUNNER_PORT="$port" aura --quiet --preset dev --grant network core/main.aura > "$log" 2>&1 &
pid=$!
start=$SECONDS
ok=0
while (( SECONDS - start < limit )); do
  if grep -q "PORT " "$log"; then ok=1; break; fi
  if ! kill -0 "$pid" 2>/dev/null; then break; fi
  sleep 0.2
done
kill "$pid" 2>/dev/null; wait "$pid" 2>/dev/null
if (( ok )); then
  echo "core booted with the sandbox on in $((SECONDS - start)) s"
  exit 0
fi
echo "core did not boot with the sandbox on" >&2
head -20 "$log" >&2
exit 1
