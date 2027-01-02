"""Running a class on the dashboard (FR-116 to FR-126): the shared code, who joined, game progress,
consent requests and results for parents.

    GET   /dash/options                              what this account may do, and which message channels work
    POST  /dash/classes                              a teacher makes a class (when the school allows it)
    GET   /dash/classes/{classId}/settings           code state, on/off, automatic approval, teachers
    PATCH /dash/classes/{classId}/settings           switch the class or automatic approval on or off
    GET   /dash/classes/{classId}/code               the class code, to read out or copy
    POST  /dash/classes/{classId}/code:rotate        a new code; the old one stops at once
    GET   /dash/classes/{classId}/students           everyone who joined: name, roll number, consent,
    email hint
    PATCH /dash/students/{studentId}/identity        correct a name or roll number
    PUT   /dash/students/{studentId}/contact         the parent's email from the school's records
    GET   /dash/classes/{classId}/progress           each student's progress in each game, and the
    class totals
    GET   /dash/consent-template                     the wording a new request starts from
    POST  /dash/classes/{classId}/consent-requests   ask one, some or all families of the class
    POST  /dash/consent-requests/{requestId}:resend  a fresh link (also after a failed message)
    POST  /dash/consent-requests/{requestId}:revoke  stop a request, or record that a family took its OK back
    GET   /dash/students/{studentId}/messages        the student's requests and messages, newest first
    GET   /dash/classes/{classId}/results            results and whether they went to the parent
    GET   /dash/results/{releaseId}                  one result with its evidence, to review
    POST  /dash/results/{releaseId}:approve|:reject|:share|:stop

Who: the class's teachers and counsellors, their school admin and a platform admin
(dashboard.MY_CLASSES); anything else answers 404. Changes need the CSRF token. Reads and changes are
audit-logged, never with a name, a contact, a link or a code in the log.

The list of who joined covers every student of the class, also those still waiting for consent: the
school must know whom to ask. It shows only what the school already has (name, roll number). Progress
and results follow the older, stricter rule (dashboard.VISIBLE): consent and teacher visibility both in force.

The two lists the page refreshes by itself (students, progress) come from class_cache.py; access is
checked first.
"""

from __future__ import annotations

from collections.abc import Callable
from datetime import datetime
from typing import Annotated, Any, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from pydantic_core import PydanticCustomError
from sqlalchemy import Connection, text
from sqlalchemy.exc import IntegrityError

from rahyaab_api import admin, completion, consent_requests, contacts, guidance, notify, people, releases
from rahyaab_api import staff_auth as sa
from rahyaab_api.class_cache import ClassCache
from rahyaab_api.codes import open_class_code
from rahyaab_api.db import get_engine
from rahyaab_api.problems import ProblemError, field_error
from rahyaab_api.ratelimit import Limit, enforce
from rahyaab_api.routers.dashboard import (
    MY_CLASSES,
    VISIBLE,
    audit,
    class_in_scope,
    dash_change,
    dash_staff,
    not_found,
    scope_params,
)
from rahyaab_api.routers.parent import cards_for, evidence_lines, take_back
from rahyaab_api.routers.results import display_names
from rahyaab_api.settings import Settings

router = APIRouter(prefix="/dash", tags=["dashboard"])

ASK_LIMIT = Limit("consent_ask_class", 20, 3600)  # a whole class counts once
SEND_LIMIT = Limit("parent_send_staff", 200, 3600)  # single sends: retries, results
CREATE_LIMIT = Limit("class_create_staff", 20, 86400)
Relation = Literal["mother", "father", "guardian"]
Channels = Annotated[list[notify.Channel], Field(min_length=1, max_length=1)]


