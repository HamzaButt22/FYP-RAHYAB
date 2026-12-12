"""The calibrated M1 scorer (Thurstonian IRT, MAP and EAP) and its fallback to m1-counts.

Parameters here are small hand-made sets, so the tests never depend on the experiment's output file.
"""

import json
import math
from pathlib import Path
from typing import Any

import pytest

from rahyaab_scoring import interests
from rahyaab_scoring.interests import (
    MODEL_ID,
    PAIRS,
    RIASEC,
    CalibratedInterestModel,
    Choice,
    Rating,
    estimate,
    load_item_params,
)


def params(estimator: str = "map", min_choices: int = 15, correlated: bool = False) -> dict[str, Any]:
    cov = [[1.0 if i == j else (0.3 if correlated else 0.0) for j in range(6)] for i in range(6)]
    return {
        "schema": interests.SCHEMA_M1,
        "model_id": f"m1-tirt-{estimator}-test",
        "estimator": estimator,
        "min_choices": min_choices,
        "types": list(RIASEC),
        "prior": {"covariance": cov, "scale": 1.0},
        "pairs": {p: {"threshold": 0.0, "loading_first": 0.8, "loading_second": 0.8} for p in PAIRS},
        "ratings": {t: {"loading": 1.0, "cuts": [-0.5, 0.5]} for t in RIASEC},
    }


def model(**kwargs: Any) -> CalibratedInterestModel:
    return CalibratedInterestModel.from_dict(params(**kwargs))


def play(prefer: str, rounds: int = 2) -> list[Choice]:
    """Every pair `rounds` times; the type earlier in `prefer` always wins."""
    out = []
    for _ in range(rounds):
        for pair in PAIRS:
            a, b = pair.split("-")
            out.append(Choice(pair, a if prefer.index(a) < prefer.index(b) else b))
    return out


def order(theta: dict[str, float]) -> str:
    return "".join(sorted(theta, key=lambda t: -theta[t]))


# ---------------------------------------------------------------------------------------------- fallback
def test_tc_score_23_without_parameters_the_count_scorer_is_used(tmp_path: Path) -> None:
    assert load_item_params(tmp_path / "absent.json") is None
    choices = play("IRCSEA")
    e = estimate(choices)
    assert e.model_id == MODEL_ID and e.estimator == "counts" and e.provisional
    assert e.scores == interests.score(choices)  # identical to the production scorer
    assert e.ready and e.min_choices == interests.COUNTS_MIN_CHOICES
    assert not estimate(play("IRCSEA", rounds=1)[:10]).ready  # coverage below 80%


def test_tc_score_23_estimate_auto_never_fails() -> None:
    e = interests.estimate_auto(play("SAIECR"))
    shipped = interests.packaged_model()
    assert e.model_id == (shipped.model_id if shipped else MODEL_ID)
    assert all(math.isfinite(v) for v in e.scores.theta.values())


def test_tc_score_23_a_parameter_file_round_trips(tmp_path: Path) -> None:
    path = tmp_path / "m1_item_params.json"
    path.write_text(json.dumps(params()), encoding="utf-8")
    loaded = load_item_params(path)
    assert loaded is not None and loaded == model()


@pytest.mark.parametrize(
    "broken",
    [
        {"schema": "something-else"},
        {"estimator": "mle"},
        {"min_choices": 0},
        {"min_choices": True},
        {"types": list("RIASCE")},
        {"prior": {"covariance": [[1.0] * 6 for _ in range(6)], "scale": 1.0}},  # not positive definite
        {"prior": {"covariance": [[1.0, 0.0], [0.0, 1.0]], "scale": 1.0}},  # wrong size
        {"prior": {"covariance": [[1.0 if i == j else 0.0 for j in range(6)] for i in range(6)], "scale": 0}},
        {"pairs": {}},
        {"ratings": {t: {"loading": 1.0, "cuts": [0.5, -0.5]} for t in RIASEC}},  # cuts out of order
        {"ratings": {t: {"loading": "high", "cuts": [-0.5, 0.5]} for t in RIASEC}},
    ],
)
def test_tc_score_23_an_invalid_parameter_file_is_refused(broken: dict[str, Any], tmp_path: Path) -> None:
    bad = {**params(), **broken}
    with pytest.raises((TypeError, ValueError)):
        CalibratedInterestModel.from_dict(bad)
    path = tmp_path / "bad.json"
    path.write_text(json.dumps(bad), encoding="utf-8")
    with pytest.raises((TypeError, ValueError)):
        load_item_params(path)  # present but broken: fail loudly, never fall back silently


