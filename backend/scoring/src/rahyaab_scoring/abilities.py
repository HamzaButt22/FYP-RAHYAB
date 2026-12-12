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

Calibrated scorer (`estimate()` with a parameter file from tools/ml_experiments/run_m2_experiments.py): the
families that follow an ICAR item type (spatial = 3D rotation, abstract = matrix reasoning, logic = letter-number
series, verbal = verbal reasoning; design/game/frameworks/abilities.json) get the discrimination and the
difficulty spread fitted on ICAR-SAPA data (Rasch or 2PL, whichever won on validation). A game item's nominal b
is mapped onto that spread by linear interpolation between the four level points. Families without an ICAR
analogue (numerical, planning) keep the nominal model. ICAR items are never shipped and no game item has been
calibrated yet, so these results stay provisional until the pilot (SRS 12.6 M2, A-02). Without a parameter
file `estimate()` falls back to the interim scorer above, which is also what `score()` still does.
"""

from __future__ import annotations

import functools
import json
import math
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from importlib import resources
from pathlib import Path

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


def _first_attempts(responses: Iterable[Response]) -> dict[str, list[Response]]:
    """Family code -> the first, not-skipped attempt at each item (FR-27, FR-98)."""
    first: dict[str, Response] = {}
    for r in responses:
        if r.family not in FAMILY_NAMES or r.attempt != 1 or r.item_id in first:
            continue  # unknown family, a retry, or an item already answered once
        first[r.item_id] = r
    by_family: dict[str, list[Response]] = {}
    for r in first.values():
        if not r.skipped:  # "ask a friend" / skip: missing data, never a wrong answer (FR-27)
            by_family.setdefault(r.family, []).append(r)
    return by_family


def score(responses: Iterable[Response]) -> AbilityScores:
    """First attempts per family -> EAP theta; families with fewer than MIN_ITEMS are left out."""
    families: dict[str, FamilyScore] = {}
    for code, rs in sorted(_first_attempts(responses).items()):
        if len(rs) < MIN_ITEMS:
            continue
        theta, sd = eap((r.difficulty, r.correct) for r in rs)
        correct = sum(r.correct for r in rs)
        families[FAMILY_NAMES[code]] = FamilyScore(round(theta, 4), round(sd, 4), len(rs), correct)
    return AbilityScores(families)


# ------------------------------------------------------------------------ calibrated M2 (ICAR Rasch / 2PL)
SCHEMA_M2 = "rahyaab.m2_item_params/1"
PARAMS_FILE = "m2_item_params.json"
NOMINAL_LEVELS = tuple(LEVEL_DIFFICULTY[level] for level in sorted(LEVEL_DIFFICULTY))  # -1.5 .. 1.5


@dataclass(frozen=True)
class FamilyParams:
    discrimination: float
    level_difficulty: tuple[float, float, float, float]  # calibrated b at nominal levels 1..4

    def difficulty(self, nominal: float) -> float:
        """A nominal b (levels at -1.5, -0.5, 0.5, 1.5; Valley's values in between) on the calibrated scale."""
        xs, ys = NOMINAL_LEVELS, self.level_difficulty
        if nominal <= xs[0]:
            return ys[0]
        for i in range(len(xs) - 1):
            if nominal <= xs[i + 1]:
                share = (nominal - xs[i]) / (xs[i + 1] - xs[i])
                return ys[i] + share * (ys[i + 1] - ys[i])
        return ys[-1]


@dataclass(frozen=True)
class CalibratedAbilityModel:
    """Validated M2 family parameters. Build it with from_dict() or load_item_params()."""

    model_id: str
    model: str  # "rasch" or "2pl"
    min_items: int
    families: Mapping[str, FamilyParams]  # by streams.json family name; families left out stay nominal

    def __post_init__(self) -> None:
        if not self.model_id:
            raise ValueError("model_id must not be empty")
        if self.model not in ("rasch", "2pl"):
            raise ValueError("model must be 'rasch' or '2pl'")
        if self.min_items < 1:
            raise ValueError("min_items must be at least 1")
        for name, fp in self.families.items():
            if name not in FAMILY_NAMES.values():
                raise ValueError(f"unknown ability family {name!r}")
            if not (math.isfinite(fp.discrimination) and fp.discrimination > 0.0):
                raise ValueError(f"{name}: discrimination must be a positive number")
            b = fp.level_difficulty
            if len(b) != 4 or not all(math.isfinite(v) for v in b) or any(b[i] >= b[i + 1] for i in range(3)):
                raise ValueError(f"{name}: level_difficulty must be four increasing numbers")

    @classmethod
    def from_dict(cls, data: object) -> CalibratedAbilityModel:
        """Parse and validate the JSON written by run_m2_experiments.py.

        Raises TypeError for a value of the wrong JSON type and ValueError for a wrong value.
        """
        if not isinstance(data, dict) or data.get("schema") != SCHEMA_M2:
            raise ValueError(f"not an M2 item-parameter file (expected schema {SCHEMA_M2})")
        model_id, model, min_items = data.get("model_id"), data.get("model"), data.get("min_items")
        if not isinstance(model_id, str) or not isinstance(model, str):
            raise TypeError("model_id and model must be strings")
        if not isinstance(min_items, int) or isinstance(min_items, bool):
            raise TypeError("min_items must be an integer")
        raw = data.get("families")
        if not isinstance(raw, dict):
            raise TypeError("families must be an object")
        families: dict[str, FamilyParams] = {}
        for name, entry in raw.items():
            if not isinstance(name, str) or not isinstance(entry, dict):
                raise TypeError("each family must be an object keyed by its name")
            levels = entry.get("level_difficulty")
            if not isinstance(levels, list) or len(levels) != 4:
                raise ValueError(f"{name}: level_difficulty must list four numbers")
            b = tuple(_num(v, f"{name}.level_difficulty") for v in levels)
            a = _num(entry.get("discrimination"), f"{name}.discrimination")
            families[name] = FamilyParams(a, (b[0], b[1], b[2], b[3]))
        return cls(model_id, model, min_items, families)


@dataclass(frozen=True)
class AbilityEstimate:
    scores: AbilityScores
    model_id: str
    calibrated_families: tuple[str, ...]  # measured families scored with calibrated parameters


def _log_sigmoid(z: float) -> float:
    return -math.log1p(math.exp(-z)) if z >= 0.0 else z - math.log1p(math.exp(z))


def eap_2pl(answers: Iterable[tuple[float, float, bool]]) -> tuple[float, float]:
    """Posterior mean and SD of theta for (discrimination, difficulty, correct) answers, N(0, 1) prior.

    P(correct) = 1 / (1 + exp(-a (theta - b))), on the same grid as eap(); stable for large a |theta - b|.
    """
    answers = list(answers)
    log_post = []
    for t in _GRID:
        ll = -0.5 * t * t
        for a, b, correct in answers:
            z = a * (t - b)
            ll += _log_sigmoid(z if correct else -z)
        log_post.append(ll)
    top = max(log_post)
    weights = [math.exp(v - top) for v in log_post]
    total = sum(weights)
    mean = sum(w * t for w, t in zip(weights, _GRID, strict=True)) / total
    var = sum(w * t * t for w, t in zip(weights, _GRID, strict=True)) / total - mean * mean
    return mean, math.sqrt(max(0.0, var))


def estimate(responses: Iterable[Response], model: CalibratedAbilityModel | None = None) -> AbilityEstimate:
    """Calibrated family scores when `model` is given; otherwise the interim scorer (fallback).

    Readiness: a family is reported only with at least model.min_items first attempts (MIN_ITEMS without a
    model). Families the model does not cover keep the nominal Rasch model.
    """
    if model is None:
        return AbilityEstimate(score(responses), MODEL_ID, ())
    families: dict[str, FamilyScore] = {}
    calibrated: list[str] = []
    for code, rs in sorted(_first_attempts(responses).items()):
        if len(rs) < model.min_items:
            continue
        name = FAMILY_NAMES[code]
        fp = model.families.get(name)
        if fp is None:
            theta, sd = eap((r.difficulty, r.correct) for r in rs)
        else:
            theta, sd = eap_2pl((fp.discrimination, fp.difficulty(r.difficulty), r.correct) for r in rs)
            calibrated.append(name)
        correct = sum(r.correct for r in rs)
        families[name] = FamilyScore(round(theta, 4), round(sd, 4), len(rs), correct)
    return AbilityEstimate(AbilityScores(families), model.model_id, tuple(sorted(calibrated)))


def load_item_params(path: Path | None = None) -> CalibratedAbilityModel | None:
    """The M2 parameter file (default: rahyaab_scoring/data/m2_item_params.json), or None when it is absent.

    A file that exists but is invalid raises TypeError or ValueError: a broken deploy must fail loudly.
    """
    if path is not None:
        if not path.is_file():
            return None
        text = path.read_text(encoding="utf-8")
    else:
        resource = resources.files("rahyaab_scoring").joinpath("data").joinpath(PARAMS_FILE)
        if not resource.is_file():
            return None
        text = resource.read_text(encoding="utf-8")
    return CalibratedAbilityModel.from_dict(json.loads(text))


@functools.cache
def packaged_model() -> CalibratedAbilityModel | None:
    """The shipped parameter file, read once per process (None when it is not shipped)."""
    return load_item_params()


def estimate_auto(responses: Iterable[Response]) -> AbilityEstimate:
    """estimate() with the shipped parameters, falling back to the interim scorer when the file is absent."""
    return estimate(responses, packaged_model())


def _num(value: object, where: str) -> float:
    if isinstance(value, bool) or not isinstance(value, int | float) or not math.isfinite(value):
        raise ValueError(f"{where} must be a finite number")
    return float(value)
