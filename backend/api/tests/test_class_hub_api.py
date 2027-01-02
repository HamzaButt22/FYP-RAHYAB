"""Running a class: the shared code, who joined, progress, digital consent, parent codes, messages and results
for parents (FR-120 to FR-126). Cases TC-CLS-01..06, TC-DCON-01..12, TC-OTP-01..03, TC-SHARE-15..22,
TC-CACHE-01..04.

Messages are opened the way the jobs worker does it (role `jobs`, notify.send_due) with a recording sender in
place of a provider. Nothing here proves that a real email provider delivers.
"""

import os
import re
import secrets
import uuid
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.exc import DBAPIError
from support import MASTER_KEY, World
from test_dashboard_api import JOIN, School, client  # noqa: F401 - the https client fixture
from test_games_api import Player, finished, game

from rahyaab_api import notify
from rahyaab_api.class_cache import ClassCache
from rahyaab_api.email_design import plain
from rahyaab_api.jobs import expire_consent_requests

JOBS_URL = os.environ.get("TEST_JOBS_DATABASE_URL", "")
TERMS = {"purpose": "Explore study paths", "terms": "Your child plays three short games about interests."}
PARENT = {"relation": "mother", "guardian": "yes"}
EMAIL = "parent@example.test"


@pytest.fixture(scope="module")
def jobs() -> Iterator[Engine]:
    if not JOBS_URL:
        pytest.skip("TEST_JOBS_DATABASE_URL is not set")
    engine = create_engine(JOBS_URL)
    yield engine
    engine.dispose()


class Hub(School):
    jobs: Engine
    sent: list[tuple[str, str, str, str]]  # channel, address, kind, link or code

    def ready(self, *channels: notify.Channel) -> None:
        """These channels have a provider that works (a recording one)."""
        self.sent = []

        def recorder(channel: notify.Channel) -> notify.Sender:
            return notify.Sender("test", lambda to, kind, value: self.sent.append((channel, to, kind, value)))

        self.senders = {c: recorder(c) for c in channels}
        notify.announce(self.jobs, self.senders)

    def deliver(self) -> tuple[int, int]:
        return notify.send_due(self.jobs, MASTER_KEY, self.senders)

    def newest(self, kind: str) -> str:
        """The link path or code of the newest message of this kind."""
        self.deliver()
        value = next(v for _, _, k, v in reversed(self.sent) if k == kind)
        return re.sub(r"^https?://[^/]+", "", value)

    def contact(self, student_id: Any, csrf: str, **values: Any) -> Any:
        own = f"parent+{student_id}@example.test"  # one email, one person
        body = {"relation": "mother", "email": own} | values
        return self.client.put(
            f"/v1/dash/students/{student_id}/contact", json=body, headers={"X-CSRF-Token": csrf}
        )

    def post(self, path: str, csrf: str, body: dict[str, Any] | None = None) -> Any:
        return self.client.post(f"/v1/dash/{path}", json=body or {}, headers={"X-CSRF-Token": csrf})

    def ask(self, class_id: Any, csrf: str, **values: Any) -> Any:
        return self.post(f"classes/{class_id}/consent-requests", csrf, TERMS | values)

    def students(self, class_id: Any) -> dict[str, dict[str, Any]]:
        rows = self.client.get(f"/v1/dash/classes/{class_id}/students").json()["students"]
        return {r["student_id"]: r for r in rows}

    def let_codes(self) -> None:
        self.sql(
            "DELETE FROM rate_limit WHERE key LIKE 'otp%' OR key LIKE 'parent%' OR key LIKE 'consent_ask%'"
        )

    def unlock(self, path: str) -> Any:
        """A parent opens a report: asks for the code, reads it in their email and types it."""
        self.let_codes()
        r = self.client.post(f"{path}/otp", data={"channel": "email"})
        assert r.status_code == 200, r.text
        return self.client.post(f"{path}/otp/verify", data={"code": self.newest("otp")})


@pytest.fixture
def hub(client: TestClient, world: World, admin: Engine, jobs: Engine) -> Iterator[Hub]:  # noqa: F811
    s = Hub(world, admin, client)
    s.jobs = jobs
    s.sql("DELETE FROM notification")
    s.ready("email")
    s.let_codes()
    yield s
    s.sql("DELETE FROM notification_channel")
    s.cleanup()


