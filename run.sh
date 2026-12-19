#!/usr/bin/env bash
# One command: the verified Aura nightly plus the browser.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"
mkdir -p out .tools

# shellcheck source=scripts/aura-path.sh
source "$ROOT/scripts/aura-path.sh"

# A chosen port stays put. The defaults slide forward when something else
# already has them, which is common on a shared machine.
port_free() {
  python3 - "$1" << 'PY'
import socket, sys
s = socket.socket()
try:
    s.bind(("127.0.0.1", int(sys.argv[1])))
except OSError:
    sys.exit(1)
finally:
    s.close()
PY
}

pick_port() {
  local name="$1" chosen="$2" explicit="$3" start="$4"
  if port_free "$chosen"; then
    echo "$chosen"
    return
  fi
  if [[ "$explicit" == 1 ]]; then
    echo "${name} port ${chosen} is already in use" >&2
    exit 1
  fi
  local p
  for p in $(seq "$start" $((start + 30))); do
    if port_free "$p"; then
      echo "${name} port ${chosen} is in use; using ${p}" >&2
      echo "$p"
      return
    fi
  done
  echo "no free ${name} port near ${chosen}" >&2
  exit 1
}

if [[ -n "${AURA_RUNNER_WEB:-}" ]]; then
  WEB_PORT="$(pick_port web "$AURA_RUNNER_WEB" 1 8080)"
else
  WEB_PORT="$(pick_port web 8080 0 8081)"
fi
if [[ -n "${AURA_RUNNER_PORT:-}" ]]; then
  AURA_PORT="$(pick_port aura "$AURA_RUNNER_PORT" 1 8765)"
else
  AURA_PORT="$(pick_port aura 8765 0 8766)"
fi

if [[ "${1:-}" == "minimax" ]]; then
  # The loader prints one line and continues with DeepSeek or offline.
  export LUMEN_LLM="minimax"
elif [[ "${1:-}" == "deepseek" ]]; then
  export LUMEN_LLM="deepseek"
elif [[ -n "${1:-}" ]]; then
  echo "usage: ./run.sh [deepseek]" >&2
  exit 1
fi

_lumen_export="$(mktemp)"
chmod 600 "$_lumen_export"
if ! python3 "$ROOT/scripts/lumen_config.py" --export-file "$_lumen_export"; then
  rm -f "$_lumen_export"
  echo "Could not read settings (lumen.toml or .env)." >&2
  exit 1
fi
# shellcheck disable=SC1090
source "$_lumen_export" || { rm -f "$_lumen_export"; exit 1; }
rm -f "$_lumen_export"
unset _lumen_export

aura_from=""
aura_ver=""
if [[ -z "${AURA_BIN:-}" ]]; then
  _bin_out="$(mktemp)"
  if [[ "$(uname -s)" == "Linux" && -z "${AURA_VERSION:-}" && -z "${AURA_DOWNLOAD_BASE:-}" ]]; then
    # The rolling alias can move to a build that has not passed the
    # nightly gate. Play the verified pin instead; the rolling alias left
    # a densify window red and froze the run after the first level.
    echo "Aura: checking the verified nightly pin" >&2
    if ! bash "$ROOT/scripts/install-aura.sh" >"$_bin_out"; then
      rm -f "$_bin_out"
      echo "Could not install the verified Aura pin." >&2
      echo "Run ./run.sh once while online, set AURA_VERSION=nightly to follow the rolling nightly, or set AURA_BIN." >&2
      exit 1
    fi
    AURA_BIN="$(tr -d '\r' < "$_bin_out")/aura"
    aura_from="download"
    if [[ -n "${AURA_OFFLINE:-}" ]]; then aura_from="offline"; fi
    _ver_err="$(mktemp)"
    aura_ver="$("$AURA_BIN" --version 2>"$_ver_err" || true)"
    if [[ -z "$aura_ver" ]]; then
      cat "$_ver_err" >&2 || true
      rm -f "$_ver_err" "$_bin_out"
      exit 1
    fi
    rm -f "$_ver_err"
  else
    if ! install_aura "$ROOT" >"$_bin_out"; then
      rm -f "$_bin_out"
      exit 1
    fi
    AURA_BIN="$(tr -d '\r' < "$_bin_out")"
    aura_from="${AURA_READY_FROM:-download}"
    aura_ver="${AURA_READY_VERSION:-}"
  fi
  rm -f "$_bin_out"
else
  aura_from="AURA_BIN"
fi
if [[ "$(printf '%s\n' "$AURA_BIN" | wc -l)" -ne 1 || ! -x "$AURA_BIN" ]]; then
  echo "Aura binary path is not a single executable: [$AURA_BIN]" >&2
  echo "Set AURA_BIN to a prebuilt Aura, or unset it to download the nightly." >&2
  exit 1
fi
if [[ -z "$aura_ver" ]]; then
  _ver_err="$(mktemp)"
  aura_ver="$("$AURA_BIN" --version 2>"$_ver_err" || true)"
  if [[ -z "$aura_ver" ]]; then
    echo "Could not run ${AURA_BIN} --version." >&2
    cat "$_ver_err" >&2 || true
    rm -f "$_ver_err"
    echo "Set AURA_BIN to a prebuilt Aura for this machine, or unset it to download the nightly." >&2
    exit 1
  fi
  rm -f "$_ver_err"
fi

# Play leaves the sandbox on. Preset dev grants mutate, read, and write.
# AURA_SANDBOX=off is a debug escape, not normal play. This nightly does
# not path-scope write:out/; the game only writes under out/.
export AURA_WORK="$ROOT"
# Long-lived core server: opt out of Moving compaction like `aura run`
# (Aura #5907), so one fiber's rebind cannot leave the densify window red.
export AURA_ARENA_MOVING_COMPACT="${AURA_ARENA_MOVING_COMPACT:-0}"
if [[ -n "${AURA_SANDBOX+x}" ]]; then
  export AURA_SANDBOX
