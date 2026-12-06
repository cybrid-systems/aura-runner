#!/usr/bin/env bash
# One leak probe: start the stack on a given Aura build, drive the core
# with the saturating driver, and print the core's RSS over time.
#
#   bash perf/leak-probe.sh LABEL AURA_HOME [MINUTES]
#
# The RSS is sampled from the shell (the same way the soak's resource
# sampler does it), not from the driver: the driver's own /proc read
# goes quiet after a while, and the number we need is the core's.
# The driver's log gives the tick count per window, so the RSS can be
# read against ticks as well as against time.
set -uo pipefail
ROOT=/home/parallels/code/aura-runner
SOAK=$(cd "$(dirname "$0")" && pwd)/out/soak-nightly
LABEL=${1:?label}
AURA_HOME=${2:?aura home}
MINUTES=${3:-8}
PERF_ROOT=${PERF_ROOT:-$HOME/code/aura-perf}

OUT="$SOAK/probe-$LABEL"
mkdir -p "$OUT"
rm -f "$OUT/mine.log" "$OUT/core.log" "$OUT/rss.csv"

export AURA_BIN="$AURA_HOME/bin/aura"
export AURA_LIB="$AURA_HOME/lib"
export AURA_PATH="$AURA_LIB:$PERF_ROOT"
export AURA_SANDBOX=off
export AURA_WORK="$ROOT"
export RUNNER_CORE_PORT=18961
export RUNNER_WEB_PORT=18131
export AURA_RUNNER_PORT=$RUNNER_CORE_PORT
export AURA_RUNNER_WEB=$RUNNER_WEB_PORT

cd "$ROOT"
for pid in $(pgrep -f 'perf/mine-run.aura' || true); do kill -9 "$pid" 2>/dev/null || true; done
for pid in $(pgrep -f 'core/main.aura' || true); do kill -9 "$pid" 2>/dev/null || true; done
for pid in $(pgrep -f 'bridge/server.mjs' || true); do kill -9 "$pid" 2>/dev/null || true; done
sleep 1
rm -f out/aura.port

setsid nohup "$AURA_BIN" --quiet --preset dev --grant network core/main.aura \
  > "$OUT/core.log" 2>&1 &
setsid nohup node bridge/server.mjs > "$OUT/bridge.log" 2>&1 &
for _ in $(seq 1 90); do [ -s out/aura.port ] && break; sleep 1; done
if [ ! -s out/aura.port ]; then
  echo "$LABEL: the core did not start" >&2
  tail -5 "$OUT/core.log" >&2
  exit 1
fi
CORE_PID=$(pgrep -f 'core/main.aura' | tail -1)
PORT=$(cat out/aura.port)
if [ -z "$CORE_PID" ] || [ ! -r "/proc/$CORE_PID/statm" ]; then
  echo "$LABEL: no readable core pid" >&2
  exit 1
fi
echo "$LABEL: $("$AURA_BIN" --version) core=$CORE_PID port=$PORT"

RUN_TICKS=99999999 RUN_WINDOW=1000 RUN_TICK_MS=0 RUN_PORT="$PORT" RUN_SEED=42 \
RUN_SERVER_PID="$CORE_PID" \
  "$AURA_BIN" --quiet --preset dev perf/mine-run.aura > "$OUT/mine.log" 2>&1 &
DRIVER=$!

printf 'elapsed_s,core_rss_kb,windows,ticks\n' > "$OUT/rss.csv"
start=$SECONDS
while [ $((SECONDS - start)) -lt $((MINUTES * 60)) ]; do
  rss=$(awk '/^VmRSS:/ {print $2}' "/proc/$CORE_PID/status" 2>/dev/null)
  [ -n "$rss" ] || rss=0
  wins=$(grep -c '^window ' "$OUT/mine.log" 2>/dev/null | head -1)
  ticks=$(grep -o 'ticks=[0-9]*' "$OUT/mine.log" 2>/dev/null | tail -1 | cut -d= -f2)
  printf '%s,%s,%s,%s\n' "$((SECONDS - start))" "$rss" "${wins:-0}" "${ticks:-0}" >> "$OUT/rss.csv"
  sleep 10
done

kill "$DRIVER" 2>/dev/null || true
sleep 1
for pid in $(pgrep -f 'core/main.aura' || true); do kill -9 "$pid" 2>/dev/null || true; done
for pid in $(pgrep -f 'bridge/server.mjs' || true); do kill -9 "$pid" 2>/dev/null || true; done

echo "=== $LABEL: elapsed -> core RSS (windows, ticks) ==="
awk -F, 'NR>1 {printf "  %4ss  rss=%8.1f MB  windows=%s  ticks=%s\n", $1, $2/1024, $3, $4}' "$OUT/rss.csv"
