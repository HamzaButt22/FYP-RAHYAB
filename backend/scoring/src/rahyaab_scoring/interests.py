"""Interim interest scorer (M1, provisional): win counts of the forced-choice pairs.

Until the Thurstonian IRT scorer exists (scoring.json m1_interests), interest scores come from counting:
in a forced choice between two types (pair "R-S", picked "R"), the picked type wins one comparison.

    theta_k = probit((wins_k + 0.5) / (comparisons_k + 1))
    se_k    = sqrt(p_k * (1 - p_k) / (comparisons_k + 1)) / pdf(theta_k)   (delta method, probit scale)

Every result made with this scorer is marked provisional. It reads the same inputs as the real scorer
(the choices), so swapping it later changes no caller. Coverage follows pairs.json: every pair should be
seen at least `each_pair_min` times.

Repeated-pair agreement (FR-43): the game shows every pair twice (sides swapped). For each pair answered
more than once, agreement counts how many of the later answers match that pair's most common answer:
sum(max(a, b) - 1) / sum(n - 1) over those pairs. A consistent player is near 1; someone tapping at random
is near 0.5. With fewer than MIN_REPEATED_PAIRS repeated pairs it is None (not enough to judge).

Calibrated scorer (M1 Thurstonian IRT, SRS 12.6), used by `estimate()` when an item-parameter file is given:
forced choices follow P(first type wins) = Phi(threshold + l_first * eta_a - l_second * eta_b); reaction taps
(0 meh, 1 okay, 2 loved it) follow a 3-category ordinal probit on the card's type; the prior is
N(0, covariance / scale). The estimate is the MAP (Newton) with Laplace standard errors, or the EAP over
fixed points, as the file says. Parameters come from tools/ml_experiments/run_m1_experiments.py (pre-calibrated
on simulated choices from public data, A-02), so every result stays provisional until pilot recalibration.
Without a parameter file `estimate()` falls back to the win-count scorer above. `score()` itself is unchanged.
recommend.recommend() uses the calibrated scorer when it is given the student's reaction taps and the estimate
is ready (TC-SCORE-28), and m1-counts otherwise; the API passes the taps, so live results use TIRT-MAP.
"""

from __future__ import annotations

import functools
import json
import math
import random
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from importlib import resources
from pathlib import Path
from statistics import NormalDist

RIASEC = ("R", "I", "A", "S", "E", "C")
PAIRS = tuple(f"{a}-{b}" for i, a in enumerate(RIASEC) for b in RIASEC[i + 1 :])  # the 15 pairs, R-I first
EACH_PAIR_MIN = 2  # pairs.json coverage_targets.each_pair_min
MIN_REPEATED_PAIRS = 8  # scoring.json confidence.interim_rules.min_repeated_pairs
MODEL_ID = "m1-counts-2026.11.0"
_NORMAL = NormalDist()


@dataclass(frozen=True)
class Choice:
    """One forced choice: the pair shown ("R-S" or "S-R") and the type picked."""

    pair: str
    picked: str


@dataclass(frozen=True)
class InterestScores:
    theta: dict[str, float]
    se: dict[str, float]
    comparisons: dict[str, int]  # how often each type was offered
    coverage: float  # 0..1, share of the pair coverage target reached
    choices: int  # valid choices counted
    wins: dict[str, int] = field(default_factory=dict)  # how often each type was chosen ("Why this?")
    repeated_pairs: int = 0  # pairs answered more than once
    agreement: float | None = None  # repeated-pair agreement, 0..1; None when too few repeats

    @property
    def ready(self) -> bool:
        """Enough choices to report (AUDIT-M1-005): score([]) gives neutral zeros, which are not evidence."""
        return self.choices >= COUNTS_MIN_CHOICES and self.coverage >= READY_COVERAGE


def canonical_pair(pair: str) -> str | None:
    """'S-R' -> 'R-S'; None for anything that is not two different RIASEC letters."""
    parts = pair.split("-")
    if len(parts) != 2 or parts[0] == parts[1] or not all(p in RIASEC for p in parts):
        return None
    a, b = sorted(parts, key=RIASEC.index)
    return f"{a}-{b}"


