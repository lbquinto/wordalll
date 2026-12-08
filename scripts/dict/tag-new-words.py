#!/usr/bin/env python3
"""Tags a list of new words (e.g. a dictionary supplement, like the ENABLE
4-letter words added to wordlist.txt) with the same WordNet-based concrete-
noun + category pipeline as build-categories.py/audit-categories.py (same
seeds, same biographical/slang-sense filtering), and MERGES the results
into categories.json as new keys only -- never touches or overwrites any
existing entry. Not part of the npm toolchain; a one-off, run by hand.

Usage: tag-new-words.py <path-to-newline-delimited-word-list>
"""

import json
import re
import sys
from pathlib import Path

from nltk.corpus import wordnet as wn

CATEGORIES_PATH = Path(__file__).parent / "categories.json"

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
PHYSICAL = wn.synset("physical_entity.n.01")
ABSTRACTION = wn.synset("abstraction.n.06")

BIOGRAPHICAL = re.compile(r"\(\d{4}-\d{0,4}\)")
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


def noun_synsets(word: str):
    return [
        syn
        for syn in wn.synsets(word, pos=wn.NOUN)
        if not BIOGRAPHICAL.search(syn.definition()) and not is_slang(syn)
    ]


def is_concrete(synsets) -> bool:
    return any(
        PHYSICAL in path and ABSTRACTION not in path
        for syn in synsets
        for path in syn.hypernym_paths()
    )


def categories_for(synsets) -> list[str]:
    found = set()
    for syn in synsets:
        for path in syn.hypernym_paths():
            pathset = set(path)
            for name, seed_synsets in SEEDS.items():
                if any(seed in pathset for seed in seed_synsets):
                    found.add(name)
    return sorted(found)


def main() -> None:
    if len(sys.argv) != 2:
        print(f"Usage: {sys.argv[0]} <path-to-word-list>", file=sys.stderr)
        sys.exit(1)
    words = [w.strip().lower() for w in Path(sys.argv[1]).read_text().splitlines() if w.strip()]

    data: dict[str, list[str]] = json.loads(CATEGORIES_PATH.read_text())
    already_present = [w for w in words if w in data]
    if already_present:
        print(f"already in categories.json, skipping: {already_present}")

    added = {}
    for word in words:
        if word in data:
            continue
        synsets = noun_synsets(word)
        if not synsets or not is_concrete(synsets):
            continue
        added[word] = categories_for(synsets)

    print(f"new concrete nouns tagged: {len(added)}")
    for word, cats in sorted(added.items()):
        print(f"  {word}: {cats}")

    data.update(added)
    CATEGORIES_PATH.write_text(json.dumps(data, indent=2, sort_keys=True) + "\n")
    print(f"\nwrote {CATEGORIES_PATH} ({len(data)} total entries)")


if __name__ == "__main__":
    main()
