"""GET and PATCH /v1/me/profile (S-05, FR-101, FR-104). Database tests (skipped without a test database)."""

from typing import Any

from fastapi.testclient import TestClient
from support import World

URL = "/v1/me/profile"
JOIN_URL = "/v1/auth/student/join"
MERGE = {"Content-Type": "application/merge-patch+json"}


def join(api: TestClient, world: World, grade: int = 9) -> dict[str, str]:
    _, code = world.add_class(grade=grade)
    body = world.body(code, grade=grade)
    if grade >= 11:
        body["birth_year"] = 2009
    joined = api.post(JOIN_URL, json=body).json()
    return {"Authorization": f"Bearer {joined['access_token']}"}


def patch(api: TestClient, headers: dict[str, str], body: dict[str, Any]) -> Any:
    return api.patch(URL, json=body, headers={**headers, **MERGE})


def test_the_profile_shows_the_class_facts_and_the_groups_to_choose_from(
    api: TestClient, world: World
) -> None:
    headers = join(api, world, grade=9)
    r = api.get(URL, headers=headers)
    assert r.status_code == 200
    p = r.json()
    assert p["grade"] == 9 and p["board"] == "FBISE" and p["current_group"] is None
    assert p["age_band"] == "13-15" and p["situation"] is None
    assert "matric_science_bio" in p["groups"] and "pre_medical" not in p["groups"]


def test_a_class_9_student_sets_and_clears_their_matric_group(api: TestClient, world: World) -> None:
    headers = join(api, world, grade=9)
    r = patch(api, headers, {"current_group": "matric_science_cs"})
    assert r.status_code == 200 and r.json()["current_group"] == "matric_science_cs"
    assert api.get(URL, headers=headers).json()["current_group"] == "matric_science_cs"
    r = patch(api, headers, {"current_group": None})
    assert r.status_code == 200 and r.json()["current_group"] is None


def test_a_group_from_another_class_is_refused(api: TestClient, world: World) -> None:
    headers = join(api, world, grade=9)
    r = patch(api, headers, {"current_group": "pre_medical"})  # an Intermediate stream, for class 11-12
    assert r.status_code == 422
    assert r.json()["errors"] == [
        {
            "field": "current_group",
            "code": "not_for_your_class",
            "message_key": "errors.current_group.not_for_your_class",
        }
    ]
    class_8 = join(api, world, grade=8)
    assert api.get(URL, headers=class_8).json()["groups"] == []
    assert patch(api, class_8, {"current_group": "matric_science_bio"}).status_code == 422


def test_class_11_chooses_from_intermediate_streams(api: TestClient, world: World) -> None:
    headers = join(api, world, grade=11)
    r = patch(api, headers, {"current_group": "ics", "board": "PUNJAB", "situation": "changed_board"})
    assert r.status_code == 200
    p = r.json()
    assert (p["current_group"], p["board"], p["situation"]) == ("ics", "PUNJAB", "changed_board")


def test_only_the_editable_fields_with_known_values_are_accepted(api: TestClient, world: World) -> None:
    headers = join(api, world)
    assert patch(api, headers, {"board": "MARS"}).status_code == 422
    assert patch(api, headers, {"situation": "astronaut"}).status_code == 422
    for not_yet in ({"nickname": "New_Name"}, {"district": "Lahore"}, {"student_id": "x"}):
        assert patch(api, headers, not_yet).status_code == 422, not_yet
    assert patch(api, headers, {}).status_code == 200  # nothing to change


def test_the_profile_needs_a_signed_in_student(api: TestClient) -> None:
    assert api.get(URL).status_code == 401
    assert api.patch(URL, json={"board": "FBISE"}, headers=MERGE).status_code == 401


def test_tc_score_17_a_student_can_add_change_and_clear_their_marks(api: TestClient, world: World) -> None:
    headers = join(api, world, grade=10)
    r = patch(api, headers, {"marks": {"math": 81, "physics": 77.5, "overall": 79}})
    assert r.status_code == 200, r.text
    assert r.json()["marks"] == {"math": 81, "physics": 77.5, "overall": 79}
    assert patch(api, headers, {"marks": {"biology": 90}}).json()["marks"] == {"biology": 90}  # replaces
    assert patch(api, headers, {"marks": {}}).json()["marks"] is None  # an empty set clears them
    assert patch(api, headers, {"marks": None}).json()["marks"] is None