def score(choices: Iterable[Choice]) -> InterestScores:
    wins = dict.fromkeys(RIASEC, 0)
    seen = dict.fromkeys(RIASEC, 0)
    per_pair = dict.fromkeys(PAIRS, 0)
    picked_in_pair: dict[str, dict[str, int]] = {p: {} for p in PAIRS}
    counted = 0
    for c in choices:
        pair = canonical_pair(c.pair)
        if pair is None or c.picked not in pair.split("-"):
            continue  # a malformed choice is ignored, never guessed
        a, b = pair.split("-")
        seen[a] += 1
        seen[b] += 1
        wins[c.picked] += 1
        per_pair[pair] += 1
        picked_in_pair[pair][c.picked] = picked_in_pair[pair].get(c.picked, 0) + 1
        counted += 1
    theta: dict[str, float] = {}
    se: dict[str, float] = {}
    for t in RIASEC:
        p = (wins[t] + 0.5) / (seen[t] + 1)
        theta[t] = _NORMAL.inv_cdf(p)
        se[t] = math.sqrt(p * (1.0 - p) / (seen[t] + 1)) / _NORMAL.pdf(theta[t])
    coverage = sum(min(n, EACH_PAIR_MIN) for n in per_pair.values()) / (EACH_PAIR_MIN * len(PAIRS))
    repeated = [p for p in PAIRS if per_pair[p] >= 2]
    agreement = None
    if len(repeated) >= MIN_REPEATED_PAIRS:
        same = sum(max(picked_in_pair[p].values()) - 1 for p in repeated)
        agreement = same / sum(per_pair[p] - 1 for p in repeated)
    return InterestScores(theta, se, seen, coverage, counted, wins, len(repeated), agreement)


# ------------------------------------------------------------------------ calibrated M1 (Thurstonian IRT)
SCHEMA_M1 = "rahyaab.m1_item_params/1"
PARAMS_FILE = "m1_item_params.json"
READY_COVERAGE = 0.8  # recommend.py's evidence bar for the count scorer
COUNTS_MIN_CHOICES = math.ceil(READY_COVERAGE * EACH_PAIR_MIN * len(PAIRS))  # 24 choices
TAP_VALUES = (0, 1, 2)  # meh, okay, loved it
EAP_DEFAULT_POINTS = 2048
_BIG = 40.0  # stands in for infinity in a category bound (Phi(40) == 1 in floating point)
_SQRT2 = math.sqrt(2.0)
_LOG_SQRT_2PI = 0.5 * math.log(2.0 * math.pi)

Matrix = tuple[tuple[float, ...], ...]
Evidence = list[tuple[tuple[float, ...], float, float, int]]  # (loadings, lower bound, upper bound, count)


@dataclass(frozen=True)
class Rating:
    """One reaction tap on a card of one RIASEC type: 0 = meh, 1 = okay, 2 = loved it."""

    interest: str
    value: int


@dataclass(frozen=True)
class PairParams:
    threshold: float
    loading_first: float
    loading_second: float


@dataclass(frozen=True)
class RatingParams:
    loading: float
    cut_low: float
    cut_high: float


