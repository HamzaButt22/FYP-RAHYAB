"""Current-group and current-stream fit check with routes (FR-99; EDGE_CASES.md section 3; TC-EDGE-01..04)."""

import json
from pathlib import Path

from rahyaab_scoring import fitcheck, recommend
from rahyaab_scoring.congruence import Fit
from rahyaab_scoring.interests import PAIRS, Choice

FRAMEWORKS = Path(__file__).resolve().parents[3] / "design" / "game" / "frameworks"
STREAMS = json.loads((FRAMEWORKS / "streams.json").read_text(encoding="utf-8"))
SCORING = json.loads((FRAMEWORKS / "scoring.json").read_text(encoding="utf-8"))
COSTLY = {"switch_group_window", "retake_class_9", "additional_subject", "switch_stream_window"}


def play(prefer: str) -> list[Choice]:
    out = []
    for _ in range(2):
        for pair in PAIRS:
            a, b = pair.split("-")
            out.append(Choice(pair, a if prefer.index(a) < prefer.index(b) else b))
    return out


def fits(**values: float) -> list[Fit]:
    """The student's level, best first, as recommend passes it."""
    return sorted((Fit(k, v, {"interest": v}) for k, v in values.items()), key=lambda f: -f.fit)


def check(
    grade: int, group: str, ordered: list[Fit], confidence: str = "medium", board: str | None = "FBISE"
):
    current = Fit(group, 0.6, {"interest": 0.6})
    return fitcheck.check(grade, group, board, ordered, current, confidence, False, STREAMS, SCORING)


def ids(fit: dict) -> list[str]:
    return [r["id"] for r in fit["routes"]]


def test_tc_edge_01_a_group_that_fits_shows_no_route_by_itself() -> None:
    fit = check(
        9, "matric_science_cs", fits(pre_engineering=0.8, ics=0.75, general_science=0.6, pre_medical=0.5)
    )
    assert fit is not None and fit["current_id"] == "matric_science_cs"
    assert fit["show_routes"] == "on_request" and fit["closed_path_id"] is None
    assert [p["stream_id"] for p in fit["open_paths"]] == ["pre_engineering", "ics", "general_science"]
    assert ids(fit)[0] == "stay"  # "See other routes" still lists them, stay first


def test_tc_edge_02_a_better_path_behind_a_closed_door_shows_the_routes() -> None:
    fit = check(
        9, "matric_science_cs", fits(pre_medical=0.85, pre_engineering=0.6, ics=0.55, general_science=0.5)
    )
    assert fit is not None and fit["closed_path_id"] == "pre_medical" and fit["show_routes"] == "auto"
    assert ids(fit) == ["stay", "switch_group_window", "retake_class_9", "alternative_route"]
    for route in fit["routes"]:
        assert {"extra_years", "extra_exams"} <= set(route["cost"]) and route[
            "label_key"
        ] == f"route.{route['id']}"
    switch = fit["routes"][1]
    assert (
        switch["verified"] and switch["source_url"] and switch["last_verified"]
    )  # FBISE's rule, with source
    assert fit["routes"][2]["cost"]["extra_years"] == 1


def test_tc_edge_02_an_unchecked_board_says_check_with_your_board() -> None:
    fit = check(9, "matric_science_cs", fits(pre_medical=0.85, ics=0.6), board="SINDH")
    assert fit is not None
    switch = next(r for r in fit["routes"] if r["id"] == "switch_group_window")
    assert switch["verified"] is False and switch["source_url"] is None
    assert (
        check(9, "matric_science_cs", fits(pre_medical=0.85, ics=0.6), board=None)["routes"][1]["verified"]
        is False
    )


def test_tc_edge_03_anti_push_low_confidence_or_a_small_gap_keeps_routes_on_request() -> None:
    order = fits(pre_medical=0.85, pre_engineering=0.6, ics=0.55)
    assert check(9, "matric_science_cs", order, confidence="low")["show_routes"] == "on_request"
    close = fits(pre_medical=0.7, pre_engineering=0.6, ics=0.55)  # gap 0.10 < delta_route 0.15
    fit = check(9, "matric_science_cs", close)
    assert fit["show_routes"] == "on_request" and fit["closed_path_id"] == "pre_medical"


