"""POST /v1/results/compute, GET /v1/results/latest and /why (FR-45, FR-46, FR-51, FR-56; RFC-0003).

Play is inserted straight into the database (sitting, run, events), so each test controls exactly which
choices exist. Database tests (skipped without a test database).
"""

import json
import secrets
import time
import uuid
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from support import World

FRAMEWORKS = Path(__file__).resolve().parents[3] / "design" / "game" / "frameworks"

URL = "/v1/results/compute"
JOIN_URL = "/v1/auth/student/join"
RIASEC = "RIASEC"
PAIRS = [f"{a}-{b}" for i, a in enumerate(RIASEC) for b in RIASEC[i + 1 :]]


def uuid7() -> str:
    ms = int(time.time() * 1000)
    value = (ms << 80) | (0x7 << 76) | (secrets.randbits(12) << 64) | (0b10 << 62) | secrets.randbits(62)
    return str(uuid.UUID(int=value))


def choices(prefer: str, rounds: int = 2) -> list[tuple[str, str]]:
    out = []
    for _ in range(rounds):
        for pair in PAIRS:
            a, b = pair.split("-")
            out.append((pair, a if prefer.index(a) < prefer.index(b) else b))
    return out


class Student:
    def __init__(
        self, api: TestClient, world: World, pack: str, consented: bool = True, grade: int = 10
    ) -> None:
        self.api, self.world, self.pack = api, world, pack
        _, code = world.add_class(grade=grade)
        body = world.body(code, grade=grade)
        if grade >= 11:
            body["birth_year"] = 2009
        joined = api.post(JOIN_URL, json=body).json()
        self.id = uuid.UUID(joined["student_id"])
        if consented:
            world.give_ok(self.id)
        self.headers = {"Authorization": f"Bearer {joined['access_token']}"}
        with world.admin.connect() as conn:
            self.device = conn.execute(
                text("SELECT id FROM device WHERE student_id = :s"), {"s": self.id}
            ).scalar_one()

    def play(
        self,
        picks: list[tuple[str, str]],
        week: int = 1,
        practice: bool = False,
        a11y: bool = False,
        complete: bool = True,
        puzzles: tuple[tuple[str, str, dict[str, Any]], ...] | list[tuple[str, str, dict[str, Any]]] = (),
    ) -> None:
        """One run: the choices, then any puzzle events as (event type, item id, data), then week_complete."""
        sitting, run = uuid7(), uuid7()
        with self.world.admin.begin() as conn:
            conn.execute(
                text(
                    "INSERT INTO sitting (id, student_id, device_id, started_at) VALUES (:id, :s, :d, now())"
                ),
                {"id": sitting, "s": self.id, "d": self.device},
            )
            conn.execute(
                text(
                    "INSERT INTO game_run (id, sitting_id, week, story_version, content_version, practice) "
                    "VALUES (:id, :sit, :w, 'test@1.0.0', :cv, :p)"
                ),
                {"id": run, "sit": sitting, "w": week, "cv": self.pack, "p": practice},
            )
            events: list[tuple[str, str | None, dict[str, Any]]] = [("run_start", None, {})]
            events += [("choice_made", None, {"pair": p, "picked": k}) for p, k in picks]
            events += list(puzzles)
            if complete:
                events.append(("week_complete", None, {"week": week}))
            for seq, (kind, item, data) in enumerate(events):
                conn.execute(
                    text(
                        "INSERT INTO raw_event (event_id, run_id, seq, type, monotonic_ms, item_id, "
                        "a11y_mode, data) VALUES (:e, :r, :seq, :t, :ms, :item, :a, CAST(:d AS jsonb))"
                    ),
                    {
                        "e": uuid7(),
                        "r": run,
                        "seq": seq,
                        "t": kind,
                        "i": item,
                        "ms": seq * 10.0,
                        "item": item,
                        "a": a11y,
                        "d": json.dumps(data),
                    },
                )

    def compute(self) -> Any:
        return self.api.post(URL, headers=self.headers)

    def play_weeks(self, picks: list[tuple[str, str]], weeks: int = 4) -> None:
        """The picks spread over `weeks` completed weeks, as the game does (results open after week 4)."""
        size = -(-len(picks) // weeks)  # ceiling: every week gets its share, the last one the rest
        for week in range(1, weeks + 1):
            self.play(picks[(week - 1) * size : week * size], week=week)


def test_without_consent_there_is_no_result(api: TestClient, world: World, pack: str) -> None:
    s = Student(api, world, pack, consented=False)
    s.play(choices("IRCSEA"))
    r = s.compute()
    assert r.status_code == 403 and r.json()["code"] == "consent_required"


def test_no_ranking_before_week_four(api: TestClient, world: World, pack: str) -> None:  # FR-52
    s = Student(api, world, pack)
    s.play_weeks(choices("IRCSEA"), weeks=2)  # clear answers, every pair twice, but only two weeks
    r = s.compute()
    assert r.status_code == 409 and r.json()["code"] == "insufficient_evidence"
    assert r.json()["errors"][0]["code"] == "too_few_weeks"
    assert world.scalar("SELECT count(*) FROM recommendation WHERE student_id = :s", s=s.id) == 0
    s.play([], week=3)
    s.play([], week=4)
    assert s.compute().status_code == 200  # the same answers open the paths once week 4 is done


def test_too_little_play_asks_for_one_more_week(api: TestClient, world: World, pack: str) -> None:  # FR-51
    s = Student(api, world, pack)
    s.play_weeks(choices("IRCSEA", rounds=1)[:6])  # four weeks, but far too few choices
    r = s.compute()
    assert r.status_code == 409 and r.json()["code"] == "insufficient_evidence"
    assert r.json()["errors"][0]["code"] == "low_coverage"
    assert world.scalar("SELECT count(*) FROM recommendation WHERE student_id = :s", s=s.id) == 0


def test_a_full_week_set_gives_three_cards_and_stores_them(api: TestClient, world: World, pack: str) -> None:
    s = Student(api, world, pack)
    picks = choices("IRCSEA")
    for week in range(1, 5):  # spread over four weeks, as the game does
        s.play(picks[(week - 1) * 8 : week * 8], week=week)
    r = s.compute()
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["mode"] == "inter" and body["provisional"] is True and body["confidence"] in {"low", "medium"}
    assert len(body["ranked"]) == 3
    for card in body["ranked"]:
        assert set(card) - {"continuity"} == {  # no numeric fit (FR-54)
            "stream_id",
            "kind",
            "fit_band",
            "reasons",
            "academic",
            "doors",
            "plan_b",
        }
        assert card["plan_b"] and 2 <= len(card["reasons"]) <= 3
    # TC-SCORE-22 (FR-52): the Blueprint header says how many weeks were used; slides name the top 2 types
    assert body["weeks_played"] == 4 and body["top_interests"] == ["I", "R"]  # an order, never a number
    assert world.scalar("SELECT count(*) FROM trait_estimate WHERE student_id = :s", s=s.id) == 6
    latest = api.get("/v1/results/latest", headers=s.headers).json()
    assert latest["id"] == body["id"]
    again = s.compute().json()  # the same inputs give the stored result, not a new one (RFC-0003)
    assert again["id"] == body["id"]
    assert world.scalar("SELECT count(*) FROM recommendation WHERE student_id = :s", s=s.id) == 1


def test_practice_and_accessible_mode_runs_are_never_scored(api: TestClient, world: World, pack: str) -> None:
    s = Student(api, world, pack)
    s.play(choices("IRCSEA"), practice=True)
    s.play(choices("IRCSEA"), a11y=True)
    assert s.compute().status_code == 409


def test_after_the_extra_week_a_result_always_opens(
    api: TestClient, world: World, pack: str
) -> None:  # FR-51
    s = Student(api, world, pack)
    few = choices("IRCSEA", rounds=1)[:6]
    for week in (1, 2, 3, 4, 4):  # the extra week replays week-4 content: weeks are 0-4 in the envelope
        s.play(few if week == 1 else [], week=week)
    r = s.compute()
    assert r.status_code == 200 and r.json()["confidence"] == "low"


def test_new_play_makes_a_new_result_that_supersedes_the_old(
    api: TestClient, world: World, pack: str
) -> None:
    s = Student(api, world, pack)
    s.play_weeks(choices("IRCSEA"))
    first = s.compute().json()
    s.play(choices("IRCSEA", rounds=1), week=4)  # more play (the extra week)
    second = s.compute().json()
    assert second["id"] != first["id"]
    assert world.scalar("SELECT supersedes FROM recommendation WHERE id = :i", i=second["id"]) == uuid.UUID(
        first["id"]
    )


def test_why_shows_contributions_and_rules_only_to_the_owner(
    api: TestClient, world: World, pack: str
) -> None:
    owner, other = Student(api, world, pack), Student(api, world, pack)
    owner.play_weeks(choices("IRCSEA"))
    result_id = owner.compute().json()["id"]
    why = api.get(f"/v1/results/{result_id}/why", headers=owner.headers)
    assert why.status_code == 200
    body = why.json()
    assert len(body["paths"]) == 3 and body["evidence"]["choices"] == 30
    for path in body["paths"]:
        assert path["contributions"] and all(c["contribution"] > 0 for c in path["contributions"])
    assert api.get(f"/v1/results/{result_id}/why", headers=other.headers).status_code == 404
    assert api.get("/v1/results/latest", headers=other.headers).status_code == 404


def test_audit_g_004_after_consent_is_withdrawn_the_result_is_not_shown(
    api: TestClient, world: World, pack: str
) -> None:
    s = Student(api, world, pack)
    s.play_weeks(choices("IRCSEA"))
    result_id = s.compute().json()["id"]
    with world.admin.begin() as conn:
        conn.execute(text("UPDATE consent SET withdrawn_at = now() WHERE student_id = :s"), {"s": s.id})
    for url in ("/v1/results/latest", f"/v1/results/{result_id}/why"):
        r = api.get(url, headers=s.headers)
        assert r.status_code == 403 and r.json()["code"] == "consent_required", (url, r.text)


def test_why_explains_choices_path_types_and_rule_sources(
    api: TestClient, world: World, pack: str
) -> None:  # FR-56: a real explanation, not only a count
    s = Student(api, world, pack)
    s.play_weeks(choices("IRCSEA"))  # I always wins, A always loses; every pair twice
    body = api.get(f"/v1/results/{s.compute().json()['id']}/why", headers=s.headers).json()
    profile = body["evidence"]["interest_profile"]
    assert [p["type"] for p in profile] == list("IRCSEA")
    assert profile[0] == {"type": "I", "chosen": 10, "offered": 10}
    assert profile[-1] == {"type": "A", "chosen": 0, "offered": 10}
    for path in body["paths"]:
        assert len(path["path_types"]) == 3 and set(path["path_types"]) <= set(RIASEC)
        assert {r["id"] for r in path["rules"]} == set(path["rules_applied"])
        for rule in path["rules"]:
            assert rule["source"] and rule["verification"] in {"primary", "reported", "unverified"}


@pytest.mark.parametrize(
    ("grade", "mode"), [(8, "explore"), (9, "matric"), (10, "inter"), (11, "continue"), (12, "summary")]
)
def test_tc_score_18_19_every_class_gets_its_own_stage(
    api: TestClient, world: World, pack: str, grade: int, mode: str
) -> None:  # FR-50
    s = Student(api, world, pack, grade=grade)
    s.play_weeks(choices("IRCSEA"))
    r = s.compute()
    assert r.status_code == 200, r.text
    body = r.json()
    streams = json.loads((FRAMEWORKS / "streams.json").read_text(encoding="utf-8"))
    stage_doc = json.loads((FRAMEWORKS / "stages.json").read_text(encoding="utf-8"))
    level = {9: "8", 10: "9-10"}.get(grade)
    of = streams["by_class"][level]["paths"] if level else stage_doc["areas"]  # no stream given: areas
    assert body["mode"] == mode and {c["stream_id"] for c in body["ranked"]} <= {p["id"] for p in of}
    assert body["guidance"]["grade"] == grade
    assert s.api.get("/v1/results/latest", headers=s.headers).json()["id"] == body["id"]


def one(world: World, sql: str, **params: Any) -> Any:
    with world.admin.connect() as conn:
        return conn.execute(text(sql), params).one()


# ---------------------------------------------------------------------------------- puzzles (M2 interim)
def shehar_puzzles(family: str, correct: list[bool], level: int = 3) -> list[tuple[str, str, dict[str, Any]]]:
    """Naya Shehar's shape: one task_result per puzzle, `correct` already the first attempt."""
    return [
        (
            "task_result",
            f"shehar_{family}-{i:02d}",
            {
                "family": family,
                "correct": ok,
                "solved": True,
                "attempt": 1 if ok else 2,
                "level": level,
                "week": 1,
            },
        )
        for i, ok in enumerate(correct)
    ]


def test_tc_score_16_puzzle_results_count_towards_the_paths(api: TestClient, world: World, pack: str) -> None:
    picks = choices("IRCSEA")
    results = {}
    for name, ok in (("strong", True), ("weak", False)):
        s = Student(api, world, pack)
        for week in range(1, 5):
            extra = shehar_puzzles("NUM", [ok] * 2) + shehar_puzzles("LOG", [ok] * 2) if week <= 2 else []
            extra = [(k, f"{i}-w{week}", d) for k, i, d in extra]
            s.play(picks[(week - 1) * 8 : week * 8], week=week, puzzles=extra)
        r = s.compute()
        assert r.status_code == 200, r.text
        results[name] = (s, r.json())

    strong_s, strong = results["strong"]
    _, weak = results["weak"]
    assert strong["tasks_measured"] == ["LOG", "NUM"] and weak["tasks_measured"] == ["LOG", "NUM"]
    assert any(r["code"] == "ability_support" for card in strong["ranked"] for r in card["reasons"])

    # Every path's ability term is higher for the strong student than for the weak one.
    def ability_terms(result_id: str) -> list[float]:
        contributions = world.scalar("SELECT contributions FROM recommendation WHERE id = :id", id=result_id)
        return [c["ability"] for c in contributions.values() if "ability" in c]

    # Weak logic and numerical results push the paths that need them down, often out of the top 3.
    assert ability_terms(strong["id"])
    assert all(w < min(ability_terms(strong["id"])) for w in ability_terms(weak["id"]))
    assert [c["stream_id"] for c in strong["ranked"]] != [c["stream_id"] for c in weak["ranked"]]
    versions = world.scalar("SELECT model_versions FROM recommendation WHERE id = :id", id=strong["id"])
    assert versions["m2"].startswith("m2-interim")
    constructs = world.scalar(
        "SELECT array_agg(construct ORDER BY construct) FROM trait_estimate WHERE student_id = :s",
        s=strong_s.id,
    )
    assert set(constructs) == {"R", "I", "A", "S", "E", "C", "LOG", "NUM"}


def test_puzzles_need_enough_first_attempts_outside_accessible_mode(
    api: TestClient, world: World, pack: str
) -> None:  # FR-27, FR-98
    s = Student(api, world, pack)
    picks = choices("IRCSEA")
    valley = []  # Valley's shape: a difficulty when shown, then one result per try
    for i in range(4):
        item = f"valley_vl{i + 1}"
        valley.append(("task_item_presented", item, {"family": "LOG", "difficulty": i + 1}))
        valley.append(("task_result", item, {"family": "LOG", "correct": False, "attempt": 1}))
        valley.append(("task_result", item, {"family": "LOG", "correct": True, "attempt": 2}))  # never counts
    for week in range(1, 5):
        extra = valley if week == 1 else []
        if week == 2:
            extra = shehar_puzzles("NUM", [True] * 3)  # three puzzles: too few to report numerical
        s.play(picks[(week - 1) * 8 : week * 8], week=week, puzzles=extra)
    # Accessible mode: played, never measured (FR-98).
    s.play([], week=4, a11y=True, complete=False, puzzles=shehar_puzzles("PLN", [True] * 6))
    body = s.compute().json()
    assert body["tasks_measured"] == ["LOG"]
    ability = world.scalar("SELECT features FROM recommendation WHERE id = :id", id=body["id"])["ability"]
    assert ability["logic"]["items"] == 4 and ability["logic"]["correct"] == 0  # second tries ignored


def test_without_puzzles_nothing_changes(api: TestClient, world: World, pack: str) -> None:
    s = Student(api, world, pack)
    picks = choices("IRCSEA")
    for week in range(1, 5):
        s.play(picks[(week - 1) * 8 : week * 8], week=week)
    body = s.compute().json()
    assert body["tasks_measured"] == []
    versions = world.scalar("SELECT model_versions FROM recommendation WHERE id = :id", id=body["id"])
    assert "m2" not in versions


def test_tc_score_17_marks_from_the_profile_count_in_the_result(
    api: TestClient, world: World, pack: str
) -> None:
    s = Student(api, world, pack)
    picks = choices("IRCSEA")
    for week in range(1, 5):
        s.play(picks[(week - 1) * 8 : week * 8], week=week)
    plain = s.compute().json()
    marks = {"biology": 91, "chemistry": 88, "physics": 84}
    assert api.patch("/v1/me/profile", headers=s.headers, json={"marks": marks}).status_code == 200
    with_marks = s.compute().json()
    assert with_marks["id"] != plain["id"]  # new inputs, a new result
    row = one(world, "SELECT contributions FROM recommendation WHERE id = :i", i=with_marks["id"])
    assert "marks" in row.contributions["pre_medical"]


def test_tc_edge_13_an_o_level_student_gets_a_level_bundles(api: TestClient, world: World, pack: str) -> None:
    s = Student(api, world, pack, grade=10)
    s.play_weeks(choices("IRCSEA"))
    plain = s.compute().json()
    assert plain["mode"] == "inter"
    r = api.patch("/v1/me/profile", headers=s.headers, json={"situation": "o_a_level"})
    assert r.status_code == 200, r.text
    body = s.compute().json()
    assert body["mode"] == "alevel" and body["id"] != plain["id"]  # FR-104: the situation sets the mode
    assert {c["stream_id"] for c in body["ranked"]} <= {
        "a_level_medical",
        "a_level_engineering",
        "a_level_computing",
        "a_level_humanities",
    }
    assert body["current_fit"] is None
    assert body["situation"] == "o_a_level" and plain["situation"] is None  # the note on Results (FR-104)


def test_tc_edge_10_a_promoted_student_is_re_ranked_without_replaying_and_keeps_the_old_result(
    api: TestClient, world: World, pack: str
) -> None:
    s = Student(api, world, pack, grade=8)
    s.play_weeks(choices("IRCSEA"))
    before = s.compute().json()
    assert before["mode"] == "explore"
    r = api.patch(
        "/v1/me/profile",
        headers={**s.headers, "Content-Type": "application/merge-patch+json"},
        json={"grade": 9},
    )
    assert r.status_code == 200, r.text
    after = s.compute().json()
    assert after["mode"] == "matric" and after["id"] != before["id"]
    count = one(world, "SELECT count(*) AS n FROM recommendation WHERE student_id = :s", s=s.id)
    assert count.n == 2  # the class 8 result stays as history (append-only, ADR-0005)


def test_fr_101_play_older_than_12_months_is_not_reused(api: TestClient, world: World, pack: str) -> None:
    s = Student(api, world, pack)
    s.play_weeks(choices("IRCSEA"))
    assert s.compute().status_code == 200
    with world.admin.begin() as conn:
        # raw_event is append-only (a trigger); only this test session skips triggers to age the play.
        conn.execute(text("SET LOCAL session_replication_role = replica"))
        conn.execute(
            text(
                "UPDATE raw_event SET received_at = now() - interval '13 months' WHERE run_id IN "
                "(SELECT gr.id FROM game_run gr JOIN sitting si ON si.id = gr.sitting_id "
                "WHERE si.student_id = :s)"
            ),
            {"s": s.id},
        )
    r = s.compute()
    assert r.status_code == 409 and r.json()["errors"][0]["code"] == "too_few_weeks"


def test_tc_game_11_value_moments_are_words_on_the_result_and_never_move_a_path(
    api: TestClient, world: World, pack: str
) -> None:
    picks = {
        1: [("weekend_job", "relationships")],
        2: [("team_lead", "independence"), ("fair_coach", "support")],
        3: [("stall_profit", "achievement"), ("own_way", "independence")],
        4: [("credit", "support"), ("credit", "recognition")],  # changed their mind: the last pick counts
    }
    with_values, without = Student(api, world, pack), Student(api, world, pack)
    interest = choices("SAIREC")
    for week in range(1, 5):
        week_picks = interest[(week - 1) * 8 : week * 8]
        moments = [("value_choice", d, {"dilemma_id": d, "picked": v}) for d, v in picks[week]]
        with_values.play(week_picks, week=week, puzzles=moments)
        without.play(week_picks, week=week)
    a, b = with_values.compute().json(), without.compute().json()
    assert a["values"] == ["independence"]  # the only value picked every time it was offered
    assert b["values"] == []
    assert a["ranked"] == b["ranked"]  # FR-92: explanations only, never part of the fit


def reactions(prefer: str, per_type: int = 2) -> list[tuple[str, str, dict[str, Any]]]:
    """Naya Shehar's "how was it?" taps as the phone sends them (sheharBridge: reaction {type, value})."""
    value = {t: "loved" if i < 2 else "okay" if i < 4 else "meh" for i, t in enumerate(prefer)}
    return [
        ("reaction", f"shehar_rx_{t}{n}", {"type": t, "value": value[t], "week": 1})
        for n in range(per_type)
        for t in RIASEC
    ]


def test_tc_score_28_choices_and_reaction_taps_use_the_calibrated_tirt_map_model(
    api: TestClient, world: World, pack: str
) -> None:
    s = Student(api, world, pack)
    picks = choices("IRCSEA")  # 30 forced choices
    taps = reactions("IRCSEA")  # 12 taps: 42 answers, all six types, so the TIRT estimate is ready
    for week in range(1, 5):
        s.play(picks[(week - 1) * 8 : week * 8], week=week, puzzles=taps[(week - 1) * 3 : week * 3])
    r = s.compute()
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["provisional"] is True  # simulated calibration: still "a first look"
    sql = "SELECT model_versions->>'irt' AS irt FROM recommendation WHERE id = :i"
    irt = one(world, sql, i=body["id"]).irt
    assert irt.startswith("m1-tirt-map-")
    models = world.scalar(
        "SELECT count(DISTINCT model_version) FROM trait_estimate "
        "WHERE student_id = :s AND model_version = :m",
        s=s.id,
        m=irt,
    )
    assert models == 1  # the six interest estimates are stored under the TIRT model id
    assert set(body["top_interests"][:2]) == {"I", "R"}  # both "loved"; their order is the model's call


def test_tc_score_28_without_reaction_taps_the_result_stays_on_m1_counts(
    api: TestClient, world: World, pack: str
) -> None:
    s = Student(api, world, pack)
    s.play_weeks(choices("IRCSEA"))
    r = s.compute()
    assert r.status_code == 200, r.text
    sql = "SELECT model_versions->>'irt' AS irt FROM recommendation WHERE id = :i"
    irt = one(world, sql, i=r.json()["id"]).irt
    assert irt.startswith("m1-counts-")


def test_tc_score_28_reactivating_m1_counts_rolls_back_and_the_taps_are_ignored(
    api: TestClient, world: World, pack: str
) -> None:
    s = Student(api, world, pack)
    picks, taps = choices("IRCSEA"), reactions("IRCSEA")
    for week in range(1, 5):
        s.play(picks[(week - 1) * 8 : week * 8], week=week, puzzles=taps[(week - 1) * 3 : week * 3])
    swap = "UPDATE model_version SET active = :on WHERE id = :i"
    with world.admin.begin() as conn:  # the rollback, as `admin model-activate m1-counts-2026.11.0` does it
        conn.execute(text(swap), {"on": False, "i": "m1-tirt-map-2026.12.0"})
        conn.execute(text(swap), {"on": True, "i": "m1-counts-2026.11.0"})
    try:
        r = s.compute()
        assert r.status_code == 200, r.text
        sql = "SELECT model_versions->>'irt' AS irt FROM recommendation WHERE id = :i"
        assert one(world, sql, i=r.json()["id"]).irt.startswith("m1-counts-")
    finally:
        with world.admin.begin() as conn:
            conn.execute(text(swap), {"on": False, "i": "m1-counts-2026.11.0"})
            conn.execute(text(swap), {"on": True, "i": "m1-tirt-map-2026.12.0"})
