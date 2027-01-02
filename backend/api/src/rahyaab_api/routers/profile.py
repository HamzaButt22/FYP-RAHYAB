"""The student's own profile (S-05, FR-101, FR-104): read it, and change the facts the results depend on.

GET /me/profile returns the profile. PATCH /me/profile (JSON merge patch) changes the class (the class
check-in, FR-101: sending it, changed or not, counts as a check-in), the board, the current group, the
student's situation and their marks (FR-08: optional Matric or class 9 percentages per subject, as the
student says; the whole set is replaced, and an empty set clears it); nickname and district come later. A
field set to null is cleared (not the class). A new class keeps the current group only if that class can have
it (class 9 to 10 keeps the Matric group; class 10 to 11 needs an Intermediate stream, so it is cleared).

Name and roll number (FR-116) come back with the class, school and teachers. A student who joined
before they were asked can add them here once; after that only staff can correct them, because teachers
find students by them.

`previous_group` is the Matric group of a class 11-12 student. A student who moved up with us has it already
(every change of class, board or group is kept in academic_record); one who joined in class 11 or 12 can
give it here. It says which streams their earlier subjects fit, and is never guessed.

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
from sqlalchemy.exc import IntegrityError
from starlette.concurrency import run_in_threadpool

from rahyaab_api import people
from rahyaab_api import staff_auth as sa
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
    previous_group: str | None = None
    situation: Situation | None = None
    marks: dict[Subject, Percent] | None = None
    name: Annotated[str, Field(max_length=200)] | None = None
    roll_number: Annotated[str, Field(max_length=40)] | None = None

    @field_validator("name")
    @classmethod
    def _name(cls, value: str | None) -> str:
        return people.checked_name(value or "")

    @field_validator("roll_number")
    @classmethod
    def _roll(cls, value: str | None) -> str:
        return people.checked_roll(value or "")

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


_REMEMBER = text(
    """
    INSERT INTO academic_record (student_id, grade, board, study_group, source)
    SELECT :s, :grade, :board, :group, :source
    WHERE NOT EXISTS (
      SELECT 1 FROM (SELECT board, study_group FROM academic_record
                     WHERE student_id = :s AND grade = :grade ORDER BY id DESC LIMIT 1) last
      WHERE last.board IS NOT DISTINCT FROM CAST(:board AS text)
        AND last.study_group IS NOT DISTINCT FROM CAST(:group AS text))
    """
)


def _remember(
    conn: Connection,
    student_id: UUID,
    grade: int,
    board: str | None,
    group: str | None,
    source: str = "profile",
) -> None:
    """Adds to the student's academic history, unless it already ends with the same facts for that class."""
    conn.execute(
        _REMEMBER, {"s": student_id, "grade": grade, "board": board, "group": group, "source": source}
    )


def previous_group(conn: Connection, student_id: UUID, grade: int) -> str | None:
    """The Matric group of a class 11-12 student, from their own history; None when it is not known."""
    if grade < 11:
        return None
    return conn.execute(
        text(
            "SELECT study_group FROM academic_record WHERE student_id = :s AND grade IN (9, 10) "
            "AND (study_group IS NOT NULL OR source = 'recalled') ORDER BY id DESC LIMIT 1"
        ),
        {"s": student_id},
    ).scalar_one_or_none()


def _read(conn: Connection, student_id: UUID, master_key: bytes) -> dict[str, Any]:
    row = conn.execute(
        text(
            "SELECT st.id, st.nickname, st.name_sealed, st.roll_number, st.grade, st.board, "
            "st.current_group, "
            "st.district, st.marks, st.class_id, st.age_band, st.situation, c.grade AS class_grade, "
            "c.section, "
            "s.name AS school, "
            "coalesce((SELECT array_agg(u.display_name ORDER BY u.display_name) FROM staff_class sc "
            "JOIN staff_user u ON u.id = sc.staff_id WHERE sc.class_id = c.id AND u.role = 'teacher' "
            "AND u.disabled_at IS NULL AND u.display_name IS NOT NULL), '{}') AS teachers, "
            "coalesce(st.class_checked_at, st.created_at) < now() - CAST(:every AS interval) AS check_in_due "
            "FROM student st LEFT JOIN school_class c ON c.id = st.class_id "
            "LEFT JOIN school s ON s.id = c.school_id WHERE st.id = :s"
        ),
        {"s": student_id, "every": CHECK_IN_EVERY},
    ).one()
    return {
        "student_id": str(row.id),
        "nickname": row.nickname,
        "name": people.open_name(row.name_sealed, master_key, student_id),
        "roll_number": row.roll_number,
        "class_name": f"{row.class_grade}-{row.section}" if row.class_id else None,
        "school": row.school,
        "teachers": list(row.teachers),
        "grade": int(row.grade),
        "board": row.board,
        "current_group": row.current_group,
        "previous_group": previous_group(conn, student_id, int(row.grade)),
        "district": row.district,
        "marks": row.marks,
        "class_id": str(row.class_id) if row.class_id else None,
        "age_band": row.age_band,
        "situation": row.situation,
        "groups": list(groups_for(int(row.grade), row.board)),
        "check_in_due": bool(row.check_in_due),  # Home asks "Has your class changed?" (FR-101)
    }


