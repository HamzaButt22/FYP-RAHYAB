"""M1 interest scoring: simulated game sessions on the public RIASEC data (A-02), four scorers compared.

Protocol (docs/project/SRS.md section 12.6, M1):
- Truth. Each respondent's six RIASEC scale means, z-scored with the TRAIN mean and SD ("full-48 theta").
  --truth split uses the even items (R2, R4, ...) for the truth and the odd items for the game cards, so the
  truth and the simulated choices share no item (a stricter, less optimistic check).
- Game sessions. 40 choices per respondent; every 4th is a 3-point reaction tap on one card (meh / okay /
  loved it), the rest are forced choices that cycle the 15 type pairs (each pair once, in a fresh random order,
  then again). Each card is a random marker item of its type. The first 10, 20, 30 or 40 choices are scored
  (a shorter session is a prefix of a longer one, as when a player stops early).
  --choice-rule deterministic (SRS default): the higher-rated card wins, ties at random; a tap is the rating
  collapsed 1-2 -> meh, 3 -> okay, 4-5 -> loved it. --choice-rule probabilistic: Gaussian noise (--noise) on
  every rating before comparing, plus --lapse random answers. The other rule is always run as a sensitivity
  check on the test split with the models fitted under the main rule.
- Scorers.
  A m1-counts    the production interim scorer (rahyaab_scoring.interests.score); forced choices only.
  B TIRT MAP     Thurstonian IRT, P(first wins) = Phi(gamma_p + l1_p eta_a - l2_p eta_b); taps are a 3-category
                 ordinal probit on the card's type; N(0, Sigma / kappa) prior; MAP by Newton, SE from the
                 Laplace approximation (SRS: the production estimator).
  C TIRT EAP     same model, posterior mean over 2,048 scrambled-Sobol points (SRS: the check estimator).
  D Ridge        L2-regularised linear regression from the 48 response-category shares to the true profile;
                 one model per session length (a benchmark only: it has no standard errors).
- Data use. Item parameters are fitted on TRAIN (truth known: fixed-theta calibration, L2 penalty lambda).
  lambda and Ridge alpha are chosen on VALIDATION (mean profile r averaged over 10/20/30/40 choices). The prior
  scale kappa is fixed at 1, so the prior is the calibration's N(0, Sigma) (SRS 12.6): tuning kappa for profile
  r chose a too-tight prior once (kappa = 2), which made the Laplace SEs too small.
- Truth ceiling. Cronbach's alpha of the truth items per type (trait-level ceiling sqrt(alpha)); with --truth
  split also the "card-half oracle": the profile r that the card items' own scale means reach against the truth.
  Choices are generated only from the card items, so the oracle is a practical ceiling for any scorer.
  The deployable estimator (B or C) is chosen on VALIDATION. TEST is touched once, for the final numbers.
- Also: learning curve (10/25/50/100% of train), subgroup fairness (male vs female, 13-17 vs 18+, ADR-0006
  threshold |difference| <= .10), latency of the real package code, and a parity check that the package
  (rahyaab_scoring.interests.estimate) reproduces this script's estimates.
- Raw-scale comparison. TIRT and Ridge estimate the normed profile (z per type). Mapped back with the train
  norms (raw_hat = mean + SD * theta_hat) they predict the un-normed scale means too, so every model is also
  scored against the raw truth; m1-counts is already on a raw, ipsative scale and is used as it is.
- SRS simulation diagnostics:
  * Gender DIF: logistic-regression DIF for every forced-choice pair and tap type, matched on the true scale
    scores; Nagelkerke delta R^2 (uniform and total) with the SRS flag delta R^2 >= .035. Taps are split twice
    (okay or better; loved it) and the larger delta R^2 is reported.
  * Parameter recovery: answers regenerated from the fitted model on the train schedule, parameters refitted;
    bias, RMSE and r per parameter group, and person recovery with the refitted parameters.
  * Identification: per test player at 40 choices, the likelihood information matrix with and without taps
    (smallest eigenvalue, information in the common-level direction and how much of the level comes from the
    prior), recovery of each player's overall level, and the sign of every loading (SRS RK-19).

Outputs: backend/scoring/src/rahyaab_scoring/data/m1_item_params.json (only if B or C beats A on validation,
never with --quick or --tag) and data/processed/m1_results.json, or m1_results_<tag>.json with --tag (read by
run_m2_experiments.py for the combined report).

Usage:  python tools/ml_experiments/run_m1_experiments.py [--seed 42] [--quick] [--truth full|split]
                                                       [--choice-rule deterministic|probabilistic] [--tag NAME]
"""

from __future__ import annotations

import argparse
import csv
import json
import logging
import math
import re
import statistics
import sys
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Any

import numpy as np
from numpy.typing import NDArray
from scipy import optimize, special, stats

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend" / "scoring" / "src"))
from rahyaab_scoring import (
    interests as pkg,
)  # the production code, for parity and latency

PROCESSED = ROOT / "data" / "processed"
PARAMS_OUT = (
    ROOT
    / "backend"
    / "scoring"
    / "src"
    / "rahyaab_scoring"
    / "data"
    / "m1_item_params.json"
)
RESULTS_OUT = PROCESSED / "m1_results.json"

TYPES = "RIASEC"
ITEMS = [f"{t}{i}" for t in TYPES for i in range(1, 9)]
PAIRS = [(a, b) for a in range(6) for b in range(a + 1, 6)]
PAIR_NAMES = [f"{TYPES[a]}-{TYPES[b]}" for a, b in PAIRS]
N_PAIR_CAT = 2 * len(
    PAIRS
)  # category 2p = first type of pair p picked, 2p+1 = second picked
N_CAT = (
    N_PAIR_CAT + 3 * 6
)  # then 30 + 3k + y = tap y (0 meh, 1 okay, 2 loved) on type k
LENGTHS = (10, 20, 30, 40)
N_MAX = max(LENGTHS)
BIG = 40.0  # stands in for infinity in category bounds (Phi(40) == 1 in float64)
EAP_POINTS = 2048
LAMBDA_GRID = (0.0, 10.0, 100.0, 1_000.0, 10_000.0, 100_000.0)
KAPPA_GRID = (
    1.0,
)  # fixed: the N(0, Sigma) prior of the calibration (SRS 12.6); not tuned
ALPHA_GRID = (0.1, 1.0, 10.0, 100.0, 1_000.0, 10_000.0)
LEARNING_FRACTIONS = (0.10, 0.25, 0.50, 1.00)
FAIRNESS_LIMIT = 0.10  # ADR-0006
SUCCESS_R = 0.80  # SRS M1 feasibility criterion (mean r >= .80 with <= 30 choices)
DIF_FLAG = 0.035  # SRS: DIF by gender flagged at delta R^2 >= .035
RECOVERY_SIZES = (
    500,
    2_000,
    0,
)  # calibration sample sizes for parameter recovery; 0 = all of train
RECOVERY_REPS = 3
RECOVERY_PERSONS = 5_000  # test players scored in the person-recovery check
TAG_PATTERN = re.compile(r"[a-z0-9][a-z0-9_-]{0,39}")
FIRST_TYPE = np.array([a for a, _ in PAIRS], dtype=np.int64)
SECOND_TYPE = np.array([b for _, b in PAIRS], dtype=np.int64)

Float = NDArray[np.float64]
Int = NDArray[np.int64]
log = logging.getLogger("m1")
assert tuple(PAIR_NAMES) == pkg.PAIRS, (
    "pair order must match rahyaab_scoring.interests.PAIRS"
)


# ------------------------------------------------------------------------------------------------- data
@dataclass
class Split:
    name: str
    x: Float  # N x 48 ratings 1..5
    age: Int
    gender: Int