def _settings(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


def cache_of(request: Request) -> ClassCache:
    cache: ClassCache | None = getattr(request.app.state, "class_cache", None)
    if cache is None:
        cache = request.app.state.class_cache = ClassCache()
    return cache


def _cached[T](
    request: Request,
    conn: Connection,
    staff: sa.CurrentStaff,
    class_id: UUID,
    view: str,
    make: Callable[[], T],
) -> T:
    """Checks access and reads the class's version in one query, then uses the cache."""
    version = conn.execute(
        text(f"SELECT c.data_version FROM school_class c WHERE c.id = :c AND c.id IN ({MY_CLASSES})"),  # noqa: S608 - fixed SQL fragments only; every value is a bound parameter
        {"c": class_id, **scope_params(staff)},
    ).scalar_one_or_none()
    if version is None:
        raise not_found()
    return cache_of(request).get(class_id, view, int(version), make)


def _invalid(field: str, code: str) -> ProblemError:
    return ProblemError(422, "validation_error", "Some fields need fixing", [field_error(field, code)])


def _student_in_scope(conn: Connection, staff: sa.CurrentStaff, student_id: UUID) -> Any:
    """The student's row, locked: every change below starts here, so locks are always taken in this order."""
    row = conn.execute(
        text(
            f"SELECT st.id, st.class_id FROM student st WHERE st.id = :s AND st.archived_at IS NULL "  # noqa: S608 - fixed SQL fragments only; every value is a bound parameter
            f"AND st.class_id IN ({MY_CLASSES}) FOR UPDATE"
        ),
        {"s": student_id, **scope_params(staff)},
    ).one_or_none()
    if row is None:
        raise not_found()
    return row


# --------------------------------------------------------------------------------------------- options
class ChannelState(BaseModel):
    channel: notify.Channel
    configured: bool
    test_only: bool  # a developer's computer: messages go to a log, not to a parent


class Options(BaseModel):
    can_create_class: bool
    display_name: str | None
    channels: list[ChannelState]


class MeIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    display_name: str | None = Field(default=None, max_length=200)

    @field_validator("display_name")
    @classmethod
    def _name(cls, v: str | None) -> str | None:
        return people.checked_name(v) if v and v.strip() else None


@router.get("/options", response_model=Options)
def options(request: Request, staff: Annotated[sa.CurrentStaff, Depends(dash_staff)]) -> Options:
    with get_engine(request).connect() as conn:
        return _options(conn, staff)


def _options(conn: Connection, staff: sa.CurrentStaff) -> Options:
    me = conn.execute(
        text(
            "SELECT u.display_name, coalesce(s.teachers_create_classes, false) AS allowed "
            "FROM staff_user u LEFT JOIN school s ON s.id = u.school_id WHERE u.id = :i"
        ),
        {"i": staff.staff_id},
    ).one()
    ready = notify.configured(conn)
    return Options(
        can_create_class=staff.role == "school_admin" or (staff.role == "teacher" and me.allowed),
        display_name=me.display_name,
        channels=[
            ChannelState(channel=c, configured=c in ready, test_only=ready.get(c) == "dev_log")
            for c in notify.CHANNELS
        ],
    )


@router.patch("/options", response_model=Options)
def change_me(
    body: MeIn, request: Request, staff: Annotated[sa.CurrentStaff, Depends(dash_change)]
) -> Options:
    """The name students see when they type the class code (never the email)."""
    with get_engine(request).begin() as conn:
        conn.execute(
            text("UPDATE staff_user SET display_name = :n WHERE id = :i"),
            {"n": body.display_name, "i": staff.staff_id},
        )
        audit(conn, request, staff, "staff.display_name", f"staff:{staff.staff_id}")
        return _options(conn, staff)


# ------------------------------------------------------------------------------------ class and its code
class ClassIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    grade: int = Field(ge=8, le=12)
    section: str = Field(pattern=r"^[A-Za-z0-9]{1,8}$")


class CodeOut(BaseModel):
    class_id: UUID
    class_code: str | None  # null: made before codes could be shown again; make a new one
    expires_at: datetime
    live: bool


class ClassSettings(BaseModel):
    id: UUID
    name: str
    school: str
    active: bool
    auto_approve_results: bool
    code_expires_at: datetime
    code_live: bool
    code_viewable: bool
    enrolled: int
    teachers: list[str]


class SettingsIn(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    active: bool | None = None
    auto_approve_results: bool | None = None


def _class_settings(conn: Connection, staff: sa.CurrentStaff, class_id: UUID) -> ClassSettings:
    cls = class_in_scope(conn, staff, class_id)
    row = conn.execute(
        text(
            """
            SELECT c.active, c.auto_approve_results, c.code_expires_at, c.code_expires_at > now() AS live,
                   c.code_sealed IS NOT NULL AS viewable,
                   (SELECT count(*) FROM student st WHERE st.class_id = c.id AND st.archived_at IS
                   NULL) AS enrolled, coalesce((SELECT array_agg(coalesce(u.display_name, u.email)
                   ORDER BY u.email)
                             FROM staff_class sc JOIN staff_user u ON u.id = sc.staff_id
                             WHERE sc.class_id = c.id AND u.disabled_at IS NULL), '{}') AS teachers
            FROM school_class c WHERE c.id = :c
            """
        ),
        {"c": class_id},
    ).one()
    return ClassSettings(
        id=class_id,
        name=f"{cls.grade}-{cls.section}",
        school=cls.school,
        active=row.active,
        auto_approve_results=row.auto_approve_results,
        code_expires_at=row.code_expires_at,
        code_live=row.live and row.active,
        code_viewable=row.viewable,
        enrolled=row.enrolled,
        teachers=list(row.teachers),
    )


@router.post("/classes", response_model=CodeOut, status_code=201)
def create_class(
    body: ClassIn,
    request: Request,
    response: Response,
    staff: Annotated[sa.CurrentStaff, Depends(dash_change)],
    settings: Annotated[Settings, Depends(_settings)],
) -> CodeOut:
    """A class made here belongs to its maker at once. School admins set up other people's classes on D-09."""
    response.headers["Cache-Control"] = "no-store"
    engine = get_engine(request)
    section = body.section.upper()
    with engine.begin() as conn:
        if staff.school_id is None or not _options(conn, staff).can_create_class:
            raise ProblemError(403, "forbidden", "Ask your school admin to add the class")
    enforce(engine, CREATE_LIMIT, str(staff.staff_id))
    with engine.begin() as conn:
        taken = conn.execute(
            text("SELECT 1 FROM school_class WHERE school_id = :s AND grade = :g AND section = :sec"),
            {"s": staff.school_id, "g": body.grade, "sec": section},
        ).first()
        if taken:
            raise ProblemError(409, "class_exists", "That class already exists")
        class_id, code = admin.add_class(
            conn,
            settings.code_pepper,
            staff.school_id,
            body.grade,
            section,
            actor=str(staff.staff_id),
            master_key=sa.master_key(request),
            created_by=staff.staff_id,
        )
        conn.execute(
            text("INSERT INTO staff_class (staff_id, class_id) VALUES (:s, :c)"),
            {"s": staff.staff_id, "c": class_id},
        )
        expires = _class_settings(conn, staff, class_id).code_expires_at
    return CodeOut(class_id=class_id, class_code=code, expires_at=expires, live=True)


@router.get("/classes/{class_id}/settings", response_model=ClassSettings)
def class_settings(
    class_id: UUID, request: Request, staff: Annotated[sa.CurrentStaff, Depends(dash_staff)]
) -> ClassSettings:
    with get_engine(request).connect() as conn:
        return _class_settings(conn, staff, class_id)


@router.patch("/classes/{class_id}/settings", response_model=ClassSettings)
def change_class_settings(
    class_id: UUID,
    body: SettingsIn,
    request: Request,
    staff: Annotated[sa.CurrentStaff, Depends(dash_change)],
) -> ClassSettings:
    with get_engine(request).begin() as conn:
        class_in_scope(conn, staff, class_id)
        if body.active is not None:
            conn.execute(
                text("UPDATE school_class SET active = :v WHERE id = :c"), {"v": body.active, "c": class_id}
            )
            audit(
                conn, request, staff, "class.active" if body.active else "class.inactive", f"class:{class_id}"
            )
        if body.auto_approve_results is not None:
            conn.execute(
                text("UPDATE school_class SET auto_approve_results = :v WHERE id = :c"),
                {"v": body.auto_approve_results, "c": class_id},
            )
            word = "on" if body.auto_approve_results else "off"
            audit(conn, request, staff, f"class.auto_approve_{word}", f"class:{class_id}")
        return _class_settings(conn, staff, class_id)


@router.get("/classes/{class_id}/code", response_model=CodeOut)
def class_code(
    class_id: UUID, request: Request, staff: Annotated[sa.CurrentStaff, Depends(dash_staff)]
) -> CodeOut:
    with get_engine(request).begin() as conn:
        class_in_scope(conn, staff, class_id)
        row = conn.execute(
            text(
                "SELECT code_sealed, code_expires_at, code_expires_at > now() AND active AS live "
                "FROM school_class WHERE id = :c"
            ),
            {"c": class_id},
        ).one()
        audit(conn, request, staff, "class.code_viewed", f"class:{class_id}")
    return CodeOut(
        class_id=class_id,
        class_code=open_class_code(row.code_sealed, sa.master_key(request), class_id),
        expires_at=row.code_expires_at,
        live=row.live,
    )


@router.post("/classes/{class_id}/code:rotate", response_model=CodeOut)
def rotate_class_code(
    class_id: UUID,
    request: Request,
    response: Response,
    staff: Annotated[sa.CurrentStaff, Depends(dash_change)],
    settings: Annotated[Settings, Depends(_settings)],
) -> CodeOut:
    response.headers["Cache-Control"] = "no-store"
    with get_engine(request).begin() as conn:
        class_in_scope(conn, staff, class_id)
        code = admin.rotate_class_code(
            conn, settings.code_pepper, class_id, actor=str(staff.staff_id), master_key=sa.master_key(request)
        )
        now = _class_settings(conn, staff, class_id)
    return CodeOut(class_id=class_id, class_code=code, expires_at=now.code_expires_at, live=now.code_live)


# -------------------------------------------------------------------------------------------- who joined
class Message(BaseModel):
    channel: str  # "email"; older messages may say sms or whatsapp
    status: str
    error: str | None
    at: datetime


ConsentState = Literal["approved", "pending", "rejected", "expired", "revoked", "not_asked"]


class EnrolledStudent(BaseModel):
    student_id: UUID
    name: str | None
    roll_number: str | None
    nickname: str
    joined_at: datetime
    consent: ConsentState
    consent_method: str | None
    request_id: UUID | None  # the newest request
    requested_at: datetime | None
    responded_at: datetime | None
    link_expires_at: datetime | None
    message: Message | None  # the newest message of that request
    contact_relation: str | None
    email_hint: str | None


class Enrolment(BaseModel):
    class_id: UUID
    class_name: str
    students: list[EnrolledStudent]
    counts: dict[str, int]  # consent status -> students


_ENROLLED = f"""
    SELECT st.id, st.name_sealed, st.roll_number, st.nickname, st.created_at,
           ok.method, ok.granted_at, gone.withdrawn_at,
           req.id AS request_id, req.status AS request_status, req.created_at AS requested_at, req.decided_at,
           req.closed_at, req.expires_at,
           msg.channel, msg.status AS message_status, msg.error, coalesce(msg.sent_at, msg.created_at)
           AS message_at, g.relation, g.email_hint
    FROM student st
    LEFT JOIN guardian_contact g ON g.student_id = st.id
    LEFT JOIN LATERAL (SELECT co.method, co.granted_at FROM consent co WHERE co.student_id = st.id
                       AND co.type IN ('parent', 'self') AND co.withdrawn_at IS NULL
                       ORDER BY co.granted_at DESC LIMIT 1) ok ON true
    LEFT JOIN LATERAL (SELECT co.withdrawn_at FROM consent co WHERE co.student_id = st.id
                       AND co.type IN ('parent', 'self') AND co.withdrawn_at IS NOT NULL
                       ORDER BY co.withdrawn_at DESC LIMIT 1) gone ON true
    LEFT JOIN LATERAL (SELECT cr.id, {consent_requests.STATUS} AS status, cr.created_at, cr.decided_at,
    cr.closed_at,
                              cr.expires_at
                       FROM consent_request cr WHERE cr.student_id = st.id
                       ORDER BY cr.created_at DESC LIMIT 1) req ON true
    LEFT JOIN LATERAL (SELECT n.channel, n.status, n.error, n.sent_at, n.created_at FROM notification n
                       WHERE n.consent_request_id = req.id AND n.kind = 'consent_request'
                       ORDER BY n.created_at DESC LIMIT 1) msg ON true
    WHERE st.class_id = :c AND st.archived_at IS NULL
"""  # noqa: S608 - fixed SQL fragments only; every value is a bound parameter


def roll_order(roll: str | None, name: str) -> tuple[int, int, str, str]:
    """1, 2, 10, 10A, then students without a number."""
    digits = "".join(ch for ch in roll or "" if ch.isdigit())
    return (0 if roll else 1, int(digits) if digits else 0, roll or "", name.lower())


def _enrolment(conn: Connection, class_id: UUID, master_key: bytes) -> Enrolment:
    cls = conn.execute(text("SELECT grade, section FROM school_class WHERE id = :c"), {"c": class_id}).one()
    students = []
    for r in conn.execute(text(_ENROLLED), {"c": class_id}):
        # A consent in force wins; then the newest request; then a consent
        # taken back.
        status: ConsentState = (
            "approved"
            if r.method
            else r.request_status
            if r.request_status and not (r.withdrawn_at and r.requested_at < r.withdrawn_at)
            else "revoked"
            if r.withdrawn_at
            else "not_asked"
        )
        students.append(
            EnrolledStudent(
                student_id=r.id,
                name=people.open_name(r.name_sealed, master_key, r.id),
                roll_number=r.roll_number,
                nickname=r.nickname,
                joined_at=r.created_at,
                consent=status,
                consent_method=r.method,
                request_id=r.request_id,
                requested_at=r.requested_at,
                responded_at=r.decided_at or (r.granted_at if r.method else None),
                link_expires_at=r.expires_at if r.request_status == "pending" else None,
                message=Message(channel=r.channel, status=r.message_status, error=r.error, at=r.message_at)
                if r.channel
                else None,
                contact_relation=r.relation,
                email_hint=r.email_hint,
            )
        )
    students.sort(key=lambda s: roll_order(s.roll_number, s.name or s.nickname))
    counts: dict[str, int] = {}
    for s in students:
        counts[s.consent] = counts.get(s.consent, 0) + 1
    return Enrolment(
        class_id=class_id, class_name=f"{cls.grade}-{cls.section}", students=students, counts=counts
    )


@router.get("/classes/{class_id}/students", response_model=Enrolment)
def enrolled_students(
    class_id: UUID, request: Request, staff: Annotated[sa.CurrentStaff, Depends(dash_staff)]
) -> Enrolment:
    key = sa.master_key(request)
    with get_engine(request).begin() as conn:
        out = _cached(request, conn, staff, class_id, "students", lambda: _enrolment(conn, class_id, key))
        audit(conn, request, staff, "dash.enrolment", f"class:{class_id}")
    return out


class IdentityIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str | None = Field(default=None, max_length=200)
    roll_number: str | None = Field(default=None, max_length=40)

    @field_validator("name")
    @classmethod
    def _name(cls, v: str | None) -> str | None:
        return None if v is None else people.checked_name(v)

    @field_validator("roll_number")
    @classmethod
    def _roll(cls, v: str | None) -> str | None:
        return None if v is None else people.checked_roll(v)


@router.patch("/students/{student_id}/identity", status_code=204)
def correct_identity(
    student_id: UUID,
    body: IdentityIn,
    request: Request,
    staff: Annotated[sa.CurrentStaff, Depends(dash_change)],
) -> Response:
    key = sa.master_key(request)
    try:
        with get_engine(request).begin() as conn:
            _student_in_scope(conn, staff, student_id)
            conn.execute(
                text(
                    "UPDATE student SET name_sealed = coalesce(:n, name_sealed), "
                    "roll_number = coalesce(:r, roll_number) WHERE id = :s"
                ),
                {
                    "s": student_id,
                    "n": people.seal_name(body.name, key, student_id) if body.name else None,
                    "r": body.roll_number,
                },
            )
            audit(conn, request, staff, "student.identity_changed", f"student:{student_id}")
    except IntegrityError as e:
        if getattr(getattr(e.orig, "diag", None), "constraint_name", None) != people.ROLL_KEY:
            raise
        raise _invalid("roll_number", "taken") from None
    return Response(status_code=204)


class ContactIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    relation: Relation
    email: str = Field(max_length=254)

    @field_validator("email")
    @classmethod
    def _email(cls, v: str) -> str:
        if not v.strip():
            raise PydanticCustomError("required", "email is missing")
        return contacts.checked_parent_email(v)


@router.put("/students/{student_id}/contact", status_code=204)
def save_contact(
    student_id: UUID,
    body: ContactIn,
    request: Request,
    staff: Annotated[sa.CurrentStaff, Depends(dash_change)],
    settings: Annotated[Settings, Depends(_settings)],
) -> Response:
    key = sa.master_key(request)
    try:
        with get_engine(request).begin() as conn:
            _student_in_scope(conn, staff, student_id)
            contacts.save(
                conn, key, settings.code_pepper, student_id, body.relation, body.email, staff.staff_id
            )
            audit(conn, request, staff, "student.contact_saved", f"student:{student_id}")
    except contacts.EmailTaken:  # never says whose it is
        raise _invalid("email", "taken") from None
    return Response(status_code=204)


# ---------------------------------------------------------------------------------------------- progress
class GameProgress(BaseModel):
    game_id: str
    status: completion.Status
    percent: int


class StudentProgress(BaseModel):
    student_id: UUID
    name: str | None
    roll_number: str | None
    nickname: str
    class_name: str
    recorded: bool  # False: an app from before January 2027; only the weeks are known
    games: list[GameProgress]
    overall_percent: int
    current_game: str | None  # the game in progress that changed last
    updated_at: datetime | None


class GameTotals(BaseModel):
    game_id: str
    name: str
    completed: int
    in_progress: int
    skipped: int
    not_started: int


class ClassProgress(BaseModel):
    class_id: UUID
    class_name: str
    students: list[StudentProgress]
    totals: list[GameTotals]
    all_completed: int
    waiting_for_consent: int  # a count only: their progress is still on their phones


def _class_progress(conn: Connection, class_id: UUID, master_key: bytes) -> ClassProgress:
    cls = conn.execute(
        text(
            "SELECT c.grade, c.section, (SELECT count(*) FROM student st "  # noqa: S608 - fixed SQL fragments only; every value is a bound parameter
            f"WHERE st.class_id = c.id AND st.archived_at IS NULL AND NOT ({VISIBLE})) AS waiting "
            "FROM school_class c WHERE c.id = :c"
        ),
        {"c": class_id},
    ).one()
    class_name = f"{cls.grade}-{cls.section}"
    rows = conn.execute(
        text(
            f"""
            SELECT st.id, st.name_sealed, st.roll_number, st.nickname, gp.game_id, gp.status, gp.done_units,
                   gp.total_units, gp.updated_at
            FROM student st LEFT JOIN game_progress gp ON gp.student_id = st.id
            WHERE st.class_id = :c AND {VISIBLE}
            """  # noqa: S608 - fixed SQL fragments only; every value is a bound parameter
        ),
        {"c": class_id},
    ).all()
    by_student: dict[UUID, list[Any]] = {}
    for r in rows:
        by_student.setdefault(r.id, []).append(r)
    students = []
    for student_id, mine in by_student.items():
        saved = {r.game_id: r for r in mine if r.game_id}
        games = [
            GameProgress(
                game_id=g,
                status=saved[g].status if g in saved else "not_started",
                percent=completion.percent(saved[g].status, saved[g].done_units, saved[g].total_units)
                if g in saved
                else 0,
            )
            for g in completion.GAMES
        ]
        playing = [r for r in saved.values() if r.status == "in_progress"]
        students.append(
            StudentProgress(
                student_id=student_id,
                name=people.open_name(mine[0].name_sealed, master_key, student_id),
                roll_number=mine[0].roll_number,
                nickname=mine[0].nickname,
                class_name=class_name,
                recorded=bool(saved),
                games=games,
                overall_percent=completion.overall([g.percent for g in games]),
                current_game=max(playing, key=lambda r: r.updated_at).game_id if playing else None,
                updated_at=max((r.updated_at for r in saved.values()), default=None),
            )
        )
    students.sort(key=lambda s: roll_order(s.roll_number, s.name or s.nickname))

    def count(game_id: str, status: str) -> int:
        return sum(1 for s in students for g in s.games if g.game_id == game_id and g.status == status)

    return ClassProgress(
        class_id=class_id,
        class_name=class_name,
        students=students,
        totals=[
            GameTotals(
                game_id=g,
                name=name,
                completed=count(g, "completed"),
                in_progress=count(g, "in_progress"),
                skipped=count(g, "skipped"),
                not_started=count(g, "not_started"),
            )
            for g, name in completion.GAMES.items()
        ],
        all_completed=sum(1 for s in students if s.overall_percent == 100),
        waiting_for_consent=cls.waiting,
    )


@router.get("/classes/{class_id}/progress", response_model=ClassProgress)
def class_progress(
    class_id: UUID, request: Request, staff: Annotated[sa.CurrentStaff, Depends(dash_staff)]
) -> ClassProgress:
    key = sa.master_key(request)
    with get_engine(request).begin() as conn:
        out = _cached(
            request, conn, staff, class_id, "progress", lambda: _class_progress(conn, class_id, key)
        )
        audit(conn, request, staff, "dash.progress", f"class:{class_id}")
    return out


# ----------------------------------------------------------------------------------------------- consent
class Template(BaseModel):
    purpose: str
    terms: str
    days: int


class AskIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    student_ids: Annotated[list[UUID], Field(min_length=1, max_length=200)] | None = (
        None  # null: the whole class
    )
    purpose: str = Field(min_length=3, max_length=200)
    terms: str = Field(min_length=20, max_length=4000)
    days: int = Field(default=consent_requests.LINK_DAYS, ge=1, le=30)
    channels: Channels | None = None  # null: email, the only channel
    replace: bool = False  # ask again where a request is still open

    @field_validator("purpose", "terms")
    @classmethod
    def _plain(cls, v: str) -> str:
        return v.replace("\r\n", "\n").replace("\x00", "").strip()

    @model_validator(mode="after")
    def _long_enough(self) -> AskIn:
        if len(self.purpose) < 3 or len(self.terms) < 20:
            raise ValueError("too short")
        return self


class AskedOut(BaseModel):
    student_id: UUID
    request_id: UUID | None
    result: Literal["asked", "has_consent", "pending", "no_email"]
    messages: dict[str, str]


class AskOut(BaseModel):
    batch_id: UUID
    asked: int
    students: list[AskedOut]


class SendIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    channels: Channels | None = None


class SentOut(BaseModel):
    shared: bool
    reason: str | None
    messages: dict[str, str]


@router.get("/consent-template", response_model=Template)
def consent_template(_: Annotated[sa.CurrentStaff, Depends(dash_staff)]) -> Template:
    return Template(
        purpose=consent_requests.DEFAULT_PURPOSE,
        terms=consent_requests.DEFAULT_TERMS,
        days=consent_requests.LINK_DAYS,
    )


@router.post("/classes/{class_id}/consent-requests", response_model=AskOut, status_code=201)
def ask_families(
    class_id: UUID,
    body: AskIn,
    request: Request,
    staff: Annotated[sa.CurrentStaff, Depends(dash_change)],
    settings: Annotated[Settings, Depends(_settings)],
) -> AskOut:
    engine = get_engine(request)
    key = sa.master_key(request)
    with engine.begin() as conn:
        class_in_scope(conn, staff, class_id)
    enforce(engine, ASK_LIMIT, str(class_id))
    batch_id = uuid4()
    with engine.begin() as conn:
        ids = list(
            conn.execute(
                text(
                    "SELECT id FROM student WHERE class_id = :c AND archived_at IS NULL "
                    "AND (CAST(:ids AS uuid[]) IS NULL OR id = ANY(:ids)) ORDER BY id FOR UPDATE"
                ),
                {"c": class_id, "ids": body.student_ids},
            ).scalars()
        )
        if body.student_ids is not None and len(ids) != len(set(body.student_ids)):
            raise _invalid("student_ids", "not_allowed")  # someone from another class
        done = [
            consent_requests.ask(
                conn,
                key,
                student_id=student_id,
                class_id=class_id,
                batch_id=batch_id,
                purpose=body.purpose,
                terms=body.terms,
                days=body.days,
                channels=body.channels,
                replace=body.replace,
                base_url=settings.parent_link_base,
                staff_id=staff.staff_id,
            )
            for student_id in ids
        ]
        asked = sum(1 for d in done if d.result == "asked")
        audit(conn, request, staff, "consent.requested", f"class:{class_id} batch:{batch_id} count:{asked}")
    return AskOut(
        batch_id=batch_id,
        asked=asked,
        students=[
            AskedOut(
                student_id=d.student_id,
                request_id=d.request_id,
                result=d.result,  # type: ignore[arg-type]
                messages=d.messages,
            )
            for d in done
        ],
    )


def _request_in_scope(conn: Connection, staff: sa.CurrentStaff, request_id: UUID) -> Any:
    student_id = conn.execute(
        text("SELECT student_id FROM consent_request WHERE id = :i"), {"i": request_id}
    ).scalar_one_or_none()
    if student_id is None:
        raise not_found()
    _student_in_scope(conn, staff, student_id)
    return conn.execute(
        text(
            f"SELECT cr.id, cr.student_id, cr.status AS stored, {consent_requests.STATUS} AS status "  # noqa: S608 - fixed SQL fragments only; every value is a bound parameter
            "FROM consent_request cr WHERE cr.id = :i FOR UPDATE"
        ),
        {"i": request_id},
    ).one()


@router.post("/consent-requests/{request_id}:resend", response_model=SentOut)
def resend_request(
    request_id: UUID,
    body: SendIn,
    request: Request,
    staff: Annotated[sa.CurrentStaff, Depends(dash_change)],
    settings: Annotated[Settings, Depends(_settings)],
) -> SentOut:
    engine = get_engine(request)
    enforce(engine, SEND_LIMIT, str(staff.staff_id))
    with engine.begin() as conn:
        row = _request_in_scope(conn, staff, request_id)
        if row.stored != "pending":  # answered, revoked or noted as expired: ask again with a new request
            raise ProblemError(409, "request_closed", "This request is closed. Make a new one.")
        messages = consent_requests.resend(
            conn,
            sa.master_key(request),
            request_id=request_id,
            student_id=row.student_id,
            days=consent_requests.LINK_DAYS,
            channels=body.channels,
            base_url=settings.parent_link_base,
            staff_id=staff.staff_id,
        )
        audit(conn, request, staff, "consent.resent", f"request:{request_id}")
    return SentOut(
        shared=messages is not None,
        reason=None if messages is not None else "no_email",
        messages=messages or {},
    )


@router.post("/consent-requests/{request_id}:revoke", status_code=204)
def revoke_request(
    request_id: UUID, request: Request, staff: Annotated[sa.CurrentStaff, Depends(dash_change)]
) -> Response:
    """A waiting request stops. An approved one: the family told the school it takes its OK back, so
    the consent is withdrawn exactly as the family link does it (sharing stops, the data is deleted 30
    days later)."""
    with get_engine(request).begin() as conn:
        row = _request_in_scope(conn, staff, request_id)
        if row.status not in ("pending", "approved", "expired"):
            raise ProblemError(409, "request_closed", "This request is already closed")
        approved = row.status == "approved"
        consent_requests.close(conn, request_id, "revoked", "parent" if approved else "staff")
        if approved:
            take_back(conn, row.student_id, actor=str(staff.staff_id))
        audit(conn, request, staff, "consent.revoked", f"request:{request_id}")
    return Response(status_code=204)


class PastRequest(BaseModel):
    id: UUID
    purpose: str
    status: str
    requested_at: datetime
    expires_at: datetime
    responded_at: datetime | None
    relation: str | None


class PastMessage(Message):
    kind: str
    attempts: int


class History(BaseModel):
    requests: list[PastRequest]
    messages: list[PastMessage]


@router.get("/students/{student_id}/messages", response_model=History)
def message_history(
    student_id: UUID, request: Request, staff: Annotated[sa.CurrentStaff, Depends(dash_staff)]
) -> History:
    with get_engine(request).begin() as conn:
        _student_in_scope(conn, staff, student_id)
        requests = conn.execute(
            text(
                f"SELECT cr.id, cr.purpose, {consent_requests.STATUS} AS status, "  # noqa: S608 - fixed SQL fragments only; every value is a bound parameter
                "cr.created_at, cr.expires_at, "
                "cr.decided_at, cr.relation FROM consent_request cr WHERE cr.student_id = :s "
                "ORDER BY cr.created_at DESC LIMIT 50"
            ),
            {"s": student_id},
        ).all()
        messages = conn.execute(
            text(
                "SELECT kind, channel, status, error, attempts, coalesce(sent_at, created_at) AS at "
                "FROM notification WHERE student_id = :s ORDER BY created_at DESC LIMIT 100"
            ),
            {"s": student_id},
        ).all()
        audit(conn, request, staff, "dash.messages", f"student:{student_id}")
    return History(
        requests=[
            PastRequest(
                id=r.id,
                purpose=r.purpose,
                status=r.status,
                requested_at=r.created_at,
                expires_at=r.expires_at,
                responded_at=r.decided_at,
                relation=r.relation,
            )
            for r in requests
        ],
        messages=[PastMessage(**m._mapping) for m in messages],
    )


# ----------------------------------------------------------------------------------------------- results
class ResultRow(BaseModel):
    release_id: UUID
    student_id: UUID
    name: str | None
    roll_number: str | None
    nickname: str
    top_path: str
    confidence: str
    created_at: datetime
    status: Literal["pending", "approved", "rejected"]
    mode: Literal["teacher", "automatic"] | None
    decided_at: datetime | None
    reason: str | None
    shared_at: datetime | None
    link: Literal["none", "live", "ended"]
    link_expires_at: datetime | None
    views: int
    message: Message | None
    has_contact: bool


class ReviewCard(BaseModel):
    name: str
    band: str
    reasons: list[str]
    plan_b: str
    notes: list[str]  # how it sits with the student's studies (guidance.py)


class ReviewItem(BaseModel):
    name: str
    notes: list[str]


class ReviewSection(BaseModel):
    title: str
    items: list[ReviewItem]


class Review(ResultRow):
    title: str
    cards: list[ReviewCard]
    sections: list[ReviewSection]  # exactly what the family will read below the cards
    evidence: list[str]
    games: list[GameProgress]
    problem: Literal["no_consent", "superseded", "games_incomplete"] | None


class RejectIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    reason: str | None = Field(default=None, max_length=200)


_RESULTS = f"""
    SELECT rr.id AS release_id, rr.status, rr.mode, rr.decided_at, rr.reason, rr.shared_at,
           st.id AS student_id, st.name_sealed, st.roll_number, st.nickname,
           r.id AS recommendation_id, r.ranked, r.features, r.confidence, r.created_at,
           sl.expires_at, sl.views, sl.revoked_at IS NULL AND sl.expires_at > now() AS live,
           g.email_hint IS NOT NULL AS has_contact,
           msg.channel, msg.status AS message_status, msg.error, coalesce(msg.sent_at, msg.created_at)
           AS message_at
    FROM result_release rr
    JOIN recommendation r ON r.id = rr.recommendation_id
    JOIN student st ON st.id = rr.student_id
    LEFT JOIN share_link sl ON sl.id = rr.share_link_id
    LEFT JOIN guardian_contact g ON g.student_id = st.id
    LEFT JOIN LATERAL (SELECT n.channel, n.status, n.error, n.sent_at, n.created_at FROM notification n
                       WHERE n.release_id = rr.id AND n.kind = 'result_ready'
                       ORDER BY n.created_at DESC LIMIT 1) msg ON true
    WHERE st.class_id IN ({MY_CLASSES}) AND {VISIBLE}
"""  # noqa: S608 - fixed SQL fragments only; every value is a bound parameter


def _result_fields(r: Any, master_key: bytes, names: dict[str, str]) -> dict[str, Any]:
    top = r.ranked[0]["stream_id"]
    return {
        "release_id": r.release_id,
        "student_id": r.student_id,
        "name": people.open_name(r.name_sealed, master_key, r.student_id),
        "roll_number": r.roll_number,
        "nickname": r.nickname,
        "top_path": names.get(top, top),
        "confidence": r.confidence,
        "created_at": r.created_at,
        "status": r.status,
        "mode": r.mode,
        "decided_at": r.decided_at,
        "reason": r.reason,
        "shared_at": r.shared_at,
        "link": "none" if r.expires_at is None else "live" if r.live else "ended",
        "link_expires_at": r.expires_at,
        "views": r.views or 0,
        "message": Message(channel=r.channel, status=r.message_status, error=r.error, at=r.message_at)
        if r.channel
        else None,
        "has_contact": r.has_contact,
    }


@router.get("/classes/{class_id}/results", response_model=list[ResultRow])
def class_results(
    class_id: UUID, request: Request, staff: Annotated[sa.CurrentStaff, Depends(dash_staff)]
) -> list[ResultRow]:
    """Each student's newest result."""
    key, names = sa.master_key(request), display_names()
    with get_engine(request).begin() as conn:
        class_in_scope(conn, staff, class_id)
        rows = conn.execute(
            text(
                _RESULTS  # noqa: S608 - fixed SQL fragments only; every value is a bound parameter
                + " AND st.class_id = :c AND r.id = (SELECT r2.id FROM recommendation r2 "
                + "WHERE r2.student_id = st.id ORDER BY r2.created_at DESC LIMIT 1)"
            ),
            {"c": class_id, **scope_params(staff)},
        ).all()
        audit(conn, request, staff, "dash.results", f"class:{class_id}")
    out = [ResultRow(**_result_fields(r, key, names)) for r in rows]
    return sorted(out, key=lambda r: roll_order(r.roll_number, r.name or r.nickname))


def _release(conn: Connection, staff: sa.CurrentStaff, release_id: UUID, lock: bool = False) -> Any:
    if lock:
        student_id = conn.execute(
            text("SELECT student_id FROM result_release WHERE id = :i"), {"i": release_id}
        ).scalar_one_or_none()
        if student_id is None:
            raise not_found()
        _student_in_scope(conn, staff, student_id)
    row = conn.execute(
        text(_RESULTS + " AND rr.id = :i"), {"i": release_id, **scope_params(staff)}
    ).one_or_none()
    if row is None:
        raise not_found()
    return row


def _review(conn: Connection, request: Request, staff: sa.CurrentStaff, release_id: UUID) -> Review:
    r = _release(conn, staff, release_id)
    fields = _result_fields(r, sa.master_key(request), display_names())
    who = fields["name"] or r.nickname
    stage = r.features.get("guidance")
    return Review(
        **fields,
        title=guidance.title(stage, who),
        cards=[
            ReviewCard(
                name=c["name"],
                band=c["band"],
                reasons=c["reasons"],
                plan_b=c["plan_b"],
                notes=c["notes"],
            )
            for c in cards_for(r.ranked, who)
        ],
        sections=[ReviewSection(**s) for s in guidance.sections(stage, who)],
        evidence=evidence_lines(r.features),
        games=[
            GameProgress(game_id=g.game_id, status=g.status, percent=g.percent)
            for g in completion.read(conn, r.student_id).games
        ],
        problem=releases.problem(conn, r.student_id, r.recommendation_id),  # type: ignore[arg-type]
    )


@router.get("/results/{release_id}", response_model=Review)
def review_result(
    release_id: UUID, request: Request, staff: Annotated[sa.CurrentStaff, Depends(dash_staff)]
) -> Review:
    with get_engine(request).begin() as conn:
        out = _review(conn, request, staff, release_id)
        audit(conn, request, staff, "dash.result_review", f"release:{release_id}")
    return out


@router.post("/results/{release_id}:approve", response_model=SentOut)
def approve_result(
    release_id: UUID,
    body: SendIn,
    request: Request,
    staff: Annotated[sa.CurrentStaff, Depends(dash_change)],
    settings: Annotated[Settings, Depends(_settings)],
) -> SentOut:
    """Approves, makes the private link and queues the message, in one step."""
    with get_engine(request).begin() as conn:
        r = _release(conn, staff, release_id, lock=True)
        if r.status == "approved":
            raise ProblemError(409, "already_approved", "This result is already approved")
        problem = releases.problem(conn, r.student_id, r.recommendation_id)
        if problem is not None:
            raise ProblemError(
                409, "not_ready", "This result can't be approved now", [field_error("result", problem)]
            )
        conn.execute(
            text(
                "UPDATE result_release SET status = 'approved', mode = 'teacher', decided_by = :by, "
                "decided_at = now(), reason = NULL WHERE id = :i"
            ),
            {"i": release_id, "by": staff.staff_id},
        )
        audit(conn, request, staff, "result.approved", f"release:{release_id}")
        return _share(conn, request, settings, staff, r, body.channels)


def _share(
    conn: Connection,
    request: Request,
    settings: Settings,
    staff: sa.CurrentStaff,
    r: Any,
    channels: list[notify.Channel] | None,
) -> SentOut:
    done = releases.share(
        conn,
        sa.master_key(request),
        release_id=r.release_id,
        student_id=r.student_id,
        recommendation_id=r.recommendation_id,
        base_url=settings.parent_link_base,
        channels=channels,
        staff_id=staff.staff_id,
    )
    if done.shared:
        audit(conn, request, staff, "result.shared", f"release:{r.release_id}")
    return SentOut(shared=done.shared, reason=done.reason, messages=done.messages)


@router.post("/results/{release_id}:share", response_model=SentOut)
def share_result(
    release_id: UUID,
    body: SendIn,
    request: Request,
    staff: Annotated[sa.CurrentStaff, Depends(dash_change)],
    settings: Annotated[Settings, Depends(_settings)],
) -> SentOut:
    """Sends an approved result again, with a fresh link (after a failed message, or a contact added
    later)."""
    engine = get_engine(request)
    enforce(engine, SEND_LIMIT, str(staff.staff_id))
    with engine.begin() as conn:
        r = _release(conn, staff, release_id, lock=True)
        if r.status != "approved":
            raise ProblemError(409, "not_approved", "Approve this result first")
        if releases.problem(conn, r.student_id, r.recommendation_id) == "superseded":
            raise ProblemError(
                409, "not_ready", "There is a newer result", [field_error("result", "superseded")]
            )
        return _share(conn, request, settings, staff, r, body.channels)


@router.post("/results/{release_id}:reject", status_code=204)
def reject_result(
    release_id: UUID,
    body: RejectIn,
    request: Request,
    staff: Annotated[sa.CurrentStaff, Depends(dash_change)],
) -> Response:
    """Keeps the result from the parent. The student still sees their own result; the reason is for staff."""
    with get_engine(request).begin() as conn:
        r = _release(conn, staff, release_id, lock=True)
        if r.status == "approved":
            raise ProblemError(409, "already_approved", "This result is already approved")
        conn.execute(
            text(
                "UPDATE result_release SET status = 'rejected', mode = 'teacher', decided_by = :by, "
                "decided_at = now(), reason = :why WHERE id = :i"
            ),
            {"i": release_id, "by": staff.staff_id, "why": (body.reason or "").strip() or None},
        )
        audit(conn, request, staff, "result.rejected", f"release:{release_id}")
    return Response(status_code=204)


@router.post("/results/{release_id}:stop", status_code=204)
def stop_sharing(
    release_id: UUID, request: Request, staff: Annotated[sa.CurrentStaff, Depends(dash_change)]
) -> Response:
    """The parent's link stops working at once."""
    with get_engine(request).begin() as conn:
        r = _release(conn, staff, release_id, lock=True)
        releases.stop(conn, r.student_id)
        audit(conn, request, staff, "result.link_stopped", f"release:{release_id}")
    return Response(status_code=204)
