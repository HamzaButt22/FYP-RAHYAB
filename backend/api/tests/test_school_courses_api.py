"""Courses from your school (FR-115, RFC-0006 addendum): a school admin adds courses the school has access to;
its students see them on their path pages and can save them to My courses. Database tests.

Only the school admin (or a platform admin, for a named school) manages them, only while the school's pilot
or institution licence is active. A removed course is hidden but stays in My courses. No student data here.
"""

import uuid
from typing import Any

import test_dashboard_api
from fastapi.testclient import TestClient
from support import World
from test_dashboard_api import School

client = test_dashboard_api.client  # pytest fixtures shared with the dashboard tests
school = test_dashboard_api.school

ADMIN = "/v1/admin/courses"
MINE = "/v1/me/school-courses"


def course(**overrides: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "title": "Saturday robotics club",
        "provider": "Our school lab",
        "summary": "Build and code small robots with Arduino kits.",
        "url": "https://example.org/robotics?utm_source=flyer&id=7&fbclid=abc",
        "mode": "physical",
        "cost": "school_paid",
        "paths": ["pre_engineering", "ics"],
        "min_class": 9,
        "class_ids": None,
        "topics": ["electric_fields"],
    }
    body.update(overrides)
    return body


def head(s: School) -> tuple[uuid.UUID, dict[str, str]]:
    staff = s.add_staff("school_admin")
    return staff, {"X-CSRF-Token": s.as_staff(staff)}


def add(s: School, h: dict[str, str], **overrides: Any) -> Any:
    return s.client.post(ADMIN, json=course(**overrides), headers=h)


def bearer(pair: dict[str, Any]) -> dict[str, str]:
    return {"Authorization": f"Bearer {pair['access_token']}"}


def student_list(c: TestClient, pair: dict[str, Any]) -> list[dict[str, Any]]:
    c.cookies.clear()
    r = c.get(MINE, headers=bearer(pair))
    assert r.status_code == 200, r.text
    return r.json()  # type: ignore[no-any-return]


def test_tc_scourse_01_a_school_admin_adds_edits_and_removes_a_course(
    client: TestClient, school: School
) -> None:
    staff, h = head(school)
    r = add(school, h)
    assert r.status_code == 201, r.text
    made = r.json()
    assert made["id"].startswith("school_") and len(made["id"]) == 39
    assert made["url"] == "https://example.org/robotics?id=7"  # tracking codes removed
    assert [c["id"] for c in client.get(ADMIN).json()] == [made["id"]]

    r = client.patch(f"{ADMIN}/{made['id']}", json={"title": "Robotics club", "cost": "free"}, headers=h)
    assert r.status_code == 200, r.text
    assert (r.json()["title"], r.json()["cost"], r.json()["provider"]) == (
        "Robotics club",
        "free",
        "Our school lab",
    )

    assert client.delete(f"{ADMIN}/{made['id']}", headers=h).status_code == 204
    assert client.get(ADMIN).json() == []  # removed courses are not listed
    actions = [
        a for (a,) in school.sql("SELECT action FROM audit_log WHERE actor = :a ORDER BY at", a=str(staff))
    ]
    assert actions == ["admin.course_add", "admin.course_edit", "admin.course_remove"]


def test_tc_scourse_01_only_school_admins_of_that_school(client: TestClient, school: School) -> None:
    client.cookies.clear()
    assert client.get(ADMIN).status_code == 401
    _, h = head(school)
    made = add(school, h).json()
    for role in ("teacher", "counsellor"):
        csrf = school.as_staff(school.add_staff(role))
        assert client.get(ADMIN).status_code == 403
        assert client.post(ADMIN, json=course(), headers={"X-CSRF-Token": csrf}).status_code == 403
    other = World(school.admin)
    try:
        other_school = School(other, school.admin, client)
        _, oh = head(other_school)
        assert (
            client.patch(f"{ADMIN}/{made['id']}", json={"title": "Mine now"}, headers=oh).status_code == 404
        )
        assert client.delete(f"{ADMIN}/{made['id']}", headers=oh).status_code == 404
        assert client.get(ADMIN).json() == []
        other_school.cleanup()
    finally:
        other.cleanup()
    _, h = head(school)
    assert client.post(ADMIN, json=course()).status_code == 403  # no CSRF token


def test_tc_scourse_02_adding_needs_an_active_licence(client: TestClient, school: School) -> None:
    _, h = head(school)
    made = add(school, h).json()
    school.world.set_licence("institution", seats=5, expired=True)
    r = add(school, h)
    assert r.status_code == 403 and r.json()["code"] == "licence_inactive"
    assert client.patch(f"{ADMIN}/{made['id']}", json={"title": "New"}, headers=h).status_code == 403
    assert [c["id"] for c in client.get(ADMIN).json()] == [made["id"]]  # still listed for the admin


