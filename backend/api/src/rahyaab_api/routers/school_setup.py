"""School setup on the dashboard (D-09; FR-80, FR-106, FR-83).

    GET   /admin/staff                 staff of the school, with their classes and status
    POST  /admin/staff                 invite a teacher, counsellor or school admin (an email link)
    PATCH /admin/staff/{staffId}       change classes, disable or enable, reset password or two-step
    DELETE /admin/staff/{staffId}      remove someone from the school for good
    GET   /admin/classes               classes of the school and whether their code still works
    POST  /admin/classes               add a class, with its teachers if they are known
    POST  /admin/codes:rotate          a new code for a class (the old one stops at once)
    PATCH /admin/school                whether teachers may add classes themselves (FR-120)
    GET   /admin/plan                  the school's licence: kind, seats used of seats, start and end (FR-107)

Who: a school admin, for their own school only; a platform admin, for the school named by `school_id`.
Teachers, counsellors and researchers get 403. Another school's staff or classes answer 404.
Rules (SECURITY.md §5.2, §5.5):
- Platform admin and researcher accounts are made with the admin command only, never here, so a school
  account cannot grant team-level access.
- Nobody can disable or remove themselves, force their own reset or reset their own two-step sign-in (a
  school could lock out its last admin); changing one's own classes is fine.
- Nobody sees or sets a password: invites and resets send a link (staff_admin.py).
- Class codes are stored as a keyed hash and a sealed copy (codes.py); the class page shows the code again
  (class_hub.py), every view audit-logged.
Every change is audit-logged with the school admin's staff id.
"""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import Connection, text

from rahyaab_api import admin, people, staff_admin
from rahyaab_api import staff_auth as sa
from rahyaab_api.db import get_engine
from rahyaab_api.emails import checked_email
from rahyaab_api.problems import ProblemError, field_error
from rahyaab_api.routers.student_auth import seats_used
from rahyaab_api.settings import Settings

router = APIRouter(prefix="/admin", tags=["admin"])

SCHOOL_ROLES = ("teacher", "counsellor", "school_admin")
SECTION = r"^[A-Za-z0-9]{1,8}$"


