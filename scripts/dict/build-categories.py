#!/usr/bin/env python3
"""Generates categories.json: a word -> [category, ...] map of concrete nouns
in SCOWL-60, for word-of-the-day. See LICENSE.txt for methodology notes.

Not part of the npm toolchain -- this is a Python/NLTK one-off, run by hand
when the category taxonomy changes. Requires:
    pip install nltk
    python3 -c "import nltk; nltk.download('wordnet')"
and a local copy of SCOWL's `final/` directory (same source as wordlist.txt;
see LICENSE.txt), passed as the first argument.

Usage: build-categories.py <path-to-scowl-final-dir>
"""

import json
import re
import sys
import unicodedata
from collections import Counter
from pathlib import Path

from nltk.corpus import wordnet as wn

# SCOWL's size levels are exclusive bands (english-words.60 holds only the
# words newly added at that tier -- "dog" and "apple" are in .10 and nowhere
# else), not cumulative files. "SCOWL-60" means the union of every band up
# to and including 60, same as wordlist.txt's own build.
LEVELS = [10, 20, 35, 40, 50, 55, 60]
PURE_AZ = re.compile(r"^[a-z]+$")
OUT_PATH = Path(__file__).parent / "categories.json"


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


# Seed synset(s) per category: a word is tagged with a category if any of its
# noun senses descends from the category's seed in WordNet's hypernym tree.
# "pet" and "farm animal" were considered and dropped: WordNet's hierarchy is
# strictly biological, with no hyponym structure under those functional
# concepts (e.g. dog/cow are not hyponyms of pet.n.01/livestock.n.01), so
# they can't be derived this way.
CATEGORY_SEEDS: dict[str, list[str]] = {
    "animal": ["animal.n.01"],
    "bird": ["bird.n.01"],
    "fish": ["fish.n.01"],
    "insect": ["insect.n.01"],
    "reptile": ["reptile.n.01"],
    "fruit": ["fruit.n.01"],
    "vegetable": ["vegetable.n.01"],
    "tree": ["tree.n.01"],
    "flower": ["flower.n.01"],
    "food": ["food.n.01", "food.n.02"],
    "drink": ["beverage.n.01"],
    "tool": ["tool.n.01"],
    "vehicle": ["vehicle.n.01"],
    "furniture": ["furniture.n.01"],
    "clothing": ["clothing.n.01", "footwear.n.02"],
    "weapon": ["weapon.n.01"],
    "musical instrument": ["musical_instrument.n.01"],
    "body part": ["body_part.n.01"],
    "building": ["building.n.01"],
    "metal": ["metal.n.01", "metal.n.02"],
    "gemstone": ["gem.n.02"],
    "fabric": ["fabric.n.01"],
    "container": ["container.n.01"],
    "jewelry": ["jewelry.n.01"],
    "toy": ["toy.n.01"],
    "geographical feature": ["geological_formation.n.01"],
    # "professional.n.01" alone misses many common roles (scientist, writer,
    # king); "worker.n.01" alone misses others (doctor, lawyer, teacher).
    # Both together, still with no false positives found in testing.
    "profession": ["professional.n.01", "worker.n.01"],
}

PHYSICAL = wn.synset("physical_entity.n.01")
ABSTRACTION = wn.synset("abstraction.n.06")

# WordNet lumps proper-noun biographical entries ("Venezuelan statesman
# who ... (1783-1830)") in with ordinary noun senses, which bleeds into
# common words that happen to share a famous person's name (bolivar the
# currency, nelson the wrestling hold, napoleon the pastry). Their glosses
# reliably carry a birth/death-year parenthetical, so filter those senses
# out before tagging.
BIOGRAPHICAL = re.compile(r"\(\d{4}-\d{0,4}\)")


def noun_synsets(word: str):
    return [
        syn
        for syn in wn.synsets(word, pos=wn.NOUN)
        if not BIOGRAPHICAL.search(syn.definition())
    ]


def is_concrete(synsets) -> bool:
    return any(
        PHYSICAL in path and ABSTRACTION not in path
        for syn in synsets
        for path in syn.hypernym_paths()
    )


def categories_for(synsets, seeds: dict[str, list]) -> list[str]:
    found = set()
    for syn in synsets:
        for path in syn.hypernym_paths():
            pathset = set(path)
            for name, seed_synsets in seeds.items():
                if any(seed in pathset for seed in seed_synsets):
                    found.add(name)
    return sorted(found)


def main() -> None:
    if len(sys.argv) != 2:
        print(f"Usage: {sys.argv[0]} <path-to-scowl-final-dir>", file=sys.stderr)
        sys.exit(1)
    scowl_dir = Path(sys.argv[1])

    seeds = {name: [wn.synset(sid) for sid in ids] for name, ids in CATEGORY_SEEDS.items()}
    scowl60 = sorted(load_scowl60(scowl_dir))
    print(f"SCOWL-60 words: {len(scowl60)}")

    result: dict[str, list[str]] = {}
    no_noun_sense = not_concrete = concrete_no_category = 0

    for word in scowl60:
        synsets = noun_synsets(word)
        if not synsets:
            no_noun_sense += 1
            continue
        if not is_concrete(synsets):
            not_concrete += 1
            continue
        cats = categories_for(synsets, seeds)
        if not cats:
            concrete_no_category += 1
        result[word] = cats

    print(f"no noun sense at all: {no_noun_sense}")
    print(f"has noun sense, not concrete: {not_concrete}")
    print(f"concrete nouns kept: {len(result)}")
    print(f"  of which, concrete but zero category matches: {concrete_no_category}")

    cat_counts = Counter(c for cats in result.values() for c in cats)
    print("\nper-category counts:")
    for name, count in cat_counts.most_common():
        print(f"  {name:22} {count}")

    OUT_PATH.write_text(json.dumps(result, indent=0, sort_keys=True) + "\n")
    print(f"\nwrote {OUT_PATH}")


if __name__ == "__main__":
    main()