@dataclass(frozen=True)
class CalibratedInterestModel:
    """Validated M1 item parameters. Build it with from_dict() or load_item_params()."""

    model_id: str
    estimator: str  # "map" or "eap"
    min_choices: int
    pairs: Mapping[str, PairParams]
    ratings: Mapping[str, RatingParams]
    prior_cov: Matrix
    prior_scale: float
    eap_points: Matrix = ()  # standard-normal base points for the EAP; empty -> a fixed generated set
    prior_precision: Matrix = field(init=False, repr=False)
    eap_samples: Matrix = field(init=False, repr=False)

    def __post_init__(self) -> None:
        if not self.model_id:
            raise ValueError("model_id must not be empty")
        if self.estimator not in ("map", "eap"):
            raise ValueError("estimator must be 'map' or 'eap'")
        if self.min_choices < 1:
            raise ValueError("min_choices must be at least 1")
        if set(self.pairs) != set(PAIRS) or set(self.ratings) != set(RIASEC):
            raise ValueError("parameters must cover the 15 pairs and the 6 types exactly")
        if any(not r.cut_low < r.cut_high for r in self.ratings.values()):
            raise ValueError("each tap type needs cut_low < cut_high")
        if not (math.isfinite(self.prior_scale) and self.prior_scale > 0.0):
            raise ValueError("prior scale must be a positive number")
        n = len(RIASEC)
        cov = self.prior_cov
        if len(cov) != n or any(len(row) != n for row in cov):
            raise ValueError("prior covariance must be 6 x 6")
        if any(abs(cov[i][j] - cov[j][i]) > 1e-6 for i in range(n) for j in range(n)):
            raise ValueError("prior covariance must be symmetric")
        low = _cholesky(cov)  # raises when not positive definite
        inv = _inverse_spd(cov)
        precision = tuple(tuple(self.prior_scale * v for v in row) for row in inv)
        object.__setattr__(self, "prior_precision", precision)
        samples: Matrix = ()
        if self.estimator == "eap":
            base = self.eap_points or _default_points()
            if any(len(z) != n for z in base):
                raise ValueError("every EAP point needs 6 coordinates")
            shrink = 1.0 / math.sqrt(self.prior_scale)
            samples = tuple(
                tuple(shrink * sum(low[i][k] * z[k] for k in range(i + 1)) for i in range(n)) for z in base
            )
        object.__setattr__(self, "eap_samples", samples)

    @classmethod
    def from_dict(cls, data: object) -> CalibratedInterestModel:
        """Parse and validate the JSON written by run_m1_experiments.py.

        Raises TypeError for a value of the wrong JSON type and ValueError for a wrong value.
        """
        doc = _mapping(data, "file")
        if doc.get("schema") != SCHEMA_M1:
            raise ValueError(f"not an M1 item-parameter file (expected schema {SCHEMA_M1})")
        if doc.get("types", list(RIASEC)) != list(RIASEC):
            raise ValueError("types must be R, I, A, S, E, C in that order")
        model_id, estimator, min_choices = doc.get("model_id"), doc.get("estimator"), doc.get("min_choices")
        if not isinstance(model_id, str) or not isinstance(estimator, str):
            raise TypeError("model_id and estimator must be strings")
        if not isinstance(min_choices, int) or isinstance(min_choices, bool):
            raise TypeError("min_choices must be an integer")
        raw_pairs = _mapping(doc.get("pairs"), "pairs")
        pairs: dict[str, PairParams] = {}
        for p in PAIRS:
            e = _mapping(raw_pairs.get(p), f"pairs.{p}")
            pairs[p] = PairParams(
                _num(e.get("threshold"), f"pairs.{p}.threshold"),
                _num(e.get("loading_first"), f"pairs.{p}.loading_first"),
                _num(e.get("loading_second"), f"pairs.{p}.loading_second"),
            )
        raw_ratings = _mapping(doc.get("ratings"), "ratings")
        ratings: dict[str, RatingParams] = {}
        for t in RIASEC:
            e = _mapping(raw_ratings.get(t), f"ratings.{t}")
            cuts = e.get("cuts")
            if not isinstance(cuts, list) or len(cuts) != 2:
                raise ValueError(f"ratings.{t}.cuts must be a list of two numbers")
            ratings[t] = RatingParams(
                _num(e.get("loading"), f"ratings.{t}.loading"),
                _num(cuts[0], f"ratings.{t}.cuts"),
                _num(cuts[1], f"ratings.{t}.cuts"),
            )
        prior = _mapping(doc.get("prior"), "prior")
        cov = _matrix(prior.get("covariance"), "prior.covariance")
        points: Matrix = ()
        if doc.get("eap") is not None:
            points = _matrix(_mapping(doc.get("eap"), "eap").get("points"), "eap.points")
        scale = _num(prior.get("scale"), "prior.scale")
        return cls(model_id, estimator, min_choices, pairs, ratings, cov, scale, points)


@dataclass(frozen=True)
class InterestEstimate:
    scores: InterestScores
    model_id: str
    estimator: str  # "counts", "map" or "eap"
    provisional: bool  # True for every model until the pilot recalibration
    ready: bool  # enough evidence to report (minimum-choices readiness check)
    min_choices: int