def test_tc_scourse_03_fields_are_checked_on_the_server(client: TestClient, school: School) -> None:
    _, h = head(school)
    bad = {
        "url": "http://example.org/x",
        "title": "x" * 81,
        "paths": ["not_a_path"],
        "topics": ["not_a_topic"],
        "mode": "teleport",
        "min_class": 3,
    }
    for field, value in bad.items():
        r = add(school, h, **{field: value})
        assert r.status_code == 422, (field, r.text)
        assert r.json()["errors"][0]["field"].startswith(("school_courses", field)), r.json()
    other = World(school.admin)
    try:
        foreign_class, _ = other.add_class()
        r = add(school, h, class_ids=[str(foreign_class)])
        assert r.status_code == 422  # only this school's classes
    finally:
        other.cleanup()
    assert add(school, h, url=None).status_code == 201  # a link is optional
    school.sql(
        "INSERT INTO school_course (school_id, title, provider, summary, mode, cost, paths) "
        "SELECT :s, 'c' || g, 'p', '', 'online', 'free', ARRAY['ics'] FROM generate_series(1, 49) g",
        s=school.world.school_id,
    )
    r = add(school, h)
    assert r.status_code == 422 and r.json()["errors"][0]["message_key"] == "errors.school_courses.too_many"


def test_tc_scourse_03_edits_are_checked_on_the_server(client: TestClient, school: School) -> None:
    # AUDIT-G-001: a bad edit is a 422 with field errors, never a 500.
    _, h = head(school)
    made = add(school, h).json()
    bad: list[dict[str, Any]] = [
        {"title": "ab"},
        {"title": None},
        {"mode": "teleport"},
        {"cost": "gold"},
        {"min_class": 3},
        {"paths": []},
        {"summary": "x" * 201},
        {"paths": ["not_a_path"]},
    ]
    for body in bad:
        r = client.patch(f"{ADMIN}/{made['id']}", json=body, headers=h)
        assert r.status_code == 422, (body, r.text)
        assert r.json()["errors"], r.json()
        assert "x" * 201 not in r.text  # the submitted value is never echoed
    assert [c["title"] for c in client.get(ADMIN).json()] == [made["title"]]  # nothing changed


def test_tc_scourse_04_students_see_only_their_own_class_and_active_courses(
    client: TestClient, school: School
) -> None:
    class_a, code_a = school.world.add_class()
    class_b, code_b = school.world.add_class()
    a = school.join(class_a, code_a)
    b = school.join(class_b, code_b, consented=False)  # seeing school courses needs no upload
    _, h = head(school)
    everyone = add(school, h, title="Library hour").json()
    only_a = add(school, h, title="Lab for A", class_ids=[str(class_a)]).json()
    gone = add(school, h, title="Old club").json()
    client.delete(f"{ADMIN}/{gone['id']}", headers=h)

    seen_a = student_list(client, a)
    assert sorted(c["id"] for c in seen_a) == sorted([everyone["id"], only_a["id"]])
    assert seen_a[0]["source"] == "school" and "class_ids" not in seen_a[0]
    assert [c["id"] for c in student_list(client, b)] == [everyone["id"]]

    school.world.set_licence("pilot", expired=True)
    assert student_list(client, a) == []


def test_tc_scourse_05_my_courses_takes_the_schools_own_courses(client: TestClient, school: School) -> None:
    class_id, code = school.world.add_class()
    pair = school.join(class_id, code)
    _, h = head(school)
    made = add(school, h).json()
    client.cookies.clear()
    r = client.put(f"/v1/me/courses/{made['id']}", json={"status": "started"}, headers=bearer(pair))
    assert r.status_code == 200, r.text
    assert r.json()["title"] == "Saturday robotics club"

    other = World(school.admin)
    try:
        other_school = School(other, school.admin, client)
        _, oh = head(other_school)
        foreign = add(other_school, oh).json()
        client.cookies.clear()
        r = client.put(f"/v1/me/courses/{foreign['id']}", json={"status": "saved"}, headers=bearer(pair))
        assert r.status_code == 422 and r.json()["errors"][0]["message_key"] == "errors.courses.unknown"
        other_school.cleanup()
    finally:
        other.cleanup()

    teacher = school.add_staff("teacher", [class_id])
    csrf = school.as_staff(teacher)
    sid = pair["student_id"]
    r = client.post(f"/v1/dash/students/{sid}/courses/{made['id']}/confirm", headers={"X-CSRF-Token": csrf})
    assert r.status_code == 200, r.text
    assert r.json()["title"] == "Saturday robotics club"

    # A removed course stays on the student's list with its title, so the confirmation is not lost.
    _, h = head(school)
    client.delete(f"{ADMIN}/{made['id']}", headers=h)
    client.cookies.clear()
    listed = client.get("/v1/me/courses", headers=bearer(pair)).json()
    assert [(c["title"], c["confirmed_status"]) for c in listed] == [("Saturday robotics club", "started")]
