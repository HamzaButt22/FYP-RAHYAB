"""My courses (FR-111, RFC-0006 section 3, screens S-27 and D-04).

The student (phone):
    GET    /me/courses                  the list, with any teacher confirmation
    PUT    /me/courses/{courseId}       save or move a course: {"status": "saved" | "started" | "finished"}
    DELETE /me/courses/{courseId}       take it off the list
Writes need a parent or self consent in force (403 consent_required): the phone keeps the list until then.

The school (dashboard), for a student the caller may see (the same rule as the student page):
    GET  /dash/students/{id}/courses                     the list with course titles
    POST /dash/students/{id}/courses/{courseId}/confirm  "I saw it": confirms the current status (audited)

Only the course id, status and times are stored, and who confirmed it. Never a certificate, photo, badge link
or provider account (ADR-0011). Course ids must exist in courses.json (the reviewed list).
"""

from __future__ import annotations

import json
from datetime import datetime
from functools import lru_cache
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, ConfigDict
from sqlalchemy import Connection, text

from rahyaab_api import staff_auth as sa
from rahyaab_api.auth import CurrentStudent, current_student
from rahyaab_api.db import get_engine
from rahyaab_api.problems import ProblemError, field_error
from rahyaab_api.routers.dashboard import (
    MY_CLASSES,
    VISIBLE,
    audit,
    dash_change,
    dash_staff,
    not_found,
    scope_params,
)
from rahyaab_api.routers.results import frameworks_dir
from rahyaab_api.routers.school_courses import student_sees, title_of

router = APIRouter(tags=["courses"])

Status = Literal["saved", "started", "finished"]


@lru_cache(maxsize=1)
def course_titles() -> dict[str, str]:
    doc = json.loads((frameworks_dir() / "courses.json").read_text(encoding="utf-8"))
    return {c["id"]: c["title"] for c in doc["courses"]}


class StatusIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Status


class CourseOut(BaseModel):
    course_id: str
    title: str
    status: Status
    updated_at: str
    confirmed_status: Literal["started", "finished"] | None
    confirmed_at: str | None


def _out(conn: Connection, row: object) -> CourseOut:
    def iso(v: datetime | None) -> str | None:
        return v.isoformat() if v else None

    cid = row.course_id  # type: ignore[attr-defined]
    return CourseOut(
        course_id=cid,
        title=course_titles().get(cid)
        or title_of(conn, cid)
        or cid,  # bundled, else a school course (FR-115)
        status=row.status,  # type: ignore[attr-defined]
        updated_at=row.updated_at.isoformat(),  # type: ignore[attr-defined]
        confirmed_status=row.confirmed_status,  # type: ignore[attr-defined]
        confirmed_at=iso(row.confirmed_at),  # type: ignore[attr-defined]
    )


def _known(conn: Connection, student_id: UUID, course_id: str) -> None:
    if course_id not in course_titles() and not student_sees(conn, student_id, course_id):
        raise ProblemError(422, "validation_failed", "Unknown course", [field_error("courses", "unknown")])


def _consented(conn: Connection, student_id: UUID) -> None:
    ok = conn.execute(
        text(
            "SELECT 1 FROM consent WHERE student_id = :s AND type IN ('parent', 'self') "
            "AND withdrawn_at IS NULL"
        ),
        {"s": student_id},
    ).first()
    if ok is None:
        raise ProblemError(403, "consent_required", "Your list stays on the phone until your family says OK")


def _list(conn: Connection, student_id: UUID) -> list[CourseOut]:
    rows = conn.execute(
        text(
            "SELECT course_id, status, updated_at, confirmed_status, confirmed_at FROM student_course "
            "WHERE student_id = :s ORDER BY updated_at DESC"
        ),
        {"s": student_id},
    )
    return [_out(conn, r) for r in rows]


# ------------------------------------------------------------------------------------------ student
@router.get("/me/courses", response_model=list[CourseOut])
def my_courses(
    request: Request, response: Response, student: Annotated[CurrentStudent, Depends(current_student)]
) -> list[CourseOut]:
    response.headers["Cache-Control"] = "no-store"
    with get_engine(request).connect() as conn:
        return _list(conn, student.student_id)


@router.put("/me/courses/{course_id}", response_model=CourseOut)
def set_course(
    course_id: str,
    body: StatusIn,
    request: Request,
    student: Annotated[CurrentStudent, Depends(current_student)],
) -> CourseOut:
    with get_engine(request).begin() as conn:
        _known(conn, student.student_id, course_id)
        _consented(conn, student.student_id)
        row = conn.execute(
            text(
                "INSERT INTO student_course (student_id, course_id, status) VALUES (:s, :c, :st) "
                "ON CONFLICT (student_id, course_id) DO UPDATE "
                "SET status = excluded.status, updated_at = now() "
                "RETURNING course_id, status, updated_at, confirmed_status, confirmed_at"
            ),
            {"s": student.student_id, "c": course_id, "st": body.status},
        ).one()
        return _out(conn, row)


@router.delete("/me/courses/{course_id}", status_code=204)
def remove_course(
    course_id: str, request: Request, student: Annotated[CurrentStudent, Depends(current_student)]
) -> Response:
    with get_engine(request).begin() as conn:
        conn.execute(
            text("DELETE FROM student_course WHERE student_id = :s AND course_id = :c"),
            {"s": student.student_id, "c": course_id},
        )
    return Response(status_code=204)


# ------------------------------------------------------------------------------------------ dashboard
def _visible(conn: Connection, staff: sa.CurrentStaff, student_id: UUID) -> None:
    seen = conn.execute(
        # Fixed SQL fragments only; every value is a bound parameter.
        text(f"SELECT 1 FROM student st WHERE st.id = :s AND st.class_id IN ({MY_CLASSES}) AND {VISIBLE}"),  # noqa: S608, E501
        {"s": student_id, **scope_params(staff)},
    ).first()
    if seen is None:
        raise not_found()


@router.get("/dash/students/{student_id}/courses", response_model=list[CourseOut])
def student_courses(
    student_id: UUID, request: Request, staff: Annotated[sa.CurrentStaff, Depends(dash_staff)]
) -> list[CourseOut]:
    with get_engine(request).connect() as conn:
        _visible(conn, staff, student_id)
        return _list(conn, student_id)


@router.post("/dash/students/{student_id}/courses/{course_id}/confirm", response_model=CourseOut)
def confirm_course(
    student_id: UUID,
    course_id: str,
    request: Request,
    response: Response,
    staff: Annotated[sa.CurrentStaff, Depends(dash_change)],
) -> CourseOut:
    """Confirms what the student says now (started or finished); a saved course has nothing to confirm."""
    response.headers["Cache-Control"] = "no-store"
    with get_engine(request).begin() as conn:
        _visible(conn, staff, student_id)
        current = conn.execute(
            text("SELECT status FROM student_course WHERE student_id = :s AND course_id = :c FOR UPDATE"),
            {"s": student_id, "c": course_id},
        ).scalar_one_or_none()
        if current is None:
            raise not_found()
        if current == "saved":
            raise ProblemError(409, "not_started", "The student has not started this course yet")
        row = conn.execute(
            text(
                "UPDATE student_course "
                "SET confirmed_by = :by, confirmed_status = status, confirmed_at = now() "
                "WHERE student_id = :s AND course_id = :c "
                "RETURNING course_id, status, updated_at, confirmed_status, confirmed_at"
            ),
            {"by": staff.staff_id, "s": student_id, "c": course_id},
        ).one()
        audit(conn, request, staff, "dash.course_confirm", f"student:{student_id} course:{course_id}")
        return _out(conn, row)
