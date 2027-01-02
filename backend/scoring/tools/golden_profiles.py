"""Writes the golden profiles for the app's provisional result (FR-49, TC-SCORE-02, T-PAR-03).

The phone ranks paths offline with a TypeScript copy of this package (frontend/mobile/src/results/scorer.ts).
This script makes 200 synthetic students (no real data: seeded random personas), runs them through the same
steps as the API (abilities.score, then stages.guide) and saves inputs and expected outputs to
frontend/mobile/src/results/golden.json. The app's parity test checks the TypeScript copy gives the same
cards, related interests, courses, other directions, confidence and mode (or the same "need more play" reason).

Run after any change to the scorer or the frameworks, from backend/scoring:
    uv run python tools/golden_profiles.py
"""

from __future__ import annotations

import json
import math
import random
from pathlib import Path
from typing import Any

from rahyaab_scoring import abilities, congruence, interests, recommend, stages

ROOT = Path(__file__).resolve().parents[3]
FRAMEWORKS = ROOT / "design" / "game" / "frameworks"
OUT = ROOT / "frontend" / "mobile" / "src" / "results" / "golden.json"
COUNT = 200
BOARDS = ["FBISE", "PUNJAB", "SINDH", "KPK", "BALOCHISTAN", "AJK", "CAMBRIDGE", "OTHER", None]
FAMILIES = list(abilities.FAMILY_NAMES)
HISTORY_RNG = random.Random(27)


def _choices(rng: random.Random, kind: str) -> list[tuple[str, str]]:
    """Forced choices from a persona: `clear` prefers its top types, `random` taps at random, `few` stops early."""
    taste = {t: rng.gauss(0, 1.5 if kind == "clear" else 0.6) for t in interests.RIASEC}
    rounds = rng.choice([1, 2, 2, 3]) if kind != "few" else 1
    out: list[tuple[str, str]] = []
    for _ in range(rounds):
        pairs = list(interests.PAIRS)
        rng.shuffle(pairs)
        for pair in pairs[: 15 if kind != "few" else rng.randint(3, 12)]:
            a, b = pair.split("-")
            shown = f"{a}-{b}" if rng.random() < 0.5 else f"{b}-{a}"
            p_a = 0.5 if kind == "random" else 1 / (1 + math.exp(-(taste[a] - taste[b])))
            out.append((shown, a if rng.random() < p_a else b))
    return out


def _puzzles(rng: random.Random) -> list[dict[str, Any]]:
    """Naya Shehar-style answers (level 1-4) and Valley-style tries (difficulty 1-6, retries, skips)."""
    out: list[dict[str, Any]] = []
    skill = {f: rng.gauss(0, 1) for f in FAMILIES}
    for f in rng.sample(FAMILIES, rng.randint(0, len(FAMILIES))):
        for i in range(rng.randint(2, 8)):
            if rng.random() < 0.5:
                level = rng.randint(1, 4)
                b = abilities.LEVEL_DIFFICULTY[level]
                answer = {"item_id": f"ns-{f}-{i}", "family": f, "difficulty": b, "attempt": 1}
            else:
                d = rng.randint(1, 6)
                b = abilities.nominal_difficulty(None, d)
                answer = {"item_id": f"ve-{f}-{i}", "family": f, "difficulty": b, "attempt": 1}
            correct = rng.random() < 1 / (1 + math.exp(-(skill[f] - b)))
            out.append({**answer, "correct": correct, "skipped": rng.random() < 0.08})
            if not correct and rng.random() < 0.3:  # a retry, which never counts
                out.append({**answer, "attempt": 2, "correct": True, "skipped": False})
    return out


def _profile(rng: random.Random, streams: dict[str, Any]) -> dict[str, Any]:
    grade = rng.choice([8, 9, 10, 11, 12])
    level = {9: "8", 10: "8", 11: "9-10", 12: "9-10"}.get(grade)
    groups: list[str | None] = [None]
    if level:
        groups += [p["id"] for p in streams["by_class"][level]["paths"]]
    if grade <= 10:
        groups.append("o_level")
    # Class 11-12: the Matric group from before, when the student gave it (its own seed, so the other
    # answers of each made-up student stay as they were).
    matric = [None, *(p["id"] for p in streams["by_class"]["8"]["paths"])]
    previous = HISTORY_RNG.choice(matric) if grade >= 11 else None
    marks = None
    if rng.random() < 0.4:
        marks = {s: float(rng.randint(35, 99)) for s in rng.sample(list(congruence.MARKS_SUBJECTS), 3)}
    return {
        "choices": _choices(rng, rng.choice(["clear", "clear", "clear", "random", "few"])),
        "puzzles": _puzzles(rng) if rng.random() < 0.6 else [],
        "previous_group": previous,
        "context": {
            "grade": grade,
            "board": rng.choice(BOARDS),
            "current_group": rng.choice(groups),
            "weeks_played": rng.choice([3, 4, 4, 4, 5, 6]),
            "marks": marks,
            "situation": "o_a_level" if rng.random() < 0.1 else None,
        },
    }


def expected(
    case: dict[str, Any],
    streams: dict[str, Any],
    scoring: dict[str, Any],
    stage_data: dict[str, Any],
    courses: dict[str, Any],
) -> dict[str, Any]:
    answers = [abilities.Response(**p) for p in case["puzzles"]]
    theta = {name: s.theta for name, s in abilities.score(answers).families.items()}
    choices = [interests.Choice(pair, picked) for pair, picked in case["choices"]]
    try:
        r = stages.guide(
            choices,
            recommend.Context(**case["context"]),
            streams,
            scoring,
            stage_data,
            courses,
            theta,
            stages.History(previous_group=case["previous_group"]),
        )
    except recommend.InsufficientEvidence as e:
        return {"ability": theta, "insufficient": e.reason}
    return {
        "ability": theta,
        "mode": r.mode,
        "confidence": r.confidence,
        "ranked": r.ranked,
        # `progress` needs earlier results, which only the server has
        "guidance": {k: v for k, v in r.features["guidance"].items() if k != "progress"},
    }


def main() -> None:
    streams = json.loads((FRAMEWORKS / "streams.json").read_text(encoding="utf-8"))
    scoring = json.loads((FRAMEWORKS / "scoring.json").read_text(encoding="utf-8"))
    stage_data = json.loads((FRAMEWORKS / "stages.json").read_text(encoding="utf-8"))
    courses = json.loads((FRAMEWORKS / "courses.json").read_text(encoding="utf-8"))
    rng = random.Random(49)
    cases = []
    for _ in range(COUNT):
        case = _profile(rng, streams)
        cases.append({**case, "expected": expected(case, streams, scoring, stage_data, courses)})
    meta = {
        "streams": streams["version"],
        "scoring": scoring["version"],
        "stages": stage_data["version"],
        "courses": courses["version"],
        "count": COUNT,
    }
    OUT.write_text(json.dumps({"meta": meta, "cases": cases}, separators=(",", ":")) + "\n", encoding="utf-8")
    ranked = sum("ranked" in c["expected"] for c in cases)
    print(f"wrote {OUT}: {ranked} ranked, {COUNT - ranked} need more play")


if __name__ == "__main__":
    main()
