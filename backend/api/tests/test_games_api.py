"""Per-game progress, restart, skip and the completion check (FR-117 to FR-119). Cases TC-PROG-01..10."""

from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from support import World
from test_results import URL as COMPUTE
from test_results import Student, choices, uuid7

from rahyaab_api import completion
from rahyaab_api.routers.results import weeks_played

GAMES = "/v1/me/games"
TOTAL = {"valley-explorer": 9, "apna-mela": 35, "naya-shehar": 118}


def game(game_id: str, done: int, status: str | None = None, attempt: str | None = None) -> dict[str, Any]:
    total = TOTAL[game_id]
    status = status or ("completed" if done == total else "in_progress" if done else "not_started")
    return {
        "game_id": game_id,
        "status": status,
        "done_units": done,
        "total_units": total,
        "attempt_from": attempt,
    }


def finished() -> list[dict[str, Any]]:
    return [game(g, t) for g, t in TOTAL.items()]


class Player(Student):
    def put(self, *games: dict[str, Any]) -> Any:
        return self.api.put(GAMES, headers=self.headers, json={"games": list(games)})

    def state(self) -> dict[str, Any]:
        out: dict[str, Any] = self.api.get(GAMES, headers=self.headers).json()
        return out

    def of(self, game_id: str) -> dict[str, Any]:
        return next(g for g in self.state()["games"] if g["game_id"] == game_id)

    def compute(self) -> Any:
        return self.api.post(COMPUTE, headers=self.headers)

    def play_game(self, game_id: str, prefer: str = "IRCSEA", weeks: tuple[int, ...] = (1, 2, 3, 4)) -> None:
        """One run a week of this game; the week's completion is written by Naya Shehar, the week's
        last game."""
        for week in weeks:
            self.play(choices(prefer, rounds=1), week=week, complete=game_id == "naya-shehar")
            with self.world.admin.begin() as conn:
                conn.execute(
                    text("UPDATE game_run SET story_version = :v WHERE story_version = 'test@1.0.0'"),
                    {"v": f"{game_id}@1.0.0"},
                )

    def play_all(self) -> None:
        for game_id in TOTAL:
            self.play_game(game_id)


@pytest.fixture
def player(api: TestClient, world: World, pack: str) -> Player:
    return Player(api, world, pack)


def test_tc_prog_01_percent_is_100_only_for_a_completed_game() -> None:
    assert completion.percent("in_progress", 1, 3) == 33
    assert completion.percent("in_progress", 999, 1000) == 99
    assert completion.percent("skipped", 5, 10) == 50
    assert completion.percent("completed", 9, 9) == 100
    assert completion.percent("not_started", 0, 0) == 0
    assert completion.overall([100, 100, 99]) == 99 and completion.overall([100, 100, 100]) == 100


def test_tc_prog_02_progress_is_saved_and_read_back(player: Player) -> None:
    assert player.state()["recorded"] is False
    r = player.put(game("valley-explorer", 3), game("apna-mela", 0))
    assert r.status_code == 200, r.text
    assert player.of("valley-explorer")["percent"] == 33
    state = player.state()
    assert (state["recorded"], state["eligible"], state["overall_percent"]) == (True, False, 11)
    assert set(state["unfinished"]) == set(TOTAL)


def test_tc_prog_03_progress_never_goes_backwards_without_a_restart(player: Player) -> None:
    player.put(game("apna-mela", 20))
    player.put(game("apna-mela", 4))  # an old message arriving late
    player.put(game("apna-mela", 0))  # an empty new phone
    assert player.of("apna-mela")["done_units"] == 20
    player.put(game("apna-mela", 35))
    player.put(game("apna-mela", 34, status="skipped"))
    assert player.of("apna-mela")["status"] == "completed"


def test_tc_prog_04_a_restart_resets_only_that_game(player: Player) -> None:
    player.put(*finished())
    first, second = uuid7(), uuid7()
    first, second = sorted((first, second))
    player.put(game("apna-mela", 0, attempt=second))
    assert (player.of("apna-mela")["percent"], player.of("valley-explorer")["percent"]) == (0, 100)
    player.put(game("apna-mela", 35, attempt=first))  # from before the restart
    player.put(game("apna-mela", 35))
    assert player.of("apna-mela")["percent"] == 0