@pytest.fixture
def room(hub: Hub) -> tuple[uuid.UUID, str, str, uuid.UUID]:
    """(class, code, csrf, teacher) with the teacher signed in."""
    class_id, code = hub.world.add_class()
    teacher = hub.add_staff("teacher", [class_id])
    return class_id, code, hub.as_staff(teacher), teacher


def newcomer(hub: Hub, room: Any, **values: Any) -> dict[str, Any]:
    """A student who joined with the class code and waits for the family's OK."""
    class_id, code, _, teacher = room
    jar = dict(hub.client.cookies)
    hub.client.cookies.clear()
    r = hub.client.post(JOIN, json=hub.world.body(code, **values))
    assert r.status_code == 201, r.text
    for name, value in jar.items():
        hub.client.cookies.set(name, value, domain="testserver.local")
    return r.json()


# ------------------------------------------------------------------------------------------ class codes
def test_tc_cls_01_a_teacher_sees_rotates_and_switches_off_the_code(hub: Hub, room: Any) -> None:
    class_id, old, csrf, teacher = room
    url = f"/v1/dash/classes/{class_id}"
    assert hub.client.get(f"{url}/code").json()["class_code"] is None  # made before codes were kept
    new = hub.post(f"classes/{class_id}/code:rotate", csrf).json()["class_code"]
    shown = hub.client.get(f"{url}/code")
    assert shown.json()["class_code"] == new and new != old and re.fullmatch(r"[A-Z0-9]{8}", new)
    assert "no-store" in shown.headers["cache-control"]
    assert hub.client.post(JOIN, json=hub.world.body(old)).status_code == 404
    assert hub.client.post(JOIN, json=hub.world.body(new)).status_code == 201

    hub.client.patch(f"{url}/settings", json={"active": False}, headers={"X-CSRF-Token": csrf})
    r = hub.client.post(JOIN, json=hub.world.body(new))
    assert r.status_code == 403 and r.json()["code"] == "class_inactive"
    log = str(hub.sql("SELECT action, object FROM audit_log WHERE actor = :a", a=str(teacher)))
    assert "class.code_viewed" in log and new not in log


def test_tc_cls_02_another_teachers_class_does_not_exist(hub: Hub, room: Any) -> None:
    class_id, _, _, _ = room
    student = newcomer(hub, room)["student_id"]
    other = hub.as_staff(hub.add_staff("teacher"))
    for path in ("settings", "code", "students", "progress", "results"):
        assert hub.client.get(f"/v1/dash/classes/{class_id}/{path}").status_code == 404, path
    assert hub.post(f"classes/{class_id}/code:rotate", other).status_code == 404
    assert hub.ask(class_id, other).status_code == 404
    assert hub.contact(student, other).status_code == 404
    assert hub.client.get(f"/v1/dash/students/{student}/messages").status_code == 404


def test_tc_cls_03_teachers_add_classes_only_when_the_school_allows_it(hub: Hub) -> None:
    csrf = hub.as_staff(hub.add_staff("teacher"))
    assert hub.post("classes", csrf, {"grade": 9, "section": "a"}).status_code == 403
    hub.sql("UPDATE school SET teachers_create_classes = true WHERE id = :s", s=hub.world.school_id)
    made = hub.post("classes", csrf, {"grade": 9, "section": "a"})
    assert made.status_code == 201 and made.json()["class_code"]
    assert hub.client.get(f"/v1/dash/classes/{made.json()['class_id']}/settings").json()["name"] == "9-A"
    assert hub.post("classes", csrf, {"grade": 9, "section": "A"}).json()["code"] == "class_exists"


def test_tc_cls_04_changes_need_the_csrf_token(hub: Hub, room: Any) -> None:
    assert hub.post(f"classes/{room[0]}/code:rotate", "wrong").status_code == 403
    assert hub.ask(room[0], "wrong").status_code == 403


