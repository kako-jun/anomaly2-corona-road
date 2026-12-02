#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["fonttools", "brotli"]
# ///
"""Subset the investigation-note fonts (Issue #297) and check that they cover every character the wording uses.

  STAGE_DIR=<folder> ...          # every path below follows the stage pack folder (default stage/)
  1. npm run build:note-chars     # FIRST: regenerate <pack>/fonts/note-chars.txt from the wording (vitest file snapshot)
  2. uv run --script scripts/build-note-fonts.py build /path/to/ZenKurenaido-Regular.ttf /path/to/Yomogi-Regular.ttf
                                  # THEN: the sources are given by PATH (any folder); 'Caveat[wght].ttf' too for the engine's English font
  3. npm run check:note-fonts     # = ... check: a list or a font that is out of date fails here (and in check:stage-pack)

Download the originals (SIL OFL 1.1) once, outside the repository:
  https://raw.githubusercontent.com/google/fonts/main/ofl/zenkurenaido/ZenKurenaido-Regular.ttf
  https://raw.githubusercontent.com/google/fonts/main/ofl/yomogi/Yomogi-Regular.ttf
Do step 2 again after every change of the wording or of a ledger `memo`, and always after step 1: a font built from an
old list has no glyph for the new characters.

A source may also be a woff2 subset of the same family (a larger one is subset again, e.g. to make a new stage's fonts
from another stage's: the file name decides the family, so keep ZenKurenaido-Regular / Yomogi-Regular).
Sources are the SIL OFL 1.1 releases from https://github.com/google/fonts (ofl/zenkurenaido, ofl/yomogi, ofl/caveat).
The font families are the engine's; the Japanese subsets are the stage's (#501 P6):

  - stage/fonts/note-chars.txt is GENERATED from the stage's wording (src/data/noteFontChars.test.ts): every Japanese
    character of the note's lines, labels and the ledger's one-liners, the digits and marks the engine writes at run
    time, and `fontKeep` of stage/notes.ts. Do not edit it by hand; `npm run build:note-chars` rewrites it, and
    `npm test` fails while it is stale.
  - build -> stage/public/fonts/note-zen-kurenaido.woff2, note-yomogi.woff2 (served at /fonts/, characters of
    note-chars.txt) and public/fonts/caveat-latin.woff2 (the engine's, characters of public/fonts/note-chars-en.txt:
    ASCII plus the apostrophe U+2019 and the ellipsis U+2026, which the English wording uses).
    The same sources and the same list give the same bytes (the subsetter keeps the source's glyph order, and the
    order of the list does not matter). The licence texts stay in public/fonts/OFL-*.txt.
  - check -> fails if a woff2 has no glyph for a character of its list.

So wording -> list -> font is tied end to end: a new character in the wording makes `npm test` fail until the list is
regenerated, and `check` fails until the fonts are built again.
"""
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

from stage_dir import STAGE_DIR

ROOT = Path(__file__).resolve().parent.parent
STAGE_LIST = ROOT / STAGE_DIR / "fonts/note-chars.txt"
STAGE_FONTS = ROOT / STAGE_DIR / "public/fonts"
ENGINE_FONTS = ROOT / "public/fonts"
JA = STAGE_LIST.read_text(encoding="utf-8").replace("\n", "")
EN = (ENGINE_FONTS / "note-chars-en.txt").read_text(encoding="utf-8").replace("\n", "")
# source file name (before any [axis] suffix) -> (output, characters)
TARGETS = {
    "ZenKurenaido-Regular": (STAGE_FONTS / "note-zen-kurenaido.woff2", JA),
    "Yomogi-Regular": (STAGE_FONTS / "note-yomogi.woff2", JA),
    "Caveat": (ENGINE_FONTS / "caveat-latin.woff2", EN),
}


def build(sources):
    for src in sources:
        key = Path(src).name.split("[")[0].rsplit(".", 1)[0]
        dest, chars = TARGETS[key]
        opts = subset.Options()
        opts.flavor = "woff2"
        opts.layout_features = ["kern", "palt", "vert"]
        opts.hinting = False
        opts.name_IDs = ["*"]  # keep the copyright and licence notices
        font = subset.load_font(src, opts)
        sub = subset.Subsetter(opts)
        sub.populate(text=chars)
        sub.subset(font)
        missing = [c for c in chars if ord(c) not in font.getBestCmap()]
        if missing:
            sys.exit(f"{key} has no glyph for: {missing}")
        dest.parent.mkdir(parents=True, exist_ok=True)
        subset.save_font(font, str(dest), opts)
        print(dest.relative_to(ROOT), dest.stat().st_size)


def check():
    bad = []
    for _, (dest, chars) in TARGETS.items():
        cmap = TTFont(dest).getBestCmap()
        missing = [c for c in chars if ord(c) not in cmap]
        print(f"{dest.relative_to(ROOT)}: {len(chars)} characters, missing {missing or 'none'}")
        if missing:
            bad.append(str(dest.relative_to(ROOT)))
    if bad:
        sys.exit(
            f"no glyph for some characters in: {bad}\n"
            f"The font is older than the list {STAGE_LIST.relative_to(ROOT)} (or the list is older than the wording). "
            f"Run `STAGE_DIR={STAGE_DIR} npm run build:note-chars` FIRST, then build the fonts again "
            "(uv run --script scripts/build-note-fonts.py build <ZenKurenaido-Regular.ttf> <Yomogi-Regular.ttf>; "
            "the original TTFs: docs/stage-pack/stage-pack.md step 7)."
        )


if __name__ == "__main__":
    if len(sys.argv) >= 2 and sys.argv[1] == "check":
        check()
    elif len(sys.argv) >= 3 and sys.argv[1] == "build":
        build(sys.argv[2:])
    else:
        sys.exit(__doc__)
