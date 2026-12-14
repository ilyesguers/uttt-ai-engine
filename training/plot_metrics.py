#!/usr/bin/env python3
"""
Generate dark-mode Elo progression and training telemetry charts for UTTT MegaNNUE.

Reads:
  - training/logs/elo_log.json
  - training/logs/training_log.json

Writes:
  - assets/elo_progression.png

Supports matplotlib when installed, with a high-DPI 2x-supersampled Pillow/NumPy
fallback so the script runs cleanly even in lightweight Python environments.
"""

from __future__ import annotations

import json
import math
import os
import sys
from pathlib import Path
from typing import Any

import numpy as np


ROOT = Path(__file__).resolve().parent.parent
ELO_LOG_PATH = ROOT / "training" / "logs" / "elo_log.json"
TRAIN_LOG_PATH = ROOT / "training" / "logs" / "training_log.json"
OUT_PATH = ROOT / "assets" / "elo_progression.png"


def load_data() -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    with ELO_LOG_PATH.open("r", encoding="utf-8") as f:
        elo_raw = json.load(f)
    with TRAIN_LOG_PATH.open("r", encoding="utf-8") as f:
        train_raw = json.load(f)

    # Reconstruct monotonic cumulative GPU minutes across resumed Colab sessions.
    cum_offset = 0.0
    prev_mins = 0.0
    elo_data: list[dict[str, Any]] = []
    prev_elo = 1000.0
    for entry in elo_raw:
        mins = float(entry["mins"])
        if mins < prev_mins:
            cum_offset += prev_mins
        prev_mins = mins
        elo = float(entry["elo"])
        promoted = elo > prev_elo
        prev_elo = elo
        elo_data.append(
            {
                "gen": int(entry["gen"]),
                "elo": elo,
                "wr": float(entry["wr_vs_champ"]),
                "games": int(entry["games"]),
                "games_m": float(entry["games"]) / 1_000_000.0,
                "session_mins": mins,
                "cum_mins": round(cum_offset + mins, 1),
                "promoted": promoted,
            }
        )
    return elo_data, train_raw


def compute_projection(elo_data: list[dict[str, Any]]) -> tuple[float, float, float]:
    """Fit linear trend over the second half (Gen >= 4500) to show unexhausted slope."""
    tail = [d for d in elo_data if d["gen"] >= 4500]
    x = np.array([d["games_m"] for d in tail], dtype=np.float64)
    y = np.array([d["elo"] for d in tail], dtype=np.float64)
    slope, intercept = np.polyfit(x, y, 1)

    # Compute Elo/min slope over the same tail for clear annotation.
    t = np.array([d["cum_mins"] for d in tail], dtype=np.float64)
    elo_per_min, _ = np.polyfit(t, y, 1)
    return float(slope), float(intercept), float(elo_per_min)