def test_tc_cls_05_staff_correct_a_name_and_roll_number(hub: Hub, room: Any) -> None:
    class_id, _, csrf, _ = room
    a, b = newcomer(hub, room, roll_number="1"), newcomer(hub, room, roll_number="2", name="Sana Noor")
    url = f"/v1/dash/students/{a['student_id']}/identity"
    head = {"X-CSRF-Token": csrf}
    taken = hub.client.patch(url, json={"roll_number": "02"}, headers=head)
    assert taken.status_code == 422 and taken.json()["errors"][0]["code"] == "taken"
    assert (
        hub.client.patch(url, json={"name": "Ali Raza", "roll_number": "7"}, headers=head).status_code == 204
    )
    rows = hub.students(class_id)
    assert (rows[a["student_id"]]["name"], rows[a["student_id"]]["roll_number"]) == ("Ali Raza", "7")
    assert rows[b["student_id"]]["name"] == "Sana Noor"


def test_tc_cls_06_teacher_progress_matches_what_the_app_saved(
    hub: Hub,
    client: TestClient,  # noqa: F811
    world: World,
    pack: str,  # noqa: F811
) -> None:
    player = Player(client, world, pack)
    class_id = world.class_ids[-1]
    player.put(game("valley-explorer", 9), game("apna-mela", 7), game("naya-shehar", 0))
    teacher = hub.as_staff(hub.add_staff("teacher", [class_id]))
    assert teacher
    url = f"/v1/dash/classes/{class_id}/progress"
    hidden = hub.client.get(url).json()
    assert hidden["students"] == [] and hidden["waiting_for_consent"] == 1  # not visible yet
    hub.sql(
        "INSERT INTO consent (student_id, type, method, notice_version) "
        "VALUES (:s, 'teacher_visibility', 'parent_link', 'x')",
        s=player.id,
    )
    body = hub.client.get(url).json()
    (row,) = body["students"]
    assert [(g["status"], g["percent"]) for g in row["games"]] == [
        ("completed", 100),
        ("in_progress", 20),
        ("not_started", 0),
    ]
    assert row["overall_percent"] == player.state()["overall_percent"] == 40
    assert row["current_game"] == "apna-mela"
    assert [t["completed"] for t in body["totals"]] == [1, 0, 0] and body["all_completed"] == 0


# ---------------------------------------------------------------------------------------------- consent
def asked(hub: Hub, room: Any) -> tuple[dict[str, Any], str]:
    """A student whose parent was asked; the link's path."""
    student = newcomer(hub, room, name="Ali Raza", roll_number="12")
    assert hub.contact(student["student_id"], room[2]).status_code == 204
    r = hub.ask(room[0], room[2])
    assert r.status_code == 201 and r.json()["asked"] == 1, r.text
    return student, hub.newest("consent_request")


def test_tc_dcon_01_contacts_are_sealed_and_only_hinted(hub: Hub, room: Any) -> None:
    class_id, _, csrf, _ = room
    student = newcomer(hub, room)["student_id"]
    for bad in ({"email": "nope"}, {"email": None}, {"phone": "0300 1234567"}):
        assert hub.contact(student, csrf, **bad).status_code == 422, bad
    missing = hub.contact(student, csrf, email=" ")
    assert missing.status_code == 422 and missing.json()["errors"][0]["code"] == "required"
    assert hub.contact(student, csrf).status_code == 204
    row = hub.students(class_id)[student]
    assert row["email_hint"] == "p…@example.test" and EMAIL not in str(row)
    stored = str(hub.sql("SELECT * FROM guardian_contact WHERE student_id = :s", s=student))
    assert "parent+" not in stored
    with hub.client.app.state.engine.connect() as conn, pytest.raises(DBAPIError):  # type: ignore[attr-defined]
        conn.execute(text("SELECT email_encrypted FROM guardian_contact"))


def test_tc_dcon_01b_one_email_belongs_to_one_person(hub: Hub, room: Any) -> None:
    class_id, _, csrf, teacher = room
    first, second = (newcomer(hub, room)["student_id"] for _ in range(2))
    for bad in ("12212,com", "go@go,com", "go@go", "12212.com", "go@@go.com", "go@go..com"):
        r = hub.contact(first, csrf, email=bad)
        assert r.status_code == 422 and r.json()["errors"][0]["code"] == "format", bad
    mine = f"one+{first}@example.test"
    assert hub.contact(first, csrf, email=mine).status_code == 204
    assert hub.contact(first, csrf, email=mine).status_code == 204  # the same person can save it again
    staff_email = hub.sql("SELECT email FROM staff_user WHERE id = :i", i=teacher)[0][0]
    for taken in (mine, mine.upper(), staff_email):
        r = hub.contact(second, csrf, email=taken)
        assert r.status_code == 422 and r.json()["errors"][0] == {
            "field": "email",
            "code": "taken",
            "message_key": "errors.email.taken",
        }
    assert hub.students(class_id)[second]["email_hint"] is None  # nothing was saved
    hub.sql("UPDATE student SET archived_at = now(), archived_reason = 'left' WHERE id = :s", s=first)
    assert hub.contact(second, csrf, email=mine).status_code == 204  # a removed student gives it up


