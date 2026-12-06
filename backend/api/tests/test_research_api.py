"""Research endpoints: the counsellor panel (FR-79) and the de-identified export (FR-85).

    GET  /v1/research/vignettes   blinded vignettes with the paths to rank (counsellors and teachers)
    POST /v1/research/labels      one rater's ranked top 3 for a vignette
    GET  /v1/research/export      a ZIP of CSV files, research-consented students only (researchers)
Database tests (skipped without a test database).
"""

import csv
import io
import re
import zipfile
from collections import Counter
from collections.abc import Iterator
from typing import Any

import pytest
import test_dashboard_api
from fastapi.testclient import TestClient
from sqlalchemy import Engine
from support import PEPPER, World
from test_dashboard_api import School

from rahyaab_api.routers.research import fleiss_kappa, k_anonymous, participant_code

client = test_dashboard_api.client  # shared fixtures
school = test_dashboard_api.school

VIGNETTES = "/v1/research/vignettes"
LABELS = "/v1/research/labels"
EXPORT = "/v1/research/export"


@pytest.fixture
def labels(school: School) -> Iterator[None]:
    """Removes the test raters' labels before their accounts are removed."""
    yield
    school.sql("DELETE FROM panel_label WHERE rater_id = ANY(:ids)", ids=school.staff)


def label(c: TestClient, csrf: str, vignette: str, ranked: list[str]) -> Any:
    return c.post(
        LABELS, json={"vignette_id": vignette, "ranked_streams": ranked}, headers={"X-CSRF-Token": csrf}
    )


def test_tc_res_02_vignettes_are_blinded_and_a_rater_saves_and_changes_a_top_3(
    school: School, labels: None
) -> None:
    c = school.client
    csrf = school.as_staff(school.add_staff("counsellor"))
    r = c.get(VIGNETTES)
    assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
    items = r.json()
    assert len(items) >= 100
    first = items[0]
    assert set(first) == {
        "id",
        "grade",
        "board",
        "current_group",
        "riasec",
        "abilities",
        "options",
        "ranked_streams",
        "synthetic",
    }
    assert all("gender" not in v and "nickname" not in v for v in items)
    options = [o["id"] for o in first["options"]]
    assert len(options) >= 3 and all(o["name"] for o in first["options"])
    assert label(c, csrf, first["id"], options[:3]).status_code == 201
    assert label(c, csrf, first["id"], [options[2], options[0], options[1]]).status_code == 201  # changed
    saved = next(v for v in c.get(VIGNETTES).json() if v["id"] == first["id"])
    assert saved["ranked_streams"] == [options[2], options[0], options[1]]


def test_tc_res_02_labels_are_checked(school: School, labels: None) -> None:
    c = school.client
    csrf = school.as_staff(school.add_staff("teacher"))
    first = c.get(VIGNETTES).json()[0]
    options = [o["id"] for o in first["options"]]
    bad = [
        ("v999", options[:3], "vignette_id"),
        (first["id"], [options[0], options[0], options[1]], "ranked_streams"),  # the same path twice
        (first["id"], [options[0], options[1], "astronaut"], "ranked_streams"),  # not a path for this class
    ]
    for vignette, ranked, field in bad:
        r = label(c, csrf, vignette, ranked)
        assert r.status_code == 422 and r.json()["errors"][0]["field"] == field, r.text
    assert label(c, csrf, first["id"], options[:2]).status_code == 422
    assert c.post(LABELS, json={"vignette_id": first["id"], "ranked_streams": options[:3]}).status_code == 403


def test_tc_res_03_research_roles(school: School) -> None:
    c = school.client
    for role, vignettes, export in [
        ("researcher", 403, 200),
        ("school_admin", 403, 403),
        ("admin", 403, 403),
        ("counsellor", 200, 403),
    ]:
        school.as_staff(school.add_staff(role, school=role not in {"researcher", "admin"}))
        assert c.get(VIGNETTES).status_code == vignettes, role
        assert c.get(EXPORT).status_code == export, role
    c.cookies.clear()
    assert c.get(VIGNETTES).status_code == 401 and c.get(EXPORT).status_code == 401