def render_with_matplotlib(
    elo_data: list[dict[str, Any]], train_data: list[dict[str, Any]], out_path: Path
) -> None:
    import matplotlib.pyplot as plt
    from matplotlib.gridspec import GridSpec

    plt.rcParams.update(
        {
            "figure.facecolor": "#0b0f17",
            "axes.facecolor": "#111827",
            "axes.edgecolor": "#263245",
            "axes.labelcolor": "#cbd5e1",
            "xtick.color": "#94a3b8",
            "ytick.color": "#94a3b8",
            "text.color": "#f1f5f9",
            "grid.color": "#1e293b",
            "grid.linestyle": "--",
            "grid.linewidth": 0.8,
            "font.family": "DejaVu Sans",
        }
    )

    games_m = np.array([d["games_m"] for d in elo_data])
    elos = np.array([d["elo"] for d in elo_data])
    wrs = np.array([d["wr"] for d in elo_data])
    promos = [d for d in elo_data if d["promoted"]]
    slope, intercept, elo_per_min = compute_projection(elo_data)

    fig = plt.figure(figsize=(15.5, 9.2), dpi=180)
    gs = GridSpec(2, 2, height_ratios=[2.3, 1.0], width_ratios=[1.55, 1.0], hspace=0.34, wspace=0.22)

    # --- Top Hero Panel: Elo Curve + Scaling Projection ---
    ax1 = fig.add_subplot(gs[0, :])
    ax1.grid(True, alpha=0.75)

    # Projected scaling zone
    x_last = games_m[-1]
    y_last = elos[-1]
    x_proj = np.linspace(x_last, 6.2, 60)
    y_proj = y_last + slope * (x_proj - x_last)
    ax1.axvspan(x_last, 6.25, color="#f59e0b", alpha=0.06, zorder=0)
    ax1.plot(
        x_proj,
        y_proj,
        linestyle=(0, (6, 4)),
        linewidth=2.4,
        color="#f59e0b",
        label=f"Unexhausted Scaling Trend (+{elo_per_min:.1f} Elo/min)",
        zorder=3,
    )
    ax1.fill_between(x_proj, y_proj - 65, y_proj + 65, color="#f59e0b", alpha=0.10, zorder=1)

    # Observed Elo curve + gradient-style glow
    ax1.fill_between(games_m, 1150, elos, color="#06b6d4", alpha=0.14, zorder=1)
    ax1.plot(games_m, elos, color="#22d3ee", linewidth=5.5, alpha=0.18, zorder=2)
    ax1.plot(
        games_m,
        elos,
        color="#22d3ee",
        linewidth=2.6,
        label="Observed MegaNNUE Internal Elo (4.85M Self-Play Games)",
        zorder=4,
    )

    # Promotion markers
    ax1.scatter(
        [p["games_m"] for p in promos],
        [p["elo"] for p in promos],
        s=22,
        color="#34d399",
        edgecolors="#0b0f17",
        linewidths=0.6,
        zorder=5,
        label=f"Champion Promotions ({len(promos)}x at >=53.5% Mirrored Arena WR)",
    )

    # Key milestones
    v2_pt = next(d for d in elo_data if d["gen"] == 2600)
    v3_pt = next(d for d in elo_data if d["gen"] == 9400)

    ax1.scatter([v2_pt["games_m"]], [v2_pt["elo"]], s=90, color="#a78bfa", edgecolors="#ffffff", linewidths=1.3, zorder=6)
    ax1.annotate(
        f"v2 Export (Gen 2,600)\n{v2_pt['elo']:.0f} Elo | 1.33M games",
        xy=(v2_pt["games_m"], v2_pt["elo"]),
        xytext=(v2_pt["games_m"] + 0.25, v2_pt["elo"] - 290),
        fontsize=9.5,
        fontweight="bold",
        color="#e2e8f0",
        bbox=dict(boxstyle="round,pad=0.45", facecolor="#1e1b4b", edgecolor="#8b5cf6", lw=1.2),
        arrowprops=dict(arrowstyle="->", color="#a78bfa", lw=1.4),
    )

    ax1.scatter([v3_pt["games_m"]], [v3_pt["elo"]], s=130, color="#10b981", edgecolors="#ffffff", linewidths=1.6, zorder=7)
    ax1.annotate(
        "v3 Legend Export (Gen 9,400)\n3,088 Elo | Top 21 CodinGame Legend\n4.81M games | ~1 hr GPU self-play",
        xy=(v3_pt["games_m"], v3_pt["elo"]),
        xytext=(3.28, 3190),
        fontsize=10,
        fontweight="bold",
        color="#ecfdf5",
        bbox=dict(boxstyle="round,pad=0.5", facecolor="#064e3b", edgecolor="#10b981", lw=1.5),
        arrowprops=dict(arrowstyle="->", color="#34d399", lw=1.6),
    )

    ax1.axvline(x_last, color="#f59e0b", linestyle=":", linewidth=1.6, alpha=0.85)
    ax1.text(
        5.00,
        2450,
        "COMPUTE-CAPPED STOP\n(~1 hr Colab GPU run)\n\nSlope still climbing steeply:\n"
        f"+{elo_per_min:.1f} Elo/min (+{slope:.0f} Elo / 1M games)\nNo saturation or plateau.",
        fontsize=9.5,
        color="#fde68a",
        bbox=dict(boxstyle="round,pad=0.55", facecolor="#291d0a", edgecolor="#f59e0b", lw=1.1, alpha=0.92),
    )

    ax1.set_xlim(0, 6.25)
    ax1.set_ylim(1200, 3650)
    ax1.set_xlabel("Cumulative 2-Ply GPU Self-Play Games (Millions)", fontsize=11, labelpad=8)
    ax1.set_ylabel("Internal Mirrored-Arena Elo", fontsize=11, labelpad=8)
    ax1.set_title(
        "UTTT MegaNNUE Self-Play Progression — ~1 Hour to Top 21 CodinGame Legend",
        fontsize=15.5,
        fontweight="bold",
        color="#f8fafc",
        pad=14,
    )
    ax1.legend(loc="upper left", frameon=True, facecolor="#0f172a", edgecolor="#334155", fontsize=9.2)

    # --- Bottom Left: Mirrored Arena Win Rate ---
    ax2 = fig.add_subplot(gs[1, 0])
    ax2.grid(True, alpha=0.6)
    colors = ["#10b981" if d["promoted"] else "#475569" for d in elo_data]
    ax2.scatter(games_m, wrs, c=colors, s=14, alpha=0.85, zorder=3)
    ax2.axhline(53.5, color="#f59e0b", linestyle="--", linewidth=1.3, label="Promotion Gate (53.5%)")
    ax2.axhline(50.0, color="#64748b", linestyle=":", linewidth=1.0)
    ax2.set_xlim(0, 5.0)
    ax2.set_ylim(40, 70)
    ax2.set_xlabel("Self-Play Games (Millions)", fontsize=10)
    ax2.set_ylabel("Arena WR (%)", fontsize=10)
    ax2.set_title("512-Game Mirrored Arena Challenge Win Rate (47 Promotions)", fontsize=11, fontweight="bold")
    ax2.legend(loc="upper right", frameon=True, facecolor="#0f172a", edgecolor="#334155", fontsize=8.5)

    # --- Bottom Right: Early Warmup (training_log.json) ---
    ax3 = fig.add_subplot(gs[1, 1])
    ax3.grid(True, alpha=0.6)
    gens_w = [d["gen"] for d in train_data]
    loss_w = [d["loss"] for d in train_data]
    tac_w = [d["vs_tactical"] for d in train_data]
    rnd_w = [d["vs_random"] for d in train_data]
    ax3.plot(gens_w, rnd_w, marker="o", markersize=4.5, color="#38bdf8", linewidth=2.0, label="vs Random (%)")
    ax3.plot(gens_w, tac_w, marker="s", markersize=4.5, color="#34d399", linewidth=2.0, label="vs Tactical (%)")
    ax3.set_ylim(35, 102)
    ax3.set_xlabel("TinyNNUE Warmup Generation", fontsize=10)
    ax3.set_ylabel("Win Rate (%)", fontsize=10)
    ax3.set_title("Initial Warmup Convergence (Gen 1 -> 30)", fontsize=11, fontweight="bold")
    ax3_r = ax3.twinx()
    ax3_r.plot(gens_w, loss_w, marker="^", markersize=4.5, linestyle="--", color="#f472b6", linewidth=1.8, label="MSE Loss")
    ax3_r.set_ylabel("MSE Loss", color="#f472b6", fontsize=10)
    ax3_r.tick_params(axis="y", colors="#f472b6")
    ax3_r.set_ylim(0.30, 0.95)
    h1, l1 = ax3.get_legend_handles_labels()
    h2, l2 = ax3_r.get_legend_handles_labels()
    ax3.legend(h1 + h2, l1 + l2, loc="lower right", frameon=True, facecolor="#0f172a", edgecolor="#334155", fontsize=8.2)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out_path, dpi=180, bbox_inches="tight", facecolor="#0b0f17")
    plt.close(fig)