def load_split(name: str) -> Split:
    path = PROCESSED / f"riasec_{name}.csv"
    if not path.is_file():
        raise SystemExit(
            f"{path} is missing: run tools/ml_experiments/prepare_data.py first"
        )
    with path.open(newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    x = np.array([[float(r[c]) for c in ITEMS] for r in rows], dtype=np.float64)
    age = np.array([int(r["age"]) for r in rows], dtype=np.int64)
    gender = np.array([int(r["gender"]) for r in rows], dtype=np.int64)
    return Split(name, x, age, gender)


def subsample(s: Split, n: int, rng: np.random.Generator) -> Split:
    if s.x.shape[0] <= n:
        return s
    idx = np.sort(rng.choice(s.x.shape[0], n, replace=False))
    return Split(s.name, s.x[idx], s.age[idx], s.gender[idx])


def item_sets(truth: str) -> tuple[list[list[int]], list[list[int]]]:
    """Column indices per type: (items averaged for the true profile, items used as game cards)."""
    if truth == "full":
        every = [list(range(k * 8, k * 8 + 8)) for k in range(6)]
        return every, every
    return [[k * 8 + i for i in (1, 3, 5, 7)] for k in range(6)], [
        [k * 8 + i for i in (0, 2, 4, 6)] for k in range(6)
    ]


def raw_truth(x: Float, truth_items: list[list[int]]) -> Float:
    return np.stack([x[:, cols].mean(axis=1) for cols in truth_items], axis=1)


def cronbach_alpha(x: Float) -> float:
    """Internal-consistency reliability of the columns of x as one scale."""
    k = x.shape[1]
    item_var = float(x.var(axis=0, ddof=1).sum())
    total_var = float(x.sum(axis=1).var(ddof=1))
    return float(k / (k - 1) * (1.0 - item_var / total_var))


def truth_ceiling(
    x_train: Float,
    x_test: Float,
    truth_items: list[list[int]],
    cards: list[list[int]],
    eta: Float,
    raw: Float,
) -> dict[str, Any]:
    """How well could any scorer do against this truth? (test split)

    - alpha: Cronbach's alpha of each type's truth items; sqrt(alpha) is the classical attenuation limit on the
      correlation between a perfect trait estimate and this truth.
    - With split truth, the card-half oracle: the card items' own scale means, normed with their TRAIN norms,
      scored like a model. The simulated choices depend only on the card items, so this is a practical ceiling
      (not a strict bound: a scorer could in principle weight items better than a plain mean).
    """
    alphas = [cronbach_alpha(x_test[:, cols]) for cols in truth_items]
    out: dict[str, Any] = {
        "truth_items_per_type": len(truth_items[0]),
        "alpha": dict(zip(TYPES, alphas, strict=True)),
        "mean_alpha": float(np.mean(alphas)),
        "trait_r_ceiling": float(np.mean(np.sqrt(np.clip(alphas, 0.0, 1.0)))),
        "oracle": None,
    }
    if cards != truth_items:
        card_tr = raw_truth(x_train, cards)
        card_raw = raw_truth(x_test, cards)
        card_eta = (card_raw - card_tr.mean(axis=0)) / card_tr.std(axis=0)
        out["oracle"] = {
            "profile_r": float(profile_r(card_eta, eta).mean()),
            "profile_r_raw": float(profile_r(card_raw, raw).mean()),
            "trait_r": float(
                np.mean(
                    [np.corrcoef(card_eta[:, k], eta[:, k])[0, 1] for k in range(6)]
                )
            ),
            "card_alpha": float(
                np.mean([cronbach_alpha(x_test[:, cols]) for cols in cards])
            ),
        }
    log.info("truth ceiling: %s", out)
    return out


def prior_correlation(eta: Float) -> Float:
    """6 x 6 correlation of the true profiles, typed as an array (np.corrcoef's stub says array or scalar)."""
    return np.asarray(np.corrcoef(eta.T), dtype=np.float64)


# ------------------------------------------------------------------------------------------- simulation
def simulate(
    x: Float,
    cards: list[list[int]],
    rule: str,
    noise: float,
    lapse: float,
    rng: np.random.Generator,
) -> Int:
    """N x N_MAX response categories for one simulated 40-choice session per respondent."""
    n = x.shape[0]
    rows = np.arange(n)
    rating_slots = {i for i in range(N_MAX) if (i + 1) % 4 == 0}
    n_pairs = N_MAX - len(rating_slots)
    pair_seq = np.concatenate(
        [
            rng.random((n, len(PAIRS))).argsort(axis=1)
            for _ in range(math.ceil(n_pairs / len(PAIRS)))
        ],
        axis=1,
    )
    type_seq = np.concatenate(
        [
            rng.random((n, 6)).argsort(axis=1)
            for _ in range(math.ceil(len(rating_slots) / 6))
        ],
        axis=1,
    )
    card = np.array(cards, dtype=np.int64)  # 6 x m
    m = card.shape[1]
    first_type = np.array([a for a, _ in PAIRS])
    second_type = np.array([b for _, b in PAIRS])
    noisy = rule == "probabilistic"
    cats = np.empty((n, N_MAX), dtype=np.int64)
    ip = ir = 0
    for i in range(N_MAX):
        if i in rating_slots:
            k = type_seq[:, ir]
            ir += 1
            v = x[rows, card[k, rng.integers(0, m, n)]]
            if noisy:
                v = v + rng.normal(0.0, noise, n)
            y = np.where(
                v < 2.5, 0, np.where(v < 3.5, 1, 2)
            )  # 1-2 meh, 3 okay, 4-5 loved it (SRS 12.6)
            if noisy and lapse > 0:
                y = np.where(rng.random(n) < lapse, rng.integers(0, 3, n), y)
            cats[:, i] = N_PAIR_CAT + 3 * k + y
        else:
            p = pair_seq[:, ip]
            ip += 1
            va = x[rows, card[first_type[p], rng.integers(0, m, n)]]
            vb = x[rows, card[second_type[p], rng.integers(0, m, n)]]
            if noisy:
                va = va + rng.normal(0.0, noise, n)
                vb = vb + rng.normal(0.0, noise, n)
            first = np.where(
                va > vb, True, np.where(va < vb, False, rng.random(n) < 0.5)
            )
            if noisy and lapse > 0:
                first = np.where(rng.random(n) < lapse, rng.random(n) < 0.5, first)
            cats[:, i] = 2 * p + np.where(first, 0, 1)
    return cats


def count_matrix(cats: Int, n: int) -> Float:
    """N x 48 counts of each response category in the first n choices (the sufficient statistics)."""
    c = np.zeros((cats.shape[0], N_CAT))
    rows = np.arange(cats.shape[0])
    for i in range(n):
        c[rows, cats[:, i]] += 1.0
    return c


def to_events(row: Int) -> tuple[list[pkg.Choice], list[pkg.Rating]]:
    choices: list[pkg.Choice] = []
    ratings: list[pkg.Rating] = []
    for cat in (int(v) for v in row):
        if cat < N_PAIR_CAT:
            a, b = PAIRS[cat // 2]
            choices.append(
                pkg.Choice(PAIR_NAMES[cat // 2], TYPES[a if cat % 2 == 0 else b])
            )
        else:
            k, y = divmod(cat - N_PAIR_CAT, 3)
            ratings.append(pkg.Rating(TYPES[k], y))
    return choices, ratings


# ------------------------------------------------------------------------------------------ Model A
def counts_theta(c: Float) -> Float:
    """The production m1-counts formula, vectorised: probit((wins + .5) / (comparisons + 1)); taps unused."""
    n = c.shape[0]
    wins = np.zeros((n, 6))
    seen = np.zeros((n, 6))
    for p, (a, b) in enumerate(PAIRS):
        f, s = c[:, 2 * p], c[:, 2 * p + 1]
        wins[:, a] += f
        wins[:, b] += s
        seen[:, a] += f + s
        seen[:, b] += f + s
    return np.asarray(special.ndtri((wins + 0.5) / (seen + 1.0)), dtype=np.float64)


# ------------------------------------------------------------------------------------- Models B and C
@dataclass
class Tirt:
    gamma: Float  # 15 pair thresholds
    load_first: Float  # 15
    load_second: Float  # 15
    load_tap: Float  # 6
    cuts: Float  # 6 x 2, increasing

    def design(self) -> tuple[Float, Float, Float]:
        """Per category: loading vector w (48 x 6) and bounds (lo, hi): P = Phi(hi - w.eta) - Phi(lo - w.eta)."""
        w = np.zeros((N_CAT, 6))
        lo = np.empty(N_CAT)
        hi = np.empty(N_CAT)
        for p, (a, b) in enumerate(PAIRS):
            for j in (2 * p, 2 * p + 1):
                w[j, a] = self.load_first[p]
                w[j, b] = -self.load_second[p]
            lo[2 * p], hi[2 * p] = -self.gamma[p], BIG
            lo[2 * p + 1], hi[2 * p + 1] = -BIG, -self.gamma[p]
        for k in range(6):
            base = N_PAIR_CAT + 3 * k
            w[base : base + 3, k] = self.load_tap[k]
            c1, c2 = self.cuts[k]
            lo[base : base + 3] = (-BIG, c1, c2)
            hi[base : base + 3] = (c1, c2, BIG)
        return w, lo, hi


def norm_logpdf(z: Float) -> Float:
    return np.asarray(-0.5 * z * z - 0.5 * math.log(2.0 * math.pi), dtype=np.float64)


def category_terms(x: Float, lo: float, hi: float) -> tuple[Float, Float, Float]:
    """log P(lo <= x + e < hi), e ~ N(0, 1), with its first and second derivative in x (numerically stable)."""
    if hi >= BIG:
        z = x - lo
        lp = np.asarray(special.log_ndtr(z), dtype=np.float64)
        m = np.exp(norm_logpdf(z) - lp)
        return lp, m, -m * (z + m)
    if lo <= -BIG:
        z = hi - x
        lp = np.asarray(special.log_ndtr(z), dtype=np.float64)
        m = np.exp(norm_logpdf(z) - lp)
        return lp, -m, -m * (z + m)
    u = hi - x
    low = lo - x
    p = np.where(
        low > 0,
        special.ndtr(-low) - special.ndtr(-u),
        special.ndtr(u) - special.ndtr(low),
    )
    p = np.maximum(p, 1e-300)
    fl = np.exp(norm_logpdf(low))
    fu = np.exp(norm_logpdf(u))
    g = (fl - fu) / p
    return np.log(p), g, (low * fl - u * fu) / p - g * g


def map_estimate(
    c: Float, model: Tirt, cov: Float, kappa: float, max_iter: int = 60
) -> tuple[Float, Float]:
    """MAP of eta for every row of c (damped Newton; the log posterior is concave) and Laplace SEs."""
    w, lo, hi = model.design()
    prec = kappa * np.linalg.inv(cov)
    active = [j for j in range(N_CAT) if c[:, j].any()]
    n = c.shape[0]

    def log_post(e: Float) -> Float:
        val = -0.5 * np.einsum("ni,ij,nj->n", e, prec, e)
        for j in active:
            val = val + c[:, j] * category_terms(e @ w[j], lo[j], hi[j])[0]
        return np.asarray(val, dtype=np.float64)

    def derivatives(e: Float) -> tuple[Float, Float]:
        grad = -(e @ prec)
        neg_h = np.broadcast_to(prec, (n, 6, 6)).copy()
        for j in active:
            _, g, h = category_terms(e @ w[j], lo[j], hi[j])
            grad = grad + (c[:, j] * g)[:, None] * w[j]
            neg_h -= (c[:, j] * h)[:, None, None] * np.outer(w[j], w[j])
        return grad, neg_h

    eta = np.zeros((n, 6))
    current = log_post(eta)
    for _ in range(max_iter):
        grad, neg_h = derivatives(eta)
        step = np.linalg.solve(neg_h, grad[..., None])[..., 0]
        t = np.ones(n)
        cand = eta + step
        value = log_post(cand)
        for _ in range(20):  # halve the step only for rows whose posterior went down
            worse = value < current - 1e-10
            if not worse.any():
                break
            t = np.where(worse, t / 2.0, t)
            cand = eta + t[:, None] * step
            value = log_post(cand)
        ok = value >= current - 1e-10
        moved = np.where(ok[:, None], t[:, None] * step, 0.0)
        eta = eta + moved
        current = np.where(ok, value, current)
        if float(np.max(np.abs(moved))) < 1e-8:
            break
    _, neg_h = derivatives(eta)
    se = np.sqrt(np.diagonal(np.linalg.inv(neg_h), axis1=1, axis2=2))
    return eta, se


def sobol_base(seed: int) -> Float:
    """2,048 scrambled-Sobol standard-normal points, rounded to 6 decimals (exported as-is for parity)."""
    u = stats.qmc.Sobol(d=6, scramble=True, rng=np.random.default_rng(seed)).random(
        EAP_POINTS
    )  # SciPy >= 1.15
    return np.round(
        np.asarray(special.ndtri(np.clip(u, 1e-10, 1 - 1e-10)), dtype=np.float64), 6
    )


def eap_estimate(
    c: Float, model: Tirt, cov: Float, kappa: float, base: Float
) -> tuple[Float, Float]:
    """Posterior mean and SD by quasi-Monte-Carlo: samples from the prior, weighted by the likelihood."""
    w, lo, hi = model.design()
    samples = base @ np.linalg.cholesky(cov).T / math.sqrt(kappa)
    table = np.stack(
        [category_terms(samples @ w[j], lo[j], hi[j])[0] for j in range(N_CAT)]
    )  # 48 x S
    mean = np.empty((c.shape[0], 6))
    sd = np.empty((c.shape[0], 6))
    for start in range(0, c.shape[0], 4096):
        ll = c[start : start + 4096] @ table
        ll -= ll.max(axis=1, keepdims=True)
        wt = np.exp(ll)
        wt /= wt.sum(axis=1, keepdims=True)
        mu = wt @ samples
        mean[start : start + 4096] = mu
        sd[start : start + 4096] = np.sqrt(
            np.maximum(wt @ (samples * samples) - mu * mu, 0.0)
        )
    return mean, sd


def fit_tirt(c: Float, eta: Float, l2: float) -> Tirt:
    """Fixed-theta calibration on TRAIN: one probit per pair, one ordinal probit per tap type, L2 penalty l2."""
    gamma, l1, l2s = np.zeros(15), np.zeros(15), np.zeros(15)
    for p, (a, b) in enumerate(PAIRS):
        n1, n2 = c[:, 2 * p], c[:, 2 * p + 1]
        keep = (n1 + n2) > 0
        n1, n2, ea, eb = n1[keep], n2[keep], eta[keep, a], eta[keep, b]

        def pair_nll(
            th: Float, n1: Float = n1, n2: Float = n2, ea: Float = ea, eb: Float = eb
        ) -> tuple[float, Float]:
            z = th[0] + th[1] * ea - th[2] * eb
            lp1 = special.log_ndtr(z)
            lp2 = special.log_ndtr(-z)
            m1 = np.exp(norm_logpdf(z) - lp1)
            m2 = np.exp(norm_logpdf(z) - lp2)
            dz = -(n1 * m1 - n2 * m2)
            nll = -(n1 @ lp1 + n2 @ lp2) + 0.5 * l2 * float(th @ th)
            return float(nll), np.array([dz.sum(), dz @ ea, -(dz @ eb)]) + l2 * th

        res = optimize.minimize(
            pair_nll, np.array([0.0, 0.5, 0.5]), jac=True, method="L-BFGS-B"
        )
        gamma[p], l1[p], l2s[p] = res.x
    load_tap, cuts = np.zeros(6), np.zeros((6, 2))
    for k in range(6):
        base = N_PAIR_CAT + 3 * k
        n0, nm, n2 = c[:, base], c[:, base + 1], c[:, base + 2]
        keep = (n0 + nm + n2) > 0
        n0, nm, n2, ek = n0[keep], nm[keep], n2[keep], eta[keep, k]

        def tap_nll(
            th: Float, n0: Float = n0, nm: Float = nm, n2: Float = n2, ek: Float = ek
        ) -> float:
            lam, t1 = th[0], th[1]
            t2 = t1 + math.exp(th[2])
            x = lam * ek
            mid = np.maximum(special.ndtr(t2 - x) - special.ndtr(t1 - x), 1e-300)
            ll = (
                n0 @ special.log_ndtr(t1 - x)
                + nm @ np.log(mid)
                + n2 @ special.log_ndtr(x - t2)
            )
            return float(-ll + 0.5 * l2 * (lam * lam + t1 * t1 + t2 * t2))

        res = optimize.minimize(tap_nll, np.array([0.5, -0.5, 0.0]), method="L-BFGS-B")
        load_tap[k] = res.x[0]
        cuts[k] = (res.x[1], res.x[1] + math.exp(res.x[2]))
    return Tirt(gamma, l1, l2s, load_tap, cuts)


# ------------------------------------------------------------------------------------------ Model D
@dataclass
class Ridge:
    coef: Float
    x_mean: Float
    y_mean: Float

    def predict(self, c: Float, n: int) -> Float:
        return np.asarray(
            (c / n - self.x_mean) @ self.coef + self.y_mean, dtype=np.float64
        )


def fit_ridge(c: Float, n: int, y: Float, alpha: float) -> Ridge:
    x = c / n
    xm, ym = x.mean(axis=0), y.mean(axis=0)
    xc = x - xm
    coef = np.linalg.solve(xc.T @ xc + alpha * np.eye(N_CAT), xc.T @ (y - ym))
    return Ridge(coef, xm, ym)


# ------------------------------------------------------------------------------------------- metrics
def profile_r(est: Float, true: Float) -> Float:
    """Within-person Pearson r over the six types (what M3's congruence uses); a flat estimate scores 0."""
    e = est - est.mean(axis=1, keepdims=True)
    t = true - true.mean(axis=1, keepdims=True)
    den = np.sqrt((e * e).sum(axis=1) * (t * t).sum(axis=1))
    return np.where(
        den > 1e-12, (e * t).sum(axis=1) / np.where(den > 1e-12, den, 1.0), 0.0
    )


def top_hits(est: Float, true: Float) -> tuple[Float, Float]:
    """Tie-aware top-1 hit and top-3 overlap (a pick counts when its true score reaches the true 1st/3rd best)."""
    rows = np.arange(est.shape[0])
    top1 = (true[rows, est.argmax(axis=1)] >= true.max(axis=1) - 1e-9).astype(
        np.float64
    )
    third = np.sort(true, axis=1)[:, -3]
    picks = np.argsort(-est, axis=1, kind="stable")[:, :3]
    top3 = (np.take_along_axis(true, picks, axis=1) >= third[:, None] - 1e-9).sum(
        axis=1
    ) / 3.0
    return top1, top3


def summary(
    est: Float, true: Float, rng: np.random.Generator | None = None
) -> dict[str, float]:
    r = profile_r(est, true)
    top1, top3 = top_hits(est, true)
    trait = [
        float(np.corrcoef(est[:, k], true[:, k])[0, 1]) if est[:, k].std() > 0 else 0.0
        for k in range(6)
    ]
    out = {
        "profile_r": float(r.mean()),
        "top1": float(top1.mean()),
        "top3_overlap": float(top3.mean()),
        "trait_r": float(np.mean(trait)),
        "n": float(est.shape[0]),
    }
    if rng is not None:
        out["profile_r_ci_low"], out["profile_r_ci_high"] = bootstrap_ci(r, rng)
    return out


def bootstrap_ci(
    v: Float, rng: np.random.Generator, reps: int = 1000
) -> tuple[float, float]:
    means = np.empty(reps)
    for start in range(0, reps, 100):
        k = min(100, reps - start)
        means[start : start + k] = v[rng.integers(0, v.shape[0], (k, v.shape[0]))].mean(
            axis=1
        )
    return float(np.percentile(means, 2.5)), float(np.percentile(means, 97.5))


def diff_ci(
    a: Float, b: Float, rng: np.random.Generator, reps: int = 1000
) -> tuple[float, float, float]:
    """Mean of a minus mean of b, two independent groups, percentile bootstrap 95% CI."""
    d = np.empty(reps)
    for i in range(reps):
        d[i] = (
            a[rng.integers(0, a.shape[0], a.shape[0])].mean()
            - b[rng.integers(0, b.shape[0], b.shape[0])].mean()
        )
    return (
        float(a.mean() - b.mean()),
        float(np.percentile(d, 2.5)),
        float(np.percentile(d, 97.5)),
    )


def safe_r(a: Float, b: Float) -> float | None:
    """Pearson r, or None when either side is constant."""
    if a.std() < 1e-12 or b.std() < 1e-12:
        return None
    return float(np.corrcoef(a, b)[0, 1])


# ------------------------------------------------------------------------- SRS 12.6 simulation diagnostics
def generate(model: Tirt, eta: Float, schedule: Int, rng: np.random.Generator) -> Int:
    """Answers drawn from the fitted model itself, on the same schedule.

    Only each slot's pair or tap type is read from `schedule`; the answer stored there is replaced.
    """
    n = eta.shape[0]
    rows = np.arange(n)
    out = np.empty_like(schedule)
    for i in range(schedule.shape[1]):
        col = schedule[:, i]
        is_pair = col < N_PAIR_CAT
        p = np.where(is_pair, col // 2, 0)
        z = (
            model.gamma[p]
            + model.load_first[p] * eta[rows, FIRST_TYPE[p]]
            - model.load_second[p] * eta[rows, SECOND_TYPE[p]]
        )
        first = rng.random(n) < special.ndtr(z)
        k = np.where(is_pair, 0, (col - N_PAIR_CAT) // 3)
        latent = model.load_tap[k] * eta[rows, k] + rng.standard_normal(n)
        y = (latent >= model.cuts[k, 0]).astype(np.int64) + (
            latent >= model.cuts[k, 1]
        ).astype(np.int64)
        out[:, i] = np.where(
            is_pair, 2 * p + np.where(first, 0, 1), N_PAIR_CAT + 3 * k + y
        )
    return out


def param_groups(m: Tirt) -> dict[str, Float]:
    return {
        "threshold": m.gamma,
        "loading_first": m.load_first,
        "loading_second": m.load_second,
        "tap_loading": m.load_tap,
        "tap_cuts": m.cuts.ravel(),
    }


def parameter_recovery(
    model: Tirt, eta: Float, schedule: Int, l2: float, rng: np.random.Generator
) -> tuple[list[dict[str, Any]], Tirt]:
    """SRS: bias and RMSE of the refitted item parameters against the generating ones.

    The selected model generates new answers for RECOVERY_REPS samples of each calibration size (true profiles
    and schedules from TRAIN); each sample is refitted with the same fixed-theta calibration and the same L2
    penalty per person (lambda * n / n_train). Returns one row per size and parameter group, and the refit on
    all of train (used for person recovery).
    """
    n_all = eta.shape[0]
    truth = param_groups(model)
    rows: list[dict[str, Any]] = []
    refit_full: Tirt | None = None
    for size in RECOVERY_SIZES:
        n = n_all if size == 0 or size >= n_all else size
        ests: dict[str, list[Float]] = {g: [] for g in truth}
        for _ in range(RECOVERY_REPS):
            idx = (
                np.sort(rng.choice(n_all, n, replace=False))
                if n < n_all
                else np.arange(n_all)
            )
            cats = generate(model, eta[idx], schedule[idx], rng)
            fit = fit_tirt(count_matrix(cats, N_MAX), eta[idx], l2 * n / n_all)
            if n == n_all and refit_full is None:
                refit_full = fit
            for g, v in param_groups(fit).items():
                ests[g].append(v)
        for g, true_v in truth.items():
            est = np.stack(ests[g])  # reps x parameters
            err = est - true_v
            rows.append(
                {
                    "n": n,
                    "group": g,
                    "parameters": int(true_v.size),
                    "bias": float(err.mean()),
                    "rmse": float(np.sqrt((err * err).mean())),
                    "max_abs_error": float(np.abs(err).max()),
                    "r": safe_r(est.ravel(), np.tile(true_v, RECOVERY_REPS)),
                }
            )
            log.info(
                "recovery n=%d %-14s bias %+.4f rmse %.4f",
                n,
                g,
                rows[-1]["bias"],
                rows[-1]["rmse"],
            )
    assert refit_full is not None
    return rows, refit_full


def person_recovery(
    truth_model: Tirt,
    refit: Tirt,
    cov: Float,
    kappa: float,
    eta: Float,
    schedule: Int,
    rng: np.random.Generator,
) -> dict[str, dict[str, float]]:
    """Answers generated by the selected model, scored with the refitted one: the best case when the model is
    right. Also checks the Laplace SEs: 95% coverage of theta_hat +- 1.96 SE, and RMSE vs the RMS of the SEs.
    """
    cats = generate(truth_model, eta, schedule, rng)
    out: dict[str, dict[str, float]] = {}
    for n in LENGTHS:
        est, se = map_estimate(count_matrix(cats, n), refit, cov, kappa)
        err = est - eta
        out[str(n)] = {
            "profile_r": float(profile_r(est, eta).mean()),
            "trait_r": float(
                np.mean([np.corrcoef(est[:, k], eta[:, k])[0, 1] for k in range(6)])
            ),
            "rmse": float(np.sqrt((err * err).mean())),
            "rms_se": float(np.sqrt((se * se).mean())),
            "coverage_95": float((np.abs(err) <= 1.96 * se).mean()),
        }
        log.info("person recovery n=%d %s", n, out[str(n)])
    return out


def likelihood_information(c: Float, model: Tirt, eta: Float) -> Float:
    """Observed information of the likelihood alone (no prior) at eta, one 6 x 6 matrix per row."""
    w, lo, hi = model.design()
    info = np.zeros((c.shape[0], 6, 6))
    for j in range(N_CAT):
        if not c[:, j].any():
            continue
        _, _, h = category_terms(eta @ w[j], lo[j], hi[j])
        info -= (c[:, j] * h)[:, None, None] * np.outer(w[j], w[j])
    return info


def identification(
    model: Tirt, cov: Float, kappa: float, c40: Float, eta: Float
) -> dict[str, Any]:
    """SRS RK-19: forced choice between two liked options says little about a player's overall level.

    At 40 choices, with and without the taps: the smallest eigenvalue of the likelihood information (0 = a
    direction the answers cannot locate); the information along the common level u = (1, ..., 1) / sqrt(6);
    the share of the posterior precision along u that comes from the prior; and the r between the true and
    the estimated overall level (mean of the six traits).
    """
    u = np.full(6, 1.0 / math.sqrt(6.0))
    prior_level = float(u @ (kappa * np.linalg.inv(cov)) @ u)
    pairs_only = c40.copy()
    pairs_only[:, N_PAIR_CAT:] = 0.0
    out: dict[str, Any] = {"prior_level_precision": prior_level}
    for label, c in (("pairs_and_taps", c40), ("pairs_only", pairs_only)):
        est, _ = map_estimate(c, model, cov, kappa)
        info = likelihood_information(c, model, est)
        eig = np.linalg.eigvalsh(info)  # ascending, n x 6
        level_info = np.einsum("i,nij,j->n", u, info, u)
        out[label] = {
            "median_min_eigenvalue": float(np.median(eig[:, 0])),
            "share_positive_definite": float((eig[:, 0] > 1e-6).mean()),
            "median_level_information": float(np.median(level_info)),
            "median_prior_share_level": float(
                np.median(prior_level / (prior_level + level_info))
            ),
            "level_r": safe_r(eta.mean(axis=1), est.mean(axis=1)),
            "profile_r": float(profile_r(est, eta).mean()),
        }
        log.info("identification %s: %s", label, out[label])
    loads = np.r_[model.load_first, model.load_second, model.load_tap]
    out["loadings"] = {
        "all_positive": bool((loads > 0).all()),
        "min": float(loads.min()),
        "pair_difference_mean_abs": float(
            np.abs(model.load_first - model.load_second).mean()
        ),
        "pair_difference_max_abs": float(
            np.abs(model.load_first - model.load_second).max()
        ),
    }
    taps = out["pairs_and_taps"]
    out["checks"] = {
        "loadings_positive": out["loadings"]["all_positive"],
        "information_positive_definite_99pct": taps["share_positive_definite"] >= 0.99,
        "data_outweigh_prior_on_level": taps["median_prior_share_level"] < 0.5,
    }
    return out


def weighted_logit(x: Float, y: Float, w: Float) -> tuple[float, Float]:
    """Weighted logistic regression by Newton (a tiny ridge keeps it stable): (log-likelihood, beta)."""
    beta: Float = np.zeros(x.shape[1])
    ridge = 1e-6 * np.eye(x.shape[1])
    for _ in range(100):
        p = special.expit(x @ beta)
        grad = x.T @ (w * (y - p)) - 1e-6 * beta
        hess = (x * (w * p * (1.0 - p))[:, None]).T @ x + ridge
        step = np.linalg.solve(hess, grad)
        beta = beta + step
        if float(np.max(np.abs(step))) < 1e-9:
            break
    z = x @ beta
    ll = float(w @ (y * special.log_expit(z) + (1.0 - y) * special.log_expit(-z)))
    return ll, beta


def dif_test(pos: Float, neg: Float, match: Float, female: Float) -> dict[str, float]:
    """Logistic-regression DIF (Swaminathan and Rogers; Zumbo's Nagelkerke delta R^2) on answer counts.

    pos / neg: per person, how often the keyed outcome did / did not happen. match: the matching variable(s),
    n x m. Models: 1 match; 2 + group (uniform DIF); 3 + group x match (uniform and non-uniform DIF).
    """
    y = np.r_[np.ones(pos.shape[0]), np.zeros(neg.shape[0])]
    w = np.r_[pos, neg]
    keep = w > 0
    y, w = y[keep], w[keep]
    m = np.vstack([match, match])[keep]
    g = np.r_[female, female][keep]
    ones = np.ones((y.shape[0], 1))
    x1 = np.hstack([ones, m])
    x2 = np.hstack([x1, g[:, None]])
    x3 = np.hstack([x2, g[:, None] * m])
    total = float(w.sum())
    ll0, _ = weighted_logit(ones, y, w)
    ll1, _ = weighted_logit(x1, y, w)
    ll2, b2 = weighted_logit(x2, y, w)
    ll3, _ = weighted_logit(x3, y, w)
    top = 1.0 - math.exp(2.0 * ll0 / total)

    def r2(ll: float) -> float:
        return (1.0 - math.exp(2.0 * (ll0 - ll) / total)) / top

    return {
        "answers": total,
        "delta_r2_uniform": r2(ll2) - r2(ll1),
        "delta_r2_total": r2(ll3) - r2(ll1),
        "female_log_odds": float(b2[-1]),
    }


def gender_dif(c40: Float, eta: Float, gender: Int) -> dict[str, Any]:
    """DIF by gender for every forced-choice pair and tap type at 40 choices.

    Matched on the true scale scores (both types of a pair; the tapped type for a tap). A tap is split twice
    (okay or better; loved it) and the split with the larger delta R^2 is kept.
    """
    sel = (gender == 1) | (gender == 2)
    c, e, fem = c40[sel], eta[sel], (gender[sel] == 2).astype(np.float64)
    items: list[dict[str, Any]] = []
    for p, (a, b) in enumerate(PAIRS):
        res = dif_test(c[:, 2 * p], c[:, 2 * p + 1], e[:, [a, b]], fem)
        items.append({"item": f"pair {PAIR_NAMES[p]}", "split": "first picked", **res})
    for k in range(6):
        base = N_PAIR_CAT + 3 * k
        n0, nm, n2 = c[:, base], c[:, base + 1], c[:, base + 2]
        best: dict[str, Any] | None = None
        for split, pos, neg in (
            ("okay or better", nm + n2, n0),
            ("loved it", n2, n0 + nm),
        ):
            res = dif_test(pos, neg, e[:, [k]], fem)
            if best is None or res["delta_r2_total"] > best["delta_r2_total"]:
                best = {"item": f"tap {TYPES[k]}", "split": split, **res}
        assert best is not None
        items.append(best)
    for it in items:
        it["flag"] = it["delta_r2_total"] >= DIF_FLAG
    flagged = [it["item"] for it in items if it["flag"]]
    log.info(
        "gender DIF: max delta R^2 %.4f; flagged (>= %.3f): %s",
        max(it["delta_r2_total"] for it in items),
        DIF_FLAG,
        flagged or "none",
    )
    n_female = int(fem.sum())
    return {
        "male": int(fem.shape[0]) - n_female,
        "female": n_female,
        "items": items,
        "flagged": flagged,
    }


# ----------------------------------------------------------------------------------------------- main
@dataclass
class Prepared:
    eta: Float  # true profile, z-scored per type with the train norms (the scale TIRT estimates)
    raw: Float  # true profile as raw scale means 1..5 (not normed: what an ipsative count tracks)
    counts: dict[int, Float]
    cats: Int


def prepare(
    s: Split,
    truth_items: list[list[int]],
    cards: list[list[int]],
    mu: Float,
    sd: Float,
    args: argparse.Namespace,
    rule: str,
    rng: np.random.Generator,
) -> Prepared:
    raw = raw_truth(s.x, truth_items)
    cats = simulate(s.x, cards, rule, args.noise, args.lapse, rng)
    return Prepared(
        (raw - mu) / sd, raw, {n: count_matrix(cats, n) for n in LENGTHS}, cats
    )


def tirt_scorer(
    model: Tirt, cov: Float, kappa: float, estimator: str, base: Float
) -> Callable[[Float], Float]:
    if estimator == "map":
        return lambda c: map_estimate(c, model, cov, kappa)[0]
    return lambda c: eap_estimate(c, model, cov, kappa, base)[0]


def mean_over_lengths(score: Callable[[Float], Float], data: Prepared) -> float:
    return float(
        np.mean([profile_r(score(data.counts[n]), data.eta).mean() for n in LENGTHS])
    )


def export_params(
    model: Tirt,
    cov: Float,
    kappa: float,
    estimator: str,
    base: Float,
    min_choices: int,
    meta: dict[str, object],
) -> dict[str, object]:
    params: dict[str, object] = {
        "schema": pkg.SCHEMA_M1,
        "model_id": f"m1-tirt-{estimator}-{date.today():%Y.%m}.0",
        "estimator": estimator,
        "created": date.today().isoformat(),
        "provisional": True,
        "min_choices": min_choices,
        "types": list(TYPES),
        "prior": {"covariance": np.round(cov, 6).tolist(), "scale": kappa},
        "pairs": {
            name: {
                "threshold": round(float(model.gamma[p]), 6),
                "loading_first": round(float(model.load_first[p]), 6),
                "loading_second": round(float(model.load_second[p]), 6),
            }
            for p, name in enumerate(PAIR_NAMES)
        },
        "ratings": {
            TYPES[k]: {
                "loading": round(float(model.load_tap[k]), 6),
                "cuts": [round(float(v), 6) for v in model.cuts[k]],
            }
            for k in range(6)
        },
        "source": meta,
    }
    if estimator == "eap":
        params["eap"] = {"points": base.tolist()}
    return params


def main() -> None:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--truth", choices=("full", "split"), default="full")
    ap.add_argument(
        "--choice-rule",
        choices=("deterministic", "probabilistic"),
        default="deterministic",
    )
    ap.add_argument(
        "--noise",
        type=float,
        default=0.75,
        help="rating noise SD for the probabilistic rule",
    )
    ap.add_argument(
        "--lapse",
        type=float,
        default=0.05,
        help="random-answer rate for the probabilistic rule",
    )
    ap.add_argument(
        "--quick", action="store_true", help="20k/5k/5k subsample, for a smoke run"
    )
    ap.add_argument(
        "--no-export", action="store_true", help="do not write m1_item_params.json"
    )
    ap.add_argument(
        "--tag",
        default="",
        help="name of a sensitivity run: results go to m1_results_<tag>.json and nothing is exported",
    )
    ap.add_argument(
        "--skip-diagnostics",
        action="store_true",
        help="skip DIF, recovery and identification",
    )
    args = ap.parse_args()
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
        datefmt="%H:%M:%S",
    )
    if args.tag and not TAG_PATTERN.fullmatch(args.tag):
        ap.error(
            "--tag must be 1-40 characters: lower-case letters, digits, '-' or '_'"
        )
    results_out = PROCESSED / f"m1_results_{args.tag}.json" if args.tag else RESULTS_OUT

    def rng(tag: int) -> np.random.Generator:
        return np.random.default_rng([args.seed, tag])

    t0 = time.perf_counter()
    train, val, test = (load_split(s) for s in ("train", "val", "test"))
    if args.quick:
        train, val, test = (
            subsample(train, 20_000, rng(90)),
            subsample(val, 5_000, rng(91)),
            subsample(test, 5_000, rng(92)),
        )
    log.info(
        "loaded train %d, val %d, test %d respondents",
        train.x.shape[0],
        val.x.shape[0],
        test.x.shape[0],
    )

    truth_items, cards = item_sets(args.truth)
    raw_tr = raw_truth(train.x, truth_items)
    mu, sd = raw_tr.mean(axis=0), raw_tr.std(axis=0)
    tr = prepare(train, truth_items, cards, mu, sd, args, args.choice_rule, rng(1))
    va = prepare(val, truth_items, cards, mu, sd, args, args.choice_rule, rng(2))
    te = prepare(test, truth_items, cards, mu, sd, args, args.choice_rule, rng(3))
    cov = prior_correlation(tr.eta)
    base = sobol_base(args.seed)
    ceiling = truth_ceiling(train.x, test.x, truth_items, cards, te.eta, te.raw)
    log.info(
        "simulated sessions (%s rule, truth=%s); prior correlations from train",
        args.choice_rule,
        args.truth,
    )

    # Model A parity: the vectorised formula must equal the production scorer.
    k = min(200, test.x.shape[0])
    pkg_theta = np.array(
        [
            [pkg.score(to_events(te.cats[i])[0]).theta[t] for t in TYPES]
            for i in range(k)
        ]
    )
    counts_parity = float(
        np.max(np.abs(pkg_theta - counts_theta(te.counts[N_MAX][:k])))
    )
    log.info(
        "m1-counts parity with rahyaab_scoring.interests.score: max |diff| = %.2e",
        counts_parity,
    )

    # ------------------------------------------------------------------ tuning on VALIDATION only
    tuning: list[dict[str, object]] = []
    best: dict[
        str, tuple[float, float, float]
    ] = {}  # estimator -> (val score, lambda, kappa)
    fitted: dict[float, Tirt] = {}
    for l2 in LAMBDA_GRID:
        fitted[l2] = fit_tirt(tr.counts[N_MAX], tr.eta, l2)
        for kappa in KAPPA_GRID:
            for est in ("map", "eap"):
                v = mean_over_lengths(
                    tirt_scorer(fitted[l2], cov, kappa, est, base), va
                )
                tuning.append(
                    {
                        "model": f"tirt-{est}",
                        "lambda": l2,
                        "kappa": kappa,
                        "val_profile_r": v,
                    }
                )
                log.info(
                    "tune tirt-%s lambda=%g kappa=%g -> val mean profile r %.4f",
                    est,
                    l2,
                    kappa,
                    v,
                )
                if est not in best or v > best[est][0]:
                    best[est] = (v, l2, kappa)
    ridge_alpha: dict[int, float] = {}
    for n in LENGTHS:
        scores = {
            a: float(
                profile_r(
                    fit_ridge(tr.counts[n], n, tr.eta, a).predict(va.counts[n], n),
                    va.eta,
                ).mean()
            )
            for a in ALPHA_GRID
        }
        ridge_alpha[n] = max(scores, key=lambda a: scores[a])
        tuning.extend(
            {"model": "ridge", "n": n, "alpha": a, "val_profile_r": s}
            for a, s in scores.items()
        )
    val_scores = {
        "m1-counts": mean_over_lengths(counts_theta, va),
        "tirt-map": best["map"][0],
        "tirt-eap": best["eap"][0],
        "ridge": float(
            np.mean(
                [
                    profile_r(
                        fit_ridge(tr.counts[n], n, tr.eta, ridge_alpha[n]).predict(
                            va.counts[n], n
                        ),
                        va.eta,
                    ).mean()
                    for n in LENGTHS
                ]
            )
        ),
    }
    winner = (
        "map" if best["map"][0] >= best["eap"][0] else "eap"
    )  # SRS prefers MAP on a tie
    _, lam_w, kappa_w = best[winner]
    model_w = fitted[lam_w]
    log.info(
        "validation means: %s; deployable winner tirt-%s (lambda=%g, kappa=%g)",
        val_scores,
        winner,
        lam_w,
        kappa_w,
    )

    # ------------------------------------------------------------------ TEST, touched once
    scorers: dict[str, Callable[[Float, int], Float]] = {
        "m1-counts": lambda c, n: counts_theta(c),
        "tirt-map": lambda c, n: map_estimate(
            c, fitted[best["map"][1]], cov, best["map"][2]
        )[0],
        "tirt-eap": lambda c, n: eap_estimate(
            c, fitted[best["eap"][1]], cov, best["eap"][2], base
        )[0],
    }
    ridges = {n: fit_ridge(tr.counts[n], n, tr.eta, ridge_alpha[n]) for n in LENGTHS}
    scorers["ridge"] = lambda c, n: ridges[n].predict(c, n)
    test_results: dict[str, dict[str, dict[str, float]]] = {}
    raw_results: dict[str, dict[str, dict[str, float]]] = {}
    per_person: dict[str, dict[int, Float]] = {}
    per_person_raw: dict[str, dict[int, Float]] = {}
    estimates: dict[str, dict[int, Float]] = {}
    batch_ms: dict[str, float] = {}
    for name, fn in scorers.items():
        test_results[name], per_person[name], estimates[name] = {}, {}, {}
        raw_results[name], per_person_raw[name] = {}, {}
        for n in LENGTHS:
            start = time.perf_counter()
            theta_hat = fn(te.counts[n], n)
            if n == 20:
                batch_ms[name] = 1000 * (time.perf_counter() - start) / te.eta.shape[0]
            estimates[name][n] = theta_hat
            per_person[name][n] = profile_r(theta_hat, te.eta)
            test_results[name][str(n)] = summary(theta_hat, te.eta, rng(10))
            test_results[name][str(n)]["profile_r_raw"] = float(
                profile_r(theta_hat, te.raw).mean()
            )
            # Raw-scale comparison: normed estimates mapped back with the TRAIN norms; counts used as they are.
            raw_hat = theta_hat if name == "m1-counts" else mu + sd * theta_hat
            raw_results[name][str(n)] = summary(raw_hat, te.raw, rng(13))
            per_person_raw[name][n] = profile_r(raw_hat, te.raw)
            log.info(
                "TEST %-9s n=%2d profile r %.4f top1 %.3f top3 %.3f",
                name,
                n,
                test_results[name][str(n)]["profile_r"],
                test_results[name][str(n)]["top1"],
                test_results[name][str(n)]["top3_overlap"],
            )
    win_name = f"tirt-{winner}"
    gain = {
        str(n): diff_ci(
            per_person[win_name][n], per_person["m1-counts"][n], rng(11), reps=500
        )
        for n in LENGTHS
    }
    gain_raw = {
        str(n): diff_ci(
            per_person_raw[win_name][n],
            per_person_raw["m1-counts"][n],
            rng(12),
            reps=500,
        )
        for n in LENGTHS
    }
    log.info(
        "raw-scale test profile r at 40 choices: %s",
        {k: round(v[str(N_MAX)]["profile_r"], 4) for k, v in raw_results.items()},
    )

    # ------------------------------------------------------------------ learning curve (winner and ridge, n = 20)
    curve: list[dict[str, float]] = []
    order = rng(20).permutation(tr.eta.shape[0])
    for frac in LEARNING_FRACTIONS:
        idx = order[: max(500, int(frac * order.shape[0]))]
        in_sample = idx[:20_000]
        cov_f = prior_correlation(tr.eta[idx])
        m_f = fit_tirt(tr.counts[N_MAX][idx], tr.eta[idx], lam_w)
        sc = tirt_scorer(m_f, cov_f, kappa_w, winner, base)
        r_f = fit_ridge(tr.counts[20][idx], 20, tr.eta[idx], ridge_alpha[20])
        point = {
            "fraction": frac,
            "n_train": float(idx.shape[0]),
            "tirt_train_r": float(
                profile_r(sc(tr.counts[20][in_sample]), tr.eta[in_sample]).mean()
            ),
            "tirt_val_r": float(profile_r(sc(va.counts[20]), va.eta).mean()),
            "ridge_train_r": float(
                profile_r(
                    r_f.predict(tr.counts[20][in_sample], 20), tr.eta[in_sample]
                ).mean()
            ),
            "ridge_val_r": float(
                profile_r(r_f.predict(va.counts[20], 20), va.eta).mean()
            ),
        }
        curve.append(point)
        log.info("learning curve %s", point)

    # ------------------------------------------------------------------ fairness on TEST
    groups = {
        "male": test.gender == 1,
        "female": test.gender == 2,
        "age 13-17": (test.age >= 13) & (test.age <= 17),
        "age 18+": test.age >= 18,
    }
    fairness: list[dict[str, object]] = []
    for name in ("m1-counts", win_name):
        for n in LENGTHS:
            r = per_person[name][n]
            for g1, g2 in (("male", "female"), ("age 13-17", "age 18+")):
                if groups[g1].sum() < 30 or groups[g2].sum() < 30:
                    continue
                d, lo, hi = diff_ci(r[groups[g1]], r[groups[g2]], rng(30), reps=500)
                fairness.append(
                    {
                        "model": name,
                        "n": n,
                        "groups": f"{g1} vs {g2}",
                        "n1": int(groups[g1].sum()),
                        "n2": int(groups[g2].sum()),
                        "r1": float(r[groups[g1]].mean()),
                        "r2": float(r[groups[g2]].mean()),
                        "diff": d,
                        "ci_low": lo,
                        "ci_high": hi,
                        "flag": abs(d) > FAIRNESS_LIMIT,
                    }
                )

    # ------------------------------------------------------------------ sensitivity: the other choice rule
    other = "probabilistic" if args.choice_rule == "deterministic" else "deterministic"
    te_other = prepare(test, truth_items, cards, mu, sd, args, other, rng(4))
    sensitivity = {
        name: {
            str(n): float(
                profile_r(scorers[name](te_other.counts[n], n), te_other.eta).mean()
            )
            for n in LENGTHS
        }
        for name in scorers
    }

    # ------------------------------------------------------------------ SRS 12.6 simulation diagnostics
    diagnostics: dict[str, Any] = {}
    if not args.skip_diagnostics:
        diagnostics["dif_gender"] = gender_dif(te.counts[N_MAX], te.eta, test.gender)
        recovery_rows, refit = parameter_recovery(
            model_w, tr.eta, tr.cats, lam_w, rng(40)
        )
        n_te = te.eta.shape[0]
        pick = np.sort(rng(41).choice(n_te, min(RECOVERY_PERSONS, n_te), replace=False))
        diagnostics["parameter_recovery"] = {
            "sizes": [int(r["n"]) for r in recovery_rows if r["group"] == "threshold"],
            "reps": RECOVERY_REPS,
            "rows": recovery_rows,
            "persons": person_recovery(
                model_w, refit, cov, kappa_w, te.eta[pick], te.cats[pick], rng(42)
            ),
        }
        diagnostics["identification"] = identification(
            model_w, cov, kappa_w, te.counts[N_MAX], te.eta
        )

    # ------------------------------------------------------------------ readiness and export
    val_win = tirt_scorer(model_w, cov, kappa_w, winner, base)
    val_by_n = {
        n: float(profile_r(val_win(va.counts[n]), va.eta).mean()) for n in LENGTHS
    }
    reaching = [n for n in LENGTHS if val_by_n[n] >= SUCCESS_R]
    # Not reached: fall back to the longest simulated session, never to a shorter one (the report says so).
    min_choices = max(len(PAIRS), reaching[0] if reaching else N_MAX)
    beats_counts = val_scores[win_name] > val_scores["m1-counts"]
    meta: dict[str, object] = {
        "data": "OpenPsychometrics RIASEC 2015-2018 (A-02): online volunteers, mostly adults; not Pakistani teens",
        "truth": args.truth,
        "choice_rule": args.choice_rule,
        "seed": args.seed,
        "n_train": int(tr.eta.shape[0]),
        "lambda": lam_w,
        "val_mean_profile_r": round(val_scores[win_name], 4),
        "note": "pre-calibration from simulated choices; recalibrate on pilot data before any production use",
    }
    params = export_params(model_w, cov, kappa_w, winner, base, min_choices, meta)
    # Train norms, so a later reviewed change can report raw-scale profiles (mean + SD * theta). The package
    # ignores this key today.
    params["norms"] = {
        "mean": [round(float(v), 6) for v in mu],
        "sd": [round(float(v), 6) for v in sd],
        "truth": args.truth,
    }
    exported = False
    if args.tag:
        log.info("tagged run '%s': no parameter file written", args.tag)
    elif beats_counts and not args.no_export and not args.quick:
        PARAMS_OUT.parent.mkdir(parents=True, exist_ok=True)
        PARAMS_OUT.write_text(json.dumps(params, indent=1), encoding="utf-8")
        exported = True
        log.info("wrote %s", PARAMS_OUT.relative_to(ROOT))
    elif not beats_counts:
        log.warning(
            "tirt-%s did not beat m1-counts on validation: no parameter file written",
            winner,
        )

    # ------------------------------------------------------------------ package parity and latency
    pkg_model = pkg.CalibratedInterestModel.from_dict(json.loads(json.dumps(params)))
    k = min(100, test.x.shape[0])
    pkg_est = np.array(
        [
            [
                pkg.estimate(*to_events(te.cats[i]), model=pkg_model).scores.theta[t]
                for t in TYPES
            ]
            for i in range(k)
        ]
    )
    parity = float(np.max(np.abs(pkg_est - estimates[win_name][N_MAX][:k])))
    log.info(
        "package parity (tirt-%s, 40 choices, %d people): max |diff| = %.2e (package rounds to 1e-4)",
        winner,
        k,
        parity,
    )
    latency: dict[str, dict[str, float]] = {}
    timed: list[tuple[str, pkg.CalibratedInterestModel | None]] = [
        ("m1-counts", None),
        (win_name, pkg_model),
    ]
    for n in (20, 40):
        for label, model_arg in timed:
            times: list[float] = []
            for i in range(min(200, test.x.shape[0])):
                ch, ra = to_events(te.cats[i][:n])
                start = time.perf_counter()
                pkg.estimate(ch, ra, model=model_arg)
                times.append(1000 * (time.perf_counter() - start))
            latency.setdefault(label, {})[f"median_ms_{n}"] = statistics.median(times)
            latency[label][f"p95_ms_{n}"] = float(np.percentile(times, 95))

    results = {
        "config": {
            **vars(args),
            "lengths": LENGTHS,
            "lambda_grid": LAMBDA_GRID,
            "kappa_grid": KAPPA_GRID,
            "alpha_grid": ALPHA_GRID,
            "eap_points": EAP_POINTS,
        },
        "data": {
            "train": int(tr.eta.shape[0]),
            "val": int(va.eta.shape[0]),
            "test": int(te.eta.shape[0]),
        },
        "prior_correlation": np.round(cov, 3).tolist(),
        "counts_parity_max_abs": counts_parity,
        "tuning": tuning,
        "validation_mean_profile_r": val_scores,
        "ridge_alpha": {str(n): a for n, a in ridge_alpha.items()},
        "selected": {
            "estimator": win_name,
            "lambda": lam_w,
            "kappa": kappa_w,
            "beats_counts_on_val": beats_counts,
            "val_profile_r_by_n": {str(n): v for n, v in val_by_n.items()},
            "min_choices": min_choices,
            "target_reached": bool(reaching),
        },
        "test": test_results,
        "test_raw_scale": raw_results,
        "truth_ceiling": ceiling,
        "train_norms": {"mean": mu.tolist(), "sd": sd.tolist()},
        "gain_vs_counts": {
            n: {"diff": d, "ci_low": lo, "ci_high": hi}
            for n, (d, lo, hi) in gain.items()
        },
        "gain_vs_counts_raw": {
            n: {"diff": d, "ci_low": lo, "ci_high": hi}
            for n, (d, lo, hi) in gain_raw.items()
        },
        "diagnostics": diagnostics,
        "learning_curve": curve,
        "fairness": fairness,
        "sensitivity": {"rule": other, "test_profile_r": sensitivity},
        "latency": {"package": latency, "batch_ms_per_person_n20": batch_ms},
        "package_parity_max_abs": parity,
        "exported": exported,
        "params_path": str(PARAMS_OUT.relative_to(ROOT)),
        "runtime_s": time.perf_counter() - t0,
    }
    PROCESSED.mkdir(parents=True, exist_ok=True)
    results_out.write_text(
        json.dumps(results, indent=1, default=float), encoding="utf-8"
    )
    log.info("wrote %s in %.0f s", results_out.relative_to(ROOT), results["runtime_s"])


if __name__ == "__main__":
    main()
