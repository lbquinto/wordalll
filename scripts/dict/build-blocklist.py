#!/usr/bin/env python3
"""Generates blocklist.txt: single-word entries from LDNOOBW's English list
that also appear in wordlist.txt, so a word-of-the-day or longest-word pick
can exclude them. Does NOT affect general gameplay validity -- see
LICENSE.txt. Not part of the npm toolchain; a one-off, run by hand.

Usage: build-blocklist.py <path-to-ldnoobw-en-file>
"""

import re
import sys
from pathlib import Path

WORDLIST_PATH = Path(__file__).parent / "wordlist.txt"
OUT_PATH = Path(__file__).parent / "blocklist.txt"
PURE_AZ = re.compile(r"^[a-z]+$")


def main() -> None:
    if len(sys.argv) != 2:
        print(f"Usage: {sys.argv[0]} <path-to-ldnoobw-en-file>", file=sys.stderr)
        sys.exit(1)
    source_path = Path(sys.argv[1])

    raw_lines = [line.strip().lower() for line in source_path.read_text().splitlines()]
    raw_lines = [line for line in raw_lines if line]
    single_word = [line for line in raw_lines if PURE_AZ.match(line)]
    dropped_as_phrase = len(raw_lines) - len(single_word)

    wordlist = set(WORDLIST_PATH.read_text().splitlines())
    in_wordlist = sorted(set(single_word) & wordlist)
    dropped_as_not_in_wordlist = len(set(single_word)) - len(in_wordlist)

    print(f"source entries: {len(raw_lines)}")
    print(f"dropped as multi-word/non-alphabetic phrases: {dropped_as_phrase}")
    print(f"dropped as not present in wordlist.txt: {dropped_as_not_in_wordlist}")
    print(f"final blocklist size: {len(in_wordlist)}")

    OUT_PATH.write_text("\n".join(in_wordlist) + "\n")
    print(f"wrote {OUT_PATH}")


if __name__ == "__main__":
    main()