def _load_font(size: int, bold: bool = False, mono: bool = False) -> Any:
    from PIL import ImageFont

    candidates: list[str] = []
    if mono:
        candidates = [
            "C:/Windows/Fonts/consolab.ttf" if bold else "C:/Windows/Fonts/consola.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
        ]
    else:
        candidates = [
            "C:/Windows/Fonts/segoeuib.ttf" if bold else "C:/Windows/Fonts/segoeui.ttf",
            "C:/Windows/Fonts/arialbd.ttf" if bold else "C:/Windows/Fonts/arial.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        ]
    for path in candidates:
        if os.path.exists(path):
            return ImageFont.truetype(path, size=size)
    return ImageFont.load_default()


def _draw_dashed_line(
    draw: Any, pts: list[tuple[float, float]], color: tuple[int, ...], width: int, dash: float = 18.0, gap: float = 12.0
) -> None:
    if len(pts) < 2:
        return
    cycle = dash + gap
    phase = 0.0
    for i in range(len(pts) - 1):
        x0, y0 = pts[i]
        x1, y1 = pts[i + 1]
        dist = math.hypot(x1 - x0, y1 - y0)
        if dist < 1e-6:
            continue
        dx, dy = (x1 - x0) / dist, (y1 - y0) / dist
        pos = 0.0
        while pos < dist:
            in_cycle = phase % cycle
            if in_cycle < dash:
                step = min(dash - in_cycle, dist - pos)
                draw.line(
                    [(x0 + dx * pos, y0 + dy * pos), (x0 + dx * (pos + step), y0 + dy * (pos + step))],
                    fill=color,
                    width=width,
                )
            else:
                step = min(cycle - in_cycle, dist - pos)
            pos += step
            phase += step


def render_with_pillow(
    elo_data: list[dict[str, Any]], train_data: list[dict[str, Any]], out_path: Path
) -> None:
    """High-DPI 2x supersampled dark-mode renderer using Pillow + NumPy with true alpha compositing."""
    from PIL import Image, ImageDraw

    S = 2  # 2x supersampling for razor-sharp antialiased lines & text
    W, H = 1600 * S, 960 * S
    img = Image.new("RGBA", (W, H), (11, 15, 23, 255))

    def composite_layer(fn: Any) -> None:
        nonlocal img
        layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(layer, "RGBA")
        fn(d)
        img = Image.alpha_composite(img, layer)

    # Fonts (scaled by S)
    f_title = _load_font(28 * S, bold=True)
    f_sub = _load_font(14 * S, bold=False)
    f_card_title = _load_font(14 * S, bold=True)
    f_axis = _load_font(13 * S, bold=True)
    f_tick = _load_font(12 * S, mono=True)
    f_badge = _load_font(13 * S, bold=True)
    f_anno = _load_font(12 * S, bold=False)
    f_anno_b = _load_font(13 * S, bold=True)
    f_kpi_val = _load_font(20 * S, bold=True, mono=True)
    f_kpi_lbl = _load_font(10 * S, bold=True)

    # Subtle top radial glow
    def draw_header_and_cards(draw: Any) -> None:
        draw.text((48 * S, 24 * S), "UTTT MegaNNUE — Self-Play Scaling Progression", fill=(248, 250, 252, 255), font=f_title)
        draw.text(
            (48 * S, 62 * S),
            "~1 Hour GPU Self-Play  |  4.85M 2-Ply Games  |  47 Champion Promotions  |  Top 21 CodinGame Legend League",
            fill=(148, 163, 184, 255),
            font=f_sub,
        )

        # Top-right KPI pills
        kpis = [
            ("PEAK ELO", "3,088", (52, 211, 153, 255), (6, 78, 59, 130), (16, 185, 129, 200)),
            ("CODINGAME", "TOP 21", (56, 189, 248, 255), (12, 45, 72, 145), (56, 189, 248, 200)),
            ("COMPUTE", "~1 HR", (251, 191, 36, 255), (69, 42, 9, 145), (245, 158, 11, 200)),
        ]
        kx = 1135 * S
        for lbl, val, val_col, bg_col, border_col in kpis:
            box = [kx, 22 * S, kx + 132 * S, 80 * S]
            draw.rounded_rectangle(box, radius=10 * S, fill=bg_col, outline=border_col, width=2)
            draw.text((kx + 14 * S, 29 * S), lbl, fill=(148, 163, 184, 255), font=f_kpi_lbl)
            draw.text((kx + 14 * S, 45 * S), val, fill=val_col, font=f_kpi_val)
            kx += 144 * S

        # Card backgrounds
        draw.rounded_rectangle([40 * S, 100 * S, 1560 * S, 622 * S], radius=14 * S, fill=(17, 24, 39, 255), outline=(38, 50, 69, 255), width=2)
        draw.rounded_rectangle([40 * S, 646 * S, 965 * S, 926 * S], radius=14 * S, fill=(17, 24, 39, 255), outline=(38, 50, 69, 255), width=2)
        draw.rounded_rectangle([988 * S, 646 * S, 1560 * S, 926 * S], radius=14 * S, fill=(17, 24, 39, 255), outline=(38, 50, 69, 255), width=2)

    composite_layer(draw_header_and_cards)

    # =========================
    # PANEL 1: MAIN ELO CURVE
    # =========================
    x0, y0, x1, y1 = (118 * S, 146 * S, 1520 * S, 562 * S)
    xmin, xmax = 0.0, 6.25
    ymin, ymax = 1200.0, 3650.0

    def map1(gx: float, gy: float) -> tuple[float, float]:
        px = x0 + (gx - xmin) / (xmax - xmin) * (x1 - x0)
        py = y1 - (gy - ymin) / (ymax - ymin) * (y1 - y0)
        return px, py

    slope, _, elo_per_min = compute_projection(elo_data)
    x_last = elo_data[-1]["games_m"]
    y_last = elo_data[-1]["elo"]
    px_stop, _ = map1(x_last, ymin)

    curve_pts = [map1(d["games_m"], d["elo"]) for d in elo_data]
    proj_xs = np.linspace(x_last, 6.20, 40)
    proj_ys = y_last + slope * (proj_xs - x_last)
    proj_pts = [map1(float(gx), float(gy)) for gx, gy in zip(proj_xs, proj_ys)]
    band_top = [map1(float(gx), min(ymax, float(gy + 80))) for gx, gy in zip(proj_xs, proj_ys)]
    band_bot = [map1(float(gx), float(gy - 80)) for gx, gy in zip(proj_xs, proj_ys)]

    # Layer 1A: Subtle translucent shaded zones (properly alpha-composited!)
    def draw_p1_fills(draw: Any) -> None:
        # Headroom amber tint
        draw.rectangle([px_stop, y0, x1, y1], fill=(245, 158, 11, 20))
        # Projection uncertainty ribbon
        draw.polygon(band_top + list(reversed(band_bot)), fill=(245, 158, 11, 32))

    composite_layer(draw_p1_fills)

    # Layer 1B: Vertical gradient fill under the observed Elo curve
    grad_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    grad_arr = np.zeros((H, W, 4), dtype=np.uint8)
    mask_img = Image.new("L", (W, H), 0)
    mask_draw = ImageDraw.Draw(mask_img)
    poly_pts = [(curve_pts[0][0], y1)] + curve_pts + [(curve_pts[-1][0], y1)]
    mask_draw.polygon(poly_pts, fill=255)
    mask_np = np.array(mask_img) > 0
    ys_grid = np.linspace(0.0, 1.0, y1 - y0)[:, None]
    alpha_col = np.clip((1.0 - ys_grid) ** 1.35 * 78.0 + 6.0, 0, 88).astype(np.uint8)
    grad_arr[y0:y1, x0:x1, 0] = 20
    grad_arr[y0:y1, x0:x1, 1] = 195
    grad_arr[y0:y1, x0:x1, 2] = 225
    grad_arr[y0:y1, x0:x1, 3] = alpha_col
    grad_arr[~mask_np, 3] = 0
    grad_layer = Image.fromarray(grad_arr, mode="RGBA")
    img = Image.alpha_composite(img, grad_layer)

    # Layer 1C: Gridlines, axes, curves, glow
    def draw_p1_lines(draw: Any) -> None:
        # Gridlines & ticks
        for gy in range(1200, 3601, 400):
            _, py = map1(0, gy)
            _draw_dashed_line(draw, [(x0, py), (x1, py)], (30, 41, 59, 210), width=2, dash=10, gap=10)
            txt = f"{gy:,}"
            bbox = draw.textbbox((0, 0), txt, font=f_tick)
            tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
            draw.text((x0 - tw - 12 * S, py - th / 2 - 2), txt, fill=(148, 163, 184, 255), font=f_tick)

        for gx_10 in range(0, 65, 5):
            gx = gx_10 / 10.0
            if gx > xmax:
                break
            px, _ = map1(gx, ymin)
            _draw_dashed_line(draw, [(px, y0), (px, y1)], (30, 41, 59, 170), width=2, dash=10, gap=10)
            if gx_10 % 10 == 0:
                txt = f"{gx:.1f}M"
                bbox = draw.textbbox((0, 0), txt, font=f_tick)
                tw = bbox[2] - bbox[0]
                draw.text((px - tw / 2, y1 + 10 * S), txt, fill=(148, 163, 184, 255), font=f_tick)

        # Axes frame
        draw.line([(x0, y0), (x0, y1), (x1, y1)], fill=(71, 85, 105, 255), width=3)

        # Stop marker vertical line & projected dashed curve
        _draw_dashed_line(draw, [(px_stop, y0), (px_stop, y1)], (245, 158, 11, 200), width=3, dash=10, gap=10)
        _draw_dashed_line(draw, proj_pts, (251, 191, 36, 255), width=5, dash=22, gap=14)

    composite_layer(draw_p1_lines)

    # Layer 1D: Soft cyan outer glow for Elo line
    def draw_p1_glow(draw: Any) -> None:
        draw.line(curve_pts, fill=(34, 211, 238, 60), width=13)

    composite_layer(draw_p1_glow)

    # Layer 1E: Crisp main curve, markers, callouts, legend
    def draw_p1_foreground(draw: Any) -> None:
        draw.line(curve_pts, fill=(34, 211, 238, 255), width=5)

        # Champion promotion dots
        for d in elo_data:
            if d["promoted"]:
                px, py = map1(d["games_m"], d["elo"])
                r = 4.2 * S
                draw.ellipse([px - r, py - r, px + r, py + r], fill=(52, 211, 153, 255), outline=(11, 15, 23, 255), width=2)

        # Milestone 1: Gen 2600 (v2)
        v2 = next(d for d in elo_data if d["gen"] == 2600)
        vx, vy = map1(v2["games_m"], v2["elo"])
        r_m = 7.5 * S
        draw.ellipse([vx - r_m, vy - r_m, vx + r_m, vy + r_m], fill=(167, 139, 250, 255), outline=(255, 255, 255, 255), width=3)
        b_v2 = [vx + 36 * S, vy + 40 * S, vx + 286 * S, vy + 106 * S]
        draw.line([(vx + 6 * S, vy + 6 * S), (b_v2[0] + 12 * S, b_v2[1])], fill=(167, 139, 250, 230), width=3)
        draw.rounded_rectangle(b_v2, radius=10 * S, fill=(24, 22, 58, 235), outline=(139, 92, 246, 240), width=2)
        draw.text((b_v2[0] + 14 * S, b_v2[1] + 10 * S), "v2 Export  (Gen 2,600)", fill=(233, 213, 255, 255), font=f_anno_b)
        draw.text((b_v2[0] + 14 * S, b_v2[1] + 35 * S), "2,242 Elo  |  1.33M games", fill=(203, 213, 225, 255), font=f_anno)

        # Milestone 2: Gen 9400 (v3 Legend)
        v3 = next(d for d in elo_data if d["gen"] == 9400)
        lx, ly = map1(v3["games_m"], v3["elo"])
        r_l = 9.5 * S
        draw.ellipse([lx - r_l - 8, ly - r_l - 8, lx + r_l + 8, ly + r_l + 8], fill=(16, 185, 129, 75))
        draw.ellipse([lx - r_l, ly - r_l, lx + r_l, ly + r_l], fill=(16, 185, 129, 255), outline=(255, 255, 255, 255), width=4)
        b_v3 = [lx - 378 * S, ly - 102 * S, lx - 48 * S, ly - 10 * S]
        draw.line([(lx - 9 * S, ly - 5 * S), (b_v3[2], b_v3[3] - 28 * S)], fill=(52, 211, 153, 255), width=4)
        draw.rounded_rectangle(b_v3, radius=10 * S, fill=(6, 62, 47, 235), outline=(16, 185, 129, 255), width=3)
        draw.text((b_v3[0] + 14 * S, b_v3[1] + 10 * S), "v3 Legend Export  (Gen 9,400)", fill=(236, 253, 245, 255), font=f_anno_b)
        draw.text((b_v3[0] + 14 * S, b_v3[1] + 35 * S), "3,088 Elo  ->  Top 21 CodinGame Legend", fill=(110, 231, 183, 255), font=f_anno)
        draw.text((b_v3[0] + 14 * S, b_v3[1] + 58 * S), "4.81M games  |  ~1 hr GPU self-play", fill=(209, 250, 229, 255), font=f_anno)

        # Headroom callout box on right
        hb = [px_stop + 20 * S, 336 * S, x1 - 14 * S, 496 * S]
        draw.rounded_rectangle(hb, radius=10 * S, fill=(36, 25, 10, 235), outline=(245, 158, 11, 220), width=2)
        draw.text((hb[0] + 14 * S, hb[1] + 12 * S), "COMPUTE-CAPPED STOP", fill=(251, 191, 36, 255), font=f_badge)
        draw.text((hb[0] + 14 * S, hb[1] + 38 * S), "Stopped at ~1 hr mark", fill=(254, 243, 199, 255), font=f_anno)
        draw.text((hb[0] + 14 * S, hb[1] + 64 * S), f"Slope: +{elo_per_min:.1f} Elo / min", fill=(253, 224, 71, 255), font=f_anno_b)
        draw.text((hb[0] + 14 * S, hb[1] + 88 * S), f"       +{slope:.0f} Elo / 1M games", fill=(253, 224, 71, 255), font=f_anno)
        draw.text((hb[0] + 14 * S, hb[1] + 116 * S), "Zero plateau — massive", fill=(226, 232, 240, 255), font=f_anno)
        draw.text((hb[0] + 14 * S, hb[1] + 136 * S), "headroom to scale further.", fill=(226, 232, 240, 255), font=f_anno)

        # Legend box top-left of panel 1
        leg = [x0 + 18 * S, y0 + 12 * S, x0 + 478 * S, y0 + 106 * S]
        draw.rounded_rectangle(leg, radius=10 * S, fill=(13, 19, 33, 235), outline=(51, 65, 85, 255), width=2)
        draw.line([(leg[0] + 16 * S, leg[1] + 24 * S), (leg[0] + 48 * S, leg[1] + 24 * S)], fill=(34, 211, 238, 255), width=5)
        draw.text((leg[0] + 58 * S, leg[1] + 14 * S), "MegaNNUE Internal Elo (1,366 -> 3,088)", fill=(241, 245, 249, 255), font=f_anno)
        draw.ellipse([leg[0] + 26 * S, leg[1] + 45 * S, leg[0] + 38 * S, leg[1] + 57 * S], fill=(52, 211, 153, 255))
        draw.text((leg[0] + 58 * S, leg[1] + 42 * S), "Champion Promotions (47x at >=53.5% Arena WR)", fill=(203, 213, 225, 255), font=f_anno)
        _draw_dashed_line(draw, [(leg[0] + 16 * S, leg[1] + 78 * S), (leg[0] + 48 * S, leg[1] + 78 * S)], (251, 191, 36, 255), width=4, dash=12, gap=8)
        draw.text((leg[0] + 58 * S, leg[1] + 68 * S), "Projected Unexhausted Scaling Trajectory", fill=(253, 230, 138, 255), font=f_anno)

        draw.text((62 * S, 114 * S), "INTERNAL ELO VS. SELF-PLAY VOLUME (2-PLY GPU MARATHON)", fill=(226, 232, 240, 255), font=f_card_title)
        draw.text((685 * S, 594 * S), "Cumulative Self-Play Games (Millions)", fill=(203, 213, 225, 255), font=f_axis)

    composite_layer(draw_p1_foreground)

    # =========================
    # PANEL 2 (BOTTOM-LEFT): ARENA WIN RATE
    # =========================
    def draw_p2_and_p3(draw: Any) -> None:
        draw.text((62 * S, 660 * S), "MIRRORED ARENA WIN RATE VS. DEFENDING CHAMPION (512 GAMES / EVAL)", fill=(226, 232, 240, 255), font=f_card_title)

        bx0, by0, bx1, by1 = (112 * S, 700 * S, 935 * S, 874 * S)

        def map2(gx: float, gy: float) -> tuple[float, float]:
            px = bx0 + (gx / 5.0) * (bx1 - bx0)
            py = by1 - (gy - 40.0) / (68.0 - 40.0) * (by1 - by0)
            return px, py

        for gy in [45, 50, 55, 60, 65]:
            _, py = map2(0, gy)
            _draw_dashed_line(draw, [(bx0, py), (bx1, py)], (30, 41, 59, 220), width=2, dash=8, gap=8)
            txt = f"{gy}%"
            bbox = draw.textbbox((0, 0), txt, font=f_tick)
            draw.text((bx0 - (bbox[2] - bbox[0]) - 10 * S, py - 8 * S), txt, fill=(148, 163, 184, 255), font=f_tick)

        for gx in [0, 1, 2, 3, 4, 5]:
            px, _ = map2(gx, 40)
            txt = f"{gx}M"
            bbox = draw.textbbox((0, 0), txt, font=f_tick)
            draw.text((px - (bbox[2] - bbox[0]) / 2, by1 + 8 * S), txt, fill=(148, 163, 184, 255), font=f_tick)

        draw.line([(bx0, by0), (bx0, by1), (bx1, by1)], fill=(71, 85, 105, 255), width=3)

        _, py_gate = map2(0, 53.5)
        _draw_dashed_line(draw, [(bx0, py_gate), (bx1, py_gate)], (245, 158, 11, 220), width=3, dash=14, gap=10)

        for d in elo_data:
            wr_clamped = min(67.2, max(41.0, d["wr"]))
            px, py = map2(d["games_m"], wr_clamped)
            if d["promoted"]:
                r = 4.2 * S
                draw.ellipse([px - r, py - r, px + r, py + r], fill=(16, 185, 129, 240), outline=(236, 253, 245, 220), width=1)
            else:
                r = 2.6 * S
                draw.ellipse([px - r, py - r, px + r, py + r], fill=(100, 116, 139, 175))

        # Clean pill badge in open upper-right space of Panel 2
        gate_pill = [bx1 - 240 * S, by0 + 4 * S, bx1 - 6 * S, by0 + 34 * S]
        draw.rounded_rectangle(gate_pill, radius=8 * S, fill=(36, 25, 10, 230), outline=(245, 158, 11, 210), width=2)
        draw.text((gate_pill[0] + 12 * S, gate_pill[1] + 6 * S), "-- 53.5% Promotion Gate", fill=(251, 191, 36, 255), font=f_anno_b)

        draw.text((440 * S, 900 * S), "Self-Play Games (Millions)", fill=(148, 163, 184, 255), font=f_anno)

        # =========================
        # PANEL 3 (BOTTOM-RIGHT): INITIAL WARMUP
        # =========================
        draw.text((1010 * S, 660 * S), "WARMUP CONVERGENCE (TINYNNUE GEN 1 -> 30)", fill=(226, 232, 240, 255), font=f_card_title)

        cx0, cy0, cx1, cy1 = (1054 * S, 700 * S, 1502 * S, 874 * S)

        def map3_wr(gen: float, wr: float) -> tuple[float, float]:
            px = cx0 + (gen - 1.0) / 29.0 * (cx1 - cx0)
            py = cy1 - (wr - 35.0) / (100.0 - 35.0) * (cy1 - cy0)
            return px, py

        def map3_loss(gen: float, loss: float) -> tuple[float, float]:
            px = cx0 + (gen - 1.0) / 29.0 * (cx1 - cx0)
            py = cy1 - (loss - 0.35) / (0.90 - 0.35) * (cy1 - cy0)
            return px, py

        for wr_t in [40, 60, 80, 100]:
            _, py = map3_wr(1, wr_t)
            _draw_dashed_line(draw, [(cx0, py), (cx1, py)], (30, 41, 59, 220), width=2, dash=8, gap=8)
            txt = f"{wr_t}%"
            bbox = draw.textbbox((0, 0), txt, font=f_tick)
            draw.text((cx0 - (bbox[2] - bbox[0]) - 8 * S, py - 8 * S), txt, fill=(148, 163, 184, 255), font=f_tick)

        for loss_t in [0.4, 0.6, 0.8]:
            _, py = map3_loss(1, loss_t)
            draw.text((cx1 + 8 * S, py - 8 * S), f"{loss_t:.1f}", fill=(244, 114, 182, 255), font=f_tick)

        for g_t in [1, 10, 20, 30]:
            px, _ = map3_wr(g_t, 40)
            txt = f"G{g_t}"
            bbox = draw.textbbox((0, 0), txt, font=f_tick)
            draw.text((px - (bbox[2] - bbox[0]) / 2, cy1 + 8 * S), txt, fill=(148, 163, 184, 255), font=f_tick)

        draw.line([(cx0, cy0), (cx0, cy1), (cx1, cy1)], fill=(71, 85, 105, 255), width=3)

        pts_rnd = [map3_wr(d["gen"], d["vs_random"]) for d in train_data]
        pts_tac = [map3_wr(d["gen"], d["vs_tactical"]) for d in train_data]
        pts_loss = [map3_loss(d["gen"], d["loss"]) for d in train_data]

        draw.line(pts_rnd, fill=(56, 189, 248, 255), width=4)
        draw.line(pts_tac, fill=(52, 211, 153, 255), width=4)
        _draw_dashed_line(draw, pts_loss, (244, 114, 182, 255), width=4, dash=12, gap=8)

        for pts, col in [(pts_rnd, (56, 189, 248, 255)), (pts_tac, (52, 211, 153, 255)), (pts_loss, (244, 114, 182, 255))]:
            for px, py in pts:
                r = 4 * S
                draw.ellipse([px - r, py - r, px + r, py + r], fill=col, outline=(11, 15, 23, 255), width=2)

        draw.text((cx0 + 14 * S, cy1 - 24 * S), "— vs Random", fill=(56, 189, 248, 255), font=f_anno_b)
        draw.text((cx0 + 132 * S, cy1 - 24 * S), "— vs Tactical", fill=(52, 211, 153, 255), font=f_anno_b)
        draw.text((cx0 + 258 * S, cy1 - 24 * S), "-- MSE Loss", fill=(244, 114, 182, 255), font=f_anno_b)
        draw.text((1205 * S, 900 * S), "Warmup Generation", fill=(148, 163, 184, 255), font=f_anno)

    composite_layer(draw_p2_and_p3)

    # Downsample 2x with LANCZOS for crisp anti-aliasing
    final_img = img.convert("RGB").resize((1600, 960), Image.Resampling.LANCZOS)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    final_img.save(out_path, format="PNG", optimize=True)


def main() -> int:
    elo_data, train_data = load_data()
    use_mpl = "--pillow" not in sys.argv
    if use_mpl:
        try:
            import matplotlib  # noqa: F401

            render_with_matplotlib(elo_data, train_data, OUT_PATH)
            backend = "matplotlib"
        except ImportError:
            render_with_pillow(elo_data, train_data, OUT_PATH)
            backend = "pillow-2x"
    else:
        render_with_pillow(elo_data, train_data, OUT_PATH)
        backend = "pillow-2x"

    slope, _, elo_per_min = compute_projection(elo_data)
    print(f"Generated {OUT_PATH} ({backend})")
    print(
        f"Stats: {elo_data[0]['elo']:.1f} -> {elo_data[-1]['elo']:.1f} Elo | "
        f"{elo_data[-1]['games']:,} games | {elo_data[-1]['cum_mins']:.1f}m total "
        f"(74.1m main run) | tail slope +{elo_per_min:.1f} Elo/min (+{slope:.0f} Elo/1M games)"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