def test_tc_dcon_02_a_class_request_makes_one_private_link_each(hub: Hub, room: Any) -> None:
    class_id, _, csrf, _ = room
    kids = [newcomer(hub, room)["student_id"] for _ in range(4)]
    for kid in kids[:3]:
        hub.contact(kid, csrf)
    first = hub.ask(class_id, csrf, student_ids=[kids[0]]).json()
    assert first["asked"] == 1
    r = hub.ask(class_id, csrf).json()
    got = {s["student_id"]: s["result"] for s in r["students"]}
    assert got == {kids[0]: "pending", kids[1]: "asked", kids[2]: "asked", kids[3]: "no_email"}
    hub.deliver()
    links = {v for _, _, k, v in hub.sent if k == "consent_request"}
    assert len(links) == 3
    tokens = [link.rsplit("/", 1)[1] for link in links]
    assert all(len(t) == 22 for t in tokens)
    saved = str(hub.sql("SELECT token_hash FROM share_link")) + str(hub.sql("SELECT * FROM notification"))
    assert not any(t in saved for t in tokens)
    other, _ = hub.world.add_class()
    assert hub.ask(class_id, csrf, student_ids=[str(uuid.uuid4())]).status_code == 422
    assert hub.ask(other, csrf).status_code == 404


def test_tc_dcon_03_the_link_opens_the_form_at_once_and_looking_changes_nothing(hub: Hub, room: Any) -> None:
    class_id, _, _, _ = room
    student, path = asked(hub, room)
    for _ in range(2):  # a mail scanner or a link preview opens it first
        page = hub.client.get(path)
        assert page.status_code == 200
    for shown in ("Ali Raza", "12", "Test", TERMS["purpose"], TERMS["terms"], "Approve", "Reject"):
        assert shown in page.text, shown
    preview = page.text[: page.text.index("</head>")]
    assert "Ali Raza" not in preview and EMAIL not in page.text and "6-digit" not in page.text
    assert hub.students(class_id)[student["student_id"]]["consent"] == "pending"
    assert hub.client.post(f"{path}/otp", data={"channel": "email"}).status_code in (404, 405)


def test_tc_dcon_04_a_parent_approves_and_the_teacher_sees_it(hub: Hub, room: Any) -> None:
    class_id, _, csrf, _ = room
    student, path = asked(hub, room)
    untick = hub.client.post(path, data={"relation": "mother", "decision": "yes"})
    assert untick.status_code == 422
    done = hub.client.post(path, data=PARENT | {"decision": "yes"})
    assert done.status_code == 200 and "Thank you" in done.text
    row = hub.students(class_id)[student["student_id"]]
    assert row["consent"] == "approved" and row["responded_at"] and row["message"]["status"] == "sent"
    types = hub.sql("SELECT type, method FROM consent WHERE student_id = :s", s=student["student_id"])
    assert {tuple(t) for t in types} == {("parent", "parent_link"), ("teacher_visibility", "parent_link")}
    used = hub.client.get(path)
    assert used.status_code == 410 and "already answered" in used.text
    assert hub.client.post(path, data=PARENT | {"decision": "no"}).status_code == 410
    again = hub.ask(class_id, csrf).json()["students"][0]
    assert again["result"] == "has_consent"


def test_tc_dcon_04_an_ok_needs_a_free_seat(hub: Hub, room: Any) -> None:  # TC-LIC-02, FR-107
    hub.world.set_licence("institution", seats=1)
    _, first = asked(hub, room)
    other = newcomer(hub, room, name="Sana Noor")
    hub.contact(other["student_id"], room[2])
    hub.ask(room[0], room[2], student_ids=[other["student_id"]])
    second = hub.newest("consent_request")
    assert "Thank you" in hub.client.post(first, data=PARENT | {"decision": "yes"}).text
    full = hub.client.post(second, data=PARENT | {"decision": "yes"})
    assert "plan is full" in full.text
    assert not hub.sql("SELECT 1 FROM consent WHERE student_id = :s", s=other["student_id"])
    hub.world.set_licence("institution", seats=2)
    assert "Thank you" in hub.client.post(second, data=PARENT | {"decision": "yes"}).text


