"""The student's progress in each game (FR-117 to FR-119).

    GET /me/games    the three games, and whether the student may have a result yet
    PUT /me/games    the phone's progress; sent after every step, and repeated until it arrives

Only after the family's OK, like every upload. Progress only moves forward within one attempt, so a
late or repeated message, or an empty new phone, never takes progress away. Only a restart does, and it
carries the id of the new attempt (a UUIDv7 made on the phone, newer than the last one). The answer is
always what is stored afterwards.
"""

from __future__ import annotations

from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import Connection, text

from rahyaab_api import completion
from rahyaab_api.auth import CurrentStudent, current_student
from rahyaab_api.db import get_engine
from rahyaab_api.problems import ProblemError
from rahyaab_api.ratelimit import Limit, enforce

router = APIRouter(tags=["games"])
SAVE_LIMIT = Limit("games:student", 600, 60 * 60)

GameId = Literal["valley-explorer", "apna-mela", "naya-shehar"]


class GameIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    game_id: GameId
    status: completion.Status
    done_units: int = Field(ge=0, le=500)
    total_units: int = Field(ge=1, le=500)
    attempt_from: UUID | None = None

    @model_validator(mode="after")
    def _adds_up(self) -> GameIn:
        if self.done_units > self.total_units:
            raise ValueError("more done than there is")
        if (self.status == "completed") != (self.done_units == self.total_units):
            raise ValueError("completed means every unit is done")
        if self.status == "not_started" and self.done_units:
            raise ValueError("a game that has not started has nothing done")
        if self.attempt_from is not None and self.attempt_from.version != 7:
            raise ValueError("attempt_from must be a UUIDv7")
        return self


class GamesIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    games: list[GameIn] = Field(min_length=1, max_length=len(completion.GAMES))

    @model_validator(mode="after")
    def _once_each(self) -> GamesIn:
        if len({g.game_id for g in self.games}) != len(self.games):
            raise ValueError("each game once")
        return self


class GameOut(BaseModel):
    game_id: str
    name: str
    status: completion.Status
    done_units: int
    total_units: int
    percent: int
    evidence_received: bool


class GamesOut(BaseModel):
    games: list[GameOut]
    overall_percent: int
    recorded: bool  # False until this phone (or an earlier one) has sent progress
    eligible: bool  # a result may be made now
    unfinished: list[str]
    skipped: list[str]


_SAVE = text(
    """
    INSERT INTO game_progress AS gp (student_id, game_id, status, done_units, total_units,
    attempt_from, completed_at)
    VALUES (:s, :g, :status, :done, :total, :attempt, CASE WHEN :status = 'completed' THEN now() END)
    ON CONFLICT (student_id, game_id) DO UPDATE SET
      status = EXCLUDED.status, done_units = EXCLUDED.done_units, total_units = EXCLUDED.total_units,
      attempt_from = EXCLUDED.attempt_from, updated_at = now(),
      completed_at = CASE WHEN EXCLUDED.status = 'completed' THEN coalesce(gp.completed_at, now()) END
    WHERE (gp.status, gp.done_units, gp.total_units, gp.attempt_from)
          IS DISTINCT FROM (EXCLUDED.status, EXCLUDED.done_units, EXCLUDED.total_units, EXCLUDED.attempt_from)
      AND (
        -- a restart: a newer attempt than the one stored
        (EXCLUDED.attempt_from IS NOT NULL AND (gp.attempt_from IS NULL OR EXCLUDED.attempt_from >
        gp.attempt_from)) -- the same attempt: never backwards, and a completed game stays completed
        OR (EXCLUDED.attempt_from IS NOT DISTINCT FROM gp.attempt_from
            AND gp.status <> 'completed' AND EXCLUDED.done_units >= gp.done_units
            AND NOT (EXCLUDED.status = 'not_started' AND gp.status <> 'not_started'))
      )
    """
)


def _require_consent(conn: Connection, student_id: UUID) -> None:
    found = conn.execute(
        text(
            "SELECT 1 FROM consent WHERE student_id = :s AND type IN ('parent', 'self') AND "
            "withdrawn_at IS NULL"
        ),
        {"s": student_id},
    ).first()
    if found is None:
        raise ProblemError(403, "consent_required", "Progress is saved online once your family says OK")


def view(state: completion.Completion) -> GamesOut:
    return GamesOut(
        games=[
            GameOut(
                game_id=g.game_id,
                name=g.name,
                status=g.status,
                done_units=g.done_units,
                total_units=g.total_units,
                percent=g.percent,
                evidence_received=g.evidence,
            )
            for g in state.games
        ],
        overall_percent=completion.overall([g.percent for g in state.games]),
        recorded=state.recorded,
        eligible=state.eligible,
        unfinished=[] if state.eligible else [g.game_id for g in state.unfinished],
        skipped=[g.game_id for g in state.games if g.status == "skipped"],
    )


@router.get("/me/games", response_model=GamesOut)
def my_games(request: Request, student: Annotated[CurrentStudent, Depends(current_student)]) -> GamesOut:
    with get_engine(request).connect() as conn:
        return view(completion.read(conn, student.student_id))


@router.put("/me/games", response_model=GamesOut)
def save_my_games(
    body: GamesIn, request: Request, student: Annotated[CurrentStudent, Depends(current_student)]
) -> GamesOut:
    engine = get_engine(request)
    enforce(engine, SAVE_LIMIT, str(student.student_id))
    with engine.begin() as conn:
        # The student's row first, like a compute: two requests of one student never interleave or deadlock.
        conn.execute(text("SELECT 1 FROM student WHERE id = :s FOR UPDATE"), {"s": student.student_id})
        _require_consent(conn, student.student_id)
        for g in sorted(body.games, key=lambda g: g.game_id):
            conn.execute(
                _SAVE,
                {
                    "s": student.student_id,
                    "g": g.game_id,
                    "status": g.status,
                    "done": g.done_units,
                    "total": g.total_units,
                    "attempt": g.attempt_from,
                },
            )
        return view(completion.read(conn, student.student_id))
