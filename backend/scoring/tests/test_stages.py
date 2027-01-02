"""What each class is shown (stages.py; docs/CLASS_WISE_RECOMMENDATIONS.md). SC-01 to SC-11 are the
scenarios of the class-wise task; the API versions are in backend/api/tests/test_stages_api.py."""

import json
import re
from pathlib import Path
from typing import Any

import pytest

from rahyaab_scoring import interests, recommend, stages

FRAMEWORKS = Path(__file__).resolve().parents[3] / "design" / "game" / "frameworks"


def read(name: str) -> dict[str, Any]:
    return json.loads((FRAMEWORKS / name).read_text(encoding="utf-8"))


STREAMS, SCORING, STAGES, COURSES = (read(f"{n}.json") for n in ("streams", "scoring", "stages", "courses"))
FIELDS = {p["id"] for p in STREAMS["by_class"]["11-12"]["paths"]}
AREAS = {a["id"] for a in STAGES["areas"]}
COMPUTING, MEDICAL, CREATIVE = "CIRESA", "ISRCEA", "ASEICR"  # favourite type first
OUT_OF_SCOPE = re.compile(r"universit|degree|admission|merit|mdcat|ecat|entry.?test", re.IGNORECASE)


def guide(
    prefer: str,
    grade: int,
    group: str | None = None,
    board: str | None = "FBISE",
    situation: str | None = None,
    **history: Any,
) -> recommend.Result:
    picks = []
    for pair in [*interests.PAIRS, *interests.PAIRS]:
        a, b = pair.split("-")
        picks.append(interests.Choice(pair, a if prefer.index(a) < prefer.index(b) else b))
    context = recommend.Context(grade, board, group, weeks_played=4, situation=situation)
    return stages.guide(picks, context, STREAMS, SCORING, STAGES, COURSES, history=stages.History(**history))


def ids(cards: list[dict[str, Any]]) -> list[str]:
    return [c["stream_id"] for c in cards]


def extra(r: recommend.Result) -> dict[str, Any]:
    return r.features["guidance"]


def topics(r: recommend.Result) -> list[str]:
    return [c["topic"] for c in extra(r)["courses"]]


def test_sc_01_class_8_sees_broad_areas_and_nothing_is_decided() -> None:
    r = guide(COMPUTING, 8)
    assert r.mode == "explore" and ids(r.ranked)[0] == "area_technology" and set(ids(r.ranked)) <= AREAS
    assert all(c["academic"]["code"] == "explore" and c["plan_b"] == [] for c in r.ranked)
    assert {c["kind"] for c in extra(r)["related"]} == {"group"}  # subjects to try, each to be asked about
    assert all(c["academic"]["state"] == "verify" for c in extra(r)["related"])
    assert extra(r)["courses"] and all(c["level"] == "beginner" for c in extra(r)["courses"])


def test_sc_02_class_9_gets_subject_groups_and_what_a_change_means() -> None:
    new = guide(COMPUTING, 9)
    assert new.mode == "matric" and ids(new.ranked)[0] == "matric_science_cs"
    assert all(c["academic"]["code"] == "ask_school" for c in new.ranked)  # never "every school has it"
    r = guide(COMPUTING, 9, "matric_science_bio")
    by_id = {c["stream_id"]: c for c in r.ranked}
    assert by_id["matric_science_cs"]["academic"]["state"] == "change_needed"
    assert by_id["matric_science_bio"]["academic"]["state"] == "current"
    assert by_id["matric_science_cs"]["continuity"] == {"code": "group_change", "verified": True}
    sindh = guide(COMPUTING, 9, "matric_science_bio", board="SINDH")  # no rule found for this board
    assert sindh.ranked[0]["continuity"] == {"code": "group_change", "verified": False}
    assert not any(i.startswith("matric_tech_") for i in ids(sindh.ranked))  # other boards' groups


def test_sc_03_class_10_streams_fit_the_matric_group_not_only_the_interest() -> None:
    bio = guide(MEDICAL, 10, "matric_science_bio")
    assert bio.mode == "inter" and ids(bio.ranked)[0] == "pre_medical"
    assert bio.ranked[0]["academic"] == {"state": "open", "code": "entry_met"}
    cs = guide(MEDICAL, 10, "matric_science_cs")  # the same interests without Biology
    assert "pre_medical" not in ids(cs.ranked)
    other = {c["stream_id"]: c for c in extra(cs)["alternatives"]}["pre_medical"]
    assert other["academic"] == {"state": "not_practical", "code": "needs_biology"}
    assert other["continuity"]["code"] == "repeat_year"
    assert all("pre_medical" not in c["plan_b"] for c in cs.ranked)
    arts = guide(COMPUTING, 10, "matric_humanities")
    assert not {"ics", "pre_engineering", "pre_medical"} & set(ids(arts.ranked))
    unsure = {c["stream_id"]: c for c in extra(arts)["alternatives"]}["ics"]
    assert unsure["academic"]["state"] == "verify"  # that rule has no official source: ask, never "closed"


