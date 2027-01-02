"""The class stages through the real API and database: profile, academic history, results, the family report
and the teacher's review (docs/CLASS_WISE_RECOMMENDATIONS.md). SC-..: the scenarios of the class-wise task."""

import json
import re
from typing import Any

import pytest
from fastapi.testclient import TestClient
from rahyaab_scoring import stages
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError, InternalError
from support import World
from test_results import Student, choices

from rahyaab_api import guidance
from rahyaab_api.routers import parent, results

COMPUTING, MEDICAL = "CIRESA", "ISRCEA"
OUT_OF_SCOPE = re.compile(r"universit|degree|admission|merit|mdcat|ecat|entry test|mbbs", re.I)


def patch(s: Student, **body: Any) -> Any:
    return s.api.patch("/v1/me/profile", headers=s.headers, json=body)


def set_up(api: TestClient, world: World, pack: str, grade: int, prefer: str, **details: Any) -> Student:
    s = Student(api, world, pack, grade=grade)
    if details:
        r = patch(s, **details)
        assert r.status_code == 200, r.text
    s.play_weeks(choices(prefer))
    return s


def result(s: Student) -> dict[str, Any]:
    r = s.compute()
    assert r.status_code == 200, r.text
    return r.json()


def ids(cards: list[dict[str, Any]]) -> list[str]:
    return [c["stream_id"] for c in cards]


def records(world: World, s: Student) -> list[tuple[int, str | None, str]]:
    with world.admin.connect() as conn:
        rows = conn.execute(
            text("SELECT grade, study_group, source FROM academic_record WHERE student_id = :s ORDER BY id"),
            {"s": s.id},
        ).all()
    return [(r.grade, r.study_group, r.source) for r in rows]


def test_sc_04_11_a_student_followed_from_class_8_to_12(api: TestClient, world: World, pack: str) -> None:
    s = set_up(api, world, pack, 8, COMPUTING)
    eight = result(s)
    assert ids(eight["ranked"])[0] == "area_technology" and eight["guidance"]["progress"] is None

    assert patch(s, grade=9, current_group="matric_science_bio").status_code == 200
    nine = result(s)  # suggested Computer Science, chose Biology
    p = nine["guidance"]["progress"]
    assert "matric_science_cs" in p["suggested"] and p["chosen"] == "matric_science_bio"
    assert p["from_grade"] == 8

    assert patch(s, grade=10).json()["current_group"] == "matric_science_bio"  # the group carries on
    ten = result(s)
    assert ids(ten["ranked"])[0] == "ics" and "pre_medical" not in ids(ten["ranked"])

    moved = patch(s, grade=11, current_group="pre_medical").json()
    assert moved["previous_group"] == "matric_science_bio"  # not lost when the class changed
    eleven = result(s)
    p = eleven["guidance"]["progress"]
    assert "ics" in p["suggested"] and p["chosen"] == "pre_medical" and p["match"] == "different"
    assert ids(eleven["ranked"])[:2] == ["pre_medical", "area_technology"]

    assert patch(s, grade=12).json()["current_group"] == "pre_medical"
    twelve = result(s)
    assert twelve["mode"] == "summary" and twelve["guidance"]["progress"]["from_grade"] == 11
    assert twelve["guidance"]["alternatives"] == [] and twelve["current_fit"] is None
    assert world.scalar("SELECT count(*) FROM recommendation WHERE student_id = :s", s=s.id) == 5
    assert [(g, grp) for g, grp, _ in records(world, s)] == [
        (8, None),
        (9, "matric_science_bio"),
        (10, "matric_science_bio"),
        (11, "pre_medical"),
        (12, "pre_medical"),
    ]
    assert result(s)["id"] == twelve["id"]  # asking again changes nothing


def test_sc_05_06_a_new_class_11_student_can_say_what_they_studied_before(
    api: TestClient, world: World, pack: str
) -> None:
    s = set_up(api, world, pack, 11, COMPUTING, current_group="pre_medical")
    first = result(s)
    assert first["guidance"]["missing"] == ["previous_group"] and first["guidance"]["progress"] is None
    assert patch(s, previous_group="matric_science_bio").json()["previous_group"] == "matric_science_bio"
    second = result(s)
    assert second["id"] != first["id"] and second["guidance"]["missing"] == []
    assert ids(second["ranked"])[0] == "pre_medical"
    topics = {c["topic"] for c in second["guidance"]["courses"]}
    assert {"python_basics", "data_analysis", "bioinformatics_intro"} <= topics
    ics = next(c for c in second["guidance"]["alternatives"] if c["stream_id"] == "ics")
    assert ics["academic"] == {"state": "change_needed", "code": "entry_met"}
    assert ics["continuity"] == {"code": "stream_change", "verified": False}
    assert second["current_fit"]["check_path_id"] == "ics" and second["current_fit"]["open_paths"] == []
    assert (10, "matric_science_bio", "recalled") in records(world, s)
    assert patch(s, previous_group=None).json()["previous_group"] is None  # taken back


@pytest.mark.parametrize(
    ("grade", "group"), [(10, "matric_science_bio"), (11, "pre_medical"), (12, "made_up")]
)
def test_a_previous_group_is_a_matric_group_of_a_class_11_12_student(
    api: TestClient, world: World, pack: str, grade: int, group: str
) -> None:
    r = patch(Student(api, world, pack, grade=grade), previous_group=group)
    assert r.status_code == 422 and r.json()["errors"][0]["field"] == "previous_group"


