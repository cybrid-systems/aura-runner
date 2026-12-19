#!/usr/bin/env bash
# The core has to boot and play the way ./run.sh and the image start it:
# the default sandbox, --preset dev --grant network. A nightly that loads
# under AURA_SANDBOX=off but not under the sandbox is not playable, and
# neither is one that boots but answers every tick with {"op":"err"}.
# Prints the boot seconds and the first reply ops; fails otherwise.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
# Match ./run.sh and `aura run` (Aura #5907): no Moving compaction on the
# long-lived core face.
export AURA_ARENA_MOVING_COMPACT="${AURA_ARENA_MOVING_COMPACT:-0}"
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
if (( ! ok )); then
  kill "$pid" 2>/dev/null; wait "$pid" 2>/dev/null
  echo "core did not boot with the sandbox on" >&2
  head -20 "$log" >&2
  exit 1
fi
echo "core booted with the sandbox on in $((SECONDS - start)) s"
# hello, then ten ticks. Every tick has to come back as a state.
python3 - "$port" << 'PY'
import json, socket, sys, time
s = socket.create_connection(("127.0.0.1", int(sys.argv[1])), 10)
s.settimeout(0.2)
def send(o):
    s.sendall((json.dumps(o) + "\n").encode())
buf, ops = b"", {}
def drain(sec):
    global buf
    end = time.time() + sec
    while time.time() < end:
        try:
            c = s.recv(65536)
        except socket.timeout:
            continue
        if not c:
            break
        buf += c
        while b"\n" in buf:
            line, buf = buf.split(b"\n", 1)
            if line.strip():
                op = json.loads(line).get("op", "?")
                ops[op] = ops.get(op, 0) + 1
send({"op": "hello", "seed": 42})
drain(3.0)
for _ in range(10):
    send({"op": "tick", "jump": 0, "slide": 0, "lane": 0})
    drain(0.1)
drain(3.0)
try:
    send({"op": "bye"})
except OSError:
    pass
print("replies", json.dumps(ops, sort_keys=True))
if ops.get("state", 0) < 10 or ops.get("err", 0) > 0:
    sys.exit("the core did not answer ticks with a state under the sandbox")
PY
rc=$?
kill "$pid" 2>/dev/null; wait "$pid" 2>/dev/null
exit $rc
