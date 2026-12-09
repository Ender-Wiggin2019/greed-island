#!/usr/bin/env python3
"""Rebuild the Book! edition UI font subsets (src/assets/fonts/).

    python3 tools/subset-fonts.py

Smiley Sans (得意黑, OFL) is ~1.2 MB as a full woff2, so the UI ships two
subsets: `smiley-sans-ui.woff2` (ASCII + every CJK glyph used in src/ and
shared/) and `smiley-sans-cards.woff2` (extra glyphs only found in data/, i.e.
card names and lore), the latter loaded lazily through the unicode-range
written into src/styles/tokens.css. Run this after adding UI copy with new
characters. Needs fontTools (`pip install fonttools brotli`).
"""
import glob
import os
import re

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONTS = os.path.join(ROOT, "tools/pack-print/fonts")
OUT = os.path.join(ROOT, "src/assets/fonts")
TOKENS = os.path.join(ROOT, "src/styles/tokens.css")
LATIN = "".join(chr(c) for c in range(0x20, 0x7F)) + "·—–…“”‘’「」『』《》〈〉、。，！？：；（）【】～№×÷±％＋－／"


def chars(patterns):
    out = set()
    for pattern in patterns:
        for f in glob.glob(os.path.join(ROOT, pattern), recursive=True):
            with open(f, encoding="utf-8") as fh:
                out.update(c for c in fh.read() if ord(c) > 0x2E80)
    return out


def ranges(cps):
    cps = sorted(cps)
    out, i = [], 0
    while i < len(cps):
        j = i
        while j + 1 < len(cps) and cps[j + 1] == cps[j] + 1:
            j += 1
        out.append(f"U+{cps[i]:X}" if i == j else f"U+{cps[i]:X}-{cps[j]:X}")
        i = j + 1
    return ", ".join(out)


def build(src, text, out):
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = ["*"]
    font = TTFont(src)
    sub = subset.Subsetter(opts)
    sub.populate(text=text)
    sub.subset(font)
    font.flavor = "woff2"
    font.save(out)
    print(f"{os.path.relpath(out, ROOT)}  {os.path.getsize(out) // 1024} KB")


ui = chars(["src/**/*.js", "src/**/*.jsx", "src/**/*.css", "shared/**/*.js", "shared/**/*.jsx", "index.html"])
data = chars(["data/*.json"]) - ui
smiley = os.path.join(FONTS, "SmileySans-Oblique.woff2")
build(smiley, LATIN + "".join(ui), os.path.join(OUT, "smiley-sans-ui.woff2"))
build(smiley, "".join(data), os.path.join(OUT, "smiley-sans-cards.woff2"))
latin_ext = "".join(chr(c) for c in range(0x20, 0x17F)) + "№×·—–…“”‘’"
build(os.path.join(FONTS, "LilitaOne-Regular.ttf"), latin_ext, os.path.join(OUT, "lilita-one.woff2"))
build(os.path.join(FONTS, "LuckiestGuy-Regular.ttf"), latin_ext, os.path.join(OUT, "luckiest-guy.woff2"))

with open(TOKENS, encoding="utf-8") as fh:
    css = fh.read()
css = re.sub(r"(smiley-sans-cards\.woff2[^}]*?unicode-range: )[^;]*;", lambda m: m.group(1) + ranges({ord(c) for c in data}) + ";", css, count=1, flags=re.S)
with open(TOKENS, "w", encoding="utf-8") as fh:
    fh.write(css)
print("tokens.css unicode-range updated")