def test_sc_09_a_class_12_student_with_no_history_still_gets_an_honest_result(
    api: TestClient, world: World, pack: str
) -> None:
    body = result(set_up(api, world, pack, 12, MEDICAL))
    assert body["guidance"]["missing"] == ["current_group", "previous_group"]
    assert all(c["academic"]["code"] == "stream_unknown" for c in body["ranked"])


def test_sc_10_new_answers_make_a_new_result_and_the_old_one_stays(
    api: TestClient, world: World, pack: str
) -> None:
    s = set_up(api, world, pack, 10, MEDICAL, current_group="matric_science_bio")
    before = result(s)
    assert ids(before["ranked"])[0] == "pre_medical"
    for _ in range(3):  # played again, with other tastes
        s.play(choices(COMPUTING), week=4)
    patch(s, grade=11, current_group="pre_medical")
    after = result(s)
    assert "area_technology" in ids(after["ranked"]) and after["guidance"]["progress"]["interests_new"]
    stored = world.scalar("SELECT ranked FROM recommendation WHERE id = :i", i=before["id"])
    assert ids(stored) == ids(before["ranked"])


def test_academic_records_cannot_be_rewritten_and_leave_with_the_student(
    api: TestClient, world: World, pack: str
) -> None:
    s = Student(api, world, pack, grade=10)
    patch(s, current_group="matric_science_cs")
    patch(s, current_group="matric_science_cs")  # nothing new to remember
    assert records(world, s) == [(10, None, "profile"), (10, "matric_science_cs", "profile")]
    with pytest.raises((InternalError, DBAPIError)), world.admin.begin() as conn:
        conn.execute(text("UPDATE academic_record SET study_group = 'x' WHERE student_id = :s"), {"s": s.id})
    with world.admin.begin() as conn:
        conn.execute(text("DELETE FROM student WHERE id = :s"), {"s": s.id})
    assert records(world, s) == []


def test_results_from_before_the_stages_still_count_as_history() -> None:
    class Old:
        def __init__(self, names: list[str], theta: dict[str, float]) -> None:
            self.ranked = [{"stream_id": n} for n in names]
            self.features = {"theta": theta}

    theta = {t: float(i) for i, t in enumerate("RIASEC")}
    rows = [
        Old(["medicine", "pharmacy", "law"], theta),  # an old class 11-12 result: no group or stream in it
        Old(["ics", "icom", "dae"], theta),
        Old(["matric_science_cs", "matric_science_bio", "matric_humanities"], theta),
    ]
    found = results.earlier_results(rows, 11)
    assert [(e["grade"], e["suggested"][0]) for e in found] == [(10, "ics"), (8, "matric_science_cs")]
    assert found[0]["top_interests"] == ["C", "E"]
    assert [e["grade"] for e in results.earlier_results(rows, 10)] == [8]  # class 9 or 10? not assumed


def every_code() -> tuple[set[str], set[str]]:
    source = open(stages.__file__, encoding="utf-8").read()
    card = re.findall(r'"(?:verify|open|current|change_needed|not_practical)", "(\w+)"', source)
    entry = re.findall(r'return "(\w+)"', source) + [
        "science_expected",
        "entry_check",
        "o_level",
        "group_unknown",
    ]
    beside = ["in_stream", "alongside", "interest_only"]
    return {*card, *entry, *beside} - {"code"}, set(re.findall(r'\{"code": "(\w+)", "verified"', source))


def test_every_code_has_words_for_the_family() -> None:
    academic, continuity = every_code()
    assert len(academic) >= 14 and len(continuity) >= 6
    assert academic <= set(guidance.ACADEMIC) and continuity <= set(guidance.CONTINUITY)


def test_sc_08_the_family_and_the_teacher_never_read_about_degrees_in_class_12(
    api: TestClient, world: World, pack: str
) -> None:
    s = set_up(
        api, world, pack, 12, MEDICAL, current_group="pre_medical", previous_group="matric_science_bio"
    )
    body = result(s)
    who = "Ayesha"
    html = parent.render_report(
        nickname=who,
        cards=parent.cards_for(body["ranked"], who),
        questions=[],
        confidence="fairly sure",
        weeks=4,
        provisional=True,
        stage=body["guidance"],
    )
    text_only = re.sub(r"<[^>]+>", " ", html)
    assert "Ayesha&#39;s strongest interests" in html and "Courses to try" in html
    assert "Genetics Basics" in html and "HHMI BioInteractive" in html
    assert not OUT_OF_SCOPE.search(text_only), OUT_OF_SCOPE.search(text_only)
    assert not OUT_OF_SCOPE.search(json.dumps([body["ranked"], body["guidance"], body["current_fit"]]))
    why = api.get(f"/v1/results/{body['id']}/why", headers=s.headers).json()
    assert all(p["path_types"] and p["contributions"] and p["rules"] == [] for p in why["paths"])


def test_the_family_report_names_what_was_suggested_and_what_was_chosen() -> None:
    stage = {
        "stage": "continue",
        "grade": 11,
        "related": [],
        "courses": [{"topic": "bioinformatics_intro", "level": "intermediate", "area": "x", "courses": []}],
        "alternatives": [],
        "missing": [],
        "progress": {
            "previous_group": "matric_science_bio",
            "suggested": ["ics"],
            "chosen": "pre_medical",
            "interests_new": ["C"],
        },
    }
    lines = [n for s in guidance.sections(stage, "Ali") for i in s["items"] for n in i["notes"]]
    assert "We suggested before: ICS (Computer Science)." in lines
    assert "Ali is now in FSc Pre-Medical." in lines
    assert "We know no checked course for this yet. Ask the school." in lines
    assert guidance.sections(None, "Ali") == []  # a result from before the stages