def test_tc_dcon_05_a_no_stays_on_record_when_the_school_asks_again(hub: Hub, room: Any) -> None:
    class_id, _, _, teacher = room
    student, path = asked(hub, room)
    assert "saved: no" in hub.client.post(path, data=PARENT | {"decision": "no"}).text
    assert not hub.sql("SELECT 1 FROM consent WHERE student_id = :s", s=student["student_id"])
    csrf = hub.as_staff(teacher)
    assert hub.students(class_id)[student["student_id"]]["consent"] == "rejected"
    with pytest.raises(DBAPIError):
        hub.sql(
            "UPDATE consent_request SET status = 'approved' WHERE student_id = :s",
            s=student["student_id"],
        )
    assert hub.ask(class_id, csrf).json()["asked"] == 1
    past = hub.client.get(f"/v1/dash/students/{student['student_id']}/messages").json()
    assert [r["status"] for r in past["requests"]] == ["pending", "rejected"]


def test_tc_dcon_09_revoked_expired_and_replaced_links_stop(hub: Hub, room: Any) -> None:
    class_id, _, csrf, _ = room
    student, first = asked(hub, room)
    sid = student["student_id"]
    request_id = hub.students(class_id)[sid]["request_id"]
    assert hub.post(f"consent-requests/{request_id}:resend", csrf).json()["shared"] is True
    second = hub.newest("consent_request")
    assert first != second and hub.client.get(first).status_code == 410
    assert hub.client.get(second).status_code == 200
    assert hub.post(f"consent-requests/{request_id}:revoke", csrf).status_code == 204
    assert hub.client.get(second).status_code == 410
    assert hub.students(class_id)[sid]["consent"] == "revoked"
    assert hub.post(f"consent-requests/{request_id}:resend", csrf).status_code == 409

    hub.ask(class_id, csrf)
    third = hub.newest("consent_request")
    hub.sql(
        "UPDATE share_link SET expires_at = now() - interval '1 minute' WHERE id = "
        "(SELECT share_link_id FROM consent_request WHERE student_id = :s AND status = 'pending')",
        s=sid,
    )
    hub.sql(
        "UPDATE consent_request SET expires_at = now() - interval '1 minute' "
        "WHERE student_id = :s AND status = 'pending'",
        s=sid,
    )
    assert hub.client.get(third).status_code == 410
    assert hub.students(class_id)[sid]["consent"] == "expired"
    assert expire_consent_requests(hub.jobs) >= 1
    assert hub.students(class_id)[sid]["consent"] == "expired"


def test_tc_dcon_10_taking_an_ok_back_is_recorded_and_stops_sharing(hub: Hub, room: Any) -> None:
    class_id, _, _, teacher = room
    student, path = asked(hub, room)
    hub.client.post(path, data=PARENT | {"decision": "yes"})
    csrf = hub.as_staff(teacher)
    sid = student["student_id"]
    request_id = hub.students(class_id)[sid]["request_id"]
    assert hub.post(f"consent-requests/{request_id}:revoke", csrf).status_code == 204
    row = hub.students(class_id)[sid]
    assert row["consent"] == "revoked"
    assert not hub.sql("SELECT 1 FROM consent WHERE student_id = :s AND withdrawn_at IS NULL", s=sid)


def test_tc_dcon_11_without_a_provider_nothing_claims_to_be_sent(hub: Hub, room: Any) -> None:
    class_id, _, csrf, _ = room
    hub.ready()
    student = newcomer(hub, room)["student_id"]
    hub.contact(student, csrf)
    r = hub.ask(class_id, csrf).json()
    assert r["students"][0]["messages"] == {"email": "not_configured"}
    assert hub.deliver() == (0, 0) and hub.sent == []
    assert hub.students(class_id)[student]["message"]["status"] == "not_configured"
    options = hub.client.get("/v1/dash/options").json()
    assert not any(c["configured"] for c in options["channels"])


