#!/usr/bin/env python3
"""
Generate & verify official Bilibili Toy Console upload assets strictly from
authentic in-game artwork in `public/art/` (zero AI generation):
  - icon-500x500.png              (1:1, 500x500 — Native Book! + 017 & 025 full-art cards)
  - icon-alt-elena-500x500.png    (1:1, 500x500 — Native Elena + comic halftone burst + cards)
  - icon-alt-pack-500x500.png     (1:1, 500x500 — Native Full-Art Foil Pack + 017 & 025 cards)
  - cover-1200x900.jpg / .png     (4:3, 1200x900 — Primary cover)
  - cover-alt-elena-1200x900.jpg  (4:3, 1200x900 — Elena alternate cover)

Usage:
  python3 apps/bilibili-toy/tools/generate-store-assets.py
"""

import math
from pathlib import Path
import sys
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

HERE = Path(__file__).resolve().parent
APP_DIR = HERE.parent
ROOT = APP_DIR.parent.parent
WORKSPACE_PARENT = ROOT.parent
ART_DIR = ROOT / "public" / "art"
OUT_DIR = APP_DIR / "store-assets"
OUT_DIR.mkdir(parents=True, exist_ok=True)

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

S = 1500  # 3x supersampled canvas for crisp 500x500 downsampling


def load_art(rel: str) -> Image.Image:
    p = ART_DIR / rel
    if not p.exists():
        raise FileNotFoundError(f"Missing in-game art asset: {p}")
    return Image.open(p).convert("RGBA")


def rounded_mask(w: int, h: int, r: int) -> Image.Image:
    m = Image.new("L", (w, h), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, w - 1, h - 1), radius=r, fill=255)
    return m


