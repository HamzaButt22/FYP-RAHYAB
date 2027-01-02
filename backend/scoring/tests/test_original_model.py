"""Locks on the original recommendation model: the class stages may choose what is shown, never how it is ranked.

data/original_recommender.json was written by the scorer as it was before stages.py existed (commit 3f3cb89),
over made-up students: seeded random choices, reaction taps, ability scores and marks. Each line keeps the
input hash and a digest of the whole result. If one of these tests fails, the ranking has changed: that needs
its own decision and a new M3 version, not a new file."""

import hashlib
import json
import math
import random
from dataclasses import asdict
from pathlib import Path
from typing import Any

import pytest

from rahyaab_scoring import congruence, interests, recommend, stages

ROOT = Path(__file__).resolve().parents[3]
DATA = Path(__file__).parent / "data" / "original_recommender.json"
STREAMS, SCORING = (
    json.loads((ROOT / "design" / "game" / "frameworks" / f"{n}.json").read_text(encoding="utf-8"))
    for n in ("streams", "scoring")
)
CASES = 240


def made_up_student(
    seed: int,
) -> tuple[list[interests.Choice], list[interests.Rating], Any, dict[str, float]]:
    rng = random.Random(f"original-{seed}")
    taste = {t: rng.gauss(0, 1.4) for t in interests.RIASEC}
    choices = []
    for _ in range(rng.choice([1, 2, 3, 3, 4])):
        for pair in interests.PAIRS:
            a, b = pair.split("-")
            choices.append(
                interests.Choice(pair, a if rng.random() < 1 / (1 + math.exp(taste[b] - taste[a])) else b)
            )
    taps = [
        interests.Rating(t, min(2, max(0, round(1 + taste[t] / 2 + rng.gauss(0, 0.5)))))
        for t in interests.RIASEC
        for _ in range(rng.choice([0, 1, 3]))
    ]
    grade = 8 + seed % 5
    level = {9: "8", 10: "8", 11: "9-10", 12: "9-10"}.get(grade)
    groups = [None, *([p["id"] for p in STREAMS["by_class"][level]["paths"]] if level else [])]
    marks = {s: float(rng.randint(35, 99)) for s in ("overall", "math", "biology")} if seed % 3 == 0 else None
    context = recommend.Context(
        grade, rng.choice(["FBISE", "PUNJAB", "SINDH", None]), rng.choice(groups), 4, marks
    )
    ability = {f: round(rng.gauss(0, 1), 3) for f in ("logic", "verbal", "numerical")} if seed % 2 else {}
    return choices, taps, context, ability


def digest(seed: int) -> list[str]:
    choices, taps, context, ability = made_up_student(seed)
    try:
        r = recommend.recommend(choices, context, STREAMS, SCORING, ability, ratings=taps)
    except recommend.InsufficientEvidence as e:
        return [e.reason, ""]
    whole = json.dumps(asdict(r), sort_keys=True)
    return [r.input_hash, hashlib.sha256(whole.encode()).hexdigest()]


def test_tc_ml_01_the_original_ranking_and_hashes_are_unchanged() -> None:
    saved = json.loads(DATA.read_text(encoding="utf-8"))
    assert len(saved["results"]) == CASES
    assert [digest(i) for i in range(CASES)] == saved["results"]
    assert recommend.M3_ID == saved["m3"]


def test_tc_ml_02_the_trained_parameters_and_the_pearson_weights_are_unchanged() -> None:
    saved = json.loads(DATA.read_text(encoding="utf-8"))
    for name, sha in saved["parameters"].items():
        raw = (ROOT / "backend/scoring/src/rahyaab_scoring/data" / name).read_bytes().replace(b"\r\n", b"\n")
        assert hashlib.sha256(raw).hexdigest() == sha, name
    assert {"interest": 0.55, "ability": 0.35, "marks": 0.10} == congruence.WEIGHTS


@pytest.mark.parametrize("grade", [8, 9, 10, 11, 12])
def test_tc_ml_03_every_class_uses_the_trained_model_and_the_original_order(grade: int) -> None:
    folder = ROOT / "design" / "game" / "frameworks"
    stage_doc, courses = (
        json.loads((folder / f"{n}.json").read_text(encoding="utf-8")) for n in ("stages", "courses")
    )
    area_of = {m: a["id"] for a in stage_doc["areas"] for m in a["members"]}
    trained = 0
    for seed in range(40):
        choices, _, _, ability = made_up_student(seed)
        choices = [*choices, *choices]
        taps = [interests.Rating(t, seed % 3) for t in interests.RIASEC for _ in range(3)]
        context = recommend.Context(grade, "FBISE", None, weeks_played=5)
        r = stages.guide(choices, context, STREAMS, SCORING, stage_doc, courses, ability, ratings=taps)
        fields = recommend.Context(11, "FBISE", None, weeks_played=5)
        original = recommend.recommend(choices, fields, STREAMS, SCORING, ability, taps, limit=99)
        # the same interest scores, from the same model
        assert r.model_versions["irt"] == original.model_versions["irt"]
        assert r.features["theta"] == original.features["theta"]
        trained += r.model_versions["irt"].startswith("m1-tirt")
        # an area stands where its best original path stands, with that path's own fit
        order = list(
            dict.fromkeys(area_of[c["stream_id"]] for c in original.ranked if c["stream_id"] in area_of)
        )
        fit = {c["stream_id"]: c["fit"] for c in original.ranked}
        source = r.features["area_source"]
        assert list(source) == order[:3]
        for card in [*r.ranked, *r.features["guidance"]["related"]]:
            if card["kind"] == "area" and "fit" in card:
                assert card["fit"] == fit[source[card["stream_id"]]]
    assert trained > 20


def write() -> None:  # run once, against the original scorer
    data = Path(interests.__file__).parent / "data"
    doc = {
        "m3": recommend.M3_ID,
        "parameters": {
            p.name: hashlib.sha256(p.read_bytes().replace(b"\r\n", b"\n")).hexdigest()
            for p in sorted(data.glob("*_item_params.json"))
        },
        "results": [digest(i) for i in range(CASES)],
    }
    DATA.write_text(json.dumps(doc, indent=0) + "\n", encoding="utf-8", newline="\n")
