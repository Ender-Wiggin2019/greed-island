#!/usr/bin/env python3
"""Build tools/pack-print/fonts/NotoSansSC-Black.woff2 — the pack title face.

    python3 tools/pack-print/make-title-font.py [path/to/NotoSansSC[wght].ttf]

Noto Sans SC (= Source Han Sans, SIL OFL 1.1) is pinned to its Black (900)
instance and cut down to ASCII + CJK punctuation + the 3,755 GB2312 level-1
hanzi, which covers any reasonable pack / set name. It is only used at bake
time (tools/pack-print/bake.mjs); the game ships baked images, not this font.
Without an argument the variable font is downloaded from google/fonts.
Needs fontTools + brotli.
"""
import os
import sys
import tempfile
import urllib.request

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "fonts", "NotoSansSC-Black.woff2")
URL = "https://github.com/google/fonts/raw/main/ofl/notosanssc/NotoSansSC%5Bwght%5D.ttf"


def gb2312_level1():
    out = []
    for hi in range(0xB0, 0xD8):
        for lo in range(0xA1, 0xFF):
            try:
                out.append(bytes([hi, lo]).decode("gb2312"))
            except UnicodeDecodeError:
                pass
    return "".join(out)


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else None
    if not src:
        src = os.path.join(tempfile.mkdtemp(), "NotoSansSC.ttf")
        print("downloading", URL)
        urllib.request.urlretrieve(URL, src)
    font = instancer.instantiateVariableFont(TTFont(src), {"wght": 900})
    text = "".join(chr(c) for c in range(0x20, 0x7F))
    text += "·—–…“”‘’「」『』《》〈〉、。，！？：；（）【】～№×÷±％＋－／"
    text += gb2312_level1()
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = ["*"]
    sub = subset.Subsetter(opts)
    sub.populate(text=text)
    sub.subset(font)
    font.flavor = "woff2"
    font.save(OUT)
    print("wrote", os.path.relpath(OUT), os.path.getsize(OUT), "bytes")


if __name__ == "__main__":
    main()