def estimate(
    choices: Iterable[Choice], ratings: Iterable[Rating] = (), model: CalibratedInterestModel | None = None
) -> InterestEstimate:
    """Calibrated Thurstonian IRT scores when `model` is given; otherwise the m1-counts scorer (fallback).

    Malformed choices and taps are ignored, never guessed. Ready means: for the count scorer, pair coverage of
    at least 80% (recommend.py's bar); for the calibrated scorer, at least model.min_choices valid answers that
    touch all six types.
    """
    choice_list = list(choices)
    base = score(choice_list)
    if model is None:
        return InterestEstimate(base, MODEL_ID, "counts", True, base.ready, COUNTS_MIN_CHOICES)
    evidence, counted, seen = _evidence(choice_list, list(ratings), model)
    theta, se = _eap(evidence, model) if model.estimator == "eap" else _map(evidence, model)
    scores = InterestScores(
        {t: round(theta[k], 4) for k, t in enumerate(RIASEC)},
        {t: round(se[k], 4) for k, t in enumerate(RIASEC)},
        base.comparisons,
        base.coverage,
        counted,  # valid forced choices plus valid taps
        base.wins,
        base.repeated_pairs,
        base.agreement,
    )
    ready = counted >= model.min_choices and seen == set(RIASEC)
    return InterestEstimate(scores, model.model_id, model.estimator, True, ready, model.min_choices)


