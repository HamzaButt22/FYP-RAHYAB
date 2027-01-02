"""Individual sign-up with a family link (FR-03 individual path, FR-05 method c, FR-70; RFC-0004 as built
10 Dec 2026). Test cases TC-IND-01..05.

A student with no class code joins on their own; nothing leaves the phone until a parent or guardian opens
the family link (/c/<token>), ticks that they are the parent or guardian and says yes. The method is weaker
than a school slip, so it is its own consent method (`parent_link`), it is kept out of research, and the
whole path sits behind the `individual_signup` switch (off in production until the ethics office agrees).
"""

import csv
import io
import re
import zipfile
from collections.abc import Iterator
from typing import Any

import pytest
import test_dashboard_api
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from support import API_URL, MASTER_KEY_FILE, PEPPER, REFRESH_URL, SIGNING_KEY, World, sign_refresh
from test_dashboard_api import School

from rahyaab_api import jobs
from rahyaab_api.main import create_app
from rahyaab_api.routers.research import participant_code
from rahyaab_api.settings import Settings

client = test_dashboard_api.client  # shared fixtures (research export)
school = test_dashboard_api.school

INDIVIDUAL = "/v1/auth/student/individual"
LINKS = "/v1/share-links"
FEATURES = "/v1/features"
CONSENT = re.compile(r"/c/([0-9A-Za-z]{22})$")


@pytest.fixture(autouse=True)
def fresh_limits(admin: Engine) -> Iterator[None]:
    with admin.begin() as conn:
        conn.execute(text("DELETE FROM rate_limit WHERE key LIKE 'parent_%' OR key LIKE 'share_%'"))
    yield
    with admin.begin() as conn:
        conn.execute(text("DELETE FROM rate_limit WHERE key LIKE 'parent_%' OR key LIKE 'share_%'"))


class Alone:
    """Students who joined on their own (no class), removed after the test."""

    def __init__(self, world: World) -> None:
        self.world = world
        self.ids: list[str] = []

    def join(self, api: TestClient, **overrides: Any) -> dict[str, Any]:
        body = self.world.body("unused", **overrides)
        for field in ("class_code", "name", "roll_number"):
            del body[field]
        r = api.post(INDIVIDUAL, json=body)
        assert r.status_code == 201, r.text
        data: dict[str, Any] = r.json()
        data["public_key"] = body["device"]["public_key"]
        self.ids.append(data["student_id"])
        return data

    def cleanup(self) -> None:
        with self.world.admin.begin() as conn:
            conn.execute(text("DELETE FROM student WHERE id = ANY(CAST(:ids AS uuid[]))"), {"ids": self.ids})


@pytest.fixture
def alone(world: World) -> Iterator[Alone]:
    a = Alone(world)
    yield a
    a.cleanup()


def auth(student: dict[str, Any]) -> dict[str, str]:
    return {"Authorization": f"Bearer {student['access_token']}"}


def family_link(api: TestClient, student: dict[str, Any]) -> str:
    r = api.post(LINKS, json={"scope": "consent"}, headers=auth(student))
    assert r.status_code == 201, r.text
    match = CONSENT.search(r.json()["url"])
    assert match, r.json()["url"]
    return match.group(1)


def answer(api: TestClient, token: str, **form: str) -> Any:
    return api.post(f"/c/{token}", data=form)


YES = {"decision": "yes", "relation": "mother", "guardian": "yes"}


# ------------------------------------------------------------------------------------------- joining
def test_tc_ind_01_a_student_joins_on_their_own_with_consent_pending(
    api: TestClient, world: World, alone: Alone
) -> None:
    assert api.get(FEATURES).json() == {"individual_signup": True}
    s = alone.join(api, grade=10, birth_year=2010)
    assert s["consent_state"] == "pending"
    sid = s["student_id"]
    assert world.scalar("SELECT class_id FROM student WHERE id = :i", i=sid) is None
    assert world.scalar("SELECT grade FROM student WHERE id = :i", i=sid) == 10  # their own answer
    assert world.scalar("SELECT age_verified FROM student WHERE id = :i", i=sid) is False
    assert world.scalar("SELECT count(*) FROM consent WHERE student_id = :i", i=sid) == 0
    # Two students on their own may share a nickname: there is no class list to confuse.
    alone.join(api, nickname="Same_Name")
    alone.join(api, nickname="same_name")


def test_tc_ind_01_under_13_stops_and_nothing_is_stored(api: TestClient, world: World) -> None:
    body = world.body("unused", birth_year=2016, nickname="Too_Young_Ind")
    for field in ("class_code", "name", "roll_number"):
        del body[field]
    r = api.post(INDIVIDUAL, json=body)
    assert r.status_code == 422
    assert r.json()["errors"][0]["message_key"] == "errors.birth_year.age_out_of_range"
    assert world.scalar("SELECT count(*) FROM student WHERE nickname = 'Too_Young_Ind'") == 0


