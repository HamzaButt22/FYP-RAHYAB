"""The student's own profile (S-05, FR-101, FR-104): read it, and change the facts the results depend on.

GET /me/profile returns the profile. PATCH /me/profile (JSON merge patch) changes the class (the class
check-in, FR-101: sending it, changed or not, counts as a check-in), the board, the current group, the
student's situation and their marks (FR-08: optional Matric or class 9 percentages per subject, as the
student says; the whole set is replaced, and an empty set clears it); nickname and district come later. A
field set to null is cleared (not the class). A new class keeps the current group only if that class can have
it (class 9 to 10 keeps the Matric group; class 10 to 11 needs an Intermediate stream, so it is cleared).

The current group depends on the class (streams.json, by_class): class 8 has no group yet; class 9-10 has
a Matric group (the class-8 decision: matric_science_bio, matric_science_cs, ...); class 11-12 has an
Intermediate stream (the class 9-10 decision: pre_medical, ics, ...). The results engine reads the group
for the doors (rules.py: does the student have Biology?). Changing a fact does not change a stored result;
the next POST /results/compute uses it.
"""

from __future__ import annotations

import json
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, ConfigDict, Field, field_validator
from rahyaab_scoring import rules
from sqlalchemy import Connection, text
from starlette.concurrency import run_in_threadpool

from rahyaab_api.auth import CurrentStudent, current_student
from rahyaab_api.db import get_engine
from rahyaab_api.problems import ProblemError, field_error
from rahyaab_api.routers.results import frameworks

router = APIRouter(tags=["profile"])

Board = Literal["FBISE", "PUNJAB", "SINDH", "KPK", "BALOCHISTAN", "AJK", "CAMBRIDGE", "OTHER"]
Situation = Literal[
    "repeating_class",
    "private_candidate",
    "returning_learner",
    "changed_board",
    "o_a_level",
    "dae",
    "madrassa_or_foreign",
]
# congruence.MARKS_SUBJECTS (the scorer reads the same keys).
Subject = Literal["overall", "math", "physics", "chemistry", "biology", "computer", "english", "urdu"]
Percent = Annotated[float, Field(ge=0, le=100, allow_inf_nan=False)]
EDITABLE = ("grade", "board", "current_group", "situation", "marks")
CHECK_IN_EVERY = "9 months"  # FR-101: reassessment 9 months after joining or after the last check-in
UPDATE = text(
    """
    UPDATE student SET
      grade         = CASE WHEN :set_grade         THEN :value_grade         ELSE grade         END,
      class_checked_at = CASE WHEN :set_grade      THEN now()                ELSE class_checked_at END,
      board         = CASE WHEN :set_board         THEN :value_board         ELSE board         END,
      current_group = CASE WHEN :set_current_group THEN :value_current_group ELSE current_group END,
      situation     = CASE WHEN :set_situation     THEN :value_situation     ELSE situation     END,
      marks         = CASE WHEN :set_marks         THEN CAST(:value_marks AS jsonb) ELSE marks    END
    WHERE id = :s
    """
)


class ProfileUpdate(BaseModel):
    """The fields a student can change now. Unknown or not-yet-editable fields are refused (422)."""

    model_config = ConfigDict(extra="forbid", strict=True)

    grade: Annotated[int, Field(ge=8, le=12)] | None = None
    board: Board | None = None
    current_group: str | None = None
    situation: Situation | None = None
    marks: dict[Subject, Percent] | None = None

    @field_validator("grade")
    @classmethod
    def _grade_is_never_cleared(cls, value: int | None) -> int:
        if value is None:
            raise ValueError("a class is needed")
        return value


def _class_paths(grade: int) -> list[dict[str, Any]]:
    """The paths a student in this class may have as current group, on any board (empty: no group yet)."""
    streams, _ = frameworks()
    decided_in = {9: "8", 10: "8", 11: "9-10", 12: "9-10"}.get(grade)
    return list(streams["by_class"][decided_in]["paths"]) if decided_in else []


def groups_for(grade: int, board: str | None) -> tuple[str, ...]:
    """The current-group ids a student in this class can have on this board (Punjab-only: PUNJAB)."""
    return tuple(p["id"] for p in _class_paths(grade) if rules.offered_on(p, board))


def _read(conn: Connection, student_id: UUID) -> dict[str, Any]:
    row = conn.execute(
        text(
            "SELECT id, nickname, grade, board, current_group, district, marks, class_id, age_band, "
            "situation, coalesce(class_checked_at, created_at) < now() - CAST(:every AS interval) "
            "AS check_in_due FROM student WHERE id = :s"
        ),
        {"s": student_id, "every": CHECK_IN_EVERY},
    ).one()
    return {
        "student_id": str(row.id),
        "nickname": row.nickname,
        "grade": int(row.grade),
        "board": row.board,
        "current_group": row.current_group,
        "district": row.district,
        "marks": row.marks,
        "class_id": str(row.class_id) if row.class_id else None,
        "age_band": row.age_band,
        "situation": row.situation,
        "groups": list(groups_for(int(row.grade), row.board)),
        "check_in_due": bool(row.check_in_due),  # Home asks "Has your class changed?" (FR-101)
    }


def _update(engine: Any, student_id: UUID, patch: ProfileUpdate) -> dict[str, Any]:
    changes = {k: getattr(patch, k) for k in EDITABLE if k in patch.model_fields_set}
    if "marks" in changes:
        changes["marks"] = json.dumps(changes["marks"]) if changes["marks"] else None
    with engine.begin() as conn:
        stored = conn.execute(
            text("SELECT grade, board, current_group FROM student WHERE id = :s"), {"s": student_id}
        ).one()
        grade = int(changes.get("grade", stored.grade))
        board = changes.get("board", stored.board)
        known = {p["id"] for p in _class_paths(grade)}
        if "current_group" not in changes and stored.current_group not in known:
            changes["current_group"] = None  # a new class that cannot have the old group (class 10 to 11)
        group = changes.get("current_group", stored.current_group)
        problem = None
        if changes.get("current_group") is not None and group not in known:
            problem = "not_for_your_class"
        elif group in known and group not in groups_for(grade, board):  # also when only the board changes
            problem = "not_on_your_board"
        if problem:
            raise ProblemError(
                422,
                "validation_failed",
                "Please check the highlighted field",
                errors=[field_error("current_group", problem)],
            )
        if changes:
            params: dict[str, Any] = {"s": student_id}
            for (
                field
            ) in EDITABLE:  # set_x: whether the patch named x (null clears it); value_x: the new value
                params[f"set_{field}"] = field in changes
                params[f"value_{field}"] = changes.get(field)
            conn.execute(UPDATE, params)
        return _read(conn, student_id)


@router.get("/me/profile")
def get_profile(
    request: Request, student: Annotated[CurrentStudent, Depends(current_student)]
) -> dict[str, Any]:
    with get_engine(request).connect() as conn:
        return _read(conn, student.student_id)


@router.patch("/me/profile")
async def update_profile(
    patch: ProfileUpdate, request: Request, student: Annotated[CurrentStudent, Depends(current_student)]
) -> dict[str, Any]:
    return await run_in_threadpool(_update, get_engine(request), student.student_id, patch)
