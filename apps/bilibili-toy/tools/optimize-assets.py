#!/usr/bin/env python3
"""
Parallel WebP asset optimizer for Bilibili Toy (< 50 MB default upload cap).

Never mutates source files in `public/`. Writes content-keyed optimized copies
into `dist/bilibili-toy/.opt-cache/` so repeated builds are instant while keeping
all 170 cards + 110 3D stereo parallax cards crisp on mobile Retina displays.
"""

import concurrent.futures
import hashlib
import os
import shutil
import sys
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
PUBLIC_DIR = os.path.join(ROOT, "public")
CACHE_DIR = os.path.join(ROOT, "dist", "bilibili-toy", ".opt-cache")
OUT_PUBLIC = os.path.join(ROOT, "dist", "bilibili-toy", ".opt-public")
POLICY_VER = "v1-50mb"

# (prefix, max_width, quality, keep_alpha)
RULES = [
    ("art/island-display/", 580, 78, False),
    ("art/island-thumbs/", 260, 74, False),
    ("art/parallax/compact/", 540, 76, True),
    ("art/parallax/previews/", 300, 74, False),
    ("art/shop-v3/", 1200, 80, True),
    ("art/intro/masadora.webp", 1800, 77, False),
    ("art/intro/", 1200, 78, True),
    ("art/book/", 1024, 80, True),
    ("art/opening/", 1024, 78, True),
    ("art/duel/", 900, 78, True),
    ("art/trade/", 900, 78, True),
    ("art/license/", 1024, 82, True),
]


def is_excluded(rel: str) -> bool:
    if rel == "manifest.webmanifest":
        return True
    if rel.startswith(("og/", "art/shop-v2/", "art/shop/", "art/island/")):
        return True
    if rel.startswith("art/parallax/") and not rel.startswith(("art/parallax/compact/", "art/parallax/previews/")):
        return True
    return False


def match_rule(rel: str):
    if not rel.lower().endswith(".webp"):
        return None
    for prefix, max_w, quality, keep_alpha in RULES:
        if rel.startswith(prefix):
            return (max_w, quality, keep_alpha)
    return None


def optimize_one(task):
    rel, src_abs = task
    dst_abs = os.path.join(OUT_PUBLIC, rel)
    os.makedirs(os.path.dirname(dst_abs), exist_ok=True)
    orig_bytes = os.path.getsize(src_abs)
    rule = match_rule(rel)
    if rule is None:
        shutil.copy2(src_abs, dst_abs)
        return (orig_bytes, orig_bytes, False)

    max_w, quality, keep_alpha = rule
    raw = open(src_abs, "rb").read()
    key = hashlib.sha256(f"{POLICY_VER}|{max_w}|{quality}|{keep_alpha}|".encode() + raw).hexdigest()[:20]
    cache_path = os.path.join(CACHE_DIR, f"{key}.webp")
    if os.path.exists(cache_path):
        shutil.copy2(cache_path, dst_abs)
        return (orig_bytes, os.path.getsize(dst_abs), True)

    try:
        with Image.open(src_abs) as img:
            has_alpha = img.mode in ("RGBA", "LA") or ("transparency" in img.info)
            mode = "RGBA" if (keep_alpha and has_alpha) else "RGB"
            if img.mode != mode:
                img = img.convert(mode)
            w, h = img.size
            if w > max_w:
                new_h = max(1, round(h * (max_w / w)))
                img = img.resize((max_w, new_h), Image.Resampling.LANCZOS)
            os.makedirs(CACHE_DIR, exist_ok=True)
            tmp_path = cache_path + f".{os.getpid()}.tmp"
            img.save(tmp_path, format="WEBP", quality=quality, method=5)
            opt_bytes = os.path.getsize(tmp_path)
            if opt_bytes < orig_bytes * 0.96:
                os.replace(tmp_path, cache_path)
                shutil.copy2(cache_path, dst_abs)
                return (orig_bytes, opt_bytes, True)
            else:
                os.remove(tmp_path)
                shutil.copy2(src_abs, cache_path)
                shutil.copy2(src_abs, dst_abs)
                return (orig_bytes, orig_bytes, False)
    except Exception:
        shutil.copy2(src_abs, dst_abs)
        return (orig_bytes, orig_bytes, False)


def main():
    if os.path.exists(OUT_PUBLIC):
        shutil.rmtree(OUT_PUBLIC)
    os.makedirs(OUT_PUBLIC, exist_ok=True)
    os.makedirs(CACHE_DIR, exist_ok=True)

    tasks = []
    for root, _, files in os.walk(PUBLIC_DIR):
        for f in files:
            if f.startswith("."):
                continue
            abs_p = os.path.join(root, f)
            rel = os.path.relpath(abs_p, PUBLIC_DIR).replace(os.sep, "/")
            if is_excluded(rel):
                continue
            tasks.append((rel, abs_p))

    workers = max(2, min(8, os.cpu_count() or 4))
    orig_sum = 0
    opt_sum = 0
    changed = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as ex:
        for o, n, hit in ex.map(optimize_one, tasks):
            orig_sum += o
            opt_sum += n
            if hit and n < o:
                changed += 1

    saved_mb = (orig_sum - opt_sum) / 1024 / 1024
    print(
        f"[optimize-assets] {len(tasks)} files ({changed} re-encoded) | "
        f"{orig_sum/1024/1024:.2f} MB -> {opt_sum/1024/1024:.2f} MB (saved {saved_mb:.2f} MB)"
    )


if __name__ == "__main__":
    main()
