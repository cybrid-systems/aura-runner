#!/usr/bin/env bash
# Live-tick A/B: run the aura-runner core on one Aura build, drive it with
# perf/mine-run.aura at the browser's cadence, and report the tick
# latency and the core's memory curve.
#
#   perf/scripts/ab-live-tick.sh <aura-bin> <label> [ticks] [tick-ms]
#
# The client sleeps to hold the tick-ms cadence. RUN_SATURATE=1 sends
# immediately (the old overload mode). The A/B is only meaningful back to
# back on the same machine: the tick cost moves with the load.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

BIN="${1:?aura binary}"
LABEL="${2:?label}"
TICKS="${3:-3000}"
TICK_MS="${4:-16}"
PORT="${AB_PORT:-18899}"
OUT="$ROOT/perf/out/ab/$LABEL"
mkdir -p "$OUT"

AURA_LIB="$(cd "$(dirname "$(readlink -f "$BIN")")/.." && pwd)/lib"
export AURA_PATH="$ROOT/perf/../$HOME/code/aura-perf:${AURA_LIB}"
export AURA_PATH="$HOME/code/aura-perf:${AURA_LIB}"
export AURA_SANDBOX=off
export AURA_RUNNER_PORT="$PORT"
export AURA_RUNNER_BIND=127.0.0.1

"$BIN" --preset dev --grant network core/main.aura > "$OUT/core.log" 2>&1 &
CORE=$!
cleanup() { kill "$CORE" 2>/dev/null; wait "$CORE" 2>/dev/null; }
trap cleanup EXIT

for _ in $(seq 100); do
  if (exec 3<>/dev/tcp/127.0.0.1/$PORT) 2>/dev/null; then exec 3<&- 3>&-; break; fi
  sleep 0.2
done

# the core's resident size, once a second
(
  while kill -0 "$CORE" 2>/dev/null; do
    kb=$(awk '/^VmRSS:/ {print $2}' /proc/$CORE/status 2>/dev/null)
    echo "$(date +%s) ${kb:-0}" >> "$OUT/rss.csv"
    sleep 1
  done
) &
RSS_PID=$!

RUN_PORT="$PORT" RUN_TICKS="$TICKS" RUN_TICK_MS="$TICK_MS" \
  "$BIN" --preset dev --grant network perf/mine-run.aura > "$OUT/mine.log" 2>&1

echo "=== $LABEL ($BIN)"
grep -E "^window" "$OUT/mine.log" | tail -3
echo "rss: $(head -1 "$OUT/rss.csv" | cut -d' ' -f2) kB -> $(tail -1 "$OUT/rss.csv" | cut -d' ' -f2) kB"
kill "$RSS_PID" 2>/dev/null