def _settings(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


def _not_found() -> ProblemError:
    return ProblemError(404, "not_found", "Not found")


def _invalid(field: str, code: str = "not_allowed") -> ProblemError:
    return ProblemError(422, "validation_error", "Some fields need fixing", [field_error(field, code)])


def _school(conn: Connection, staff: sa.CurrentStaff, school_id: UUID | None) -> UUID:
    """The school this request may manage."""
    if staff.role == "school_admin" and staff.school_id is not None:
        if school_id is not None and school_id != staff.school_id:
            raise _not_found()
        return staff.school_id
    if staff.role == "admin":
        if school_id is None:
            raise _invalid("school_id", "required")
        if conn.execute(text("SELECT 1 FROM school WHERE id = :s"), {"s": school_id}).first() is None:
            raise _not_found()
        return school_id
    raise ProblemError(403, "forbidden", "Only a school admin can change school setup")


def no_store(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"


# ------------------------------------------------------------------------------------------- models
class ClassRef(BaseModel):
    id: UUID
    name: str


class StaffOut(BaseModel):
    id: UUID
    email: str
    display_name: str | None  # what students see when they type the class code
    role: str
    status: Literal["active", "invited", "locked", "disabled"]
    two_step: bool
    classes: list[ClassRef]
    is_you: bool


class InviteIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: str
    role: Literal["teacher", "counsellor", "school_admin", "admin", "researcher"]
    class_ids: list[UUID] = Field(default_factory=list, max_length=40)
    school_id: UUID | None = None

    @field_validator("email", mode="after")
    @classmethod
    def _check(cls, v: str) -> str:
        return checked_email(v, new_account=True)  # TC-VAL-11/12: throwaway inboxes refused too


class ChangeIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    class_ids: list[UUID] | None = Field(default=None, max_length=40)
    display_name: str | None = Field(default=None, max_length=200)
    disabled: bool | None = None
    force_password_reset: Literal[True] | None = None
    reset_two_step: Literal[True] | None = None

    @field_validator("display_name")
    @classmethod
    def _name(cls, v: str | None) -> str | None:
        return people.checked_name(v) if v and v.strip() else None


class ClassOut(BaseModel):
    id: UUID
    grade: int
    section: str
    name: str
    code_expires_at: datetime
    code_live: bool
    active: bool
    enrolled: int
    teachers: list[str]


class SchoolOut(BaseModel):
    id: UUID
    name: str
    teachers_create_classes: bool


class SchoolIn(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    teachers_create_classes: bool


class ClassIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    grade: int = Field(ge=8, le=12)
    section: str = Field(pattern=SECTION)
    school_id: UUID | None = None
    teacher_ids: list[UUID] = Field(default_factory=list, max_length=10)


class NewCode(BaseModel):
    class_id: UUID
    class_code: str
    expires_at: datetime


class PlanOut(BaseModel):
    """The licence in force, else the one that ended last; all empty when the school never had one."""

    kind: Literal["pilot", "institution"] | None
    seats: int | None  # null: no seat limit (a pilot)
    seats_used: int
    starts_at: datetime | None
    ends_at: datetime | None
    active: bool


class RotateIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    class_id: UUID


# ------------------------------------------------------------------------------------------ helpers
def _staff_rows(conn: Connection, school_id: UUID, me: UUID, only: UUID | None = None) -> list[StaffOut]:
    rows = conn.execute(
        text(
            """
            SELECT u.id, u.email, u.display_name, u.role, u.disabled_at IS NOT NULL AS disabled,
                   coalesce(u.locked_until > now(), false) AS locked,
                   NOT starts_with(u.password_hash, '$argon2') AS invited,
                   u.mfa_secret_encrypted IS NOT NULL AS two_step,
                   coalesce((SELECT json_agg(json_build_object('id', c.id,
                                                               'name', c.grade || '-' || c.section)
                                             ORDER BY c.grade, c.section)
                             FROM staff_class sc JOIN school_class c ON c.id = sc.class_id
                             WHERE sc.staff_id = u.id), '[]') AS classes
            FROM staff_user u
            WHERE u.school_id = :s AND u.removed_at IS NULL AND u.role = ANY(:roles)
              AND (CAST(:only AS uuid) IS NULL OR u.id = :only)
            ORDER BY u.email
            """
        ),
        {"s": school_id, "roles": list(SCHOOL_ROLES), "only": only},
    ).all()
    return [
        StaffOut(
            id=r.id,
            email=r.email,
            display_name=r.display_name,
            role=r.role,
            status="disabled"
            if r.disabled
            else "locked"
            if r.locked
            else "invited"
            if r.invited
            else "active",
            two_step=r.two_step,
            classes=[ClassRef(**c) for c in r.classes],
            is_you=r.id == me,
        )
        for r in rows
    ]


def _classes_of(conn: Connection, school_id: UUID, class_ids: list[UUID]) -> None:
    """Every class must belong to the school (FR-78)."""
    if not class_ids:
        return
    found = conn.execute(
        text("SELECT count(*) FROM school_class WHERE school_id = :s AND id = ANY(:ids)"),
        {"s": school_id, "ids": list(set(class_ids))},
    ).scalar_one()
    if found != len(set(class_ids)):
        raise _invalid("class_ids")


def _class_in_school(conn: Connection, school_id: UUID, class_id: UUID) -> None:
    found = conn.execute(
        text("SELECT 1 FROM school_class WHERE id = :c AND school_id = :s"), {"c": class_id, "s": school_id}
    ).first()
    if found is None:
        raise _not_found()


# ------------------------------------------------------------------------------------------- routes
@router.get("/staff", response_model=list[StaffOut])
def list_staff(
    request: Request,
    response: Response,
    staff: Annotated[sa.CurrentStaff, Depends(sa.current_staff)],
    school_id: Annotated[UUID | None, Query()] = None,
) -> list[StaffOut]:
    no_store(response)
    with get_engine(request).connect() as conn:
        school = _school(conn, staff, school_id)
        return _staff_rows(conn, school, staff.staff_id)


@router.post("/staff", response_model=StaffOut, status_code=201)
def invite_staff(
    body: InviteIn,
    request: Request,
    staff: Annotated[sa.CurrentStaff, Depends(sa.require_csrf)],
    settings: Annotated[Settings, Depends(_settings)],
) -> StaffOut:
    with get_engine(request).begin() as conn:
        school = _school(conn, staff, body.school_id)
        if body.role not in SCHOOL_ROLES:
            raise _invalid("role")  # team accounts are made with the admin command only
        _classes_of(conn, school, body.class_ids)
        if conn.execute(text("SELECT 1 FROM staff_user WHERE email = :e"), {"e": body.email}).first():
            raise ProblemError(409, "email_taken", "A staff account with that email already exists")
        try:
            new_id = staff_admin.add_staff(
                conn,
                body.email,
                body.role,
                school,
                body.class_ids,
                settings.dashboard_url,
                str(staff.staff_id),
                pepper=settings.code_pepper,
            )
        except staff_admin.EmailTakenError:
            raise ProblemError(409, "email_taken", "Someone else already uses that email") from None
        except staff_admin.StaffAdminError:
            raise _invalid("email", "format") from None
        (row,) = _staff_rows(conn, school, staff.staff_id, only=new_id)
    return row


@router.patch("/staff/{staff_id}", response_model=StaffOut)
def change_staff(
    staff_id: UUID,
    body: ChangeIn,
    request: Request,
    staff: Annotated[sa.CurrentStaff, Depends(sa.require_csrf)],
    settings: Annotated[Settings, Depends(_settings)],
    school_id: Annotated[UUID | None, Query()] = None,
) -> StaffOut:
    actor = str(staff.staff_id)
    with get_engine(request).begin() as conn:
        school = _school(conn, staff, school_id)
        if not _staff_rows(conn, school, staff.staff_id, only=staff_id):
            raise _not_found()  # not this school's, a team account, or no such account
        own = staff_id == staff.staff_id
        if own and (body.disabled is not None or body.force_password_reset or body.reset_two_step):
            raise ProblemError(409, "not_on_yourself", "Ask another school admin to do this for you")
        if body.class_ids is not None:
            _classes_of(conn, school, body.class_ids)
            current = set(
                conn.execute(
                    text("SELECT class_id FROM staff_class WHERE staff_id = :s"), {"s": staff_id}
                ).scalars()
            )
            wanted = set(body.class_ids)
            for class_id in sorted(current - wanted, key=str):
                staff_admin.unassign_class(conn, staff_id, class_id, actor)
            for class_id in sorted(wanted - current, key=str):
                staff_admin.assign_class(conn, staff_id, class_id, actor)
        if "display_name" in body.model_fields_set:
            conn.execute(
                text("UPDATE staff_user SET display_name = :n WHERE id = :i"),
                {"n": body.display_name, "i": staff_id},
            )
            admin._audit(conn, "staff.display_name", f"staff:{staff_id}", actor)
        if body.reset_two_step:
            staff_admin.reset_mfa(conn, staff_id, actor)
        if body.force_password_reset:
            staff_admin.force_reset(conn, staff_id, settings.dashboard_url, actor)
        if body.disabled is not None:
            staff_admin.set_disabled(conn, staff_id, body.disabled, actor)
        (row,) = _staff_rows(conn, school, staff.staff_id, only=staff_id)
    return row


@router.delete("/staff/{staff_id}", status_code=204)
def remove_staff(
    staff_id: UUID,
    request: Request,
    staff: Annotated[sa.CurrentStaff, Depends(sa.require_csrf)],
    school_id: Annotated[UUID | None, Query()] = None,
) -> None:
    with get_engine(request).begin() as conn:
        school = _school(conn, staff, school_id)
        if not _staff_rows(conn, school, staff.staff_id, only=staff_id):
            raise _not_found()
        if staff_id == staff.staff_id:
            raise ProblemError(409, "not_on_yourself", "Ask another school admin to do this for you")
        staff_admin.remove_staff(conn, staff_id, str(staff.staff_id))


@router.get("/classes", response_model=list[ClassOut])
def list_classes(
    request: Request,
    staff: Annotated[sa.CurrentStaff, Depends(sa.current_staff)],
    school_id: Annotated[UUID | None, Query()] = None,
) -> list[ClassOut]:
    with get_engine(request).connect() as conn:
        school = _school(conn, staff, school_id)
        rows = conn.execute(
            text(
                "SELECT c.id, c.grade, c.section, c.code_expires_at, c.active, "
                "c.code_expires_at > now() AND c.active AS live, "
                "(SELECT count(*) FROM student st WHERE st.class_id = c.id AND st.archived_at IS NULL) "
                "AS enrolled, "
                "coalesce((SELECT array_agg(coalesce(u.display_name, u.email) ORDER BY u.email) "
                "FROM staff_class sc JOIN staff_user u ON u.id = sc.staff_id "
                "WHERE sc.class_id = c.id AND u.disabled_at IS NULL), '{}') AS teachers "
                "FROM school_class c WHERE c.school_id = :s ORDER BY c.grade, c.section"
            ),
            {"s": school},
        ).all()
    return [
        ClassOut(
            id=r.id,
            grade=r.grade,
            section=r.section,
            name=f"{r.grade}-{r.section}",
            code_expires_at=r.code_expires_at,
            code_live=r.live,
            active=r.active,
            enrolled=r.enrolled,
            teachers=list(r.teachers),
        )
        for r in rows
    ]


@router.post("/classes", response_model=NewCode, status_code=201)
def add_class(
    body: ClassIn,
    request: Request,
    response: Response,
    staff: Annotated[sa.CurrentStaff, Depends(sa.require_csrf)],
    settings: Annotated[Settings, Depends(_settings)],
) -> NewCode:
    section = body.section.upper()
    with get_engine(request).begin() as conn:
        school = _school(conn, staff, body.school_id)
        taken = conn.execute(
            text("SELECT 1 FROM school_class WHERE school_id = :s AND grade = :g AND section = :sec"),
            {"s": school, "g": body.grade, "sec": section},
        ).first()
        if taken:
            raise ProblemError(409, "class_exists", "That class already exists")
        class_id, code = admin.add_class(
            conn,
            settings.code_pepper,
            school,
            body.grade,
            section,
            actor=str(staff.staff_id),
            master_key=sa.master_key(request),
            created_by=staff.staff_id,
        )
        for teacher_id in sorted(set(body.teacher_ids), key=str):
            if not _staff_rows(conn, school, staff.staff_id, only=teacher_id):
                raise _invalid("teacher_ids")
            staff_admin.assign_class(conn, teacher_id, class_id, str(staff.staff_id))
        expires = conn.execute(
            text("SELECT code_expires_at FROM school_class WHERE id = :c"), {"c": class_id}
        ).scalar_one()
    no_store(response)
    return NewCode(class_id=class_id, class_code=code, expires_at=expires)


@router.post("/codes:rotate", response_model=NewCode)
def rotate_code(
    body: RotateIn,
    request: Request,
    response: Response,
    staff: Annotated[sa.CurrentStaff, Depends(sa.require_csrf)],
    settings: Annotated[Settings, Depends(_settings)],
    school_id: Annotated[UUID | None, Query()] = None,
) -> NewCode:
    with get_engine(request).begin() as conn:
        school = _school(conn, staff, school_id)
        _class_in_school(conn, school, body.class_id)
        code = admin.rotate_class_code(
            conn,
            settings.code_pepper,
            body.class_id,
            actor=str(staff.staff_id),
            master_key=sa.master_key(request),
        )
        expires = conn.execute(
            text("SELECT code_expires_at FROM school_class WHERE id = :c"), {"c": body.class_id}
        ).scalar_one()
    no_store(response)
    return NewCode(class_id=body.class_id, class_code=code, expires_at=expires)


@router.get("/school", response_model=SchoolOut)
def school_settings(
    request: Request,
    staff: Annotated[sa.CurrentStaff, Depends(sa.current_staff)],
    school_id: Annotated[UUID | None, Query()] = None,
) -> SchoolOut:
    with get_engine(request).connect() as conn:
        return _school_row(conn, _school(conn, staff, school_id))


@router.patch("/school", response_model=SchoolOut)
def change_school(
    body: SchoolIn,
    request: Request,
    staff: Annotated[sa.CurrentStaff, Depends(sa.require_csrf)],
    school_id: Annotated[UUID | None, Query()] = None,
) -> SchoolOut:
    with get_engine(request).begin() as conn:
        school = _school(conn, staff, school_id)
        conn.execute(
            text("UPDATE school SET teachers_create_classes = :v WHERE id = :s"),
            {"v": body.teachers_create_classes, "s": school},
        )
        word = "on" if body.teachers_create_classes else "off"
        admin._audit(conn, f"school.teachers_create_classes_{word}", f"school:{school}", str(staff.staff_id))
        return _school_row(conn, school)


def _school_row(conn: Connection, school_id: UUID) -> SchoolOut:
    row = conn.execute(
        text("SELECT id, name, teachers_create_classes FROM school WHERE id = :s"), {"s": school_id}
    ).one()
    return SchoolOut(id=row.id, name=row.name, teachers_create_classes=row.teachers_create_classes)


@router.get("/plan", response_model=PlanOut, dependencies=[Depends(no_store)])
def plan(
    request: Request,
    staff: Annotated[sa.CurrentStaff, Depends(sa.current_staff)],
    school_id: Annotated[UUID | None, Query()] = None,
) -> PlanOut:
    with get_engine(request).connect() as conn:
        school = _school(conn, staff, school_id)
        # The same licence the join uses (student_auth._active_licence_seats); without one, the latest.
        row = conn.execute(
            text(
                """
                SELECT kind, seats, starts_at, ends_at, (starts_at <= now() AND ends_at > now()) AS active
                FROM licence WHERE school_id = :s AND kind IN ('pilot', 'institution')
                ORDER BY (starts_at <= now() AND ends_at > now()) DESC,
                         seats IS NOT NULL, seats DESC, ends_at DESC
                LIMIT 1
                """
            ),
            {"s": school},
        ).one_or_none()
        used = seats_used(conn, school)
    if row is None:
        return PlanOut(kind=None, seats=None, seats_used=used, starts_at=None, ends_at=None, active=False)
    return PlanOut(
        kind=row.kind,
        seats=row.seats,
        seats_used=used,
        starts_at=row.starts_at,
        ends_at=row.ends_at,
        active=row.active,
    )