def test_sc_04_a_returning_class_11_student_is_read_from_what_they_really_chose() -> None:
    earlier = [{"grade": 10, "suggested": ["ics", "dae", "pre_engineering"], "top_interests": ["C", "I"]}]
    r = guide(COMPUTING, 11, "pre_medical", previous_group="matric_science_bio", earlier=earlier)
    p = extra(r)["progress"]
    assert p["suggested"] == ["ics", "dae", "pre_engineering"] and p["chosen"] == "pre_medical"
    assert p["match"] == "different" and p["previous_group"] == "matric_science_bio"
    assert r.ranked[0]["stream_id"] == "pre_medical"  # the stream they are in, not the one suggested


def test_sc_05_a_new_class_11_student_starts_from_their_own_stream() -> None:
    r = guide(COMPUTING, 11, "ics")
    assert r.mode == "continue" and r.ranked[0]["stream_id"] == "ics"
    assert r.ranked[0]["academic"]["state"] == "current" and r.ranked[0]["continuity"]["code"] == "same_path"
    assert extra(r)["progress"] is None and extra(r)["missing"] == ["previous_group"]


def test_sc_06_pre_medical_with_computing_interest_is_not_told_to_switch() -> None:
    r = guide(COMPUTING, 11, "pre_medical", previous_group="matric_science_bio")
    assert ids(r.ranked)[:2] == ["pre_medical", "area_technology"] and "ics" not in ids(r.ranked)
    assert r.ranked[1]["academic"]["code"] == "alongside"
    assert r.ranked[1]["continuity"]["code"] == "no_change"
    assert {"python_basics", "data_analysis", "bioinformatics_intro"} <= set(topics(r))
    assert {"field_bioinformatics", "field_computational_biology"} <= set(ids(extra(r)["related"]))
    ics = {c["stream_id"]: c for c in extra(r)["alternatives"]}["ics"]  # an option to check, no more
    assert ics["academic"]["state"] == "change_needed"
    assert ics["continuity"] == {"code": "stream_change", "verified": False}


def test_a_stream_change_says_when_earlier_subjects_do_not_fit() -> None:
    r = guide(MEDICAL, 11, "ics", previous_group="matric_science_cs")
    medical = {c["stream_id"]: c for c in extra(r)["alternatives"]}["pre_medical"]
    assert medical["academic"]["code"] == "needs_biology"
    unknown = guide(MEDICAL, 11, "ics")
    medical = {c["stream_id"]: c for c in extra(unknown)["alternatives"]}["pre_medical"]
    assert medical["academic"]["code"] == "group_unknown"  # not known is not "yes"


@pytest.mark.parametrize(
    ("prefer", "group", "expected"),
    [
        (COMPUTING, "pre_medical", {"python_basics", "data_analysis"}),
        (MEDICAL, "pre_medical", {"genetics_basics", "biotechnology_fundamentals"}),
        ("RICESA", "pre_engineering", {"cad_fundamentals", "robotics_basics"}),
        (COMPUTING, "ics", {"web_development", "python_basics", "database_fundamentals"}),
        ("ECISRA", "icom", {"financial_literacy", "excel_basics", "digital_marketing"}),
        (CREATIVE, "fa_humanities", {"content_writing", "digital_media", "graphic_design"}),
    ],
)
def test_sc_07_class_12_gets_a_summary_and_courses(prefer: str, group: str, expected: set[str]) -> None:
    r = guide(prefer, 12, group)
    assert r.mode == "summary" and set(ids(r.ranked)) <= AREAS
    assert expected <= set(topics(r))
    assert extra(r)["alternatives"] == [] and r.features.get("current_fit") is None


@pytest.mark.parametrize("grade", [11, 12])
@pytest.mark.parametrize("prefer", [COMPUTING, MEDICAL, CREATIVE, "ECISRA", "RICESA", "SAIREC"])
def test_sc_08_no_university_field_degree_or_admission_rule_from_class_11_on(grade: int, prefer: str) -> None:
    by_course = {c["id"]: c for c in COURSES["courses"]}
    for group in [None, *(p["id"] for p in STREAMS["by_class"]["9-10"]["paths"])]:
        r = guide(prefer, grade, group)
        shown = [*r.ranked, *extra(r)["related"], *extra(r)["alternatives"]]
        assert not FIELDS & set(ids(shown))
        assert r.rules_applied == [] and all(not c.get("doors") for c in shown)
        assert not any(x["code"] == "keeps_doors_open" for c in shown for x in c["reasons"])
        assert not OUT_OF_SCOPE.search(json.dumps([r.ranked, extra(r)]))
        taught = [by_course[c["id"]] for t in extra(r)["courses"] for c in t["courses"]]
        assert all(c["level"] <= 2 for c in taught)


