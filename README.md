# UTTT Champion v3 — Neural Ultimate Tic-Tac-Toe Engine

[![CodinGame League](https://img.shields.io/badge/CodinGame-Legend%20League-10b981?style=for-the-badge)](https://www.codingame.com/multiplayer/bot-programming/tic-tac-toe/leaderboard)
[![Training Time](https://img.shields.io/badge/Training-~1%20Hour%20GPU-f59e0b?style=for-the-badge)](#elo-progression--scaling-headroom)
[![C++17](https://img.shields.io/badge/Engine-C%2B%2B17%20AVX2%2FFMA-0284c7?style=for-the-badge)](engine/uttt_champion_v3.cpp)
[![PyTorch CUDA](https://img.shields.io/badge/Self--Play-PyTorch%20%2F%20CUDA-ee4c2c?style=for-the-badge)](training/01_marathon_selfplay_training.ipynb)
[![NNUE](https://img.shields.io/badge/Architecture-Incremental%20NNUE-8b5cf6?style=for-the-badge)](#engine-evolution-v1--v2--v3)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-22d3ee?style=for-the-badge)](https://ilyesguers.github.io/uttt-ai-engine/)

> **Built purely for fun. Trained in ~1 hour on GPU, exported to standalone C++, and climbed straight to the CodinGame Legend League—with the Elo curve still pointing steeply upward.**

No multi-week cluster grind. No external runtime libraries. Just batched PyTorch/CUDA self-play, an int8-quantized **MegaNNUE** (`198 → 128 → 32 → 1`) packed directly into a single `<60 KB` C++17 file, and a tight bitboard alpha-beta engine (`PVS + LMR + AVX2/FMA`) that plays full Ultimate Tic-Tac-Toe in milliseconds—locally, on CodinGame, or 100% client-side in your browser.

---

## Live Playable Demo (Zero Backend Servers)

**[Play Against UTTT Champion v3 Live on GitHub Pages →](https://ilyesguers.github.io/uttt-ai-engine/)**

- **100% Client-Side Execution:** Runs inside a dedicated Web Worker (`docs/js/engine_worker.js`) to keep the UI locked at 60 FPS.
- **Dual-Mode Engine:** Automatically loads the true native C++17 WebAssembly binary (`C++ WASM`) compiled by GitHub Actions on deploy, with a bit-faithful, zero-allocation TypedArray JS port of the exact v3 MegaNNUE weights as an instant zero-setup fallback.
- **Live Telemetry:** Real-time evaluation bar, completed search depth, nodes/sec throughput, think time budget (`Blitz 50ms` / `Standard 150ms` / `Legend 500ms`), and an interactive Elo chart rendered directly from `docs/data/elo_log.json`.

---

## Verified Achievement

Promoted to the **CodinGame Legend League** (the highest competitive tier, above Wood → Bronze → Silver → Gold) after ~1 hour of GPU self-play training:

<p align="center">
  <img src="assets/legend_league.png" alt="CodinGame Ultimate Tic-Tac-Toe Legend League Promotion" width="340" />
</p>

<p align="center">
  <a href="https://www.codingame.com/multiplayer/bot-programming/tic-tac-toe/leaderboard"><strong>View Official CodinGame Ultimate Tic-Tac-Toe Leaderboard →</strong></a>
</p>

---

## Elo Progression & Scaling Headroom

![UTTT MegaNNUE Self-Play Elo Progression](assets/elo_progression.png)

### Why I Stopped at ~1 Hour (Compute-Capped Scaling Headroom)

This project started out of pure engineering curiosity: *how strong can a clean GPU self-play + NNUE + alpha-beta pipeline get on Ultimate Tic-Tac-Toe in a single casual session?*

- **Volume & Speed:** A custom batched PyTorch/CUDA UTTT environment (`UTTTGPU`, benchmarked at **14.28M random games/min** on a single Tesla T4) ran **4,851,200 full 2-ply self-play games** across **9,475 generations** (~74 min main marathon / ~97 min cumulative across resumed Colab sessions).
- **Strict Promotion Gate:** Every 25 generations, the candidate played a **512-game mirrored-opening arena** (playing both X and O from identical randomized openings to eliminate first-move luck) against the defending champion, requiring **≥53.5% win rate** to dethrone it.
- **Zero Plateau When Stopped:** Across **47 champion promotions**, internal Elo climbed from **1,366 → 3,088**, including **three consecutive promotions in the final 150 generations** (Gen 9,250 → 3,033, Gen 9,350 → 3,060, Gen 9,400 → 3,088). Over the second half of the run, the slope remained **+14.0 Elo/min (+277 Elo per 1M games)** with zero sign of saturation. Stopping at ~1 hour was purely a compute cap—leaving the exact same pipeline running for additional hours has massive headroom to push strength lightyears higher.

---

## System Architecture

```mermaid
flowchart LR
    A["PyTorch / CUDA Self-Play<br/>(512 Parallel 2-Ply Games + 8x Symmetry)"] --> B["Mirrored Arena & HoF<br/>(512-Game Eval, >=53.5% Gate)"]
    B --> C["Quantized NNUE Export<br/>(int8 + Base64, 29,632 Bytes)"]
    C --> D["Standalone C++17 Engine<br/>(Incremental NNUE + AVX2 + PVS/LMR)"]
    D --> E["CodinGame stdin/stdout<br/>(CodinGame Legend League)"]
    D --> F["Emscripten WASM / JS Worker<br/>(Zero-Backend Browser Engine)"]
    F --> G["GitHub Pages Web UI<br/>(9x9 Board + Live Telemetry)"]
```

---

## Engine Evolution (`v1` → `v2` → `v3`)

| Dimension | `v1` ([legacy/v1](engine/legacy/uttt_champion_v1.cpp)) | `v2` ([legacy/v2](engine/legacy/uttt_champion_v2.cpp)) | `v3` Flagship ([uttt_champion_v3.cpp](engine/uttt_champion_v3.cpp)) |
| :--- | :--- | :--- | :--- |
| **Network Topology** | `TinyNNUE` (`198→64→32→1`) | `MegaNNUE` (`198→128→32→1`) | `MegaNNUE` (`198→128→32→1`) |
| **Parameters** | 14,849 (`int8` Base64) | 29,633 (`int8` Base64) | 29,633 (`int8` Base64) |
| **Training Checkpoint** | 1-ply + HoF (95.3% vs tactical) | 2-ply Marathon Gen 2,600 (**2,242 Elo**) | 2-ply Marathon Gen 9,400 (**3,088 Elo**) |
| **NNUE Evaluation** | Full accumulator rebuild per leaf | Full accumulator rebuild per leaf | **Incremental dual-perspective `acc[2][128]`** |
| **SIMD Acceleration** | Scalar | Scalar | **Isolated AVX2 + FMA intrinsics** (`_mm256_fmadd_ps`) |
| **Search Algorithm** | Iterative Negamax + Alpha-Beta | Iterative Negamax + Alpha-Beta | **PVS (zero-window scout) + LMR** |
| **Move Ordering** | TT + basic sub-win/center | TT + basic sub-win/center | **TT + Macro/Sub-win + Block + Killer + History** |
| **Transposition Table** | 524K entries (`1 << 19`) | 524K entries (`1 << 19`) | **1.05M entries (`1 << 20`)**, depth-preferred |
| **Time Management** | Fixed hard cutoff (850ms / 85ms) | Fixed hard cutoff (850ms / 85ms) | **Soft/Hard limits + root move re-sorting + 0ms forced bypass** |
| **Single-File Size** | 32.5 KB | 52.7 KB | 59.3 KB (<100 KB CodinGame limit) |

---

## Benchmarks & Performance

Measured on single-core Colab CPU under CodinGame's strict 1000ms first-turn / 100ms subsequent-turn constraints:

| Benchmark Scenario | Engine | Completed Depth | Nodes Searched | Latency | Throughput |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Turn 0 Opening (81 legal moves) | `v3` Native C++ (`-O3`, AVX2) | **Depth 8** | 222,208 | 900 ms | ~247k n/s |
| Turn 1 Forced Sub-Board (8 moves) | `v3` Native C++ (`-O3`, AVX2) | **Depth 6** | 25,600 | 91 ms | ~281k n/s |
| Turn 1 Legend Budget (Browser Fallback) | `v3` JS TypedArray Worker | **Depth 8** | 20,768 | 425 ms | ~49k n/s |
| Forced Single Legal Move | `v3` Native / WASM | Instant | 0–1 | `<1 ms` | — |

- **Zero Runtime Dependencies:** All 29,632 int8-quantized NNUE weights are Base64-embedded directly inside `engine/uttt_champion_v3.cpp`. Heavy PyTorch checkpoints (`*.pt`) are intentionally excluded via `.gitignore` to keep the repository ultra-clean and lightweight.

---

## Repository Layout

```text
.
├── engine/
│   ├── uttt_champion_v3.cpp        # Flagship CodinGame Legend League engine (CodinGame + #ifdef __EMSCRIPTEN__)
│   ├── build_wasm.sh               # Emscripten -O3 build script -> docs/wasm/uttt_engine.{js,wasm}
│   └── legacy/
│       ├── uttt_champion_v1.cpp    # TinyNNUE baseline (64 hidden)
│       └── uttt_champion_v2.cpp    # Early MegaNNUE export (Gen 2,600 / 2,242 Elo)
├── training/
│   ├── 01_marathon_selfplay_training.ipynb  # GPU UTTT env + TinyNNUE + 2-ply MegaNNUE marathon
│   ├── 02_export_v2_engine.ipynb            # int8 quantization & v2 C++ generator
│   ├── 03_export_v3_legend_engine.ipynb     # AVX2/PVS/LMR v3 Legend exporter
│   ├── plot_metrics.py                      # Generates assets/elo_progression.png
│   └── logs/
│       ├── elo_log.json                     # 379 marathon evaluations (Gen 25 -> 9,475)
│       └── training_log.json                # Initial TinyNNUE warmup telemetry
├── docs/                           # GitHub Pages root (100% static client-side demo)
│   ├── index.html
│   ├── css/style.css
│   ├── js/app.js                   # 9x9 interactive board, telemetry HUD, live Elo modal
│   ├── js/engine_worker.js         # Dual-mode Web Worker (C++ WASM + bit-exact JS fallback)
│   ├── data/elo_log.json           # Live training data rendered in the browser modal
│   └── wasm/                       # Target directory for compiled uttt_engine.{js,wasm}
├── assets/
│   ├── elo_progression.png         # High-DPI dark-mode Elo & arena progression chart
│   └── legend_league.png           # Official CodinGame Legend League promotion screenshot
└── .github/workflows/
    └── deploy-pages.yml            # Auto-builds C++ -> WASM via emsdk & deploys docs/ to Pages
```

---

## Quick Start

### 1. Clone & Play Locally in Your Browser
```bash
git clone https://github.com/ilyesguers/uttt-ai-engine.git
cd uttt-ai-engine
python -m http.server 8080 --directory docs
```
Open `http://localhost:8080` in your browser—works immediately with zero compilation via the embedded v3 NNUE Web Worker.

### 2. Compile Native C++ Engine (CodinGame / CLI)
```bash
g++ -O3 -std=c++17 -Wall engine/uttt_champion_v3.cpp -o uttt_v3
```

### 3. Compile Native C++ to WebAssembly (Optional Local Build)
```bash
./engine/build_wasm.sh
```
*(Or simply push to `main` with GitHub Pages set to **GitHub Actions**—`.github/workflows/deploy-pages.yml` automatically installs Emscripten, compiles `uttt_champion_v3.cpp` to WASM, and publishes `docs/`.)*

### 4. Regenerate the Elo Progression Chart
```bash
python training/plot_metrics.py
```
