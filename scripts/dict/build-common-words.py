#!/usr/bin/env python3
"""Generates common-words.txt: the cumulative SCOWL-60 word set (all parts of
speech, not just nouns -- see categories.json's build-categories.py for that
narrower cut), used to tell a common "longest word" from an obscure one. See
LICENSE.txt for methodology notes.

Not part of the npm toolchain -- a Python one-off, run by hand when SCOWL's
source changes. Requires a local copy of SCOWL's `final/` directory (same
source as wordlist.txt/categories.json; see LICENSE.txt), passed as the
first argument.

Usage: build-common-words.py <path-to-scowl-final-dir>
"""

import re
import sys
import unicodedata
from pathlib import Path

LEVELS = [10, 20, 35, 40, 50, 55, 60]
PURE_AZ = re.compile(r"^[a-z]+$")
OUT_PATH = Path(__file__).parent / "common-words.txt"


def deaccent(word: str) -> str:
    normalized = unicodedata.normalize("NFKD", word)
    return "".join(c for c in normalized if not unicodedata.combining(c))


def load_scowl60(scowl_dir: Path) -> set[str]:
    words: set[str] = set()
    for level in LEVELS:
        for prefix in ("english-words", "american-words"):
            path = scowl_dir / f"{prefix}.{level}"
            for raw in path.read_bytes().splitlines():
                if b"'" in raw:
                    continue
                word = deaccent(raw.decode("latin-1")).lower()
                if PURE_AZ.match(word):
                    words.add(word)
    return words


def main() -> None:
    if len(sys.argv) != 2:
        print(f"Usage: {sys.argv[0]} <path-to-scowl-final-dir>", file=sys.stderr)
        sys.exit(1)
    scowl_dir = Path(sys.argv[1])

    words = sorted(load_scowl60(scowl_dir))
    print(f"common words (SCOWL 10-60, all parts of speech): {len(words)}")

    OUT_PATH.write_text("\n".join(words) + "\n")
    print(f"wrote {OUT_PATH}")


if __name__ == "__main__":
    main()
