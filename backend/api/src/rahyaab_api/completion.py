"""How far a student is in each game, and whether a result may be made (FR-117 to FR-119).

The phone measures progress from each game's own save, in that game's units, and sends it here
(routers/games.py). One calculation for everyone: percent = done / total rounded down, and 100 only for
a completed game, so 99% is the most an unfinished game shows.

A result needs all three games completed, and answers from each of them on the server: a phone that says
"completed" but has not uploaded anything does not count. A skipped game is never evidence. When
a student restarts
a game, `attempt_from` marks where the new attempt begins; choices and puzzles of older runs of that
game are left out (run ids are UUIDv7, so they sort by time). Nothing uploaded is ever deleted by a restart.

Students who finished on an app version from before this (no progress rows) are judged by their
completed weeks, as they were then: four weeks contain every game.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Literal
from uuid import UUID

from sqlalchemy import Connection, text

Status = Literal["not_started", "in_progress", "completed", "skipped"]
GAMES: dict[str, str] = {
    "valley-explorer": "Valley Explorer",
    "apna-mela": "Apna Mela",
    "naya-shehar": "Naya Shehar",
}
LEGACY_WEEKS = 4

# A run (alias gr) whose answers count: not of a skipped game, and not from before the game was restarted.
COUNTS = """
    NOT EXISTS (SELECT 1 FROM game_progress gp
                WHERE gp.student_id = s.student_id AND gp.game_id = split_part(gr.story_version, '@', 1)
                  AND (gp.status = 'skipped' OR (gp.attempt_from IS NOT NULL AND gr.id < gp.attempt_from)))
"""

_EVIDENCE = text(
    f"""
    SELECT DISTINCT split_part(gr.story_version, '@', 1) AS game
    FROM game_run gr JOIN sitting s ON s.id = gr.sitting_id
    WHERE s.student_id = :s AND NOT gr.practice AND {COUNTS}
      AND EXISTS (SELECT 1 FROM raw_event re WHERE re.run_id = gr.id
                  AND re.type IN ('choice_made', 'reaction', 'task_result'))
    """  # noqa: S608 - fixed SQL fragments only; every value is a bound parameter
)


@dataclass(frozen=True)
class Game:
    game_id: str
    name: str
    status: Status
    done_units: int
    total_units: int
    percent: int
    evidence: bool  # answers from this attempt have reached the server


@dataclass(frozen=True)
class Completion:
    games: list[Game]
    recorded: bool  # the phone has sent progress (False: an app from before January 2027)
    eligible: bool

    @property
    def unfinished(self) -> list[Game]:
        return [g for g in self.games if not (g.status == "completed" and g.evidence)]


def percent(status: str, done: int, total: int) -> int:
    if status == "completed":
        return 100
    return min(99, 100 * done // total) if total > 0 else 0


def overall(percents: list[int]) -> int:
    """The average over every game, 100 only when each is 100."""
    return sum(percents) // len(percents) if percents else 0


def read(conn: Connection, student_id: UUID) -> Completion:
    rows = {
        r.game_id: r
        for r in conn.execute(
            text("SELECT game_id, status, done_units, total_units FROM game_progress WHERE student_id = :s"),
            {"s": student_id},
        )
    }
    evidence = set(conn.execute(_EVIDENCE, {"s": student_id}).scalars())
    games = []
    for game_id, name in GAMES.items():
        r: Any = rows.get(game_id)
        status: Status = r.status if r else "not_started"
        done, total = (r.done_units, r.total_units) if r else (0, 0)
        games.append(
            Game(game_id, name, status, done, total, percent(status, done, total), game_id in evidence)
        )
    if rows:
        eligible = all(g.status == "completed" and g.evidence for g in games)
    else:
        weeks = conn.execute(
            text(
                "SELECT count(DISTINCT gr.week) FROM raw_event re JOIN game_run gr ON gr.id = re.run_id "
                "JOIN sitting s ON s.id = gr.sitting_id "
                "WHERE s.student_id = :s AND NOT gr.practice AND re.type = 'week_complete'"
            ),
            {"s": student_id},
        ).scalar_one()
        known = evidence & set(GAMES)
        eligible = int(weeks) >= LEGACY_WEEKS and known in (set(), set(GAMES))
    return Completion(games, bool(rows), eligible)