def test_tc_ind_01_a_self_declared_adult_still_needs_a_family_ok(
    api: TestClient, world: World, alone: Alone
) -> None:
    s = alone.join(api, grade=12, birth_year=2000)
    assert s["consent_state"] == "pending"
    assert world.scalar("SELECT age_band FROM student WHERE id = :i", i=s["student_id"]) == "25+"


def test_tc_ind_01_the_switch_off_hides_the_whole_path(admin: Engine, world: World) -> None:
    app = create_app(
        Settings(
            app_env="test",
            database_url=API_URL,
            jwt_signing_key=SIGNING_KEY,
            code_pepper=PEPPER,
            data_key_wrapper_file=MASTER_KEY_FILE,
            individual_signup=False,
        )
    )
    with TestClient(app) as off:
        assert off.get(FEATURES).json() == {"individual_signup": False}
        body = world.body("unused", nickname="Switched_Off")
        for field in ("class_code", "name", "roll_number"):
            del body[field]
        assert off.post(INDIVIDUAL, json=body).status_code == 404
        assert off.get("/c/" + "A" * 22).status_code == 410  # the page for any link that is not active
    app.state.engine.dispose()
    assert world.scalar("SELECT count(*) FROM student WHERE nickname = 'Switched_Off'") == 0


# --------------------------------------------------------------------------------------- the link
def test_tc_ind_02_only_a_student_without_a_class_gets_a_family_link(
    api: TestClient, world: World, alone: Alone
) -> None:
    _, code = world.add_class()
    in_class = api.post("/v1/auth/student/join", json=world.body(code)).json()
    r = api.post(LINKS, json={"scope": "consent"}, headers=auth(in_class))
    assert r.status_code == 422
    assert r.json()["errors"][0]["message_key"] == "errors.scope.not_allowed"

    s = alone.join(api)
    first = family_link(api, s)
    second = family_link(api, s)  # a new link replaces the old one
    assert api.get(f"/c/{first}").status_code == 410
    assert api.get(f"/c/{second}").status_code == 200
    stored = world.scalar(
        "SELECT token_hash FROM share_link WHERE student_id = :s AND revoked_at IS NULL", s=s["student_id"]
    )
    assert second not in stored  # only the hash is kept
    assert world.scalar(
        "SELECT expires_at < now() + interval '8 days' FROM share_link WHERE student_id = :s "
        "AND revoked_at IS NULL",
        s=s["student_id"],
    )


# --------------------------------------------------------------------------------------- the page
def test_tc_ind_03_the_parent_says_yes_once(api: TestClient, world: World, alone: Alone) -> None:
    s = alone.join(api, nickname="Link_Kid")
    token = family_link(api, s)
    page = api.get(f"/c/{token}")
    assert page.status_code == 200
    assert "Link_Kid" in page.text and 'method="post"' in page.text
    assert "form-action 'self'" in page.headers["content-security-policy"]
    assert page.headers["cache-control"] == "no-store"
    # Opening the page (or a WhatsApp preview fetching it) never records anything.
    assert world.scalar("SELECT count(*) FROM consent WHERE student_id = :s", s=s["student_id"]) == 0

    done = answer(api, token, **YES)
    assert done.status_code == 200, done.text
    row = world.scalar(
        "SELECT method || ':' || type || ':' || notice_version FROM consent WHERE student_id = :s",
        s=s["student_id"],
    )
    assert row == "parent_link:parent:parent-link-2026-12"
    assert answer(api, token, **YES).status_code == 410  # used up
    assert world.scalar("SELECT count(*) FROM consent WHERE student_id = :s", s=s["student_id"]) == 1
    # The relation goes to the audit log only; no phone, name or email is asked for.
    assert (
        world.scalar(
            "SELECT count(*) FROM audit_log WHERE action = 'consent.parent_link' AND object LIKE :o",
            o=f"%{s['student_id']}%mother%",
        )
        == 1
    )

    mine = api.get("/v1/consents", headers=auth(s))
    assert mine.status_code == 200
    assert [(c["type"], c["method"], c["withdrawn_at"]) for c in mine.json()] == [
        ("parent", "parent_link", None)
    ]
    key = world.private_keys[s["public_key"]]
    r = api.post(
        REFRESH_URL,
        json={"refresh_token": s["refresh_token"], "signature": sign_refresh(key, s["refresh_token"])},
    )
    assert r.status_code == 200 and r.json()["consent_state"] == "granted"


def test_tc_ind_03_without_the_guardian_tick_nothing_is_stored(
    api: TestClient, world: World, alone: Alone
) -> None:
    s = alone.join(api)
    token = family_link(api, s)
    r = answer(api, token, decision="yes", relation="father")
    assert r.status_code == 422 and "parent or legal guardian" in r.text
    r = answer(api, token, decision="yes", relation="uncle", guardian="yes")
    assert r.status_code == 422
    assert world.scalar("SELECT count(*) FROM consent WHERE student_id = :s", s=s["student_id"]) == 0
    assert api.get(f"/c/{token}").status_code == 200  # still usable after a mistake


