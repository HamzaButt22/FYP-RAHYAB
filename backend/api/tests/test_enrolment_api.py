"""Joining with a name, a roll number and a shared class code (FR-116, FR-120). Cases TC-ENR-01..09."""

import uuid

import pytest
from fastapi.testclient import TestClient
from pydantic_core import PydanticCustomError
from sqlalchemy import text
from support import JOIN_URL, MASTER_KEY, World, stored

from rahyaab_api import people

LOOKUP = "/v1/auth/student/class-code"
PROFILE = "/v1/me/profile"


def code_of(problem: dict[str, object], field: str) -> str:
    return next(e["code"] for e in problem["errors"] if e["field"] == field)  # type: ignore[attr-defined]


@pytest.mark.parametrize(
    ("raw", "tidy"),
    [
        ("  Ayesha   Khan ", "Ayesha Khan"),
        ("Muhammad Ali-Raza", "Muhammad Ali-Raza"),
        ("عائشہ خان", "عائشہ خان"),
    ],
)
def test_tc_enr_01_a_name_is_tidied(raw: str, tidy: str) -> None:
    assert people.checked_name(raw) == tidy


@pytest.mark.parametrize(
    "raw", ["", " ", "A", "x" * 61, "call 03001234567", "a@b.pk", "<b>Ali</b>", "--", "Ali_10"]
)
def test_tc_enr_01_a_wrong_name_is_refused(raw: str) -> None:
    with pytest.raises(PydanticCustomError):
        people.checked_name(raw)


def test_tc_enr_02_the_same_roll_number_typed_differently_is_one_number() -> None:
    assert [people.checked_roll(r) for r in ("7", "07", " 007 ", "0", "9a / 12", "f-21")] == [
        "7", "7", "7", "0", "9A/12", "F-21",
    ]  # fmt: skip
    for bad in ("", "  ", "-1", "a b c d e f g h i j k l m", "7;drop", "٧"):
        with pytest.raises(PydanticCustomError):
            people.checked_roll(bad)


def test_tc_enr_03_a_class_code_shows_the_school_class_and_teacher(api: TestClient, world: World) -> None:
    class_id, code = world.add_class(grade=9)
    with world.admin.begin() as conn:
        conn.execute(
            text("UPDATE staff_user SET display_name = 'Ms Sana' WHERE id = :i"), {"i": world.staff_id}
        )
        conn.execute(text("INSERT INTO staff_class VALUES (:s, :c)"), {"s": world.staff_id, "c": class_id})
    r = api.post(LOOKUP, json={"class_code": code})
    assert r.status_code == 200, r.text
    assert r.json()["school"] == "Test"
    assert r.json()["class_name"].startswith("9-")
    assert r.json()["teachers"] == ["Ms Sana"]
    assert "@" not in r.text  # never the teacher's email
    assert api.post(LOOKUP, json={"class_code": "ZZZZZZZZ"}).json()["code"] == "code_not_accepted"


def test_tc_enr_04_the_name_is_stored_encrypted_and_shown_to_the_student(
    api: TestClient, world: World
) -> None:
    class_id, code = world.add_class()
    r = api.post(JOIN_URL, json=world.body(code, name=" Ayesha  Khan ", roll_number="07"))
    assert r.status_code == 201, r.text
    student = uuid.UUID(r.json()["student_id"])
    sealed = bytes(world.scalar("SELECT name_sealed FROM student WHERE id = :s", s=student))
    assert b"Ayesha" not in sealed
    assert people.open_name(sealed, MASTER_KEY, student) == "Ayesha Khan"
    me = api.get(PROFILE, headers={"Authorization": f"Bearer {r.json()['access_token']}"}).json()
    assert (me["name"], me["roll_number"], me["school"]) == ("Ayesha Khan", "7", "Test")
    assert me["class_id"] == str(class_id)


def test_tc_enr_05_a_roll_number_is_used_once_per_class_and_freely_across_classes(
    api: TestClient, world: World
) -> None:
    _, first = world.add_class()
    _, second = world.add_class()
    assert api.post(JOIN_URL, json=world.body(first, roll_number="7")).status_code == 201
    again = api.post(JOIN_URL, json=world.body(first, roll_number="07"))
    assert again.status_code == 422
    assert code_of(again.json(), "roll_number") == "taken"
    assert api.post(JOIN_URL, json=world.body(second, roll_number="7")).status_code == 201