def test_tc_edge_04_after_the_window_there_is_no_switch_now() -> None:
    fit = check(10, "matric_science_cs", fits(pre_medical=0.85, pre_engineering=0.6, ics=0.55))
    assert fit is not None and fit["show_routes"] == "auto"
    assert "switch_group_window" not in ids(fit) and "retake_class_9" in ids(fit)
    assert "additional_subject" not in ids(
        fit
    )  # verified only at Intermediate level (streams.json scope_note)


def test_class_11_12_a_stream_that_closes_medicine() -> None:
    order = fits(medicine=0.85, engineering=0.6, computer_science=0.55, natural_sciences=0.5)
    fit = check(11, "pre_engineering", order)
    assert fit is not None and fit["closed_path_id"] == "medicine" and fit["show_routes"] == "auto"
    assert ids(fit) == ["stay", "additional_subject", "switch_stream_window", "alternative_route"]
    assert "switch_stream_window" not in ids(check(12, "pre_engineering", order))
    assert check(11, "pre_medical", order)["closed_path_id"] is None  # medicine is open from Pre-Medical


def test_no_fit_check_without_a_known_group_or_in_class_8() -> None:
    order = fits(pre_medical=0.8, ics=0.6)
    assert check(9, "not_sure", order) is None
    assert fitcheck.check(9, None, "FBISE", order, None, "medium", False, STREAMS, SCORING) is None
    assert check(8, "matric_science_cs", order) is None


def test_the_result_carries_the_fit_check_and_it_changes_the_hash_only_through_the_group() -> None:
    choices = play("ISRCEA")
    cs = recommend.recommend(
        choices,
        recommend.Context(grade=9, weeks_played=4, current_group="matric_science_cs", board="FBISE"),
        STREAMS,
        SCORING,
    )
    fit = cs.features["current_fit"]
    assert fit["current_id"] == "matric_science_cs" and fit["routes"][0]["id"] == "stay"
    assert len(fit["open_paths"]) == 3 and "pre_medical" not in {p["stream_id"] for p in fit["open_paths"]}
    plain = recommend.recommend(choices, recommend.Context(grade=9, weeks_played=4), STREAMS, SCORING)
    assert "current_fit" not in plain.features


def test_an_unverified_rule_is_never_a_closed_door_only_check_with_your_school() -> None:
    order = fits(pre_engineering=0.85, ics=0.8, fa_humanities=0.6, icom=0.55)
    fit = check(9, "matric_humanities", order)
    assert fit is not None and fit["closed_path_id"] is None and fit["check_path_id"] == "pre_engineering"
    assert fit["show_routes"] == "on_request"  # never pushed on an unverified rule
    assert [p["stream_id"] for p in fit["open_paths"]] == ["fa_humanities", "icom"]
    tech = check(9, "matric_technical", fits(pre_medical=0.9, dae=0.6))
    assert tech["closed_path_id"] is None and tech["check_path_id"] == "pre_medical"  # Biology not assumed


def test_tc_score_20_punjab_matric_tech_groups_in_the_fit_check() -> None:
    fashion = check(
        9, "matric_tech_fashion", fits(pre_medical=0.9, fa_humanities=0.6, icom=0.5), board="PUNJAB"
    )
    assert fashion is not None and fashion["closed_path_id"] == "pre_medical"  # no Biology at all
    assert [p["stream_id"] for p in fashion["open_paths"]] == ["fa_humanities", "icom"]
    health = check(9, "matric_tech_health", fits(pre_medical=0.9, fa_humanities=0.6), board="PUNJAB")
    assert health is not None and health["closed_path_id"] is None
    assert health["check_path_id"] == "pre_medical" and health["show_routes"] == "on_request"

    trade = check(9, "matric_tech_trade", fits(pre_medical=0.9, dae=0.7, icom=0.5), board="AJK")
    assert trade is not None and trade["closed_path_id"] == "pre_medical"  # General Science only