def test_tc_dcon_12_failures_are_retried_then_reported(hub: Hub, room: Any) -> None:
    class_id, _, csrf, _ = room
    student = newcomer(hub, room)["student_id"]
    hub.contact(student, csrf)

    def down(*_: Any) -> str | None:
        raise TimeoutError

    def refused(*_: Any) -> str | None:
        raise notify.Refused("http_400")

    for fault in (down, refused):
        hub.senders = {"email": notify.Sender("test", fault)}
        hub.ask(class_id, csrf, replace=True)
        for _ in range(notify.TRIES + 1):
            hub.deliver()
            hub.sql("UPDATE notification SET next_try_at = now() WHERE status = 'queued'")
    rows = hub.sql(
        "SELECT channel, status, error, attempts, payload_sealed FROM notification WHERE student_id = :s "
        "ORDER BY created_at",
        s=student,
    )
    assert [tuple(r) for r in rows] == [
        ("email", "failed", "TimeoutError", notify.TRIES, None),
        ("email", "failed", "http_400", 1, None),
    ]
    assert hub.students(class_id)[student]["message"]["status"] == "failed"


# ---------------------------------------------------------------------------------------------- results
@pytest.fixture
def done(hub: Hub, client: TestClient, world: World, pack: str) -> tuple[Player, uuid.UUID, str]:  # noqa: F811
    """A student who finished everything, in a class with a teacher (signed in) and a parent contact."""
    player = Player(client, world, pack)
    class_id = world.class_ids[-1]
    hub.sql(
        "INSERT INTO consent (student_id, type, method, notice_version) "
        "VALUES (:s, 'teacher_visibility', 'parent_link', 'x')",
        s=player.id,
    )
    player.play_all()
    player.put(*finished())
    csrf = hub.as_staff(hub.add_staff("teacher", [class_id]))
    assert hub.contact(player.id, csrf).status_code == 204
    return player, class_id, csrf


def only(hub: Hub, class_id: uuid.UUID) -> dict[str, Any]:
    (row,) = hub.client.get(f"/v1/dash/classes/{class_id}/results").json()
    return dict(row)


def test_tc_share_15_a_teacher_reviews_approves_and_the_parent_opens_it(hub: Hub, done: Any) -> None:
    player, class_id, csrf = done
    result = player.compute()
    assert result.status_code == 200, result.text
    row = only(hub, class_id)
    assert (row["status"], row["link"], row["shared_at"]) == ("pending", "none", None)
    hub.deliver()
    assert not [m for m in hub.sent if m[2] == "result_ready"]  # nothing goes out before the yes

    review = hub.client.get(f"/v1/dash/results/{row['release_id']}").json()
    assert len(review["cards"]) == 3 and review["evidence"] and review["problem"] is None
    sent = hub.post(f"results/{row['release_id']}:approve", csrf, {"channels": ["email"]}).json()
    assert sent == {"shared": True, "reason": None, "messages": {"email": "queued"}}
    path = hub.newest("result_ready")
    row = only(hub, class_id)
    assert (row["status"], row["mode"], row["link"]) == ("approved", "teacher", "live")
    assert row["decided_at"] and row["shared_at"] and row["message"]["status"] == "sent"

    locked = hub.client.get(path)
    assert "Test Student" not in locked.text and review["cards"][0]["name"] not in locked.text
    page = hub.unlock(path)
    for shown in ["Test Student", "Plan B", *(c["name"] for c in review["cards"]), review["evidence"][0]]:
        assert shown in page.text, shown
    assert hub.post(f"results/{row['release_id']}:approve", csrf).status_code == 409


def report(hub: Hub, done: Any) -> str:
    """The path of a report link the school sent."""
    player, class_id, csrf = done
    player.compute()
    hub.post(f"results/{only(hub, class_id)['release_id']}:approve", csrf)
    return hub.newest("result_ready")