def _add_identity(conn: Connection, student_id: UUID, patch: ProfileUpdate, master_key: bytes) -> None:
    """Fills in a missing name or roll number; one that is there already stays (staff correct it)."""
    stored = conn.execute(
        text(
            "SELECT name_sealed IS NOT NULL AS name, roll_number, class_id FROM student WHERE id = :s "
            "FOR UPDATE"
        ),
        {"s": student_id},
    ).one()
    if patch.name is not None and stored.name:
        raise _refused("name", "ask_teacher")
    if patch.roll_number is not None and stored.roll_number is not None:
        raise _refused("roll_number", "ask_teacher")
    conn.execute(
        text(
            "UPDATE student SET name_sealed = coalesce(:n, name_sealed), roll_number = coalesce(:r, "
            "roll_number) "
            "WHERE id = :s"
        ),
        {
            "s": student_id,
            "n": people.seal_name(patch.name, master_key, student_id) if patch.name is not None else None,
            "r": patch.roll_number,
        },
    )


def _refused(field: str, code: str) -> ProblemError:
    return ProblemError(
        422, "validation_failed", "Please check the highlighted field", errors=[field_error(field, code)]
    )


def _update(engine: Any, student_id: UUID, patch: ProfileUpdate, master_key: bytes) -> dict[str, Any]:
    changes = {k: getattr(patch, k) for k in EDITABLE if k in patch.model_fields_set}
    if "marks" in changes:
        changes["marks"] = json.dumps(changes["marks"]) if changes["marks"] else None
    with engine.begin() as conn:
        if patch.name is not None or patch.roll_number is not None:
            try:
                _add_identity(conn, student_id, patch, master_key)
            except IntegrityError as e:
                if getattr(getattr(e.orig, "diag", None), "constraint_name", None) != people.ROLL_KEY:
                    raise
                raise _refused("roll_number", "taken") from None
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
            raise _refused("current_group", problem)
        recalls = "previous_group" in patch.model_fields_set
        matric = {p["id"] for p in _class_paths(10)}
        if recalls and (grade < 11 or patch.previous_group not in {None, *matric}):
            raise _refused("previous_group", "not_for_your_class")
        if changes:
            params: dict[str, Any] = {"s": student_id}
            for (
                field
            ) in EDITABLE:  # set_x: whether the patch named x (null clears it); value_x: the new value
                params[f"set_{field}"] = field in changes
                params[f"value_{field}"] = changes.get(field)
            conn.execute(UPDATE, params)
        if changes.keys() & {"grade", "board", "current_group"}:
            # What they had, then what they have now: a class is never left without a trace of its group.
            _remember(conn, student_id, int(stored.grade), stored.board, stored.current_group)
            _remember(conn, student_id, grade, board, group if group in known else None)
        if recalls:
            _remember(conn, student_id, 10, board, patch.previous_group, "recalled")
        return _read(conn, student_id, master_key)


@router.get("/me/profile")
def get_profile(
    request: Request, student: Annotated[CurrentStudent, Depends(current_student)]
) -> dict[str, Any]:
    with get_engine(request).connect() as conn:
        return _read(conn, student.student_id, sa.master_key(request))


@router.patch("/me/profile")
async def update_profile(
    patch: ProfileUpdate, request: Request, student: Annotated[CurrentStudent, Depends(current_student)]
) -> dict[str, Any]:
    return await run_in_threadpool(
        _update, get_engine(request), student.student_id, patch, sa.master_key(request)
    )
