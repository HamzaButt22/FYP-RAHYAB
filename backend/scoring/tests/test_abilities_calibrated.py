"""The calibrated M2 scorer (ICAR-informed family parameters) and its fallback to the interim scorer."""

import json
import math
from pathlib import Path
from typing import Any

import pytest

from rahyaab_scoring import abilities
from rahyaab_scoring.abilities import (
    LEVEL_DIFFICULTY,
    MODEL_ID,
    CalibratedAbilityModel,
    FamilyParams,
    Response,
    eap,
    eap_2pl,
    estimate,
    load_item_params,
)


def params(
    a: float = 1.0, levels: list[float] | None = None, families: tuple[str, ...] = ("spatial",)
) -> dict[str, Any]:
    return {
        "schema": abilities.SCHEMA_M2,
        "model_id": "m2-icar-2pl-test",
        "model": "2pl",
        "min_items": abilities.MIN_ITEMS,
        "families": {
            name: {"discrimination": a, "level_difficulty": levels or [-1.5, -0.5, 0.5, 1.5]}
            for name in families
        },
    }


def answers(family: str, levels_correct: list[tuple[int, bool]]) -> list[Response]:
    return [
        Response(f"{family}{i}", family, ok, LEVEL_DIFFICULTY[level])
        for i, (level, ok) in enumerate(levels_correct)
    ]


MIXED = [(1, True), (2, True), (3, False), (2, True), (4, False), (3, True)]


def test_tc_score_26_without_parameters_the_interim_scorer_is_used(tmp_path: Path) -> None:
    assert load_item_params(tmp_path / "absent.json") is None
    rs = answers("SPA", MIXED)
    e = estimate(rs)
    assert e.model_id == MODEL_ID and e.calibrated_families == ()
    assert e.scores == abilities.score(rs)
    shipped = abilities.packaged_model()
    assert abilities.estimate_auto(rs).model_id == (shipped.model_id if shipped else MODEL_ID)


def test_tc_score_26_identity_parameters_reproduce_the_interim_model() -> None:
    """a = 1 and the nominal level points give the same scores as the interim Rasch EAP."""
    rs = answers("SPA", MIXED)
    cal = estimate(rs, CalibratedAbilityModel.from_dict(params()))
    assert cal.calibrated_families == ("spatial",)
    assert cal.scores.families["spatial"] == abilities.score(rs).families["spatial"]
    t1, s1 = eap((LEVEL_DIFFICULTY[lvl], ok) for lvl, ok in MIXED)
    t2, s2 = eap_2pl((1.0, LEVEL_DIFFICULTY[lvl], ok) for lvl, ok in MIXED)
    assert t1 == pytest.approx(t2, abs=1e-9) and s1 == pytest.approx(s2, abs=1e-9)


def test_tc_score_26_calibration_changes_only_the_families_it_covers() -> None:
    rs = [*answers("SPA", MIXED), *answers("NUM", MIXED)]
    model = CalibratedAbilityModel.from_dict(params(a=1.8, levels=[-2.0, -0.8, 0.3, 1.6]))
    e = estimate(rs, model)
    interim = abilities.score(rs)
    assert e.calibrated_families == ("spatial",)
    assert e.scores.families["numerical"] == interim.families["numerical"]  # no ICAR analogue: nominal
    assert e.scores.families["spatial"] != interim.families["spatial"]


def test_tc_score_26_sharper_items_give_a_narrower_posterior() -> None:
    rs = answers("ABS", MIXED)
    flat = estimate(rs, CalibratedAbilityModel.from_dict(params(a=0.6, families=("abstract",))))
    sharp = estimate(rs, CalibratedAbilityModel.from_dict(params(a=2.0, families=("abstract",))))
    assert sharp.scores.families["abstract"].sd < flat.scores.families["abstract"].sd


def test_tc_score_26_nominal_difficulty_maps_onto_the_calibrated_spread() -> None:
    fp = FamilyParams(1.2, (-2.0, -1.0, 0.0, 2.0))
    assert [fp.difficulty(b) for b in (-1.5, -0.5, 0.5, 1.5)] == [-2.0, -1.0, 0.0, 2.0]
    assert fp.difficulty(0.0) == pytest.approx(-0.5)  # an unknown item sits between levels 2 and 3
    assert fp.difficulty(1.0) == pytest.approx(1.0)
    assert fp.difficulty(-9.0) == -2.0 and fp.difficulty(9.0) == 2.0  # clamped, never extrapolated
    assert fp.difficulty(abilities.nominal_difficulty(None, 6)) == 2.0  # Valley's hardest = level 4


def test_tc_score_26_readiness_follows_min_items() -> None:
    model = CalibratedAbilityModel.from_dict({**params(), "min_items": 6})
    assert "spatial" not in estimate(answers("SPA", MIXED[:5]), model).scores.families
    assert "spatial" in estimate(answers("SPA", MIXED), model).scores.families


@pytest.mark.parametrize(
    "broken",
    [
        {"schema": "x"},
        {"model": "3pl"},
        {"min_items": 0},
        {"families": {"spatial": {"discrimination": 0.0, "level_difficulty": [-1, 0, 1, 2]}}},
        {
            "families": {"spatial": {"discrimination": 1.0, "level_difficulty": [0, 0, 1, 2]}}
        },  # not increasing
        {"families": {"spatial": {"discrimination": 1.0, "level_difficulty": [0, 1, 2]}}},
        {"families": {"music": {"discrimination": 1.0, "level_difficulty": [-1, 0, 1, 2]}}},
        {"families": []},
    ],
)
def test_tc_score_26_an_invalid_parameter_file_is_refused(broken: dict[str, Any], tmp_path: Path) -> None:
    bad = {**params(), **broken}
    with pytest.raises((TypeError, ValueError)):
        CalibratedAbilityModel.from_dict(bad)
    path = tmp_path / "bad.json"
    path.write_text(json.dumps(bad), encoding="utf-8")
    with pytest.raises((TypeError, ValueError)):
        load_item_params(path)


def test_tc_score_10_extreme_parameters_stay_finite() -> None:
    model = CalibratedAbilityModel.from_dict(params(a=25.0, levels=[-3.9, -3.8, 3.8, 3.9]))
    s = estimate(answers("SPA", [(4, True)] * 12), model).scores.families["spatial"]
    assert math.isfinite(s.theta) and math.isfinite(s.sd) and -4 <= s.theta <= 4
