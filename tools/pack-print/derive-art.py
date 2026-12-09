#!/usr/bin/env python3
"""Derive a wordless wrapper illustration from a sibling pack by re-paletting it.

    python3 tools/pack-print/derive-art.py              # all derived packs
    python3 tools/pack-print/derive-art.py full_art     # one pack

Reads  ../美术原稿/shop-v3/卡池选览版/无字底稿/<parent>.png
Writes ../美术原稿/shop-v3/卡池选览版/无字底稿/<id>.png

Used for ladder packs that share a parent's composition but need their own
colour identity at shop-thumbnail size (128 px). Recolouring works on hue
ranges: membership is feathered and blended in RGB, so range edges fade to a
neutral instead of sweeping through unrelated hues, and low-saturation pixels
(silver crimps, film highlights, cream keylines) stay put. The flat cel-shaded
value structure of the parent is preserved.

Rule keys: lo/hi/feather (hue degrees, wrap-aware), smin, vmin/vmax (value
gates), then one of rot (hue rotation) / set (fixed hue) / prism (positional
hue sweep through `stops`), plus s/v multipliers.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
BASE = ROOT.parent / "美术原稿/shop-v3/卡池选览版/无字底稿"

DERIVED = {
    # 指定包: the relic binder in sapphire and silver — gold pages and map go
    # ice blue, the indigo ground deepens to navy, the red pot and straps stay.
    "pure_slot": ("relic", [
        dict(lo=15, hi=55, feather=10, rot=180, s=0.6),
        dict(lo=235, hi=290, feather=15, rot=-30, s=1.1),
    ]),
    # 指定三连: the adventure island under cobalt waves and a golden sky.
    "slot_trio": ("adventure", [
        dict(lo=150, hi=195, feather=12, rot=45, s=1.05),
        dict(lo=350, hi=20, feather=8, rot=35, s=0.95, vmin=0.6),
    ]),
    # 全幅包: the rare jewel case in obsidian with a rainbow-gold prism gem
    # (gold → coral → rose → violet → blue → cyan, never acid green).
    "full_art": ("rare", [
        dict(lo=318, hi=360, feather=12, vmin=0.55, s=0.9,
             prism=dict(kx=0.7, ky=0.5, period=260, stops=[46, 18, 335, 290, 240, 196])),
        dict(lo=275, hi=345, feather=15, vmax=0.55, set=255, s=0.35, v=0.75),
        dict(lo=215, hi=270, feather=10, s=0.5, v=0.8),
    ]),
}


def rgb_to_hsv(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx = rgb.max(-1)
    d = mx - rgb.min(-1)
    h = np.zeros_like(mx)
    m = d > 1e-6
    rm = m & (mx == r)
    gm = m & (mx == g) & ~rm
    bm = m & ~rm & ~gm
    h[rm] = ((g - b)[rm] / d[rm]) % 6
    h[gm] = (b - r)[gm] / d[gm] + 2
    h[bm] = (r - g)[bm] / d[bm] + 4
    s = np.where(mx > 1e-6, d / np.maximum(mx, 1e-6), 0)
    return h * 60.0, s, mx


def hsv_to_rgb(h, s, v):
    h = (h % 360) / 60.0
    i = np.floor(h).astype(int) % 6
    f = h - np.floor(h)
    p, q, t = v * (1 - s), v * (1 - s * f), v * (1 - s * (1 - f))
    out = np.zeros(h.shape + (3,), np.float32)
    for k, (a, b, c) in enumerate([(v, t, p), (q, v, p), (p, v, t), (p, q, v), (t, p, v), (v, p, q)]):
        sel = i == k
        out[sel, 0], out[sel, 1], out[sel, 2] = a[sel], b[sel], c[sel]
    return out


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def hue_member(h, lo, hi, feather):
    span = (hi - lo) % 360
    inside = (h - lo) % 360 <= span
    dist = np.where(inside, 0, np.minimum((lo - h) % 360, (h - hi) % 360))
    w = np.clip(1 - dist / max(feather, 1e-3), 0, 1)
    return 0.5 - 0.5 * np.cos(np.pi * w)


def prism_hue(xx, yy, p):
    u = (xx * p["kx"] + yy * p["ky"]) / p["period"]
    stops = np.array(p["stops"], np.float32)
    n = len(stops) - 1
    t = u % 2.0
    t = np.where(t > 1, 2 - t, t) * n  # ping-pong so the sweep never wraps
    i = np.clip(np.floor(t).astype(int), 0, n - 1)
    a, b = stops[i], stops[i + 1]
    return (a + (((b - a + 180) % 360) - 180) * (t - i)) % 360


def recolor(img, rules):
    arr = np.asarray(img.convert("RGBA")).astype(np.float32) / 255
    rgb, alpha = arr[..., :3], arr[..., 3]
    h, s, v = rgb_to_hsv(rgb)
    yy, xx = np.mgrid[0:h.shape[0], 0:h.shape[1]].astype(np.float32)
    taken = np.zeros_like(h)
    acc = np.zeros_like(rgb)
    for r in rules:
        w = hue_member(h, r["lo"], r["hi"], r.get("feather", 12))
        smin = r.get("smin", 0.06)
        w = w * smooth(s, smin, smin + 0.12)
        if "vmin" in r:
            w = w * smooth(v, r["vmin"] - 0.06, r["vmin"] + 0.06)
        if "vmax" in r:
            w = w * (1 - smooth(v, r["vmax"] - 0.06, r["vmax"] + 0.06))
        if "prism" in r:
            nh = prism_hue(xx, yy, r["prism"])
        elif "set" in r:
            nh = np.full_like(h, r["set"])
        else:
            nh = h + r.get("rot", 0)
        c = hsv_to_rgb(nh, np.clip(s * r.get("s", 1.0), 0, 1), np.clip(v * r.get("v", 1.0), 0, 1))
        w = np.minimum(w, 1 - taken)
        acc += c * w[..., None]
        taken += w
    out = rgb * (1 - taken[..., None]) + acc
    o = np.concatenate([np.clip(out, 0, 1), alpha[..., None]], -1)
    return Image.fromarray((o * 255 + 0.5).astype(np.uint8))


if __name__ == "__main__":
    ids = sys.argv[1:] or list(DERIVED)
    for pid in ids:
        parent, rules = DERIVED[pid]
        out = BASE / f"{pid}.png"
        recolor(Image.open(BASE / f"{parent}.png"), rules).save(out, optimize=True)
        print(f"derived {pid} from {parent} -> {out}")