def test_fleiss_kappa() -> None:
    # Perfect agreement on top-1 -> 1; a textbook case with 3 raters (two items agree, one splits).
    assert fleiss_kappa([["a", "a", "a"], ["b", "b", "b"]]) == 1.0
    assert round(fleiss_kappa([["a", "a", "a"], ["b", "b", "b"], ["a", "b", "c"]]) or 0, 4) == 0.4375
    assert fleiss_kappa([["a"]]) is None  # one rater per item: nothing to agree on


def test_k_anonymity_suppresses_then_drops_small_groups() -> None:
    rows = [{"participant": f"P{i}", "grade": 9, "board": "FBISE", "age_band": "13-15"} for i in range(5)]
    rows += [
        {"participant": f"Q{i}", "grade": 10, "board": b, "age_band": "13-15"} for i, b in enumerate("AABBB")
    ]
    rows += [{"participant": "R0", "grade": 12, "board": "AJK", "age_band": "16-17"}]  # alone: dropped
    out = k_anonymous(rows, 5)
    assert [r["participant"] for r in out] == [f"P{i}" for i in range(5)] + [f"Q{i}" for i in range(5)]
    assert {r["board"] for r in out if r["grade"] == 10} == {"*"}  # two small boards merged by suppression
    groups = Counter((r["grade"], r["board"], r["age_band"]) for r in out)
    assert min(groups.values()) >= 5


def test_tc_priv_02_the_export_is_opted_in_only_and_de_identified(
    school: School, world: World, admin: Engine, labels: None
) -> None:
    c = school.client
    class_id, code = world.add_class(grade=9)
    joined = []
    for research in [True] * 6 + [False]:
        slip = world.add_slip(class_id, research=research, teacher=True)
        c.cookies.clear()
        r = c.post("/v1/auth/student/join", json=world.body(code, claim_code=slip))
        assert r.status_code == 201, r.text
        joined.append(r.json())
    for s in joined[:3]:
        school.play_weeks(s, 4)
        c.cookies.clear()
        assert (
            c.post(
                "/v1/results/compute", headers={"Authorization": f"Bearer {s['access_token']}"}
            ).status_code
            == 200
        )
    counsellor = school.add_staff("counsellor")
    csrf = school.as_staff(counsellor)
    first = c.get(VIGNETTES).json()[0]
    assert label(c, csrf, first["id"], [o["id"] for o in first["options"][:3]]).status_code == 201

    school.as_staff(school.add_staff("researcher", school=False))
    r = c.get(EXPORT)
    assert r.status_code == 200 and r.headers["content-type"] == "application/zip"
    assert r.headers["cache-control"] == "no-store"
    files = zipfile.ZipFile(io.BytesIO(r.content))
    assert {
        "participants.csv",
        "results.csv",
        "traits.csv",
        "labels.csv",
        "agreement.json",
        "README.txt",
    } <= set(files.namelist())
    everything = b"".join(files.read(n) for n in files.namelist()).decode("utf-8")
    nicknames = [
        world.scalar("SELECT nickname FROM student WHERE id = :s", s=s["student_id"]) for s in joined
    ]
    assert not any(n in everything for n in nicknames)
    assert not re.search(
        r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", everything
    )  # no UUIDs
    assert str(counsellor) not in everything
    people = list(csv.DictReader(io.StringIO(files.read("participants.csv").decode("utf-8"))))
    codes = {p["participant"] for p in people}
    said_yes = {participant_code(PEPPER, s["student_id"]) for s in joined[:6]}
    assert said_yes <= codes and participant_code(PEPPER, joined[6]["student_id"]) not in codes
    assert all(re.fullmatch(r"P[0-9a-f]{12}", p) for p in codes)
    groups = Counter((p["grade"], p["board"], p["age_band"]) for p in people)
    assert min(groups.values()) >= 5  # k-anonymity on class, board and age band
    results = list(csv.DictReader(io.StringIO(files.read("results.csv").decode("utf-8"))))
    assert (
        len({r["participant"] for r in results} & codes) >= 3 and {r["participant"] for r in results} <= codes
    )
    assert world.scalar("SELECT count(*) FROM audit_log WHERE action = 'research.export'") >= 1
    again = zipfile.ZipFile(io.BytesIO(c.get(EXPORT).content))
    assert {
        p["participant"] for p in csv.DictReader(io.StringIO(again.read("participants.csv").decode()))
    } == codes
