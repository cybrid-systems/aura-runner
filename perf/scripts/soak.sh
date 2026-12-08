#!/usr/bin/env bash
# Long stability soak for the aura-runner core.
#
# One Aura build, one core process, one browser-paced client. Every
# minute the core's resource curve is sampled (RSS, fds, threads); every
# PROFILE_EVERY minutes aura-perf takes a native profile; the runtime's
# GC pause trace (AURA_GC_TRACE, nightly #5713) records every reclaim.
#
#   perf/scripts/soak.sh <aura-bin> <label> [hours] [tick-ms]
#
# The client is perf/mine-run.aura: it sleeps to hold one tick per tick-ms,
# reads the state back and prints a window line (the tick's p50/p99).
# RUN_SATURATE=1 sends immediately (the old overload mode).
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

BIN="${1:?aura binary}"
LABEL="${2:?label}"
HOURS="${3:-8}"
TICK_MS="${4:-16}"
PORT="${SOAK_PORT:-18897}"
PROFILE_EVERY="${PROFILE_EVERY:-30}"
OUT="$ROOT/perf/out/soak/$LABEL"
mkdir -p "$OUT"

AURA_LIB="$(cd "$(dirname "$(readlink -f "$BIN")")/.." && pwd)/lib"
export AURA_PATH="$HOME/code/aura-perf:${AURA_LIB}"
export AURA_SANDBOX=off
export AURA_RUNNER_PORT="$PORT"
export AURA_RUNNER_BIND=127.0.0.1
export AURA_GC_TRACE="$OUT/gc-trace.jsonl"

"$BIN" --preset dev --grant network core/main.aura > "$OUT/core.log" 2>&1 &
CORE=$!
CLIENT=""

cleanup() {
  [[ -n "$CLIENT" ]] && kill "$CLIENT" 2>/dev/null
  kill "$CORE" 2>/dev/null
  wait "$CORE" 2>/dev/null
}
trap cleanup EXIT

for _ in $(seq 150); do
  if (exec 3<>/dev/tcp/127.0.0.1/$PORT) 2>/dev/null; then exec 3<&- 3>&-; break; fi
  sleep 0.2
done
echo "core pid=$CORE port=$PORT label=$LABEL" | tee "$OUT/meta.txt"

# the client's tick count: hours of ticks at the cadence
TICKS=$(( HOURS * 3600 * 1000 / TICK_MS ))
RUN_PORT="$PORT" RUN_TICKS="$TICKS" RUN_TICK_MS="$TICK_MS" \
  "$BIN" --preset dev --grant network perf/mine-run.aura > "$OUT/client.log" 2>&1 &
CLIENT=$!

# the resource curve, once a minute
(
  echo "t,rss_kb,fds,threads,client_tick"
  while kill -0 "$CORE" 2>/dev/null; do
    now=$(date +%s)
    rss=$(awk '/^VmRSS:/ {print $2}' /proc/$CORE/status 2>/dev/null)
    fds=$(ls /proc/$CORE/fd 2>/dev/null | wc -l)
    thr=$(awk '/^Threads:/ {print $2}' /proc/$CORE/status 2>/dev/null)
    echo "$now,${rss:-0},${fds:-0},${thr:-0}" >> "$OUT/resources.csv"
    sleep 60
  done
) &
SAMPLER=$!

# a native profile every PROFILE_EVERY minutes
(
  n=1
  while kill -0 "$CORE" 2>/dev/null; do
    sleep $(( PROFILE_EVERY * 60 ))
    kill -0 "$CORE" 2>/dev/null || break
    aura-perf profile --pid "$CORE" --seconds 30 \
      --out "$OUT/profile-$(printf '%03d' "$n")" --json \
      > "$OUT/profile-$(printf '%03d' "$n").json" 2>/dev/null
    n=$(( n + 1 ))
  done
) &
PROFILER=$!

echo "soak started: $HOURS h, tick every ${TICK_MS} ms, profile every ${PROFILE_EVERY} min"
wait "$CORE"
echo "core exited"