def test_tc_ind_03_no_stores_nothing_and_uses_the_link(api: TestClient, world: World, alone: Alone) -> None:
    s = alone.join(api)
    token = family_link(api, s)
    r = answer(api, token, decision="no")
    assert r.status_code == 200
    assert world.scalar("SELECT count(*) FROM consent WHERE student_id = :s", s=s["student_id"]) == 0
    assert api.get(f"/c/{token}").status_code == 410


def test_tc_ind_03_unknown_tokens_get_the_same_gone_page(api: TestClient) -> None:
    assert api.get("/c/" + "Z" * 22).status_code == 410
    assert api.get("/c/short").status_code == 410
    assert answer(api, "Z" * 22, **YES).status_code == 410


# ------------------------------------------------------------------------------------- withdrawing
def test_tc_ind_04_a_new_link_lets_the_family_take_back_their_ok(
    api: TestClient, world: World, alone: Alone
) -> None:
    s = alone.join(api)
    assert answer(api, family_link(api, s), **YES).status_code == 200
    token = family_link(api, s)
    page = api.get(f"/c/{token}")
    assert page.status_code == 200 and "Take back" in page.text
    assert answer(api, token, decision="withdraw").status_code == 200
    assert world.scalar(
        "SELECT withdrawn_at IS NOT NULL FROM consent WHERE student_id = :s", s=s["student_id"]
    )
    key = world.private_keys[s["public_key"]]
    r = api.post(
        REFRESH_URL,
        json={"refresh_token": s["refresh_token"], "signature": sign_refresh(key, s["refresh_token"])},
    )
    assert r.status_code == 200 and r.json()["consent_state"] == "withdrawn"
    # AUDIT-G-004: the same access token can no longer read results or upload play once the OK is taken back.
    late = r.json()
    for token in (s, late):
        latest = api.get("/v1/results/latest", headers=auth(token))
        assert latest.status_code == 403 and latest.json()["code"] == "consent_required", latest.text
        batch = api.post(
            "/v1/events:batch",
            json={"events": []},
            headers={**auth(token), "Idempotency-Key": "0192f3c8-7a1e-7c3d-9b2a-5f1e2d3c4b5a"},
        )
        assert batch.status_code == 403 and batch.json()["code"] == "consent_required", batch.text

    # 30 days after taking it back, the profile is deleted like a never-consented one.
    world.scalar(
        "UPDATE consent SET withdrawn_at = now() - interval '31 days' WHERE student_id = :s RETURNING 1",
        s=s["student_id"],
    )
    world.scalar(
        "UPDATE student SET created_at = now() - interval '60 days' WHERE id = :s RETURNING 1",
        s=s["student_id"],
    )
    jobs.purge_unconsented_students(world.admin)
    assert world.scalar("SELECT count(*) FROM student WHERE id = :s", s=s["student_id"]) == 0


# ---------------------------------------------------------------------------------------- research
def test_tc_ind_05_the_research_export_leaves_out_students_on_their_own(
    school: School, world: World, alone: Alone
) -> None:
    c = school.client
    ids = []
    for _ in range(6):  # a group big enough to pass k-anonymity if it were included
        c.cookies.clear()
        s = alone.join(c, grade=9, birth_year=2011)
        ids.append(s["student_id"])
    with world.admin.begin() as conn:
        for sid in ids:
            conn.execute(
                text(
                    "INSERT INTO consent (student_id, type, method, notice_version) VALUES "
                    "(:s, 'parent', 'parent_link', 'parent-link-2026-12'), (:s, 'research', 'in_app', 'x')"
                ),
                {"s": sid},
            )
    school.as_staff(school.add_staff("researcher", school=False))
    r = c.get("/v1/research/export")
    assert r.status_code == 200
    people = csv.DictReader(
        io.StringIO(zipfile.ZipFile(io.BytesIO(r.content)).read("participants.csv").decode())
    )
    codes = {p["participant"] for p in people}
    assert not codes & {participant_code(PEPPER, i) for i in ids}


def test_tc_ind_03_a_mistake_never_brings_back_a_replaced_link(
    api: TestClient, world: World, alone: Alone
) -> None:
    s = alone.join(api)
    old = family_link(api, s)
    assert answer(api, old, decision="yes", relation="mother").status_code == 422  # no guardian tick
    new = family_link(api, s)  # the student sends a fresh link meanwhile
    assert answer(api, old, **YES).status_code == 410
    assert world.scalar("SELECT count(*) FROM consent WHERE student_id = :s", s=s["student_id"]) == 0
    assert (
        world.scalar(
            "SELECT count(*) FROM share_link WHERE student_id = :s AND revoked_at IS NULL", s=s["student_id"]
        )
        == 1
    )
    assert answer(api, new, decision="hmm").status_code == 422  # an odd form changes nothing either
    assert answer(api, new, **YES).status_code == 200
