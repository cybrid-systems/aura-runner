#!/usr/bin/env bash
# Build the shared deterministic kernel from the one C source:
#   out/kernel/<arch>/liblumen_kernel.so   server std/ffi
#   out/kernel/lumen_kernel.wasm           browser, same source
# The checked-in web/lumen_kernel.wasm is the no-compiler fallback; a
# local build never rewrites a tracked file, so ./run.sh stays clean.
# No compiler is not an error: the game falls back to lib/phys.aura and
# web/sim.mjs, and the checks still run the Aura/JS path.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
ARCH="$(uname -m)"
case "$ARCH" in
  x86_64|amd64) ARCH=x86_64 ;;
  aarch64|arm64) ARCH=arm64 ;;
esac
OUT="out/kernel"
SLOT="$OUT/$ARCH"
mkdir -p "$SLOT" web

CC_BIN="${CC:-}"
if [[ -z "$CC_BIN" ]]; then
  if command -v gcc >/dev/null 2>&1; then CC_BIN=gcc
  elif command -v clang >/dev/null 2>&1; then CC_BIN=clang
  elif command -v cc >/dev/null 2>&1; then CC_BIN=cc
  fi
fi
CLANG_BIN="${CLANG:-}"
if [[ -z "$CLANG_BIN" ]] && command -v clang >/dev/null 2>&1; then
  CLANG_BIN=clang
fi

FLAGS=(-std=c11 -O2 -ffp-contract=off -fno-fast-math -fno-math-errno -Wall -Wextra -Werror)
built_so=0
built_wasm=0
if [[ -n "$CC_BIN" ]]; then
  "$CC_BIN" "${FLAGS[@]}" -fPIC -shared kernel/lumen_kernel.c -o "$SLOT/liblumen_kernel.so.tmp"
  mv "$SLOT/liblumen_kernel.so.tmp" "$SLOT/liblumen_kernel.so"
  cp "$SLOT/liblumen_kernel.so" "$OUT/liblumen_kernel.so.tmp"
  mv "$OUT/liblumen_kernel.so.tmp" "$OUT/liblumen_kernel.so"
  built_so=1
fi
if [[ -n "$CLANG_BIN" ]]; then
  "$CLANG_BIN" --target=wasm32 "${FLAGS[@]}" -nostdlib -DLUMEN_FREESTANDING \
    -Wl,--no-entry -Wl,--export-all kernel/lumen_kernel.c -o "$OUT/lumen_kernel.wasm.tmp"
  mv "$OUT/lumen_kernel.wasm.tmp" "$OUT/lumen_kernel.wasm"
  built_wasm=1
  # The other Linux arch is a freestanding .so, so no sysroot is needed.
  case "$ARCH" in
    arm64)
      mkdir -p "$OUT/x86_64"
      if "$CLANG_BIN" --target=x86_64-linux-gnu -fuse-ld=lld "${FLAGS[@]}" \
           -fPIC -shared -nostdlib -DLUMEN_FREESTANDING kernel/lumen_kernel.c \
           -o "$OUT/x86_64/liblumen_kernel.so.tmp" 2>/dev/null; then
        mkdir -p "$OUT/x86_64"
        mv "$OUT/x86_64/liblumen_kernel.so.tmp" "$OUT/x86_64/liblumen_kernel.so"
      fi
      ;;
    x86_64)
      mkdir -p "$OUT/arm64"
      if "$CLANG_BIN" --target=aarch64-linux-gnu -fuse-ld=lld "${FLAGS[@]}" \
           -fPIC -shared -nostdlib -DLUMEN_FREESTANDING kernel/lumen_kernel.c \
           -o "$OUT/arm64/liblumen_kernel.so.tmp" 2>/dev/null; then
        mkdir -p "$OUT/arm64"
        mv "$OUT/arm64/liblumen_kernel.so.tmp" "$OUT/arm64/liblumen_kernel.so"
      fi
      ;;
  esac
fi

{
  echo "abi=1"
  echo "arch=$ARCH"
  echo "so=$built_so"
  echo "wasm=$built_wasm"
  echo "source_sha256=$(sha256sum kernel/lumen_kernel.c | awk '{print $1}')"
  if [[ -f "$SLOT/liblumen_kernel.so" ]]; then
    echo "so_sha256=$(sha256sum "$SLOT/liblumen_kernel.so" | awk '{print $1}')"
  fi
  for a in arm64 x86_64; do
    if [[ -f "$OUT/$a/liblumen_kernel.so" ]]; then
      echo "${a}_so_sha256=$(sha256sum "$OUT/$a/liblumen_kernel.so" | awk '{print $1}')"
    fi
  done
  if [[ -f "$OUT/lumen_kernel.wasm" ]]; then
    echo "wasm_sha256=$(sha256sum "$OUT/lumen_kernel.wasm" | awk '{print $1}')"
  fi
} > "$OUT/BUILD-INFO"

if [[ $built_so -eq 0 ]]; then
  echo "kernel: no C compiler; server stays on lib/phys.aura" >&2
fi
if [[ $built_wasm -eq 0 ]]; then
  echo "kernel: no wasm clang; browser stays on web/sim.mjs" >&2
fi
if [[ $built_so -eq 1 ]]; then
  echo "kernel: $SLOT/liblumen_kernel.so" >&2
fi
if [[ $built_wasm -eq 1 ]]; then
  echo "kernel: $OUT/lumen_kernel.wasm" >&2
fi
