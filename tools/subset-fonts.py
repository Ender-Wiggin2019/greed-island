#!/usr/bin/env python3
"""Rebuild the Book! edition UI font subsets.

    python3 tools/subset-fonts.py
    python3 tools/subset-fonts.py --smiley-only
    python3 tools/subset-fonts.py --check

The UI subset covers display characters used by the app. Extra characters from
card data load lazily via the matching unicode-range in tokens.css. Characters
outside Smiley Sans's source cmap use the existing CSS fallbacks. Requires
fontTools and brotli.
"""

import argparse
import os
from pathlib import Path
import re

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
FONTS = ROOT / "tools/pack-print/fonts"
OUT = ROOT / "src/assets/fonts"
TOKENS = ROOT / "src/styles/tokens.css"
UI_FONT = OUT / "smiley-sans-ui.woff2"
CARD_FONT = OUT / "smiley-sans-cards.woff2"
SMILEY = FONTS / "SmileySans-Oblique.woff2"
SOURCE_ROOTS = ("src", "shared", "experiments", "apps", "packages")
SOURCE_EXTENSIONS = {".js", ".jsx", ".mjs", ".ts", ".tsx", ".css", ".html"}
IGNORED_DIRECTORIES = {"node_modules", "dist", "public"}
CARD_RANGE = re.compile(r"(smiley-sans-cards\.woff2[^}]*?unicode-range: )([^;]*);", re.S)
LATIN = "".join(chr(c) for c in range(0x20, 0x7F)) + "·—–…“”‘’「」『』《》〈〉、。，！？：；（）【】～№×÷±％＋－／"


def ui_sources():
    yield ROOT / "index.html"
    for source_root in SOURCE_ROOTS:
        for base, directories, files in os.walk(ROOT / source_root):
            directories[:] = [
                name for name in directories
                if name not in IGNORED_DIRECTORIES and not name.startswith(".")
            ]
            for name in files:
                source = Path(base) / name
                if source.suffix in SOURCE_EXTENSIONS and ".test." not in name and ".stories." not in name:
                    yield source


def codepoints(files):
    return {ord(char) for path in files for char in path.read_text(encoding="utf-8")}


def cmap(path):
    with TTFont(path) as font:
        return set(font.getBestCmap())


def ranges(cps):
    cps = sorted(cps)
    result = []
    start = 0
    while start < len(cps):
        end = start
        while end + 1 < len(cps) and cps[end + 1] == cps[end] + 1:
            end += 1
        result.append(f"U+{cps[start]:X}" if start == end else f"U+{cps[start]:X}-{cps[end]:X}")
        start = end + 1
    return ", ".join(result)


def build(source, characters, destination):
    options = subset.Options()
    options.layout_features = ["*"]
    with TTFont(source, recalcTimestamp=False) as font:
        subsetter = subset.Subsetter(options)
        subsetter.populate(unicodes=characters)
        subsetter.subset(font)
        font.flavor = "woff2"
        font.save(destination)
    print(f"{destination.relative_to(ROOT)}  {destination.stat().st_size // 1024} KB")


def verify(expected_ui, expected_cards):
    for path, expected in ((UI_FONT, expected_ui), (CARD_FONT, expected_cards)):
        actual = cmap(path)
        if actual != expected:
            raise SystemExit(
                f"{path.relative_to(ROOT)}: {len(expected - actual)} missing and "
                f"{len(actual - expected)} extra codepoints. Run tools/subset-fonts.py --smiley-only."
            )
    card_range = CARD_RANGE.search(TOKENS.read_text(encoding="utf-8"))
    if not card_range or card_range.group(2) != ranges(expected_cards):
        raise SystemExit("tokens.css card unicode-range does not match the card font cmap.")
    print(f"Smiley Sans coverage verified: {len(expected_ui)} UI and {len(expected_cards)} card codepoints.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true", help="Verify the checked-in Smiley Sans subsets and CSS range")
    mode.add_argument("--smiley-only", action="store_true", help="Keep the numeral and shout fonts as-is")
    args = parser.parse_args()

    supported = cmap(SMILEY)
    ui = (codepoints(ui_sources()) | set(map(ord, LATIN))) & supported
    cards = (codepoints((ROOT / "data").glob("*.json")) & supported) - ui

    if not args.check:
        css = TOKENS.read_text(encoding="utf-8")
        updated_css, replacements = CARD_RANGE.subn(
            lambda match: match.group(1) + ranges(cards) + ";", css, count=1
        )
        if replacements != 1:
            raise SystemExit("Cannot find the Smiley Sans card unicode-range in tokens.css.")
        build(SMILEY, ui, UI_FONT)
        build(SMILEY, cards, CARD_FONT)
        TOKENS.write_text(updated_css, encoding="utf-8")
        if not args.smiley_only:
            latin_ext = set(range(0x20, 0x17F)) | set(map(ord, "№×·—–…“”‘’"))
            build(FONTS / "LilitaOne-Regular.ttf", latin_ext, OUT / "lilita-one.woff2")
            build(FONTS / "LuckiestGuy-Regular.ttf", latin_ext, OUT / "luckiest-guy.woff2")

    verify(ui, cards)


if __name__ == "__main__":
    main()