def load_item_params(path: Path | None = None) -> CalibratedInterestModel | None:
    """The M1 parameter file (default: rahyaab_scoring/data/m1_item_params.json), or None when it is absent.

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
    return CalibratedInterestModel.from_dict(json.loads(text))


@functools.cache
def packaged_model() -> CalibratedInterestModel | None:
    """The shipped parameter file, read once per process (None when it is not shipped)."""
    return load_item_params()


def estimate_auto(choices: Iterable[Choice], ratings: Iterable[Rating] = ()) -> InterestEstimate:
    """estimate() with the shipped parameters, falling back to m1-counts when the file is absent."""
    return estimate(choices, ratings, packaged_model())


# Every M1 model in use today is provisional: m1-counts by design, and the TIRT parameters of December 2026
# because they were pre-calibrated on simulated answers (A-02). A pilot recalibration gets a new id that is
# not listed here. Results, the dashboard and the family page show "a first look" for these (FR-52).
PROVISIONAL_M1 = ("m1-counts-", "m1-tirt-map-2026.12.")


def is_provisional(model_id: str) -> bool:
    return model_id.startswith(PROVISIONAL_M1)


def valid_ratings(ratings: Iterable[Rating]) -> list[Rating]:
    """The taps the calibrated scorer counts (a known type and 0, 1 or 2); anything else is ignored."""
    return [
        r for r in ratings if r.interest in RIASEC and not isinstance(r.value, bool) and r.value in TAP_VALUES
    ]


# ----------------------------------------------------------------------------------------------- helpers
def _mapping(value: object, where: str) -> Mapping[str, object]:
    if not isinstance(value, dict):
        raise TypeError(f"{where} must be an object")
    return value


def _num(value: object, where: str) -> float:
    if isinstance(value, bool) or not isinstance(value, int | float) or not math.isfinite(value):
        raise ValueError(f"{where} must be a finite number")
    return float(value)


def _matrix(value: object, where: str) -> Matrix:
    if not isinstance(value, list) or not value:
        raise ValueError(f"{where} must be a non-empty list of rows")
    rows: list[tuple[float, ...]] = []
    for row in value:
        if not isinstance(row, list):
            raise TypeError(f"{where} rows must be lists")
        rows.append(tuple(_num(v, where) for v in row))
    return tuple(rows)


@functools.cache
def _default_points() -> Matrix:
    rng = random.Random(20261212)  # fixed, so the EAP is reproducible (RFC-0003)
    return tuple(tuple(rng.gauss(0.0, 1.0) for _ in RIASEC) for _ in range(EAP_DEFAULT_POINTS))


def _cholesky(a: Sequence[Sequence[float]]) -> list[list[float]]:
    n = len(a)
    low = [[0.0] * n for _ in range(n)]
    for i in range(n):
        for j in range(i + 1):
            s = a[i][j] - sum(low[i][k] * low[j][k] for k in range(j))
            if i == j:
                if s <= 0.0:
                    raise ValueError("matrix is not positive definite")
                low[i][i] = math.sqrt(s)
            else:
                low[i][j] = s / low[j][j]
    return low


def _solve_spd(a: Sequence[Sequence[float]], b: Sequence[float]) -> list[float]:
    low = _cholesky(a)
    n = len(b)
    y = [0.0] * n
    for i in range(n):
        y[i] = (b[i] - sum(low[i][k] * y[k] for k in range(i))) / low[i][i]
    x = [0.0] * n
    for i in reversed(range(n)):
        x[i] = (y[i] - sum(low[k][i] * x[k] for k in range(i + 1, n))) / low[i][i]
    return x


def _inverse_spd(a: Sequence[Sequence[float]]) -> list[list[float]]:
    n = len(a)
    cols = [_solve_spd(a, [1.0 if r == c else 0.0 for r in range(n)]) for c in range(n)]
    return [[cols[c][r] for c in range(n)] for r in range(n)]


def _log_cdf(z: float) -> float:
    """log Phi(z), stable far into the lower tail (asymptotic series below -30)."""
    if z > -30.0:
        return math.log(0.5 * math.erfc(-z / _SQRT2))
    z2 = z * z
    return -0.5 * z2 - _LOG_SQRT_2PI - math.log(-z) + math.log1p(-1.0 / z2 + 3.0 / (z2 * z2))


def _middle_p(x: float, lo: float, hi: float) -> float:
    u, low = hi - x, lo - x
    if low > 0.0:  # both bounds in the upper tail: subtract upper-tail areas
        p = 0.5 * math.erfc(low / _SQRT2) - 0.5 * math.erfc(u / _SQRT2)
    else:
        p = 0.5 * math.erfc(-u / _SQRT2) - 0.5 * math.erfc(-low / _SQRT2)
    return max(p, 1e-300)


def _log_p(x: float, lo: float, hi: float) -> float:
    """log P(lo <= x + e < hi), e ~ N(0, 1)."""
    if hi >= _BIG:
        return _log_cdf(x - lo)
    if lo <= -_BIG:
        return _log_cdf(hi - x)
    return math.log(_middle_p(x, lo, hi))


def _category(x: float, lo: float, hi: float) -> tuple[float, float, float]:
    """log P(lo <= x + e < hi) and its first and second derivatives in x."""
    if hi >= _BIG or lo <= -_BIG:
        upper = hi >= _BIG
        z = x - lo if upper else hi - x
        lp = _log_cdf(z)
        m = math.exp(-0.5 * z * z - _LOG_SQRT_2PI - lp)  # inverse Mills ratio
        return lp, (m if upper else -m), -m * (z + m)
    p = _middle_p(x, lo, hi)
    u, low = hi - x, lo - x
    fl = math.exp(-0.5 * low * low - _LOG_SQRT_2PI)
    fu = math.exp(-0.5 * u * u - _LOG_SQRT_2PI)
    g = (fl - fu) / p
    return math.log(p), g, (low * fl - u * fu) / p - g * g


def _evidence(
    choices: Sequence[Choice], ratings: Sequence[Rating], model: CalibratedInterestModel
) -> tuple[Evidence, int, set[str]]:
    """Group valid answers into (loadings, bounds, count) terms: the likelihood's sufficient statistics."""
    tally: dict[tuple[str, str], int] = {}
    seen: set[str] = set()
    counted = 0
    for c in choices:
        pair = canonical_pair(c.pair)
        if pair is None or c.picked not in pair.split("-"):
            continue
        tally[(pair, c.picked)] = tally.get((pair, c.picked), 0) + 1
        seen.update(pair.split("-"))
        counted += 1
    for r in ratings:
        if r.interest not in RIASEC or isinstance(r.value, bool) or r.value not in TAP_VALUES:
            continue
        key = (r.interest, str(r.value))
        tally[key] = tally.get(key, 0) + 1
        seen.add(r.interest)
        counted += 1
    evidence: Evidence = []
    for (item_key, outcome), n in sorted(tally.items()):  # sorted: same sums in the same order every time
        if "-" in item_key:
            a, b = item_key.split("-")
            pp = model.pairs[item_key]
            w = tuple(pp.loading_first if t == a else -pp.loading_second if t == b else 0.0 for t in RIASEC)
            lo, hi = (-pp.threshold, _BIG) if outcome == a else (-_BIG, -pp.threshold)
        else:
            rp = model.ratings[item_key]
            w = tuple(rp.loading if t == item_key else 0.0 for t in RIASEC)
            lo, hi = ((-_BIG, rp.cut_low), (rp.cut_low, rp.cut_high), (rp.cut_high, _BIG))[int(outcome)]
        evidence.append((w, lo, hi, n))
    return evidence, counted, seen