def test_tc_otp_01_wrong_old_and_repeated_codes_fail(hub: Hub, done: Any) -> None:
    path = report(hub, done)
    hub.client.post(f"{path}/otp", data={"channel": "email"})
    first = hub.newest("otp")
    wrong = f"{(int(first) + 1) % 10**6:06d}"
    for _ in range(5):
        assert hub.client.post(f"{path}/otp/verify", data={"code": wrong}).status_code == 422
    assert hub.client.post(f"{path}/otp/verify", data={"code": first}).status_code == 422  # locked
    too_soon = hub.client.post(f"{path}/otp", data={"channel": "email"})
    assert too_soon.status_code == 429
    hub.let_codes()
    hub.client.post(f"{path}/otp", data={"channel": "email"})
    second = hub.newest("otp")
    ok = hub.client.post(f"{path}/otp/verify", data={"code": second}, follow_redirects=False)
    assert ok.status_code == 303
    cookie = ok.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=strict" in cookie and f"path={path.lower()}" in cookie
    assert hub.client.post(f"{path}/otp/verify", data={"code": second}).status_code == 422  # one use
    assert first not in str(hub.sql("SELECT * FROM otp_challenge"))


def test_tc_otp_02_the_number_of_codes_is_limited(hub: Hub, done: Any) -> None:
    path = report(hub, done)
    answers = []
    for _ in range(6):
        hub.sql("DELETE FROM rate_limit WHERE key LIKE 'otp_gap%'")
        answers.append(hub.client.post(f"{path}/otp", data={"channel": "email"}).status_code)
    assert answers == [200] * 5 + [429]
    # A channel without an address or provider is never used, whatever the form says.
    assert hub.client.post(f"{path}/otp", data={"channel": "whatsapp"}).status_code == 422


def test_tc_otp_03_a_pass_for_one_link_opens_no_other(hub: Hub, done: Any) -> None:
    _, class_id, csrf = done
    first = report(hub, done)
    assert "Plan B" in hub.unlock(first).text
    given = next(c.value for c in hub.client.cookies.jar if c.name == "rahyaab_pass")
    release = only(hub, class_id)["release_id"]
    hub.post(f"results/{release}:share", csrf)
    second = hub.newest("result_ready")
    page = hub.client.get(second, headers={"Cookie": f"rahyaab_pass={given}"})
    assert "Plan B" not in page.text and "6-digit code" in page.text
    assert hub.client.get(f"/p/{secrets.token_hex(11)}").status_code == 410


def test_tc_share_16_automatic_approval_shares_at_once(hub: Hub, done: Any) -> None:
    player, class_id, csrf = done
    hub.client.patch(
        f"/v1/dash/classes/{class_id}/settings",
        json={"auto_approve_results": True},
        headers={"X-CSRF-Token": csrf},
    )
    assert player.compute().status_code == 200
    row = only(hub, class_id)
    assert (row["status"], row["mode"], row["link"]) == ("approved", "automatic", "live")
    assert hub.newest("result_ready").startswith("/p/")
    player.compute()  # the same result again sends nothing twice
    hub.deliver()
    assert len([m for m in hub.sent if m[2] == "result_ready"]) == 1


def test_tc_share_17_automatic_approval_never_shares_unfinished_games(hub: Hub, done: Any) -> None:
    player, class_id, _ = done
    hub.sql("UPDATE school_class SET auto_approve_results = true WHERE id = :c", c=class_id)
    hub.sql("DELETE FROM game_progress WHERE student_id = :s", s=player.id)
    player.put(game("valley-explorer", 9), game("apna-mela", 35), game("naya-shehar", 4, status="skipped"))
    r = player.compute()
    assert r.status_code == 409 and r.json()["code"] == "games_incomplete"
    hub.deliver()
    assert hub.client.get(f"/v1/dash/classes/{class_id}/results").json() == [] and hub.sent == []


def test_tc_share_18_a_game_restarted_after_the_result_blocks_approval(hub: Hub, done: Any) -> None:
    from test_results import uuid7

    player, class_id, csrf = done
    player.compute()
    player.put(game("apna-mela", 0, attempt=uuid7()))
    release = only(hub, class_id)["release_id"]
    r = hub.post(f"results/{release}:approve", csrf)
    assert r.status_code == 409 and r.json()["errors"][0]["code"] == "games_incomplete"


def test_tc_share_19_a_rejected_result_is_kept_from_the_parent(hub: Hub, done: Any) -> None:
    player, class_id, csrf = done
    player.compute()
    release = only(hub, class_id)["release_id"]
    assert hub.post(f"results/{release}:reject", csrf, {"reason": "Talk first"}).status_code == 204
    assert hub.post(f"results/{release}:share", csrf).status_code == 409
    assert only(hub, class_id)["status"] == "rejected"
    assert player.compute().status_code == 200  # the student's own result is untouched
    assert hub.post(f"results/{release}:approve", csrf).status_code == 200  # a teacher may think again


