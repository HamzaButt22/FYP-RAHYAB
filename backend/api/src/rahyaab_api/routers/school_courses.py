"""Courses from your school (FR-115, RFC-0006 addendum; dashboard D-14).

The school admin (dashboard):
    GET    /admin/courses            the school's courses (not removed)
    POST   /admin/courses            add one (needs an active pilot or institution licence)
    PATCH  /admin/courses/{id}       change some fields (same licence rule)
    DELETE /admin/courses/{id}       remove: hidden from students, kept for the titles in My courses
Who: a school admin for their own school; a platform admin for the school named by `school_id` (the same rule
as school setup). Others get 403; another school's course answers 404. Every change is audit-logged.

The student (phone):
    GET    /me/school-courses        the active courses of the student's own school, for their class

School content only: no student data is read or stored. Course ids are 'school_' + 32 hex digits, so My
courses (FR-111) can keep them next to the bundled ids.
"""

from __future__ import annotations

import json
import re
from datetime import datetime
from functools import lru_cache
from typing import Annotated, Any, Literal
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from sqlalchemy import Connection, text

from rahyaab_api import staff_auth as sa
from rahyaab_api.auth import CurrentStudent, current_student
from rahyaab_api.db import get_engine
from rahyaab_api.problems import ProblemError
from rahyaab_api.routers.dashboard import _path_names, audit
from rahyaab_api.routers.results import frameworks_dir
from rahyaab_api.routers.school_setup import _invalid, _not_found, _school, no_store

router = APIRouter(tags=["courses"])

MAX_PER_SCHOOL = 50
ID = re.compile(r"^school_([0-9a-f]{32})$")
TRACKING = re.compile(r"^(utm_.*|fbclid|gclid|mc_eid|igshid)$", re.IGNORECASE)
ACTIVE_LICENCE = """EXISTS (SELECT 1 FROM licence l WHERE l.school_id = sc.school_id
                   AND l.kind IN ('pilot', 'institution') AND l.starts_at <= now() AND l.ends_at > now())"""
COLS = (
    "id, title, provider, summary, url, mode, cost, paths, class_ids, topics, min_class, "
    "created_at, updated_at"
)


@lru_cache(maxsize=1)
def _topic_ids() -> frozenset[str]:
    doc = json.loads((frameworks_dir() / "concepts.json").read_text(encoding="utf-8"))
    return frozenset(t["id"] for t in doc["topics"])


def public_id(course_uuid: UUID) -> str:
    return f"school_{course_uuid.hex}"


def school_uuid(course_id: str) -> UUID | None:
    m = ID.match(course_id)
    return UUID(m.group(1)) if m else None


# ------------------------------------------------------------------------------------------- models
class CourseIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str = Field(min_length=3, max_length=80)
    provider: str = Field(min_length=2, max_length=80)
    summary: str = Field(default="", max_length=200)
    url: str | None = Field(default=None, max_length=300)
    mode: Literal["online", "physical", "both"]
    cost: Literal["free", "school_paid", "paid"]
    paths: list[str] = Field(min_length=1, max_length=6)
    min_class: int | None = Field(default=None, ge=8, le=12)
    class_ids: list[UUID] | None = Field(default=None, max_length=100)
    topics: list[str] = Field(default_factory=list, max_length=10)
    school_id: UUID | None = None  # platform admins only (school_setup._school)


class CoursePatch(BaseModel):
    # The same limits as CourseIn, so a bad edit is a 422 when the request is read (AUDIT-G-001).
    model_config = ConfigDict(extra="forbid")
    title: str | None = Field(default=None, min_length=3, max_length=80)
    provider: str | None = Field(default=None, min_length=2, max_length=80)
    summary: str | None = Field(default=None, max_length=200)
    url: str | None = Field(default=None, max_length=300)
    mode: Literal["online", "physical", "both"] | None = None
    cost: Literal["free", "school_paid", "paid"] | None = None
    paths: list[str] | None = Field(default=None, min_length=1, max_length=6)
    min_class: int | None = Field(default=None, ge=8, le=12)
    class_ids: list[UUID] | None = Field(default=None, max_length=100)
    topics: list[str] | None = Field(default=None, max_length=10)


class SchoolCourseOut(BaseModel):
    id: str
    source: Literal["school"] = "school"
    title: str
    provider: str
    summary: str
    url: str | None
    mode: str
    cost: str
    paths: list[str]
    min_class: int | None
    topics: list[str]


class AdminCourseOut(SchoolCourseOut):
    class_ids: list[UUID] | None
    created_at: datetime
    updated_at: datetime


