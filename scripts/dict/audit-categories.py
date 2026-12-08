#!/usr/bin/env python3
"""Tightens categories.json by dropping any category tag that's justified
ONLY by a slang/informal/offensive WordNet sense (e.g. "peepers" was tagged
"body part" purely via the slang sense "informal term for the eye" --
WordNet flags that sense's usage_domains() as colloquialism.n.01, while its
real sense, "peeper.n.03" the frog, carries none). Does NOT regenerate
categories.json from scratch -- only re-examines tags already present, so
the earlier manual false-positive review (see LICENSE.txt) is preserved;
this can only remove tags, never add ones back. See LICENSE.txt.

Not part of the npm toolchain -- a Python one-off, run by hand.

Usage: audit-categories.py
"""

import json
import re
from pathlib import Path

from nltk.corpus import wordnet as wn

CATEGORIES_PATH = Path(__file__).parent / "categories.json"

# Same seeds as build-categories.py.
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
    "profession": ["professional.n.01", "worker.n.01"],
}
SEEDS = {name: [wn.synset(sid) for sid in ids] for name, ids in CATEGORY_SEEDS.items()}

BIOGRAPHICAL = re.compile(r"\(\d{4}-\d{0,4}\)")

# Any WordNet usage domain signaling the sense isn't how a word is used in
# standard, literal, contemporary English -- not a good basis for a tag a
# player is meant to recognize at a glance.
SLANG_DOMAINS = {
    "slang.n.02",
    "colloquialism.n.01",
    "disparagement.n.01",
    "ethnic_slur.n.01",
    "obscenity.n.02",
    "street_name.n.02",
    "euphemism.n.01",
    "archaism.n.01",
}


def is_slang(synset) -> bool:
    return any(d.name() in SLANG_DOMAINS for d in synset.usage_domains())


def surviving_synsets(word: str):
    return [
        syn
        for syn in wn.synsets(word, pos=wn.NOUN)
        if not BIOGRAPHICAL.search(syn.definition()) and not is_slang(syn)
    ]


def categories_for(synsets) -> set[str]:
    found = set()
    for syn in synsets:
        for path in syn.hypernym_paths():
            pathset = set(path)
            for name, seed_synsets in SEEDS.items():
                if any(seed in pathset for seed in seed_synsets):
                    found.add(name)
    return found


def main() -> None:
    data: dict[str, list[str]] = json.loads(CATEGORIES_PATH.read_text())

    removed: dict[str, list[str]] = {}
    for word, tags in data.items():
        if not tags:
            continue
        synsets = surviving_synsets(word)
        still_justified = categories_for(synsets)
        kept = [t for t in tags if t in still_justified]
        dropped = [t for t in tags if t not in still_justified]
        if dropped:
            removed[word] = dropped
            data[word] = kept

    total_dropped = sum(len(v) for v in removed.values())
    print(f"words with at least one slang-only tag removed: {len(removed)}")
    print(f"total (word, category) tags removed: {total_dropped}")
    print("\nsample removals:")
    for word, tags in list(removed.items())[:40]:
        print(f"  {word}: {tags}")

    CATEGORIES_PATH.write_text(json.dumps(data, indent=2, sort_keys=True) + "\n")
    print(f"\nwrote {CATEGORIES_PATH}")


if __name__ == "__main__":
    main()