def test_tc_share_20_links_can_be_stopped_and_sent_again(hub: Hub, done: Any) -> None:
    player, class_id, csrf = done
    player.compute()
    release = only(hub, class_id)["release_id"]
    hub.post(f"results/{release}:approve", csrf)
    first = hub.newest("result_ready")
    assert hub.post(f"results/{release}:stop", csrf).status_code == 204
    assert hub.client.get(first).status_code == 410 and only(hub, class_id)["link"] == "ended"
    assert hub.post(f"results/{release}:share", csrf).json()["shared"] is True
    second = hub.newest("result_ready")
    assert hub.client.get(second).status_code == 200
    hub.sql(
        "UPDATE share_link SET expires_at = now() - interval '1 minute' WHERE student_id = :s",
        s=player.id,
    )
    assert hub.client.get(second).status_code == 410


def test_tc_share_21_no_email_means_approved_but_not_shared(hub: Hub, done: Any) -> None:
    player, class_id, csrf = done
    hub.sql("DELETE FROM guardian_contact WHERE student_id = :s", s=player.id)
    player.compute()
    release = only(hub, class_id)["release_id"]
    assert hub.post(f"results/{release}:approve", csrf).json() == {
        "shared": False,
        "reason": "no_email",
        "messages": {},
    }
    row = only(hub, class_id)
    assert (row["status"], row["shared_at"], row["has_contact"]) == ("approved", None, False)
    hub.contact(player.id, csrf)
    assert hub.post(f"results/{release}:share", csrf).json()["shared"] is True


def test_tc_share_22_a_message_names_nobody(hub: Hub, done: Any) -> None:
    for kind in ("consent_request", "result_ready", "otp"):
        words = notify.letter(kind, "VALUE")
        assert "VALUE" in plain(words) and "Test" not in words.subject + plain(words)


# ----------------------------------------------------------------------------------------------- caching
def test_tc_cache_01_hits_until_the_version_changes_or_time_passes() -> None:
    now = [0.0]
    cache, made, key = ClassCache(ttl_s=10, clock=lambda: now[0]), [], uuid.uuid4()

    def get(version: int, view: str = "a", class_id: uuid.UUID = key) -> int:
        return cache.get(class_id, view, version, lambda: made.append(1) or len(made))

    assert [get(1), get(1), get(2), get(2)] == [1, 1, 2, 2]
    assert get(2, view="b") == 3 and get(2, class_id=uuid.uuid4()) == 4
    now[0] = 11
    assert get(2) == 5 and (cache.hits, cache.misses) == (2, 5)


def test_tc_cache_02_every_change_shows_at_once(hub: Hub, room: Any) -> None:
    class_id, _, csrf, _ = room
    assert hub.students(class_id) == {}
    student, path = asked(hub, room)
    sid = student["student_id"]
    assert hub.students(class_id)[sid]["message"]["status"] == "sent"
    cache = hub.client.app.state.class_cache  # type: ignore[attr-defined]
    hits = cache.hits
    assert hub.students(class_id) == hub.students(class_id) and cache.hits >= hits + 2
    hub.client.post(path, data=PARENT | {"decision": "yes"})
    hub.as_staff(room[3])
    assert hub.students(class_id)[sid]["consent"] == "approved"


def test_tc_cache_03_progress_is_never_stale(hub: Hub, done: Any) -> None:
    from test_results import uuid7

    player, class_id, _ = done
    url = f"/v1/dash/classes/{class_id}/progress"
    assert hub.client.get(url).json()["students"][0]["overall_percent"] == 100
    player.put(game("apna-mela", 0, attempt=uuid7()))
    assert hub.client.get(url).json()["students"][0]["overall_percent"] == 66


def test_tc_cache_04_a_cached_list_is_still_refused_to_others(hub: Hub, room: Any) -> None:
    class_id, _, _, teacher = room
    newcomer(hub, room)
    assert len(hub.students(class_id)) == 1
    hub.sql("DELETE FROM staff_class WHERE staff_id = :s", s=teacher)  # taken off the class
    assert hub.client.get(f"/v1/dash/classes/{class_id}/students").status_code == 404
