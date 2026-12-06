#!/usr/bin/env bash
# Bisect the memory regression with the nightly release's per-commit
# assets: no build needed, one published asset per commit.
#
#   bash perf/bisect-leak.sh
#
# Known ends (measured with leak-probe.sh, 4 minutes of saturating
# load): d24e32c06 is flat like v0.3.5 (376 MB at the end), 37cd6fd29
# climbs at ~100 MB/min (688 MB at the end). The commits between them
# are probed in the middle; the window shrinks until one commit is left.
set -uo pipefail
ROOT=/home/parallels/code/aura-runner
SOAK=$(cd "$(dirname "$0")" && pwd)/out/soak-nightly
CACHE=/home/parallels/.cache/aura-local/nightly
BASE=https://github.com/cybrid-systems/aura/releases/download/nightly
THRESHOLD_MB=${THRESHOLD_MB:-450}

# oldest -> newest. The first and the last are the measured ends.
ALL="d24e32c06 fe0c7560e 762766820 decaaf277 0cb497686 6b4d3bc6a a229acb9b abff67ae8 5e8102abe afc9605ef 37cd6fd29"

declare -A RUNID=(
  [fe0c7560e]=r46440058785 [762766820]=r46446960694 [decaaf277]=r46454305620
  [0cb497686]=r46466869970 [6b4d3bc6a]=r46483062572 [a229acb9b]=r46531162194
  [abff67ae8]=r46535428369 [5e8102abe]=r46543848125 [afc9605ef]=r46555794147
)
declare -A HOME_DIR=(
  [d24e32c06]="$CACHE/aura-d24e32c06-r46431958753-a1-linux-arm64"
  [37cd6fd29]="$CACHE/aura-37cd6fd29-r46558095113-a1-linux-arm64"
)

fetch() {
  local commit=$1 run=${RUNID[$1]}
  local a="aura-$commit-$run-a1-linux-arm64.tar.gz"
  local dir="$CACHE/aura-$commit-$run-a1-linux-arm64"
  [ -d "$dir" ] && { echo "$dir"; return 0; }
  cd "$CACHE" || return 1
  [ -f "$a" ] || curl -fsSL --retry 4 --retry-delay 3 -o "$a" "$BASE/$a" || return 1
  curl -fsSL -o "$a.sha256" "$BASE/$a.sha256" || true
  local want got
  want=$(cut -d' ' -f1 "$a.sha256" 2>/dev/null)
  got=$(sha256sum "$a" | cut -d' ' -f1)
  [ "$want" = "$got" ] || { echo "$commit: digest mismatch" >&2; rm -f "$a"; return 1; }
  tar xzf "$a" && mv aura-nightly-linux-arm64 "$dir"
  echo "$dir"
}

probe() { # probe LABEL HOME -> the RSS at the end of the run (MB)
  local label=$1 home=$2
  bash "$SOAK/leak-probe.sh" "$label" "$home" 4 > "$SOAK/probe-$label.out" 2>&1
  awk -F, 'NR>1 && $2>0 {r=$2/1024} END {printf "%.0f", r}' "$SOAK/probe-$label/rss.csv"
}

lo=0                      # index of the last known good
hi=$(wc -w <<<"$ALL")      # one past the index of the first known bad
hi=$((hi - 1))
echo "the published commits: $ALL"
echo "known good: ${ALL%% *}   known bad: ${ALL##* }"

while [ $((hi - lo)) -gt 1 ]; do
  mid=$(( (lo + hi) / 2 ))
  set -- $(echo "$ALL" | cut -d' ' -f$((mid + 1)))
  commit=$1
  echo "######## probing $commit (mid index $mid; good<=$lo bad>=$hi) $(date -u +%FT%TZ)"
  if [ -n "${HOME_DIR[$commit]:-}" ]; then
    home=${HOME_DIR[$commit]}
  else
    home=$(fetch "$commit" | tail -1)
  fi
  [ -d "$home" ] || { echo "$commit: no asset, stopping"; break; }
  rss=$(probe "$commit" "$home")
  echo "$commit: end RSS ${rss} MB (threshold ${THRESHOLD_MB})"
  if [ "${rss:-0}" -lt "$THRESHOLD_MB" ]; then lo=$mid; else hi=$mid; fi
  echo "-> good<=$lo bad>=$hi"
done

good=$(echo "$ALL" | cut -d' ' -f$((lo + 1)))
bad=$(echo "$ALL" | cut -d' ' -f$((hi + 1)))
echo "######## bisect result"
echo "  last good: $good"
echo "  first bad: $bad"
cd "${AURA_REPO:-$HOME/code/aura}" && git log --oneline "$good..$bad" | cat
