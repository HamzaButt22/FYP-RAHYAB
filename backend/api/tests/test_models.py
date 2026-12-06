"""The model registry (FR-82): register, activate and roll back scoring versions with the admin command.

Activation needs an evaluation report (TC-SCORE-09); activating an older version is the rollback; results
are saved only by an active version, and old results keep theirs. Database tests (skipped without one).
"""

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from support import World
from test_results import Student, choices

from rahyaab_api import admin

SHA = "a" * 64
IDS = ("test-ranker-2026.12.0", "test-ranker-2026.12.1")


def run(engine: Engine, fn, *args, **kwargs):  # type: ignore[no-untyped-def]
    with engine.begin() as conn:
        return fn(conn, *args, **kwargs)


def active(engine: Engine, model_id: str) -> bool:
    with engine.connect() as conn:
        return bool(
            conn.execute(text("SELECT active FROM model_version WHERE id = :i"), {"i": model_id}).scalar_one()
        )


@pytest.fixture
def models(world: World) -> Iterator[Engine]:
    yield world.admin
    with world.admin.begin() as conn:
        conn.execute(text("DELETE FROM model_version WHERE id = ANY(:ids)"), {"ids": list(IDS)})


def test_tc_score_09_a_model_without_an_evaluation_report_is_not_activated(models: Engine) -> None:
    run(models, admin.add_model, IDS[0], "ranker", "university", "s3://models/r0.txt", SHA)
    with pytest.raises(admin.AdminError) as e:
        run(models, admin.activate_model, IDS[0])
    assert e.value.code == "no_eval_report"
    assert not active(models, IDS[0])
    with pytest.raises(admin.AdminError) as again:  # the same id twice
        run(models, admin.add_model, IDS[0], "ranker", "university", "s3://models/r0.txt", SHA)
    assert again.value.code == "exists"
    with pytest.raises(admin.AdminError):  # not a sha256
        run(models, admin.add_model, IDS[1], "ranker", "university", "s3://models/r1.txt", "abc")


def test_tc_score_21_activating_swaps_the_version_and_an_older_one_rolls_back(models: Engine) -> None:
    run(models, admin.add_model, IDS[0], "ranker", "university", "s3://m/r0", SHA, "docs/eval/r0.md")
    run(models, admin.add_model, IDS[1], "ranker", "university", "s3://m/r1", SHA)
    assert run(models, admin.activate_model, IDS[0]) is None
    assert run(models, admin.activate_model, IDS[1], "docs/eval/r1.md") == IDS[0]  # the report given now
    assert active(models, IDS[1]) and not active(models, IDS[0])
    assert run(models, admin.activate_model, IDS[0]) == IDS[1]  # rollback
    assert active(models, IDS[0]) and not active(models, IDS[1])
    listed = {m["id"]: m for m in run(models, admin.list_models)}
    assert listed[IDS[0]]["active"] and listed[IDS[1]]["eval_report_uri"] == "docs/eval/r1.md"
    with models.connect() as conn:
        actions = conn.execute(
            text("SELECT action FROM audit_log WHERE object LIKE :o"), {"o": f"model:{IDS[0]}%"}
        ).scalars()
        assert "model.activate" in set(actions)


def test_tc_score_21_results_are_saved_only_by_an_active_model(
    api: TestClient, world: World, pack: str
) -> None:
    s = Student(api, world, pack)
    s.play_weeks(choices("IRCSEA"))
    first = s.compute()
    assert first.status_code == 200
    m3 = first.json()["model_version"]
    with world.admin.begin() as conn:
        conn.execute(text("UPDATE model_version SET active = false WHERE id = :i"), {"i": m3})
    try:
        s.play([("R-I", "I")], week=4)  # new play: a new result would be needed
        r = s.compute()
        assert r.status_code == 503 and r.json()["code"] == "model_inactive"
    finally:
        with world.admin.begin() as conn:
            conn.execute(text("UPDATE model_version SET active = true WHERE id = :i"), {"i": m3})
    assert s.compute().status_code == 200  # back in service: the new result is saved