def make_masadora_bg(
    tint_top=(18, 13, 56, 168),
    tint_bot=(12, 9, 42, 232),
    warm_center=True,
    crop_y=0.16,
) -> Image.Image:
    bg = load_art("intro/masadora.webp")
    bw, bh = bg.size
    top = int((bh - bw) * crop_y)
    sq = bg.crop((0, top, bw, top + bw)).resize((S, S), Image.Resampling.LANCZOS)
    sq = ImageEnhance.Color(sq).enhance(1.18)

    grad = Image.new("RGBA", (S, S))
    gd = ImageDraw.Draw(grad)
    for y in range(S):
        t = y / (S - 1)
        col = tuple(int(tint_top[i] * (1 - t) + tint_bot[i] * t) for i in range(4))
        gd.line([(0, y), (S, y)], fill=col)
    out = Image.alpha_composite(sq, grad)

    if warm_center:
        glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        gdraw = ImageDraw.Draw(glow)
        for rad, alpha in [(700, 22), (540, 38), (390, 52), (260, 58)]:
            gdraw.ellipse(
                (S // 2 - rad, S // 2 - rad - 30, S // 2 + rad, S // 2 + rad - 30),
                fill=(255, 212, 98, alpha),
            )
        glow = glow.filter(ImageFilter.GaussianBlur(72))
        out = Image.alpha_composite(out, glow)
    return out


def draw_star(draw, cx, cy, r_outer, fill="#fff6c2", outline="#120c30", width=10, angle_deg=0):
    pts = []
    r_inner = r_outer * 0.28
    for i in range(8):
        ang = math.radians(angle_deg + i * 45)
        r = r_outer if i % 2 == 0 else r_inner
        pts.append((cx + math.cos(ang) * r, cy + math.sin(ang) * r))
    if outline and width > 0:
        draw.polygon(pts, fill=fill, outline=outline)
        for i in range(len(pts)):
            draw.line([pts[i], pts[(i + 1) % len(pts)]], fill=outline, width=width, joint="curve")
    draw.polygon(pts, fill=fill)


def add_drop_shadow(layer_rgba: Image.Image, offset=(16, 26), blur=26, color=(8, 5, 24, 185)) -> Image.Image:
    pad = blur * 2 + max(abs(offset[0]), abs(offset[1])) + 20
    w, h = layer_rgba.size
    canvas = Image.new("RGBA", (w + pad * 2, h + pad * 2), (0, 0, 0, 0))
    alpha = layer_rgba.split()[3]
    shad = Image.new("RGBA", (w, h), color)
    shad.putalpha(alpha.point(lambda a: int(a * (color[3] / 255.0))))
    shad_canvas = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    shad_canvas.paste(shad, (pad + offset[0], pad + offset[1]))
    shad_canvas = shad_canvas.filter(ImageFilter.GaussianBlur(blur))
    canvas = Image.alpha_composite(canvas, shad_canvas)
    canvas.paste(layer_rgba, (pad, pad), layer_rgba)
    return canvas


def make_framed_card(art_rel: str, card_w=540) -> Image.Image:
    art = load_art(art_rel)
    card_h = int(round(card_w * 1.44))
    art = art.resize((card_w, card_h), Image.Resampling.LANCZOS)
    frame = load_art("templates/full-v2.webp").resize((card_w, card_h), Image.Resampling.LANCZOS)

    pad = 14
    cw, ch = card_w + pad * 2, card_h + pad * 2
    card = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
    cd = ImageDraw.Draw(card)
    r_out = int(card_w * 0.068)
    r_in = int(card_w * 0.052)
    cd.rounded_rectangle((0, 0, cw - 1, ch - 1), radius=r_out, fill=(18, 12, 42, 255))
    cd.rounded_rectangle((6, 6, cw - 7, ch - 7), radius=r_out - 4, fill=(242, 212, 134, 255))

    inner = Image.new("RGBA", (card_w, card_h), (0, 0, 0, 0))
    inner.paste(art, (0, 0))
    inner = Image.alpha_composite(inner, frame)
    satin = Image.new("RGBA", (card_w, card_h), (0, 0, 0, 0))
    ImageDraw.Draw(satin).polygon(
        [(0, 0), (card_w * 0.85, 0), (0, card_h * 0.55)],
        fill=(255, 246, 214, 24),
    )
    inner = Image.alpha_composite(inner, satin)
    card.paste(inner, (pad, pad), rounded_mask(card_w, card_h, r_in))
    return card


def paste_centered(
    base: Image.Image,
    layer: Image.Image,
    cx: float,
    cy: float,
    angle: float = 0,
    shadow_offset=(14, 24),
    shadow_blur: int = 24,
) -> Image.Image:
    if angle != 0:
        layer = layer.rotate(angle, resample=Image.Resampling.BICUBIC, expand=True)
    if shadow_blur > 0:
        layer = add_drop_shadow(layer, offset=shadow_offset, blur=shadow_blur)
    w, h = layer.size
    x = int(round(cx - w / 2))
    y = int(round(cy - h / 2))
    tmp = Image.new("RGBA", base.size, (0, 0, 0, 0))
    tmp.paste(layer, (x, y), layer)
    return Image.alpha_composite(base, tmp)


def draw_comic_burst_halftone(size: int, cx: float, cy: float, spikes=15, r_outer=720, r_inner=535) -> Image.Image:
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    pts = []
    for i in range(spikes * 2):
        ang = math.radians(i * (360 / (spikes * 2)) - 11)
        r = r_outer if i % 2 == 0 else r_inner
        pts.append((cx + math.cos(ang) * r, cy + math.sin(ang) * r))
    d.polygon([(x + 14, y + 18) for x, y in pts], fill=(16, 10, 42, 165))
    bmask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(bmask).polygon(pts, fill=255)

    burst_fill = Image.new("RGBA", (size, size), (255, 224, 82, 255))
    bfd = ImageDraw.Draw(burst_fill)
    for rad, col in [(620, (255, 206, 54, 255)), (490, (255, 226, 92, 255)), (350, (255, 244, 152, 255))]:
        bfd.ellipse((cx - rad, cy - rad, cx + rad, cy + rad), fill=col)

    dots = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    dd = ImageDraw.Draw(dots)
    step = 34
    for y in range(0, size, step):
        for x in range(0, size, step):
            ox = x + (step // 2 if (y // step) % 2 else 0)
            dist = math.hypot(ox - cx, y - cy)
            if 410 < dist < 740:
                t = (dist - 410) / 330.0
                r_dot = int(4 + t * 8)
                dd.ellipse((ox - r_dot, y - r_dot, ox + r_dot, y + r_dot), fill=(242, 142, 34, int(115 * t + 30)))
    burst_fill = Image.alpha_composite(burst_fill, dots)
    layer.paste(burst_fill, (0, 0), bmask)
    for i in range(len(pts)):
        d.line([pts[i], pts[(i + 1) % len(pts)]], fill=(20, 12, 48, 255), width=16)
    return layer


def save_icon_500(canvas_1500: Image.Image, dest: Path) -> None:
    out = canvas_1500.convert("RGB").resize((500, 500), Image.Resampling.LANCZOS)
    out = out.filter(ImageFilter.UnsharpMask(radius=0.65, percent=32, threshold=2))
    out.save(dest, format="PNG", optimize=True)
    print(f"[store-assets] Wrote {dest.relative_to(ROOT)} ({dest.stat().st_size // 1024} KB, 500x500)")


def build_native_icons() -> None:
    sigil = load_art("book/summon-sigil.webp").resize((1340, 1340), Image.Resampling.LANCZOS)
    sr, sg, sb, sa = sigil.split()
    sigil_soft = Image.merge("RGBA", (sr, sg, sb, sa.point(lambda x: int(x * 0.28))))

    # 1. Primary: Native Book! Hardcover (book-cover.webp) + Fanning 017 & 025 Cards
    p_book = make_masadora_bg(tint_top=(18, 14, 60, 178), tint_bot=(10, 8, 38, 238), warm_center=True, crop_y=0.16)
    p_book = paste_centered(p_book, sigil_soft, S * 0.50, S * 0.50, angle=6, shadow_blur=0)
    p_book = paste_centered(p_book, make_framed_card("island/017-full.webp", 490), S * 0.34, S * 0.35, angle=18, shadow_offset=(10, 18), shadow_blur=24)
    p_book = paste_centered(p_book, make_framed_card("island/025-full.webp", 490), S * 0.72, S * 0.38, angle=-18, shadow_offset=(14, 20), shadow_blur=24)

    book_glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(book_glow).ellipse((240, 290, 1240, 1350), fill=(255, 224, 118, 72))
    p_book = Image.alpha_composite(p_book, book_glow.filter(ImageFilter.GaussianBlur(75)))

    bk = load_art("book/book-cover.webp")
    bw, bh = 700, 965
    bk = bk.resize((bw, bh), Image.Resampling.LANCZOS)
    book_canvas = Image.new("RGBA", (bw + 86, bh + 82), (0, 0, 0, 0))
    bd = ImageDraw.Draw(book_canvas)
    bd.rounded_rectangle((32, 26, bw + 68, bh + 66), radius=40, fill=(16, 11, 38, 255))
    bd.rounded_rectangle((40, 34, bw + 56, bh + 54), radius=32, fill=(246, 232, 198, 255))
    for off in (11, 21, 31):
        bd.line([(64, bh + 54 - off), (bw + 46, bh + 54 - off)], fill=(196, 174, 134, 255), width=3)
    bd.rounded_rectangle((10, 10, bw + 54, bh + 42), radius=40, fill=(16, 11, 38, 255))
    bd.rounded_rectangle((20, 20, bw + 44, bh + 32), radius=32, fill=(248, 208, 96, 255))
    book_canvas.paste(bk, (32, 28), rounded_mask(bw, bh, 24))
    spine = Image.new("RGBA", book_canvas.size, (0, 0, 0, 0))
    spd = ImageDraw.Draw(spine)
    spd.rectangle((32, 28, 78, 28 + bh), fill=(14, 10, 40, 90))
    spd.line([(80, 30), (80, 26 + bh)], fill=(255, 228, 138, 175), width=5)
    book_canvas = Image.alpha_composite(book_canvas, spine)

    p_book = paste_centered(p_book, book_canvas, S * 0.48, S * 0.59, angle=7, shadow_offset=(18, 28), shadow_blur=28)
    d_b = ImageDraw.Draw(p_book)
    draw_star(d_b, 155, 310, 56, fill="#fff6c2", outline="#120c30", width=10, angle_deg=10)
    draw_star(d_b, 1340, 230, 54, fill="#5cffe2", outline="#120c30", width=10, angle_deg=-12)
    draw_star(d_b, 1295, 1245, 44, fill="#ffd84d", outline="#120c30", width=9, angle_deg=18)
    save_icon_500(p_book, OUT_DIR / "icon-500x500.png")

    # 2. Alt A: Native Elena Character Hero (attendant.webp) + Comic Halftone Burst + Cards
    p_elena = make_masadora_bg(tint_top=(24, 18, 72, 138), tint_bot=(14, 10, 46, 212), warm_center=False, crop_y=0.12)
    p_elena = Image.alpha_composite(p_elena, draw_comic_burst_halftone(S, S * 0.51, S * 0.47))
    elena = load_art("intro/attendant.webp")
    ew, eh = elena.size
    elena_crop = elena.crop((0, 0, ew, int(eh * 0.85)))
    elena_scaled = elena_crop.resize(
        (1320, int(1320 * elena_crop.height / elena_crop.width)),
        Image.Resampling.LANCZOS,
    )
    p_elena = paste_centered(p_elena, elena_scaled, S * 0.50, S * 0.62, angle=0, shadow_offset=(0, 18), shadow_blur=24)
    p_elena = paste_centered(p_elena, make_framed_card("island/017-full.webp", 400), S * 0.14, S * 0.90, angle=18, shadow_offset=(10, 16), shadow_blur=20)
    p_elena = paste_centered(p_elena, make_framed_card("island/025-full.webp", 400), S * 0.86, S * 0.90, angle=-16, shadow_offset=(-10, 16), shadow_blur=20)
    d_e = ImageDraw.Draw(p_elena)
    draw_star(d_e, 195, 225, 62, fill="#fff9d6", outline="#140d34", width=11, angle_deg=12)
    draw_star(d_e, 1300, 230, 54, fill="#5cffe2", outline="#140d34", width=10, angle_deg=-8)
    draw_star(d_e, 1340, 365, 28, fill="#fff9d6", outline="#140d34", width=7, angle_deg=15)
    save_icon_500(p_elena, OUT_DIR / "icon-alt-elena-500x500.png")

    # 3. Alt B: Native Full-Art Foil Pack (full_art-1024.webp) + 017 & 025 Cards (Cover Twin)
    p_pack = make_masadora_bg(tint_top=(18, 16, 62, 162), tint_bot=(10, 8, 36, 232), warm_center=True, crop_y=0.14)
    p_pack = paste_centered(p_pack, sigil_soft, S * 0.50, S * 0.50, angle=12, shadow_blur=0)
    p_pack = paste_centered(p_pack, make_framed_card("island/017-full.webp", 510), S * 0.67, S * 0.39, angle=-9, shadow_offset=(14, 24), shadow_blur=28)
    pack = load_art("shop-v3/full_art-1024.webp")
    pack = pack.crop(pack.getbbox())
    pack_h = 1090
    pack_w = int(round(pack_h * pack.width / pack.height))
    pack = pack.resize((pack_w, pack_h), Image.Resampling.LANCZOS)
    p_pack = paste_centered(p_pack, pack, S * 0.35, S * 0.50, angle=10, shadow_offset=(16, 28), shadow_blur=28)
    p_pack = paste_centered(p_pack, make_framed_card("island/025-full.webp", 530), S * 0.72, S * 0.61, angle=-12, shadow_offset=(18, 28), shadow_blur=28)
    d_p = ImageDraw.Draw(p_pack)
    draw_star(d_p, 175, 225, 62, fill="#fff6c2", outline="#120c30", width=11, angle_deg=-8)
    draw_star(d_p, 1320, 210, 56, fill="#5cffe2", outline="#120c30", width=10, angle_deg=14)
    draw_star(d_p, 225, 1300, 42, fill="#ffd84d", outline="#120c30", width=9, angle_deg=20)
    save_icon_500(p_pack, OUT_DIR / "icon-alt-pack-500x500.png")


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
    return resized.filter(ImageFilter.UnsharpMask(radius=0.8, percent=45, threshold=2))


def main() -> int:
    # 1. Native-art 500x500 Toy Icons (zero AI generation)
    build_native_icons()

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