else
  unset AURA_SANDBOX || true
fi
export AURA_EVO_LOG="$ROOT/out/evo.jsonl"
export AURA_RUNNER_PORT="$AURA_PORT"
export AURA_RUNNER_WEB="$WEB_PORT"

# shellcheck source=scripts/probe-llm.sh
source "$ROOT/scripts/probe-llm.sh"
configure_llm
: > "$AURA_EVO_LOG" || true
rm -f out/aura.port out/boot.txt
# The deterministic kernel is optional. With a compiler it is built
# into out/kernel; without one the game keeps the Aura/JS path.
# LUMEN_BUILD_KERNEL=0 keeps a clean-cache run compiler-free.
if [[ "${LUMEN_BUILD_KERNEL:-1}" != 0 ]]; then
  bash "$ROOT/scripts/build-kernel.sh" || true
fi
KERNEL_GRANT="network"
if [[ -f "$ROOT/out/kernel/liblumen_kernel.so" ]]; then
  KERNEL_GRANT="network,ffi"
  export LUMEN_KERNEL="${LUMEN_KERNEL:-1}"
  export LUMEN_TRIAL_KERNEL="${LUMEN_TRIAL_KERNEL:-1}"
fi

# The prebuilt binary loads the game in-process. That needs no compiler.
# The page is served as soon as it binds; it retries until the core listens.
# AURA_CORE_WAIT is how long one boot stage may take. A cold compile of the
# road used to pass 60s and get killed, and the page then stayed on
# "花园正在打开" because the welcome never arrived. A new boot line starts
# the wait over. The whole load still ends at twice that.
core_wait="${AURA_CORE_WAIT:-300}"
if ! [[ "$core_wait" =~ ^[1-9][0-9]*$ ]]; then
  echo "AURA_CORE_WAIT must be a positive number of seconds" >&2
  exit 1
fi

"$AURA_BIN" --quiet --preset dev --grant "$KERNEL_GRANT" core/main.aura > out/aura.log 2>&1 &
AURA_PID=$!
AURA_BIN="$AURA_BIN" node bridge/server.mjs > out/web.log 2>&1 &
WEB_PID=$!

cleanup() {
  local pid live i
  for pid in "${AURA_PID:-}" "${WEB_PID:-}"; do
    if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null || true
    fi
  done
  # The next ./run.sh binds the same port. Wait until the listener is
  # gone; a core that is still inside a fiber gets SIGKILL after a second.
  for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do
    live=0
    for pid in "${AURA_PID:-}" "${WEB_PID:-}"; do
      if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
        live=1
      fi
    done
    if [[ "$live" -eq 0 ]]; then
      return 0
    fi
    sleep 0.05
  done
  for pid in "${AURA_PID:-}" "${WEB_PID:-}"; do
    if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
      kill -9 "$pid" 2>/dev/null || true
    fi
  done
}
trap cleanup EXIT
trap 'cleanup; exit 130' INT TERM

web_deadline=$((SECONDS + 10))
while port_free "$WEB_PORT"; do
  if (( SECONDS >= web_deadline )) || ! kill -0 "$WEB_PID" 2>/dev/null; then
    echo "page server did not listen on ${WEB_PORT}" >&2
    tail -n 40 out/web.log >&2 || true
    exit 1
  fi
  sleep 0.05
done

if [[ -n "$aura_ver" ]]; then
  echo "${aura_ver}  ${aura_from}" >&2
else
  echo "Aura  ${aura_from}" >&2
fi
echo "open http://127.0.0.1:${WEB_PORT}" >&2
echo "tap or space jumps, down slides, left and right change lane" >&2

core_deadline=$((SECONDS + core_wait))
core_cap=$((SECONDS + core_wait * 2))
core_ready=0
boot_stamp=""
while kill -0 "$WEB_PID" 2>/dev/null; do
  if [[ "$core_ready" -eq 0 ]]; then
    # out/aura.port is written when the listener exists. The PORT line
    # can sit in a block buffer until the dotted flush, so the file is
    # the earlier signal. Killing on the log alone used to stop a core
    # that was already opening the garden.
    if grep -q "PORT " out/aura.log 2>/dev/null || [[ -s out/aura.port ]]; then
      core_ready=1
    elif ! kill -0 "$AURA_PID" 2>/dev/null; then
      echo "Aura core exited before it was listening" >&2
      tail -n 40 out/aura.log >&2 || true
      exit 1
    else
      now_boot="$(cat out/boot.txt 2>/dev/null || true)"
      if [[ -n "$now_boot" && "$now_boot" != "$boot_stamp" ]]; then
        # The page reads this line. The terminal does not repeat it.
        boot_stamp="$now_boot"
        core_deadline=$((SECONDS + core_wait))
        if (( core_deadline > core_cap )); then core_deadline=$core_cap; fi
      fi
      if (( SECONDS >= core_deadline )); then
        echo "Aura core did not listen within ${core_wait}s of the last boot line" >&2
        echo "The log is out/aura.log. ./run.sh is using the prebuilt Aura binary." >&2
        tail -n 40 out/aura.log >&2 || true
        exit 1
      fi
    fi
  elif ! kill -0 "$AURA_PID" 2>/dev/null; then
    echo "Aura core stopped" >&2
    tail -n 40 out/aura.log >&2 || true
    exit 1
  fi
  sleep 0.2
done
