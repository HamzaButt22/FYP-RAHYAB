"""Re-link: a teacher's one-time code moves a student's profile to a new phone (FR-12, ADR-0011, S-29).

The teacher makes the code on the student's page (POST /dash/students/{id}/relink-code); the student types it
on the phone (POST /auth/student/relink). The new phone gets a new sign-in for the same student, so results
stay; every sign-in on the old phone stops working. The same phone can use a code too (a forgotten PIN,
FR-07).
"""

import re
import uuid
from typing import Any

import test_dashboard_api
from fastapi.testclient import TestClient
from support import REFRESH_URL, sign_refresh
from test_dashboard_api import School

client = test_dashboard_api.client  # pytest fixtures shared with the dashboard tests
school = test_dashboard_api.school

RELINK = "/v1/auth/student/relink"
CODE = re.compile(r"^[A-Z0-9]{4}-[A-Z0-9]{4}$")


def code_url(student_id: str) -> str:
    return f"/v1/dash/students/{student_id}/relink-code"


def device(public_key: str) -> dict[str, Any]:
    return {"device_tier": "low", "os_major": 13, "app_version": "0.1.0", "public_key": public_key}


def joined(school: School) -> tuple[uuid.UUID, dict[str, Any], Any]:
    """A consented, teacher-visible student; returns the class, the token pair and the phone's private key."""
    class_id, code = school.world.add_class()
    pair = school.join(class_id, code)
    key = school.sql("SELECT public_key FROM device WHERE student_id = :s", s=pair["student_id"])[0][0]
    return class_id, pair, school.world.private_keys[key]


def issue(school: School, staff: uuid.UUID, student_id: str) -> Any:
    csrf = school.as_staff(staff)
    r = school.client.post(code_url(student_id), headers={"X-CSRF-Token": csrf})
    school.client.cookies.clear()
    return r


def refresh(client: TestClient, token: str, private: Any) -> int:
    return client.post(
        REFRESH_URL, json={"refresh_token": token, "signature": sign_refresh(private, token)}
    ).status_code


def test_tc_onb_09_a_teacher_code_moves_the_profile_to_a_new_phone(
    client: TestClient, school: School
) -> None:
    class_id, old, old_key = joined(school)
    teacher = school.add_staff("teacher", [class_id])

    r = issue(school, teacher, old["student_id"])
    assert r.status_code == 201, r.text
    code = r.json()["relink_code"]
    assert CODE.match(code) and r.json()["expires_at"]
    assert r.headers["Cache-Control"] == "no-store"
    assert f"student:{old['student_id']}" in school.audits(teacher, "dash.relink_code")
    stored = school.sql("SELECT code_hash FROM relink_code WHERE student_id = :s", s=old["student_id"])
    assert code not in str(stored)  # only a keyed hash is kept

    new_public = school.world.device_key()
    r = client.post(RELINK, json={"relink_code": code, "device": device(new_public)})
    assert r.status_code == 200, r.text
    new = r.json()
    assert new["student_id"] == old["student_id"] and new["consent_state"] == "granted"

    assert refresh(client, old["refresh_token"], old_key) == 401  # the old phone is signed out
    assert refresh(client, new["refresh_token"], school.world.private_keys[new_public]) == 200
    # The same code works once.
    assert (
        client.post(
            RELINK, json={"relink_code": code, "device": device(school.world.device_key())}
        ).status_code
        == 404
    )


def test_fr_12_the_same_phone_can_use_a_code_after_a_forgotten_pin(
    client: TestClient, school: School
) -> None:
    class_id, old, old_key = joined(school)
    code = issue(school, school.add_staff("teacher", [class_id]), old["student_id"]).json()["relink_code"]
    same_public = school.sql("SELECT public_key FROM device WHERE student_id = :s", s=old["student_id"])[0][0]

    r = client.post(RELINK, json={"relink_code": code, "device": device(same_public)})
    assert r.status_code == 200, r.text
    assert refresh(client, old["refresh_token"], old_key) == 401
    assert refresh(client, r.json()["refresh_token"], old_key) == 200