# ------------------------------------------------------------------------------------------- calibrated
def test_tc_score_24_preferred_types_score_higher() -> None:
    e = estimate(play("IRCSEA"), model=model(estimator="map"))
    assert e.estimator == "map" and e.model_id == "m1-tirt-map-test" and e.provisional
    assert order(e.scores.theta) == "IRCSEA"
    assert all(0 < s < 1 for s in e.scores.se.values())  # the prior caps the uncertainty at 1


def test_tc_score_24_eap_finds_the_clear_top_and_bottom() -> None:
    """EAP averages over 2,048 fixed points, so neighbours may swap; the clear ends may not."""
    e = estimate(play("IRCSEA"), model=model(estimator="eap"))
    assert e.estimator == "eap" and e.model_id == "m1-tirt-eap-test"
    ranked = order(e.scores.theta)
    assert ranked[0] == "I" and ranked[-1] == "A"
    assert all(0 < s < 1.2 for s in e.scores.se.values())


def test_tc_score_24_map_and_eap_agree_closely() -> None:
    choices = [*play("AESIRC"), Choice("A-S", "S"), Choice("R-C", "C")]
    taps = [Rating("A", 2), Rating("C", 0), Rating("S", 1)]
    m = estimate(choices, taps, model(estimator="map", correlated=True)).scores
    e = estimate(choices, taps, model(estimator="eap", correlated=True)).scores
    for t in RIASEC:
        assert m.theta[t] == pytest.approx(e.theta[t], abs=0.25)  # Monte-Carlo error of a 2,048-point EAP
        assert m.se[t] == pytest.approx(e.se[t], abs=0.20)  # Laplace SD vs sampled SD on sparse data


def test_tc_score_24_map_is_the_posterior_mode() -> None:
    """At the MAP no small move in any direction raises the log posterior."""
    cal = model(correlated=True)
    choices = play("SEAICR", rounds=1)
    taps = [Rating("S", 2), Rating("R", 0)]
    theta = estimate(choices, taps, cal).scores.theta
    evidence, _, _ = interests._evidence(choices, taps, cal)
    best = [theta[t] for t in RIASEC]
    top = interests._log_posterior(best, evidence, cal.prior_precision)
    for k in range(6):
        for h in (-1e-3, 1e-3):
            moved = [v + (h if i == k else 0.0) for i, v in enumerate(best)]
            assert interests._log_posterior(moved, evidence, cal.prior_precision) <= top + 1e-6


def test_tc_score_24_taps_move_their_type() -> None:
    cal = model()
    base = estimate(play("RIASEC"), model=cal).scores.theta["C"]
    loved = estimate(play("RIASEC"), [Rating("C", 2)] * 4, cal).scores.theta["C"]
    disliked = estimate(play("RIASEC"), [Rating("C", 0)] * 4, cal).scores.theta["C"]
    assert disliked < base < loved


def test_tc_score_25_readiness_needs_enough_choices_and_all_six_types() -> None:
    cal = model(min_choices=15)
    assert estimate(play("IRCSEA", rounds=1), model=cal).ready  # 15 choices, all types
    assert not estimate(play("IRCSEA", rounds=1)[:14], model=cal).ready
    only_two = [Choice("R-I", "R")] * 20
    assert not estimate(only_two, model=cal).ready  # enough answers, but four types never seen
    taps = [Rating(t, 1) for t in RIASEC] * 3
    assert estimate([], taps, cal).ready  # 18 taps over all six types count as evidence


def test_tc_score_10_degenerate_and_malformed_input() -> None:
    cal = model()
    empty = estimate([], model=cal)
    assert empty.scores.theta == dict.fromkeys(RIASEC, 0.0) and not empty.ready
    junk_choices = [Choice("R-R", "R"), Choice("R-X", "R"), Choice("R-S", "A")]
    junk_taps = [Rating("X", 2), Rating("R", 5), Rating("R", -1), Rating("R", True)]
    junk = estimate(junk_choices, junk_taps, cal)
    assert junk.scores.choices == 0 and junk.scores.theta == empty.scores.theta
    one_sided = estimate([Choice("R-I", "R")] * 200, model=cal)
    assert all(math.isfinite(v) for v in (*one_sided.scores.theta.values(), *one_sided.scores.se.values()))


@pytest.mark.parametrize("estimator", ["map", "eap"])
def test_tc_score_01_calibrated_scores_are_reproducible(estimator: str) -> None:
    choices = list(reversed(play("CSERIA")))
    taps = [Rating("E", 2), Rating("A", 0)]
    first = estimate(choices, taps, model(estimator=estimator))
    again = estimate(list(reversed(choices)), list(reversed(taps)), model(estimator=estimator))
    assert first == again  # answer order and a fresh model object change nothing
