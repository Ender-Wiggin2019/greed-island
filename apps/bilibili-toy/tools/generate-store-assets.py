#!/usr/bin/env python3
"""
Generate & verify official Bilibili Toy Console upload assets:
  - cover-1200x900.png / cover-1200x900.jpg  (4:3, exact 1200x900)
  - cover-alt-elena-1200x900.jpg             (4:3 backup, exact 1200x900)
  - icon-500x500.png                         (1:1, exact 500x500)

Usage:
  python3 apps/bilibili-toy/tools/generate-store-assets.py
"""

from pathlib import Path
import sys
from PIL import Image, ImageFilter

HERE = Path(__file__).resolve().parent
APP_DIR = HERE.parent
ROOT = APP_DIR.parent.parent
WORKSPACE_PARENT = ROOT.parent
OUT_DIR = APP_DIR / "store-assets"
OUT_DIR.mkdir(parents=True, exist_ok=True)

ICON_MASTER = ROOT / "public" / "art" / "brand" / "app-icon-maskable-512.png"
COVER_PRIMARY_MASTER = (
    WORKSPACE_PARENT
    / "outputs"
    / "greed-island-2.0-mixed"
    / "封面"
    / "025-风险骰子"
    / "全职猎人贪婪之岛2.0-经典卡牌版-025-风险骰子-4x3.jpg"
)
COVER_ALT_MASTER = (
    WORKSPACE_PARENT
    / "outputs"
    / "greed-island-2.0-dice"
    / "封面"
    / "全职猎人贪婪之岛2.0-封面-4x3.jpg"
)
FALLBACK_COVER_MASTER = ROOT / "public" / "og" / "og-zh.jpg"


def fit_exact(img: Image.Image, target_w: int, target_h: int) -> Image.Image:
    src = img.convert("RGB")
    sw, sh = src.size
    target_ratio = target_w / target_h
    src_ratio = sw / sh
    if abs(src_ratio - target_ratio) > 0.002:
        if src_ratio > target_ratio:
            new_w = int(round(sh * target_ratio))
            left = (sw - new_w) // 2
            src = src.crop((left, 0, left + new_w, sh))
        else:
            new_h = int(round(sw / target_ratio))
            top = (sh - new_h) // 2
            src = src.crop((0, top, sw, top + new_h))
    resized = src.resize((target_w, target_h), Image.Resampling.LANCZOS)
    # Gentle unsharp mask to preserve linework & Chinese typography crispness after downscaling
    return resized.filter(ImageFilter.UnsharpMask(radius=0.8, percent=45, threshold=2))


def main() -> int:
    # 1. Toy Icon (1:1, 500x500 PNG) — preserve hand-crafted painted store icon unless --reset-flat-icon is passed
    icon_out = OUT_DIR / "icon-500x500.png"
    if icon_out.exists() and "--reset-flat-icon" not in sys.argv:
        with Image.open(icon_out) as existing:
            if existing.size == (500, 500):
                print(f"[store-assets] Kept curated {icon_out.relative_to(ROOT)} ({icon_out.stat().st_size // 1024} KB, 500x500)")
            else:
                fixed = fit_exact(existing, 500, 500)
                fixed.save(icon_out, format="PNG", optimize=True)
                print(f"[store-assets] Normalized {icon_out.relative_to(ROOT)} to 500x500")
    else:
        if not ICON_MASTER.exists():
            print(f"Missing icon master: {ICON_MASTER}", file=sys.stderr)
            return 1
        with Image.open(ICON_MASTER) as im:
            icon = im.convert("RGBA").resize((500, 500), Image.Resampling.LANCZOS)
            bg = Image.new("RGB", (500, 500), (34, 24, 96))
            bg.paste(icon, mask=icon.split()[3])
            bg.save(icon_out, format="PNG", optimize=True)
            print(f"[store-assets] Wrote {icon_out.relative_to(ROOT)} ({icon_out.stat().st_size // 1024} KB, 500x500)")

    # 2. Primary 4:3 Cover (1200x900 PNG & JPG)
    cover_src = COVER_PRIMARY_MASTER if COVER_PRIMARY_MASTER.exists() else FALLBACK_COVER_MASTER
    if not cover_src.exists():
        print(f"Missing cover master: {cover_src}", file=sys.stderr)
        return 1
    with Image.open(cover_src) as im:
        cover = fit_exact(im, 1200, 900)
        cover_jpg = OUT_DIR / "cover-1200x900.jpg"
        cover_png = OUT_DIR / "cover-1200x900.png"
        cover.save(cover_jpg, format="JPEG", quality=92, optimize=True, progressive=True)
        cover.save(cover_png, format="PNG", optimize=True)
        print(f"[store-assets] Wrote {cover_jpg.relative_to(ROOT)} ({cover_jpg.stat().st_size // 1024} KB, 1200x900)")
        print(f"[store-assets] Wrote {cover_png.relative_to(ROOT)} ({cover_png.stat().st_size // 1024} KB, 1200x900)")

    # 3. Optional Alt 4:3 Cover (Elena + Risky Dice)
    if COVER_ALT_MASTER.exists():
        with Image.open(COVER_ALT_MASTER) as im:
            alt = fit_exact(im, 1200, 900)
            alt_jpg = OUT_DIR / "cover-alt-elena-1200x900.jpg"
            alt.save(alt_jpg, format="JPEG", quality=92, optimize=True, progressive=True)
            print(f"[store-assets] Wrote {alt_jpg.relative_to(ROOT)} ({alt_jpg.stat().st_size // 1024} KB, 1200x900)")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