def test_fr_12_only_staff_who_see_the_student_make_codes(client: TestClient, school: School) -> None:
    class_id, pair, _ = joined(school)
    sid = pair["student_id"]
    other_class, _ = school.world.add_class()

    assert issue(school, school.add_staff("teacher", [other_class]), sid).status_code == 404
    assert issue(school, school.add_staff("researcher", school=False), sid).status_code == 403
    teacher = school.add_staff("teacher", [class_id])
    school.as_staff(teacher)
    assert client.post(code_url(sid)).status_code == 403  # no CSRF token
    client.cookies.clear()
    assert client.post(code_url(sid)).status_code == 401  # not signed in
    assert issue(school, school.add_staff("school_admin"), sid).status_code == 201

    # Without the family's OK for the teacher to see them, the student is not on the dashboard: 404.
    hidden_class, hidden_code = school.world.add_class()
    hidden = school.join(hidden_class, hidden_code, teacher=False)
    assert issue(school, school.add_staff("teacher", [hidden_class]), hidden["student_id"]).status_code == 404


def test_fr_12_a_code_stops_working_when_replaced_expired_or_the_student_left(
    client: TestClient, school: School
) -> None:
    class_id, pair, _ = joined(school)
    sid = pair["student_id"]
    teacher = school.add_staff("teacher", [class_id])

    first = issue(school, teacher, sid).json()["relink_code"]
    second = issue(school, teacher, sid).json()["relink_code"]
    assert (
        client.post(
            RELINK, json={"relink_code": first, "device": device(school.world.device_key())}
        ).status_code
        == 404
    )

    school.sql("UPDATE relink_code SET expires_at = now() - interval '1 minute' WHERE student_id = :s", s=sid)
    body = {"relink_code": second, "device": device(school.world.device_key())}
    r = client.post(RELINK, json=body)
    assert r.status_code == 404 and r.json()["code"] == "code_not_accepted"
    assert [e["field"] for e in r.json()["errors"]] == ["relink_code"]

    third = issue(school, teacher, sid).json()["relink_code"]
    school.sql("UPDATE student SET archived_at = now(), archived_reason = 'left' WHERE id = :s", s=sid)
    assert (
        client.post(
            RELINK, json={"relink_code": third, "device": device(school.world.device_key())}
        ).status_code
        == 404
    )


def test_fr_12_wrong_codes_are_limited_per_phone(client: TestClient, school: School) -> None:
    public = school.world.device_key()
    body = {"relink_code": "ZZZZ-ZZZZ", "device": device(public)}
    for _ in range(5):
        assert client.post(RELINK, json=body).status_code == 404
    r = client.post(RELINK, json=body)
    assert r.status_code == 429 and int(r.headers["Retry-After"]) > 0
    # Another phone is not blocked.
    assert client.post(RELINK, json={**body, "device": device(school.world.device_key())}).status_code == 404


def test_fr_12_a_malformed_code_is_a_field_error(client: TestClient, school: School) -> None:
    r = client.post(RELINK, json={"relink_code": "abc", "device": device(school.world.device_key())})
    assert r.status_code == 422
    assert [e["field"] for e in r.json()["errors"]] == ["relink_code"]


def test_audit_g_002_a_relinked_or_blocked_phone_loses_its_access_token_at_once(
    client: TestClient, school: School
) -> None:
    # The access token lives 15 minutes; a re-link or a block must not leave that window open.
    class_id, old, _ = joined(school)
    me = {"Authorization": f"Bearer {old['access_token']}"}
    assert client.get("/v1/me/profile", headers=me).status_code == 200
    code = issue(school, school.add_staff("teacher", [class_id]), old["student_id"]).json()["relink_code"]
    assert (
        client.post(
            RELINK, json={"relink_code": code, "device": device(school.world.device_key())}
        ).status_code
        == 200
    )
    assert client.get("/v1/me/profile", headers=me).status_code == 401

    _, other, _ = joined(school)
    them = {"Authorization": f"Bearer {other['access_token']}"}
    assert client.get("/v1/me/profile", headers=them).status_code == 200
    school.sql(
        "INSERT INTO blocked_device (key_hash, reason, blocked_by) "
        "SELECT encode(sha256(convert_to(public_key, 'UTF8')), 'hex'), 'test', 'admin-cli' FROM device "
        "WHERE student_id = :s",
        s=other["student_id"],
    )
    assert client.get("/v1/me/profile", headers=them).status_code == 401
