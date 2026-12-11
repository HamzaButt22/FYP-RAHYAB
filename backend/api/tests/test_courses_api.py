"""My courses (FR-111, RFC-0006 section 3): the student saves a course and marks it started or finished;
the teacher sees the list on the student's page and can confirm it ("I saw the certificate" or "I know they
went").

Only course id, status and times are stored. No certificate, photo or provider account (ADR-0011). Nothing is
stored before consent: the phone keeps the list until the family says OK.
"""

import uuid
from typing import Any

import test_dashboard_api
from fastapi.testclient import TestClient
from test_dashboard_api import School

client = test_dashboard_api.client  # pytest fixtures shared with the dashboard tests
school = test_dashboard_api.school


def me(pair: dict[str, Any]) -> dict[str, str]:
    return {"Authorization": f"Bearer {pair['access_token']}"}


def put(c: TestClient, pair: dict[str, Any], course: str, status: str) -> Any:
    c.cookies.clear()
    return c.put(f"/v1/me/courses/{course}", json={"status": status}, headers=me(pair))


def staff_get(s: School, staff: uuid.UUID, student_id: str) -> Any:
    s.as_staff(staff)
    r = s.client.get(f"/v1/dash/students/{student_id}/courses")
    s.client.cookies.clear()
    return r


def confirm(s: School, staff: uuid.UUID, student_id: str, course: str) -> Any:
    csrf = s.as_staff(staff)
    r = s.client.post(
        f"/v1/dash/students/{student_id}/courses/{course}/confirm", headers={"X-CSRF-Token": csrf}
    )
    s.client.cookies.clear()
    return r


def test_tc_course_04_a_student_saves_starts_and_finishes_a_course(
    client: TestClient, school: School
) -> None:
    class_id, code = school.world.add_class()
    pair = school.join(class_id, code)
    assert put(client, pair, "khan_pk", "saved").status_code == 200
    r = put(client, pair, "khan_pk", "started")
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "started" and r.json()["confirmed_status"] is None
    put(client, pair, "phet", "finished")
    listed = client.get("/v1/me/courses", headers=me(pair)).json()
    assert sorted((c["course_id"], c["status"]) for c in listed) == [
        ("khan_pk", "started"),
        ("phet", "finished"),
    ]
    assert client.delete("/v1/me/courses/phet", headers=me(pair)).status_code == 204
    assert [c["course_id"] for c in client.get("/v1/me/courses", headers=me(pair)).json()] == ["khan_pk"]


def test_tc_course_04_unknown_courses_and_statuses_are_refused(client: TestClient, school: School) -> None:
    class_id, code = school.world.add_class()
    pair = school.join(class_id, code)
    r = put(client, pair, "not_a_course", "saved")
    assert r.status_code == 422
    assert r.json()["errors"][0]["message_key"] == "errors.courses.unknown"
    assert put(client, pair, "khan_pk", "done").status_code == 422


def test_tc_course_04_nothing_is_stored_before_the_family_says_ok(client: TestClient, school: School) -> None:
    class_id, code = school.world.add_class()
    pair = school.join(class_id, code, consented=False)
    r = put(client, pair, "khan_pk", "saved")
    assert r.status_code == 403
    assert r.json()["code"] == "consent_required"
    rows = school.sql("SELECT count(*) FROM student_course WHERE student_id = :s", s=pair["student_id"])
    assert rows[0][0] == 0


def test_tc_course_05_the_teacher_confirms_a_started_course_and_it_is_audited(
    client: TestClient, school: School
) -> None:
    class_id, code = school.world.add_class()
    pair = school.join(class_id, code)
    teacher = school.add_staff("teacher", [class_id])
    put(client, pair, "prcs_first_aid", "started")
    put(client, pair, "khan_pk", "saved")

    listed = staff_get(school, teacher, pair["student_id"])
    assert listed.status_code == 200, listed.text
    titles = {c["course_id"]: c["title"] for c in listed.json()}
    assert set(titles) == {"prcs_first_aid", "khan_pk"} and all(titles.values())

    r = confirm(school, teacher, pair["student_id"], "prcs_first_aid")
    assert r.status_code == 200, r.text
    assert r.json()["confirmed_status"] == "started"
    assert school.audits(teacher, "dash.course_confirm") == [
        f"student:{pair['student_id']} course:prcs_first_aid"
    ]
    mine = {c["course_id"]: c for c in client.get("/v1/me/courses", headers=me(pair)).json()}
    assert mine["prcs_first_aid"]["confirmed_status"] == "started" and mine["prcs_first_aid"]["confirmed_at"]
    # Only started or finished courses can be confirmed: a saved course has nothing to see yet.
    assert confirm(school, teacher, pair["student_id"], "khan_pk").status_code == 409


def test_tc_course_06_a_confirmation_keeps_what_was_confirmed(client: TestClient, school: School) -> None:
    class_id, code = school.world.add_class()
    pair = school.join(class_id, code)
    teacher = school.add_staff("teacher", [class_id])
    put(client, pair, "phet", "started")
    confirm(school, teacher, pair["student_id"], "phet")
    put(client, pair, "phet", "finished")  # the student moves on; the teacher has not seen the finish yet
    row = {c["course_id"]: c for c in staff_get(school, teacher, pair["student_id"]).json()}["phet"]
    assert (row["status"], row["confirmed_status"]) == ("finished", "started")
    assert confirm(school, teacher, pair["student_id"], "phet").json()["confirmed_status"] == "finished"


def test_tc_course_05_other_classes_cannot_see_or_confirm(client: TestClient, school: School) -> None:
    class_id, code = school.world.add_class()
    other_class, _ = school.world.add_class()
    pair = school.join(class_id, code)
    stranger = school.add_staff("teacher", [other_class])
    put(client, pair, "phet", "started")
    assert staff_get(school, stranger, pair["student_id"]).status_code == 404
    assert confirm(school, stranger, pair["student_id"], "phet").status_code == 404
    assert school.audits(stranger, "dash.course_confirm") == []
