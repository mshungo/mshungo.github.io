"""Self-hosted web fonts for choki, cut down to the characters the site uses.

    python tools/fonts.py [SITE_DIR] [OUT_DIR]

SITE_DIR  a built site (default: public). Every character in its .html / .js files is kept.
OUT_DIR   where the .woff2 files go (default: static/fonts).

Courier Prime (Latin, 400 / 700 / italic) and Noto Sans JP (Japanese) at the two weights the CSS
uses (--w 360, --wb 640, cut from the variable font). Noto only carries what Courier lacks.
Kana, CJK punctuation and full-width forms are always kept. Kanji are kept only if the site uses
them: the deploy workflow runs this after every build, so a new post gets its kanji when it goes
live (before that, in the local preview, a new kanji shows in the system font).

Source fonts (SIL Open Font License) are downloaded once from github.com/google/fonts into
FONT_CACHE (default: tools/.fontcache, git-ignored).
Needs: pip install fonttools brotli
"""
import html
import os
import pathlib
import sys
import urllib.request

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = pathlib.Path(__file__).resolve().parent.parent
CACHE = pathlib.Path(os.environ.get("FONT_CACHE", ROOT / "tools" / ".fontcache"))
GF = "https://github.com/google/fonts/raw/main/ofl/"
SOURCES = {
    "NotoSansJP.ttf": GF + "notosansjp/NotoSansJP%5Bwght%5D.ttf",
    "CourierPrime-Regular.ttf": GF + "courierprime/CourierPrime-Regular.ttf",
    "CourierPrime-Bold.ttf": GF + "courierprime/CourierPrime-Bold.ttf",
    "CourierPrime-Italic.ttf": GF + "courierprime/CourierPrime-Italic.ttf",
}
WEIGHTS = (360, 640)   # keep in step with --w / --wb in static/css/index.css


def source(name):
    p = CACHE / name
    if not p.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        print("download", SOURCES[name])
        urllib.request.urlretrieve(SOURCES[name], p)
    return p


def site_chars(site):
    chars = set()
    for p in site.rglob("*"):
        if p.suffix in (".html", ".js") and p.is_file():
            chars |= set(html.unescape(p.read_text(encoding="utf-8", errors="ignore")))
    return chars


def base_chars():
    r = set()
    for a, b in [(0x20, 0x7E), (0xA0, 0x17F), (0x2010, 0x2044), (0x2190, 0x2199), (0x25A0, 0x25FF),
                 (0x3000, 0x30FF), (0xFF01, 0xFF60), (0xFF61, 0xFF9F)]:
        r |= {chr(c) for c in range(a, b + 1)}
    return r


def cut(font, chars, out):
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.hinting = False
    opts.desubroutinize = True
    opts.name_IDs = [0, 1, 2, 3, 4, 5, 6]   # keep copyright / license-related names
    opts.notdef_outline = True
    s = subset.Subsetter(opts)
    s.populate(unicodes=sorted(ord(c) for c in chars))
    s.subset(font)
    font.flavor = "woff2"
    font.save(out)
    print(f"{out.name:28} {out.stat().st_size / 1024:7.1f} KB")


def main():
    site = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "public"
    out = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "static" / "fonts"
    out.mkdir(parents=True, exist_ok=True)
    chars = {c for c in site_chars(site) | base_chars() if c.isprintable() or c == "　"}

    latin = set()
    for style in ("Regular", "Bold", "Italic"):
        f = TTFont(source(f"CourierPrime-{style}.ttf"))
        cmap = {chr(u) for u in f.getBestCmap()}
        latin |= cmap
        cut(f, chars & cmap, out / f"courier-prime-{style.lower()}.woff2")

    ja = {c for c in chars if c not in latin}
    for w in WEIGHTS:
        f = instancer.instantiateVariableFont(TTFont(source("NotoSansJP.ttf")), {"wght": w})
        cut(f, ja, out / f"noto-sans-jp-{w}.woff2")


if __name__ == "__main__":
    main()