def test_tc_score_17_marks_are_checked_on_the_server(api: TestClient, world: World) -> None:
    headers = join(api, world, grade=10)
    for bad in (
        {"math": 101},
        {"math": -1},
        {"math": "90"},
        {"math": True},
        {"astrology": 50},
        {"math": None},
    ):
        r = patch(api, headers, {"marks": bad})
        assert r.status_code == 422, bad
        assert r.json()["errors"][0]["field"].startswith("marks"), r.text


def test_tc_score_17_the_profile_and_the_scorer_know_the_same_subjects() -> None:
    from typing import get_args

    from rahyaab_scoring import congruence

    from rahyaab_api.routers import profile

    assert set(get_args(profile.Subject)) == set(congruence.MARKS_SUBJECTS)


def test_tc_score_20_a_punjab_only_group_needs_the_punjab_board(api: TestClient, world: World) -> None:
    headers = join(api, world, grade=9)  # board FBISE
    assert "matric_tech_health" not in api.get(URL, headers=headers).json()["groups"]
    r = patch(api, headers, {"current_group": "matric_tech_health"})
    assert r.status_code == 422 and r.json()["errors"][0]["code"] == "not_on_your_board"
    r = patch(api, headers, {"board": "PUNJAB", "current_group": "matric_tech_health"})
    assert r.status_code == 200 and "matric_tech_health" in r.json()["groups"]
    r = patch(api, headers, {"board": "SINDH"})  # the group is not offered there
    assert r.status_code == 422 and r.json()["errors"][0]["code"] == "not_on_your_board"
    assert api.get(URL, headers=headers).json()["board"] == "PUNJAB"  # nothing was saved
    r = patch(api, headers, {"board": "FBISE", "current_group": "matric_tech_trade"})  # FBISE Matric-Tech
    assert r.status_code == 200 and "matric_tech_health" not in r.json()["groups"]


# ---------------------------------------------------------------------------- class check-in (FR-101, S-31)
def test_tc_edge_10_moving_up_a_class_keeps_a_group_that_still_fits_and_clears_one_that_does_not(
    api: TestClient, world: World
) -> None:
    headers = join(api, world, grade=9)
    assert patch(api, headers, {"current_group": "matric_science_cs"}).status_code == 200
    r = patch(api, headers, {"grade": 10})
    assert r.status_code == 200, r.text
    assert (r.json()["grade"], r.json()["current_group"]) == (10, "matric_science_cs")  # same Matric group
    p = patch(api, headers, {"grade": 11}).json()
    assert p["grade"] == 11 and p["current_group"] is None  # now an Intermediate stream is needed
    assert "pre_medical" in p["groups"]
    both = patch(api, headers, {"grade": 12, "current_group": "ics"}).json()  # checked against the new class
    assert (both["grade"], both["current_group"]) == (12, "ics")


def test_a_class_outside_8_to_12_or_not_a_number_is_refused(api: TestClient, world: World) -> None:
    headers = join(api, world, grade=9)
    for bad in (7, 13, "10", None):
        assert patch(api, headers, {"grade": bad}).status_code == 422, bad
    assert api.get(URL, headers=headers).json()["grade"] == 9


def test_tc_edge_10_home_asks_for_a_check_in_nine_months_after_joining_or_the_last_check(
    api: TestClient, world: World
) -> None:
    from sqlalchemy import text

    headers = join(api, world, grade=9)
    p = api.get(URL, headers=headers).json()
    assert p["check_in_due"] is False
    with world.admin.begin() as conn:
        conn.execute(
            text("UPDATE student SET created_at = now() - interval '10 months' WHERE id = :s"),
            {"s": p["student_id"]},
        )
    assert api.get(URL, headers=headers).json()["check_in_due"] is True
    # Confirming the same class counts as a check-in.
    assert patch(api, headers, {"grade": 9}).json()["check_in_due"] is False
