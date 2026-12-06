"""Writes the counsellor panel's vignettes (FR-79, SRS section 12.6 M3) to design/game/frameworks/vignettes.json.

A vignette is a made-up student profile with no name and no gender: class, board, current group, six interest
scores (0-100) and ability bands. The panel ranks the top 3 paths for each (D-08, POST /research/labels).

THIS SET IS SYNTHETIC: a pipeline test, not evidence. The research set is built from real RIASEC vectors
(the 145k open dataset) with sampled ability bands, plus 30-60 consented pilot profiles; that build replaces
this file before the panel starts. Run from backend/scoring:
    uv run python tools/vignettes.py
"""

from __future__ import annotations

import json
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "design" / "game" / "frameworks" / "vignettes.json"
STREAMS = ROOT / "design" / "game" / "frameworks" / "streams.json"
COUNT = 150
RIASEC = "RIASEC"
FAMILIES = ("spatial", "abstract", "numerical", "logic", "planning", "verbal")
BANDS = ("developing", "solid", "strong")
BOARDS = ("FBISE", "PUNJAB", "SINDH", "KPK", "BALOCHISTAN", "AJK")
CURRENT_LEVEL = {9: "8", 10: "8", 11: "9-10", 12: "9-10"}


def main() -> None:
    streams = json.loads(STREAMS.read_text(encoding="utf-8"))
    rng = random.Random(79)
    items = []
    for n in range(1, COUNT + 1):
        grade = rng.choice([8, 9, 10, 11, 12])
        board = rng.choice(BOARDS)
        level = CURRENT_LEVEL.get(grade)
        groups = [
            p["id"]
            for p in (streams["by_class"][level]["paths"] if level else [])
            if not p.get("boards") or board in p["boards"]
        ]
        top = rng.sample(RIASEC, 2)
        riasec = {t: rng.randint(55, 95) if t in top else rng.randint(5, 60) for t in RIASEC}
        items.append(
            {
                "id": f"v{n:03d}",
                "grade": grade,
                "board": board,
                "current_group": rng.choice(groups) if groups and rng.random() < 0.8 else None,
                "riasec": riasec,
                "abilities": {f: rng.choice(BANDS) for f in rng.sample(FAMILIES, rng.randint(2, 4))},
            }
        )
    doc = {
        "version": "0.1.0-synthetic",
        "status": "synthetic: a pipeline test, not evidence (tools/vignettes.py); replaced by the research set "
        "built from the 145k RIASEC dataset and consented pilot profiles before the panel starts",
        "synthetic": True,
        "items": items,
    }
    OUT.write_text(json.dumps(doc, indent=1) + "\n", encoding="utf-8")
    print(f"wrote {OUT}: {COUNT} synthetic vignettes")


if __name__ == "__main__":
    main()