def _dot(w: Sequence[float], e: Sequence[float]) -> float:
    return sum(a * b for a, b in zip(w, e, strict=True))


def _log_posterior(eta: Sequence[float], evidence: Evidence, precision: Matrix) -> float:
    n = len(eta)
    total = -0.5 * sum(eta[i] * precision[i][j] * eta[j] for i in range(n) for j in range(n))
    for w, lo, hi, count in evidence:
        total += count * _log_p(_dot(w, eta), lo, hi)
    return total


def _derivatives(
    eta: Sequence[float], evidence: Evidence, precision: Matrix
) -> tuple[list[float], list[list[float]]]:
    """Gradient and negative Hessian of the log posterior (the negative Hessian is positive definite)."""
    n = len(eta)
    grad = [-sum(precision[i][j] * eta[j] for j in range(n)) for i in range(n)]
    neg_h = [list(row) for row in precision]
    for w, lo, hi, count in evidence:
        _, g, h = _category(_dot(w, eta), lo, hi)
        for i in range(n):
            if w[i] == 0.0:
                continue
            grad[i] += count * g * w[i]
            for j in range(n):
                neg_h[i][j] -= count * h * w[i] * w[j]
    return grad, neg_h


def _map(evidence: Evidence, model: CalibratedInterestModel) -> tuple[list[float], list[float]]:
    """Posterior mode by damped Newton (the log posterior is concave) and Laplace standard errors."""
    precision = model.prior_precision
    eta = [0.0] * len(RIASEC)
    current = _log_posterior(eta, evidence, precision)
    for _ in range(100):
        grad, neg_h = _derivatives(eta, evidence, precision)
        step = _solve_spd(neg_h, grad)
        t = 1.0
        cand = [e + s for e, s in zip(eta, step, strict=True)]
        value = _log_posterior(cand, evidence, precision)
        while value < current - 1e-12 and t > 1e-6:
            t /= 2.0
            cand = [e + t * s for e, s in zip(eta, step, strict=True)]
            value = _log_posterior(cand, evidence, precision)
        if value < current - 1e-12:
            break
        eta, current = cand, value
        if max(abs(t * s) for s in step) < 1e-9:
            break
    _, neg_h = _derivatives(eta, evidence, precision)
    cov = _inverse_spd(neg_h)
    return eta, [math.sqrt(cov[i][i]) for i in range(len(RIASEC))]


def _eap(evidence: Evidence, model: CalibratedInterestModel) -> tuple[list[float], list[float]]:
    """Posterior mean and SD over the model's fixed prior samples, weighted by the likelihood."""
    samples = model.eap_samples
    logs = [sum(count * _log_p(_dot(w, s), lo, hi) for w, lo, hi, count in evidence) for s in samples]
    top = max(logs)
    weights = [math.exp(v - top) for v in logs]
    total = sum(weights)
    n = len(RIASEC)
    mean = [sum(wt * s[i] for wt, s in zip(weights, samples, strict=True)) / total for i in range(n)]
    second = [sum(wt * s[i] * s[i] for wt, s in zip(weights, samples, strict=True)) / total for i in range(n)]
    return mean, [math.sqrt(max(0.0, second[i] - mean[i] * mean[i])) for i in range(n)]
