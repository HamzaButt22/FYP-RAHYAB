"""Interim ability scorer (M2, provisional): one-parameter (Rasch) EAP per task family.

Until the M2 Rasch model is calibrated on pilot data (scoring.json m2_abilities), ability scores come from a
Rasch model with NOMINAL item difficulties, the same interim model Naya Shehar uses on the phone
(frontend/mobile/src/game/shehar/assessment/scoring/abilities.ts):

    P(correct | theta) = 1 / (1 + exp(-(theta - b)))
    theta = posterior mean (EAP) on a grid from -4 to 4, with a standard normal prior

The difficulty b of an item is a designer's estimate, not a calibrated value:
- Naya Shehar sends its level (1-4): b = -1.5, -0.5, 0.5, 1.5 (its LEVEL_DIFFICULTY);
- Valley Explorer sends a difficulty of 1-6 with each item it shows: b = (d - 3.5) * 0.6, the same range;
- anything else: b = 0.

Rules (FR-27, FR-98): only the FIRST attempt at an item counts (later attempts and replays are ignored); a
skipped item is missing data, not a wrong answer; practice runs and accessible-mode runs never reach this
scorer (the caller leaves them out). A family needs MIN_ITEMS first attempts before it is reported at all, so
one lucky answer never moves a path. Unmeasured families are None and the recommender drops them.
"""

from __future__ import annotations

import math
from collections.abc import Iterable
from dataclasses import dataclass

MODEL_ID = "m2-interim-rasch-2026.12.0"
# Task family codes (the app's contract TASK_FAMILIES) -> the names streams.json uses for a path's abilities.
FAMILY_NAMES = {
    "PLN": "planning",
    "LOG": "logic",
    "NUM": "numerical",
    "SPA": "spatial",
    "ABS": "abstract",
    "VRB": "verbal",
}
LEVEL_DIFFICULTY = {1: -1.5, 2: -0.5, 3: 0.5, 4: 1.5}
MIN_ITEMS = 4  # first attempts per family before the family counts (Naya Shehar: fewer than 4 is "low")
_GRID = [i / 20 for i in range(-80, 81)]  # -4.00 .. 4.00 in steps of 0.05


@dataclass(frozen=True)
class Response:
    """One answer to one puzzle item, in the order it was played."""

    item_id: str
    family: str  # a task family code: PLN, LOG, NUM, SPA, ABS, VRB
    correct: bool
    difficulty: float = 0.0  # nominal Rasch b
    attempt: int = 1  # 1 = the first try at this item
    skipped: bool = False


@dataclass(frozen=True)
class FamilyScore:
    theta: float
    sd: float
    items: int
    correct: int


@dataclass(frozen=True)
class AbilityScores:
    families: dict[str, FamilyScore]  # by streams.json name, measured families only

    def theta(self) -> dict[str, float | None]:
        """Every family name -> theta, or None when it was not measured (the recommender's input)."""
        return {name: (s.theta if (s := self.families.get(name)) else None) for name in FAMILY_NAMES.values()}


def nominal_difficulty(level: object = None, valley_difficulty: object = None) -> float:
    """The designer's difficulty estimate for an item, from Naya Shehar's level or Valley's 1-6 difficulty."""
    if isinstance(level, int) and not isinstance(level, bool) and level in LEVEL_DIFFICULTY:
        return LEVEL_DIFFICULTY[level]
    if isinstance(valley_difficulty, bool) or not isinstance(valley_difficulty, int | float):
        return 0.0
    return round((float(valley_difficulty) - 3.5) * 0.6, 4) if 1 <= valley_difficulty <= 6 else 0.0


def eap(answers: Iterable[tuple[float, bool]]) -> tuple[float, float]:
    """Posterior mean and SD of theta for (difficulty, correct) answers, with a standard normal prior."""
    answers = list(answers)
    log_post = []
    for t in _GRID:
        ll = -0.5 * t * t
        for b, correct in answers:
            p = 1.0 / (1.0 + math.exp(-(t - b)))
            ll += math.log(p if correct else 1.0 - p)
        log_post.append(ll)
    top = max(log_post)
    weights = [math.exp(v - top) for v in log_post]  # scaled, so nothing underflows
    total = sum(weights)
    mean = sum(w * t for w, t in zip(weights, _GRID, strict=True)) / total
    var = sum(w * t * t for w, t in zip(weights, _GRID, strict=True)) / total - mean * mean
    return mean, math.sqrt(max(0.0, var))


def score(responses: Iterable[Response]) -> AbilityScores:
    """First attempts per family -> EAP theta; families with fewer than MIN_ITEMS are left out."""
    first: dict[str, Response] = {}
    for r in responses:
        if r.family not in FAMILY_NAMES or r.attempt != 1 or r.item_id in first:
            continue  # unknown family, a retry, or an item already answered once
        first[r.item_id] = r
    by_family: dict[str, list[Response]] = {}
    for r in first.values():
        if not r.skipped:  # "ask a friend" / skip: missing data, never a wrong answer (FR-27)
            by_family.setdefault(r.family, []).append(r)
    families: dict[str, FamilyScore] = {}
    for code, rs in sorted(by_family.items()):
        if len(rs) < MIN_ITEMS:
            continue
        theta, sd = eap((r.difficulty, r.correct) for r in rs)
        correct = sum(r.correct for r in rs)
        families[FAMILY_NAMES[code]] = FamilyScore(round(theta, 4), round(sd, 4), len(rs), correct)
    return AbilityScores(families)