def test_sc_09_missing_history_is_said_never_guessed() -> None:
    for grade in (11, 12):
        r = guide(MEDICAL, grade, None, board=None)
        assert extra(r)["missing"] == ["board", "current_group", "previous_group"]
        assert extra(r)["progress"] is None and extra(r)["alternatives"] == []
        assert all(c["academic"] == {"state": "verify", "code": "stream_unknown"} for c in r.ranked)
    r = guide(MEDICAL, 10)
    assert r.ranked[0]["academic"] == {"state": "verify", "code": "group_unknown"}


def test_sc_10_changed_interests_change_the_result_and_name_what_is_new() -> None:
    earlier = [{"grade": 10, "suggested": ["pre_medical"], "top_interests": ["I", "S"]}]
    before = guide(MEDICAL, 11, "pre_medical", earlier=earlier)
    after = guide(COMPUTING, 11, "pre_medical", earlier=earlier)
    assert ids(before.ranked) != ids(after.ranked) and before.input_hash != after.input_hash
    assert extra(before)["progress"]["interests_new"] == []
    assert extra(after)["progress"]["interests_new"] == ["C"]
    assert extra(after)["progress"]["interests_before"] == ["I", "S"]


def test_sc_11_a_suggestion_is_never_read_as_a_choice() -> None:
    earlier = [{"grade": 10, "suggested": ["ics"], "top_interests": ["C", "I"]}]
    r = guide(COMPUTING, 11, None, earlier=earlier)
    p = extra(r)["progress"]
    assert p["match"] == "unknown" and p["chosen"] is None and "current_group" in extra(r)["missing"]
    assert "ics" not in ids(r.ranked)  # suggested once, but the student never said they took it
    same = guide(COMPUTING, 11, "ics", earlier=earlier)
    assert extra(same)["progress"]["match"] == "suggested"


def test_class_11_results_are_not_counted_as_suggestions_of_a_stream() -> None:
    earlier = [{"grade": 11, "suggested": ["pre_medical"], "top_interests": ["I", "S"]}]
    p = extra(guide(MEDICAL, 12, "pre_medical", earlier=earlier))["progress"]
    assert p["suggested"] == [] and p["match"] == "unknown" and p["from_grade"] == 11


def test_an_o_level_student_keeps_the_a_level_bundles() -> None:
    r = guide(MEDICAL, 10, "o_level")
    assert r.mode == "alevel" and all(i.startswith("a_level_") for i in ids(r.ranked))
    a_level = guide(COMPUTING, 11, "a_level_medical")
    assert a_level.ranked[0]["stream_id"] == "a_level_medical"
    assert all(i.startswith("a_level_") for i in ids(extra(a_level)["alternatives"]))


def test_the_same_inputs_give_the_same_hash_and_history_is_part_of_it() -> None:
    a = guide(MEDICAL, 11, "pre_medical", previous_group="matric_science_bio")
    assert a.input_hash == guide(MEDICAL, 11, "pre_medical", previous_group="matric_science_bio").input_hash
    assert a.input_hash != guide(MEDICAL, 11, "pre_medical").input_hash


def test_the_evidence_rules_still_hold_for_every_class() -> None:
    for grade in range(8, 13):
        with pytest.raises(recommend.InsufficientEvidence):
            stages.guide([], recommend.Context(grade, weeks_played=4), STREAMS, SCORING, STAGES, COURSES)
    with pytest.raises(recommend.NotSupported):
        stages.guide([], recommend.Context(7, weeks_played=4), STREAMS, SCORING, STAGES, COURSES)


def test_every_class_group_and_board_gives_three_different_cards() -> None:
    for grade in range(8, 13):
        level = {9: "8", 10: "8", 11: "9-10", 12: "9-10"}.get(grade)
        groups = [p["id"] for p in STREAMS["by_class"][level]["paths"]] if level else []
        for group in [None, "o_level", *groups]:
            for board in ("FBISE", "PUNJAB", "CAMBRIDGE", None):
                r = guide(CREATIVE, grade, group, board)
                assert len(set(ids(r.ranked))) == 3, (grade, group, board)
                assert all(c["reasons"] for c in r.ranked)