def test_tc_prog_05_nonsense_is_refused(player: Player) -> None:
    for bad in (
        game("apna-mela", 35, status="in_progress"),
        game("apna-mela", 3, status="completed"),
        game("apna-mela", 3, status="not_started"),
        {**game("apna-mela", 3), "done_units": 36},
        {**game("apna-mela", 3), "game_id": "test"},
        game("apna-mela", 3, attempt="11111111-1111-4111-8111-111111111111"),
    ):
        assert player.put(bad).status_code == 422, bad
    assert player.put(game("apna-mela", 1), game("apna-mela", 2)).status_code == 422


def test_tc_prog_06_each_student_has_their_own_progress_and_needs_consent(
    api: TestClient, world: World, pack: str, player: Player
) -> None:
    player.put(*finished())
    other = Player(api, world, pack)
    assert other.state()["overall_percent"] == 0
    waiting = Player(api, world, pack, consented=False)
    assert waiting.put(game("apna-mela", 1)).json()["code"] == "consent_required"
    assert api.get(GAMES).status_code == 401


def test_tc_prog_07_no_result_until_every_game_is_completed(player: Player) -> None:
    player.play_all()
    player.put(game("valley-explorer", 9), game("apna-mela", 20), game("naya-shehar", 50, status="skipped"))
    r = player.compute()
    assert (r.status_code, r.json()["code"]) == (409, "games_incomplete")
    assert r.json()["title"] == (
        "Your activities are not completed yet. Complete the remaining games to receive your recommendation."
    )
    assert {(e["field"], e["code"]) for e in r.json()["errors"]} == {
        ("apna-mela", "in_progress"),
        ("naya-shehar", "skipped"),
    }
    assert player.world.scalar("SELECT count(*) FROM recommendation WHERE student_id = :s", s=player.id) == 0
    player.put(game("apna-mela", 35), game("naya-shehar", 118))
    assert player.state()["eligible"] is True
    done = player.compute()
    assert done.status_code == 200, done.text
    assert len(done.json()["ranked"]) == 3


def test_tc_prog_08_saying_completed_without_answers_is_not_enough(player: Player) -> None:
    player.play_game("naya-shehar")
    player.put(*finished())
    r = player.compute()
    assert r.json()["code"] == "games_incomplete"
    assert {(e["field"], e["code"]) for e in r.json()["errors"]} == {
        ("valley-explorer", "waiting_for_upload"),
        ("apna-mela", "waiting_for_upload"),
    }


def test_tc_prog_09_after_a_restart_only_the_new_attempt_counts(player: Player) -> None:
    player.play_all()
    player.put(*finished())
    before = player.compute().json()
    count = "SELECT (features->>'choices')::int FROM recommendation WHERE id = :i"
    assert player.world.scalar(count, i=before["id"]) == 3 * 4 * 15
    attempt = uuid7()
    player.put(game("apna-mela", 0, attempt=attempt))
    assert player.compute().json()["code"] == "games_incomplete"
    player.play_game("apna-mela", prefer="RICSEA")
    player.put(game("apna-mela", 35, attempt=attempt))
    after = player.compute().json()
    assert "id" in after, after
    assert after["id"] != before["id"]
    assert player.world.scalar(count, i=after["id"]) == 3 * 4 * 15  # replaced, not added
    assert after["weeks_played"] == 4


def test_tc_prog_10_finishing_weeks_again_after_a_restart_is_not_extra_play() -> None:
    weeks = [(w, False) for w in (1, 2, 3, 4)]
    assert weeks_played(weeks + [(w, True) for w in (1, 2, 3, 4)]) == 4
    assert weeks_played([(w, True) for w in (1, 2, 3, 4)]) == 4
    assert weeks_played([(w, True) for w in (1, 2, 3, 4, 4)]) == 5  # FR-51: one more week


def test_tc_prog_10_a_student_from_before_this_version_keeps_their_result(player: Player) -> None:
    player.play_all()  # four full weeks, no progress rows
    assert player.compute().status_code == 200
    assert player.state()["eligible"] is True
