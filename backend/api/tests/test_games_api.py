"""Per-game progress, restart, skip and the completion check (FR-117 to FR-119). Cases TC-PROG-01..10."""

from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from support import World
from test_results import URL as COMPUTE
from test_results import Student, choices, uuid7

from rahyaab_api import completion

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