def _student_out(r: Any) -> SchoolCourseOut:
    return SchoolCourseOut(
        id=public_id(r.id),
        title=r.title,
        provider=r.provider,
        summary=r.summary,
        url=r.url,
        mode=r.mode,
        cost=r.cost,
        paths=r.paths,
        min_class=r.min_class,
        topics=r.topics,
    )


def _admin_out(r: Any) -> AdminCourseOut:
    return AdminCourseOut(
        **_student_out(r).model_dump(),
        class_ids=r.class_ids,
        created_at=r.created_at,
        updated_at=r.updated_at,
    )


# ------------------------------------------------------------------------------------------- checks
def clean_url(url: str | None) -> str | None:
    """https only, a real host name, and no tracking codes in the query."""
    if url is None or not url.strip():
        return None
    parts = urlsplit(url.strip())
    host = parts.hostname or ""
    if parts.scheme != "https" or "." not in host or host.replace(".", "").isdigit() or parts.username:
        raise _invalid("url", "format")
    query = urlencode(
        [(k, v) for k, v in parse_qsl(parts.query, keep_blank_values=True) if not TRACKING.match(k)]
    )
    return urlunsplit((parts.scheme, parts.netloc, parts.path, query, parts.fragment))


def _checked(conn: Connection, school: UUID, body: CourseIn) -> dict[str, Any]:
    if set(body.paths) - set(_path_names()):
        raise _invalid("paths", "unknown")
    if set(body.topics) - _topic_ids():
        raise _invalid("topics", "unknown")
    if body.class_ids:
        mine = conn.execute(
            text("SELECT count(*) FROM school_class WHERE school_id = :s AND id = ANY(:ids)"),
            {"s": school, "ids": list(set(body.class_ids))},
        ).scalar_one()
        if mine != len(set(body.class_ids)):
            raise _invalid("class_ids", "not_allowed")
    return {
        "title": body.title.strip(),
        "provider": body.provider.strip(),
        "summary": body.summary.strip(),
        "url": clean_url(body.url),
        "mode": body.mode,
        "cost": body.cost,
        "paths": list(dict.fromkeys(body.paths)),
        "min_class": body.min_class,
        "class_ids": list(dict.fromkeys(body.class_ids)) if body.class_ids else None,
        "topics": list(dict.fromkeys(body.topics)),
    }


def _licensed(conn: Connection, school: UUID) -> None:
    ok = conn.execute(
        text(f"SELECT {ACTIVE_LICENCE} FROM (SELECT CAST(:s AS uuid) AS school_id) sc"),  # noqa: S608 - fixed SQL
        {"s": school},
    ).scalar_one()
    if not ok:
        raise ProblemError(403, "licence_inactive", "School courses need an active plan")


def _own(conn: Connection, school: UUID, course_id: str, lock: bool = False) -> Any:
    uid = school_uuid(course_id)
    row = None
    if uid is not None:
        row = conn.execute(
            text(
                f"SELECT {COLS} FROM school_course "  # noqa: S608 - fixed column list
                "WHERE id = :id AND school_id = :s AND removed_at IS NULL" + (" FOR UPDATE" if lock else "")
            ),
            {"id": uid, "s": school},
        ).one_or_none()
    if row is None:
        raise _not_found()
    return row


# ------------------------------------------------------------------------------------------ school admin
@router.get("/admin/courses", response_model=list[AdminCourseOut], dependencies=[Depends(no_store)])
def list_school_courses(
    request: Request,
    staff: Annotated[sa.CurrentStaff, Depends(sa.current_staff)],
    school_id: Annotated[UUID | None, Query()] = None,
) -> list[AdminCourseOut]:
    with get_engine(request).connect() as conn:
        school = _school(conn, staff, school_id)
        rows = conn.execute(
            text(
                f"SELECT {COLS} FROM school_course WHERE school_id = :s AND removed_at IS NULL "  # noqa: S608
                "ORDER BY created_at"
            ),
            {"s": school},
        )
        return [_admin_out(r) for r in rows]


@router.post(
    "/admin/courses", response_model=AdminCourseOut, status_code=201, dependencies=[Depends(no_store)]
)
def add_school_course(
    body: CourseIn, request: Request, staff: Annotated[sa.CurrentStaff, Depends(sa.require_csrf)]
) -> AdminCourseOut:
    with get_engine(request).begin() as conn:
        school = _school(conn, staff, body.school_id)
        _licensed(conn, school)
        values = _checked(conn, school, body)
        conn.execute(
            text("SELECT 1 FROM school WHERE id = :s FOR UPDATE"), {"s": school}
        )  # one add at a time
        count = conn.execute(
            text("SELECT count(*) FROM school_course WHERE school_id = :s AND removed_at IS NULL"),
            {"s": school},
        ).scalar_one()
        if count >= MAX_PER_SCHOOL:
            raise _invalid("school_courses", "too_many")
        row = conn.execute(
            text(
                "INSERT INTO school_course (school_id, title, provider, summary, url, mode, cost, paths, "
                "min_class, class_ids, topics, created_by) "
                "VALUES (:school, :title, :provider, :summary, :url, :mode, :cost, :paths, :min_class, "
                ":class_ids, :topics, :by) "
                "RETURNING *"
            ),
            {**values, "school": school, "by": staff.staff_id},
        ).one()
        audit(conn, request, staff, "admin.course_add", f"school:{school} course:{public_id(row.id)}")
    return _admin_out(row)