def test_tc_enr_06_a_nickname_is_optional(api: TestClient, world: World) -> None:
    _, code = world.add_class()
    for nickname in (None, "  "):
        r = api.post(
            JOIN_URL,
            json=world.body(code, roll_number=f"2{nickname or ''}1".replace(" ", "0"), nickname=nickname),
        )
        assert r.status_code == 201, r.text
    # A classmate already calls themself "Student 5": the fifth student still gets in.
    assert api.post(JOIN_URL, json=world.body(code, nickname="Student 5", roll_number="4")).status_code == 201
    r = api.post(JOIN_URL, json=world.body(code, nickname=None, roll_number="5"))
    assert r.status_code == 201, r.text


def test_tc_enr_07_name_and_roll_number_are_required(api: TestClient, world: World) -> None:
    _, code = world.add_class()
    body = world.body(code)
    del body["name"], body["roll_number"]
    r = api.post(JOIN_URL, json=body)
    assert r.status_code == 422
    assert {code_of(r.json(), f) for f in ("name", "roll_number")} == {"required"}


def test_tc_enr_08_a_switched_off_class_takes_nobody(api: TestClient, world: World) -> None:
    class_id, code = world.add_class()
    with world.admin.begin() as conn:
        conn.execute(text("UPDATE school_class SET active = false WHERE id = :c"), {"c": class_id})
    for r in (api.post(LOOKUP, json={"class_code": code}), api.post(JOIN_URL, json=world.body(code))):
        assert (r.status_code, r.json()["code"]) == (403, "class_inactive")
    assert world.scalar("SELECT count(*) FROM student WHERE class_id = :c", c=class_id) == 0


def test_tc_enr_08_a_code_from_before_january_2027_still_works(api: TestClient, world: World) -> None:
    class_id, _ = world.add_class()
    old = "QZT-" + uuid.uuid4().hex[:3].upper()
    with world.admin.begin() as conn:
        conn.execute(
            text("UPDATE school_class SET code_hash = :h WHERE id = :c"), {"h": stored(old), "c": class_id}
        )
    assert api.post(JOIN_URL, json=world.body(old)).status_code == 201


def test_tc_enr_09_an_older_student_adds_the_missing_name_once(api: TestClient, world: World) -> None:
    _, code = world.add_class()
    joined = api.post(JOIN_URL, json=world.body(code, roll_number="1")).json()
    other = api.post(JOIN_URL, json=world.body(code, roll_number="2")).json()
    assert other["student_id"] != joined["student_id"]
    with world.admin.begin() as conn:  # as a student from before this version
        conn.execute(
            text("UPDATE student SET name_sealed = NULL, roll_number = NULL WHERE id = :s"),
            {"s": joined["student_id"]},
        )
    auth = {"Authorization": f"Bearer {joined['access_token']}"}
    me = api.get(PROFILE, headers=auth).json()
    assert (me["name"], me["roll_number"]) == (None, None)
    taken = api.patch(PROFILE, headers=auth, json={"name": "Ali Raza", "roll_number": "2"})
    assert code_of(taken.json(), "roll_number") == "taken"
    assert api.get(PROFILE, headers=auth).json()["name"] is None  # nothing half-saved
    saved = api.patch(PROFILE, headers=auth, json={"name": "Ali Raza", "roll_number": "1"})
    assert (saved.json()["name"], saved.json()["roll_number"]) == ("Ali Raza", "1")
    again = api.patch(PROFILE, headers=auth, json={"name": "Someone Else"})
    assert code_of(again.json(), "name") == "ask_teacher"


def test_tc_enr_09_nobody_can_move_to_another_class(api: TestClient, world: World) -> None:
    _, code = world.add_class()
    other, _ = world.add_class()
    joined = api.post(JOIN_URL, json=world.body(code)).json()
    r = api.patch(
        PROFILE, headers={"Authorization": f"Bearer {joined['access_token']}"}, json={"class_id": str(other)}
    )
    assert r.status_code == 422
