#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC="${ROOT_DIR}/engine/uttt_champion_v3.cpp"
OUT_DIR="${ROOT_DIR}/docs/wasm"
OUT_JS="${OUT_DIR}/uttt_engine.js"

if ! command -v em++ >/dev/null 2>&1; then
  echo "Error: em++ (Emscripten) not found in PATH." >&2
  echo "Install emsdk: https://emscripten.org/docs/getting_started/downloads.html" >&2
  exit 1
fi

mkdir -p "${OUT_DIR}"

echo "Compiling ${SRC} -> ${OUT_JS} (+ uttt_engine.wasm)..."
em++ "${SRC}" \
  -O3 \
  -std=c++17 \
  -s WASM=1 \
  -s MODULARIZE=1 \
  -s EXPORT_NAME="createUtttEngine" \
  -s EXPORTED_FUNCTIONS="['_compute_best_move','_reset_engine_cache']" \
  -s EXPORTED_RUNTIME_METHODS="['ccall']" \
  -s STACK_SIZE=4194304 \
  -s ALLOW_MEMORY_GROWTH=1 \
  -s INITIAL_MEMORY=67108864 \
  -s ENVIRONMENT="worker,web" \
  -o "${OUT_JS}"

echo "Build complete:"
ls -lh "${OUT_DIR}/uttt_engine.js" "${OUT_DIR}/uttt_engine.wasm"