@router.patch("/admin/courses/{course_id}", response_model=AdminCourseOut, dependencies=[Depends(no_store)])
def edit_school_course(
    course_id: str,
    patch: CoursePatch,
    request: Request,
    staff: Annotated[sa.CurrentStaff, Depends(sa.require_csrf)],
    school_id: Annotated[UUID | None, Query()] = None,
) -> AdminCourseOut:
    with get_engine(request).begin() as conn:
        school = _school(conn, staff, school_id)
        old = _own(conn, school, course_id, lock=True)
        _licensed(conn, school)
        merged = {k: getattr(old, k) for k in CoursePatch.model_fields} | patch.model_dump(exclude_unset=True)
        try:
            course = CourseIn.model_validate(merged)  # the same rules as adding
        except ValidationError as e:
            # e.g. {"title": null}: a field error like any other, not a 500 (AUDIT-G-001)
            raise RequestValidationError(
                [{**err, "loc": ("body", *err["loc"])} for err in e.errors()]
            ) from None
        values = _checked(conn, school, course)
        row = conn.execute(
            text(
                "UPDATE school_course SET title = :title, provider = :provider, summary = :summary, "
                "url = :url, mode = :mode, cost = :cost, paths = :paths, min_class = :min_class, "
                "class_ids = :class_ids, "
                "topics = :topics, updated_at = now() WHERE id = :id RETURNING *"
            ),
            {**values, "id": old.id},
        ).one()
        audit(conn, request, staff, "admin.course_edit", f"school:{school} course:{course_id}")
    return _admin_out(row)


@router.delete("/admin/courses/{course_id}", status_code=204)
def remove_school_course(
    course_id: str,
    request: Request,
    staff: Annotated[sa.CurrentStaff, Depends(sa.require_csrf)],
    school_id: Annotated[UUID | None, Query()] = None,
) -> Response:
    with get_engine(request).begin() as conn:
        school = _school(conn, staff, school_id)
        old = _own(conn, school, course_id, lock=True)
        conn.execute(text("UPDATE school_course SET removed_at = now() WHERE id = :id"), {"id": old.id})
        audit(conn, request, staff, "admin.course_remove", f"school:{school} course:{course_id}")
    return Response(status_code=204, headers={"Cache-Control": "no-store"})


# ------------------------------------------------------------------------------------------ student
# The active courses a student may see: their own school, licence active, not removed, for their class.
_VISIBLE = f"""
    FROM school_course sc
    JOIN school_class c ON c.school_id = sc.school_id
    JOIN student st ON st.class_id = c.id
    WHERE st.id = :student AND sc.removed_at IS NULL AND {ACTIVE_LICENCE}
      AND (sc.class_ids IS NULL OR c.id = ANY(sc.class_ids))
"""


def student_sees(conn: Connection, student_id: UUID, course_id: str) -> bool:
    uid = school_uuid(course_id)
    return uid is not None and (
        conn.execute(
            text(f"SELECT 1 {_VISIBLE} AND sc.id = :id"),  # noqa: S608 - fixed SQL fragments
            {"student": student_id, "id": uid},
        ).first()
        is not None
    )


def title_of(conn: Connection, course_id: str) -> str | None:
    uid = school_uuid(course_id)
    if uid is None:
        return None
    title: str | None = conn.execute(
        text("SELECT title FROM school_course WHERE id = :id"), {"id": uid}
    ).scalar_one_or_none()
    return title


@router.get("/me/school-courses", response_model=list[SchoolCourseOut])
def my_school_courses(
    request: Request, response: Response, student: Annotated[CurrentStudent, Depends(current_student)]
) -> list[SchoolCourseOut]:
    response.headers["Cache-Control"] = "no-store"
    with get_engine(request).connect() as conn:
        rows = conn.execute(
            text(f"SELECT sc.* {_VISIBLE} ORDER BY sc.created_at"),  # noqa: S608 - fixed SQL fragments
            {"student": student.student_id},
        )
        return [_student_out(r) for r in rows]
