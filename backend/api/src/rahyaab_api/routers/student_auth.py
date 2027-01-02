"""Student sign-in: join with a class code (POST /v1/auth/student/join), move a profile to a phone with a
teacher's re-link code (POST /v1/auth/student/relink, FR-12) and refresh (POST /v1/auth/refresh).

Contract: docs/api/openapi.yaml `lookUpClassCode`, `joinWithClassCode`, `relinkDevice` and `refreshTokens`.
Rules: FR-03, FR-116, FR-120, FR-04, FR-05a, FR-12, FR-100, FR-102, FR-107, NFR-39, NFR-44, NFR-67,
NFR-74, ADR-0011,
ADR-0015.
Tests: tests/test_join_rules.py, test_join_validation.py, test_join_api.py, test_device_keys.py,
test_refresh_api.py, test_relink_api.py.

Join: order of checks, chosen so that failures reveal and store as little as possible:
1. Request shape (Pydantic, strict, extra fields forbidden) -> 422 with errors[].
2. Age: under 13 by the student's own answer -> 422 age_out_of_range, before anything touches the database.
3. Rate limits per device key (10 / 15 min) and per IP (300 / 15 min) -> 429. The first refusal of a
   device in a window is written to the audit log (join.device_limited), so an admin can block that phone.
   A phone an admin blocked (blocked_device) gets 403 device_blocked.
4. Unknown or expired class codes and bad claim codes get the same generic 404 (NFR-74).
5. The school must hold an active pilot or institution licence -> otherwise 403 (FR-107). A seat is used
   only when consent is granted (a claimed slip), so unconsented joins cannot use up a school's seats.
6. Wrong claim codes: 5 per phone (device key; the student on /consents:claim) per hour, then that phone
   gets 429 with the wait. Classmates are never blocked; 30 wrong claim codes in one class in an hour
   raise an audit alert for the teacher instead (claim_codes.many_failures).
7. One transaction creates the student, device, refresh token and consent records. A nickname already used
   in the class (ignoring case) is refused with the field error `nickname: taken`; the app offers variants.
   A roll number already in the class is refused with `roll_number: taken`, so nobody can enrol twice
   or take a classmate's place; a student with a new phone asks the teacher for a re-link code instead.
   The nickname is optional: without one the class list says "Student <roll number>".

Look-up: the app first asks which class a code belongs to, so the student sees the school, class and teacher
before giving a name. It answers under the same address limit and the same generic 404 as joining. A class the
school has switched off answers 403 class_inactive.

Age assurance (FR-100, docs/security/AGE_ASSURANCE.md): the student's own birth-year answer only stops
under-13s and sets a provisional band. Consent is granted only by a recorded paper slip, and the teacher
copies the age band from the school's admission register when recording it; that band wins. A mismatch
raises an `age_mismatch` flag for the teacher.

Re-link (FR-12): the code is single use, lasts 24 hours and is made by staff who can see the student
(dashboard.py issue_relink_code). It gives this phone a new sign-in for the same student, so server-side
results stay, and revokes every sign-in the student had before (the old phone, or a locked PIN on this one).
Same limits as join per phone and IP, plus 5 wrong codes per phone per hour; every refusal is the same 404.

Refresh: the old token is single use and the request must be signed with the device key (device_keys.py).
- Wrong signature (a copied token, TC-SEC-18): the whole token family is revoked.
- Second use with the right signature: if it comes within the grace period and nothing newer in the family
  has been used, it is the same phone retrying after a lost response, so it gets a fresh pair and the
  undelivered pair is revoked. Otherwise the family is revoked (TC-ONB-10).
Every refusal is the same 401.
"""

import json
import secrets
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, ConfigDict, Field, field_validator
from pydantic_core import PydanticCustomError
from sqlalchemy import Connection, Engine, text
from sqlalchemy.engine import Row
from sqlalchemy.exc import IntegrityError

from rahyaab_api import people
from rahyaab_api import staff_auth as sa
from rahyaab_api.codes import code_hash
from rahyaab_api.db import get_engine
from rahyaab_api.device_keys import load_public_key, verify_refresh_signature
from rahyaab_api.join_rules import (
    MIN_AGE,
    PAKISTAN,
    age_band,
    age_in_months,
    clean_nickname,
    nickname_problem,
)
from rahyaab_api.problems import ProblemError, field_error
from rahyaab_api.ratelimit import Limit, digest, enforce, hit, peek, too_many
from rahyaab_api.settings import Settings
from rahyaab_api.tokens import access_token, new_refresh_token

router = APIRouter(prefix="/auth", tags=["auth"])

DEVICE_LIMIT = Limit("join:dev", 10, 15 * 60)
IP_LIMIT = Limit("join:ip", 300, 15 * 60)
CLAIM_WRONG = Limit("claim:wrong", 5, 60 * 60)  # per phone (device key) or student: then that one waits
CLASS_ALERT = Limit("claim:classwrong", 30, 60 * 60)  # per class: an audit alert, never a block
RELINK_WRONG = Limit("relink:wrong", 5, 60 * 60)  # per phone (device key)
REFRESH_IP_LIMIT = Limit("refresh:ip", 300, 60)  # the general ceiling (docs/api/README.md §3)

CLASS_CODE = r"^([A-Z0-9]{8}|[A-Z]{3}-[A-Z0-9]{3})$"  # the second shape: codes made before January 2027

ConsentState = Literal["pending", "granted", "withdrawn"]


class DeviceInfo(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    device_tier: Literal["low", "mid", "high"]
    os_major: int = Field(ge=7, le=30)  # Android 7 = API 24, the app's minSdk (NFR-14)
    app_version: str = Field(min_length=1, max_length=16)
    public_key: str = Field(min_length=16, max_length=200)
    integrity_token: str | None = Field(default=None, max_length=4096)

    @field_validator("public_key")
    @classmethod
    def _p256(cls, value: str) -> str:
        # A key the server cannot use would make every later refresh fail, so refuse it at join.
        if load_public_key(value) is None:
            raise PydanticCustomError("format", "public_key must be a base64 DER EC P-256 key")
        return value


class JoinRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    class_code: str = Field(pattern=CLASS_CODE)
    name: str = Field(max_length=200)
    roll_number: str = Field(max_length=40)
    grade: int = Field(ge=8, le=12)  # the app's picker; the server stores the class's own grade
    birth_year: int = Field(ge=1950, le=9999)
    birth_month: int = Field(ge=1, le=12)
    claim_code: str | None = Field(default=None, pattern=r"^[A-Z0-9]{4}-[A-Z0-9]{4}$")
    nickname: str | None = Field(default=None, max_length=100)
    lang: Literal["en"]  # English only (ADR-0016)
    device: DeviceInfo

    @field_validator("name")
    @classmethod
    def _name(cls, value: str) -> str:
        return people.checked_name(value)

    @field_validator("roll_number")
    @classmethod
    def _roll(cls, value: str) -> str:
        return people.checked_roll(value)

    @field_validator("nickname")
    @classmethod
    def _optional_nickname(cls, value: str | None) -> str | None:
        return _checked_nickname(value) if value is not None and value.strip() else None


def _checked_nickname(value: str) -> str:
    cleaned = clean_nickname(value)
    problem = nickname_problem(cleaned)
    if problem:
        raise PydanticCustomError(problem, "nickname is not allowed")
    return cleaned


class CodeLookup(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    class_code: str = Field(pattern=CLASS_CODE)


class ClassFound(BaseModel):
    school: str
    class_name: str
    grade: int
    teachers: list[str]  # display names only; empty when no teacher has set one


class IndividualJoinRequest(BaseModel):
    """Joining with no class code (FR-03 individual path): consent follows by the family link."""

    model_config = ConfigDict(extra="forbid", strict=True)

    grade: int = Field(ge=8, le=12)  # the student's own answer: there is no class to take it from
    birth_year: int = Field(ge=1950, le=9999)
    birth_month: int = Field(ge=1, le=12)
    nickname: str = Field(max_length=100)
    lang: Literal["en"]
    device: DeviceInfo

    @field_validator("nickname")
    @classmethod
    def _nickname(cls, value: str) -> str:
        return _checked_nickname(value)


class RelinkRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    relink_code: str = Field(pattern=r"^[A-Z0-9]{4}-[A-Z0-9]{4}$")
    device: DeviceInfo


class TokenPair(BaseModel):
    access_token: str
    refresh_token: str
    expires_in: int
    student_id: UUID
    consent_state: ConsentState


class RefreshRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    refresh_token: str = Field(min_length=20, max_length=100)
    signature: str = Field(
        min_length=16,
        max_length=200,
        description="base64 DER SHA256withECDSA over 'rahyaab-refresh-v1:' + refresh_token (device_keys.py)",
    )


class _CodeRejected(Exception):
    """Internal: unknown or expired class code (rolled back)."""


class _ClassInactive(Exception):
    """Internal: a right code of a class the school has switched off."""


class _ClaimRejected(Exception):
    """Internal: a claim code that is unknown, unrecorded, used, expired or from another class."""

    def __init__(self, class_id: UUID) -> None:
        super().__init__("claim rejected")
        self.class_id = class_id


def app_settings(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


def _not_accepted() -> ProblemError:
    # One message for unknown and expired class codes and every bad claim code (forms-and-errors.md §2, §4).
    return ProblemError(
        404,
        "code_not_accepted",
        "That code didn't work",
        errors=[field_error("class_code", "not_accepted")],
    )


def _no_school_access() -> ProblemError:
    # Only reachable with a valid class code, so it reveals nothing a student doesn't already have.
    return ProblemError(
        403,
        "school_access_inactive",
        "Your school's Rahyaab access isn't active right now. Please tell your teacher.",
        errors=[field_error("class_code", "access_inactive")],
    )


def _class_inactive() -> ProblemError:
    return ProblemError(
        403,
        "class_inactive",
        "This class isn't taking new students right now. Please tell your teacher.",
        errors=[field_error("class_code", "class_inactive")],
    )


NICKNAME_KEY = "student_class_nickname_key"  # unique (class, lower(nickname)), schema.sql


def device_is_blocked(engine: Engine, key_hash: str) -> bool:
    with engine.connect() as conn:
        found = conn.execute(
            text("SELECT 1 FROM blocked_device WHERE key_hash = :h"), {"h": key_hash}
        ).first()
    return found is not None


def _device_blocked() -> ProblemError:
    # Honest to a real student whose phone was blocked by mistake; tells a guesser nothing new.
    return ProblemError(403, "device_blocked", "This phone can't join Rahyaab. Please talk to your teacher.")


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _store_refresh_token(
    conn: Connection, settings: Settings, device_id: UUID, family_id: UUID | None
) -> str:
    """Stores a new refresh token (only its hash) and returns the token for the app.

    `family_id=None` starts a new family (at join); a refresh continues the old family.
    """
    token, token_hash = new_refresh_token()
    conn.execute(
        text(
            """
            INSERT INTO refresh_token (device_id, family_id, token_hash, expires_at)
            VALUES (:d, COALESCE(CAST(:f AS uuid), gen_random_uuid()), :h,
                    now() + make_interval(days => :days))
            """
        ),
        {"d": device_id, "f": family_id, "h": token_hash, "days": settings.refresh_token_days},
    )
    return token


# ------------------------------------------------------------------------------------------------ join
def _broken_rule(e: IntegrityError) -> str | None:
    return getattr(getattr(e.orig, "diag", None), "constraint_name", None)


def _find_class(conn: Connection, code: str, pepper: str) -> Row[tuple[object, ...]]:
    found = conn.execute(
        text(
            """
            SELECT c.id, c.school_id, c.grade, c.section, c.active, s.board, s.name AS school,
                   coalesce((SELECT array_agg(u.display_name ORDER BY u.display_name)
                             FROM staff_class sc JOIN staff_user u ON u.id = sc.staff_id
                             WHERE sc.class_id = c.id AND u.role = 'teacher' AND u.disabled_at IS NULL
                               AND u.display_name IS NOT NULL), '{}') AS teachers
            FROM school_class c JOIN school s ON s.id = c.school_id
            WHERE c.code_hash = :h AND c.code_expires_at > now()
            """
        ),
        {"h": code_hash(code, pepper)},
    ).one_or_none()
    if found is None:
        raise _CodeRejected
    if not found.active:
        raise _ClassInactive
    return found


@router.post("/student/class-code", response_model=ClassFound)
def look_up_class_code(
    body: CodeLookup,
    request: Request,
    settings: Annotated[Settings, Depends(app_settings)],
) -> ClassFound:
    engine = get_engine(request)
    enforce(engine, IP_LIMIT, _client_ip(request))
    try:
        with engine.begin() as conn:
            found = _find_class(conn, body.class_code, settings.code_pepper)
            _active_licence_seats(conn, found.school_id)
    except _CodeRejected:
        raise _not_accepted() from None
    except _ClassInactive:
        raise _class_inactive() from None
    return ClassFound(
        school=found.school,
        class_name=f"{found.grade}-{found.section}",
        grade=found.grade,
        teachers=list(found.teachers),
    )


@router.post("/student/join", status_code=201, response_model=TokenPair)
def join_with_class_code(
    body: JoinRequest,
    request: Request,
    settings: Annotated[Settings, Depends(app_settings)],
) -> TokenPair:
    engine, declared_band = _admit(body, request)
    master_key = sa.master_key(request)  # the name is never stored unsealed
    try:
        try:
            return _create_profile(engine, settings, body, declared_band, master_key)
        except IntegrityError as e:
            if body.nickname is not None or _broken_rule(e) != NICKNAME_KEY:
                raise
            # A classmate chose "Student 12" as a nickname; this student did not choose, so find a free label.
            free = body.model_copy(update={"nickname": f"Student {secrets.token_hex(4)}"})
            return _create_profile(engine, settings, free, declared_band, master_key)
    except IntegrityError as e:
        field = {NICKNAME_KEY: "nickname", people.ROLL_KEY: "roll_number"}.get(_broken_rule(e) or "")
        if field is None:
            raise
        raise ProblemError(
            422, "validation_error", "Some fields need fixing", errors=[field_error(field, "taken")]
        ) from None
    except _CodeRejected:
        raise _not_accepted() from None
    except _ClassInactive:
        raise _class_inactive() from None
    except _ClaimRejected as rejected:
        count_claim_failure(engine, rejected.class_id, body.device.public_key)
        raise _not_accepted() from None


@router.post("/student/individual", status_code=201, response_model=TokenPair)
def join_individually(
    body: IndividualJoinRequest,
    request: Request,
    settings: Annotated[Settings, Depends(app_settings)],
) -> TokenPair:
    """No class code: a profile with no class, consent pending until the family link (RFC-0004). Everyone on
    this path needs a family OK, adults too: a self-declared age is never verified (FR-100)."""
    if not settings.individual_on:
        raise ProblemError(404, "not_found", "Not found")
    engine, declared_band = _admit(body, request)
    with engine.begin() as conn:
        student_id: UUID = conn.execute(
            text(
                """
                INSERT INTO student (class_id, nickname, grade, age_band, age_verified)
                VALUES (NULL, :nickname, :grade, :band, false) RETURNING id
                """
            ),
            {"nickname": body.nickname, "grade": body.grade, "band": declared_band},
        ).scalar_one()
        device_id, refresh = _add_device(conn, settings, student_id, body.device)
    return TokenPair(
        access_token=access_token(settings, student_id, device_id),
        refresh_token=refresh,
        expires_in=settings.access_token_minutes * 60,
        student_id=student_id,
        consent_state="pending",
    )


def _admit(body: JoinRequest | IndividualJoinRequest, request: Request) -> tuple[Engine, str]:
    """The checks every join shares: the neutral age stop, the phone and address limits, a blocked phone."""
    months = age_in_months(body.birth_year, body.birth_month, datetime.now(PAKISTAN).date())
    if months < MIN_AGE * 12:
        # The neutral stop: one code for every out-of-range age; nothing is stored (FR-04, TC-EDGE-06).
        raise ProblemError(
            422,
            "age_out_of_range",
            "Rahyaab is for students aged 13 and over",
            errors=[field_error("birth_year", "age_out_of_range")],
        )
    declared_band = age_band(months // 12)

    engine = get_engine(request)
    key_hash = digest(body.device.public_key)
    hits, retry_after = hit(engine, f"{DEVICE_LIMIT.name}:{key_hash}", DEVICE_LIMIT.window_s)
    if hits > DEVICE_LIMIT.max_hits:
        if hits == DEVICE_LIMIT.max_hits + 1:  # once per window: an admin can block this phone from the log
            _audit(engine, "join.device_limited", f"device:{key_hash}")
        raise too_many(retry_after)
    enforce(engine, IP_LIMIT, _client_ip(request))
    if device_is_blocked(engine, key_hash):
        raise _device_blocked()
    return engine, declared_band


def _add_device(
    conn: Connection, settings: Settings, student_id: UUID, device: DeviceInfo
) -> tuple[UUID, str]:
    device_id: UUID = conn.execute(
        text(
            """
            INSERT INTO device (student_id, device_tier, os_major, public_key, app_version)
            VALUES (:s, :tier, :os, :key, :ver) RETURNING id
            """
        ),
        {
            "s": student_id,
            "tier": device.device_tier,
            "os": device.os_major,
            "key": device.public_key,
            "ver": device.app_version,
        },
    ).scalar_one()
    return device_id, _store_refresh_token(conn, settings, device_id, family_id=None)


def _create_profile(
    engine: Engine, settings: Settings, body: JoinRequest, declared_band: str, master_key: bytes
) -> TokenPair:
    with engine.begin() as conn:
        school_class = _find_class(conn, body.class_code, settings.code_pepper)

        # Joining needs an active licence; a seat is used only when consent is granted (a claimed slip).
        seats = _active_licence_seats(conn, school_class.school_id)

        new_id = uuid4()
        student_id: UUID = conn.execute(
            text(
                """
                INSERT INTO student (id, class_id, nickname, name_sealed, roll_number, grade, board, age_band,
                                     age_verified)
                VALUES (:id, :class_id, :nickname, :name, :roll, :grade, :board, :band, false) RETURNING id
                """
            ),
            {
                "id": new_id,
                "class_id": school_class.id,
                "nickname": body.nickname or people.label_for(body.roll_number),
                "name": people.seal_name(body.name, master_key, new_id),
                "roll": body.roll_number,
                "grade": school_class.grade,  # the class's own grade, not the picker (wrong mode otherwise)
                "board": school_class.board,
                "band": declared_band,  # provisional until a recorded slip brings the register's band
            },
        ).scalar_one()
        device_id, refresh = _add_device(conn, settings, student_id, body.device)

        consent_state: ConsentState = "pending"
        if body.claim_code:
            claim_slip(
                engine,
                conn,
                school_class.id,
                school_class.school_id,
                seats,
                student_id,
                body.claim_code,
                pepper=settings.code_pepper,
                subject=body.device.public_key,
            )
            consent_state = "granted"

    return TokenPair(
        access_token=access_token(settings, student_id, device_id),
        refresh_token=refresh,
        expires_in=settings.access_token_minutes * 60,
        student_id=student_id,
        consent_state=consent_state,
    )


def _active_licence_seats(conn: Connection, school_id: UUID) -> int | None:
    """Seats of the school's active pilot or institution licence (None = unlimited); 403 without one (FR-107).

    The licence row is locked, so concurrent consents are counted one at a time: seats are never over-sold.
    """
    licence = conn.execute(
        text(
            """
            SELECT id, seats FROM licence
            WHERE school_id = :s AND kind IN ('pilot', 'institution')
              AND starts_at <= now() AND ends_at > now()
            ORDER BY seats IS NOT NULL, seats DESC
            LIMIT 1
            FOR UPDATE
            """
        ),
        {"s": school_id},
    ).one_or_none()
    if licence is None:
        raise _no_school_access()
    seats: int | None = licence.seats
    return seats


def _seat_is_free(conn: Connection, school_id: UUID, seats: int | None) -> bool:
    """A seat is used by a student with active parent or self consent, never by an unconsented join."""
    if seats is None:
        return True
    return seats_used(conn, school_id) < seats


def seats_used(conn: Connection, school_id: UUID) -> int:
    """Students of the school holding a seat: active parent or self consent, not archived (FR-107)."""
    used = conn.execute(
        text(
            """
            SELECT count(DISTINCT st.id) FROM student st
            JOIN school_class c ON c.id = st.class_id
            JOIN consent co ON co.student_id = st.id
                           AND co.type IN ('parent', 'self') AND co.withdrawn_at IS NULL
            WHERE c.school_id = :s AND st.archived_at IS NULL
            """
        ),
        {"s": school_id},
    ).scalar_one()
    return int(used)


def claim_slip(
    engine: Engine,
    conn: Connection,
    class_id: UUID,
    school_id: UUID,
    seats: int | None,
    student_id: UUID,
    claim_code: str,
    *,
    pepper: str,
    subject: str,
) -> None:
    """Binds a recorded consent slip to a student (at join, or later through /consents:claim).

    `subject` is who is trying: the device key at join, the student on /consents:claim. After 5 wrong
    claim codes in an hour only that subject waits (429 with the wait time); classmates are not affected.
    Raises _ClaimRejected (counted by the caller with count_claim_failure) or the 403 when no seat is free.
    The register's age band replaces the student's own answer; a disagreement raises an `age_mismatch` flag.
    """
    wrong, retry_after = peek(engine, f"{CLAIM_WRONG.name}:{digest(subject)}", CLAIM_WRONG.window_s)
    if wrong >= CLAIM_WRONG.max_hits:
        raise too_many(retry_after)
    if not _seat_is_free(conn, school_id, seats):
        raise _no_school_access()
    slip = conn.execute(
        text(
            """
            UPDATE consent_slip SET claimed_at = now()
            WHERE claim_code_hash = :h AND class_id = :c AND claimed_at IS NULL
              AND recorded_at IS NOT NULL AND expires_at > now()
            RETURNING id, kind, verified_age_band, recorded_by, notice_version, research_opt_in,
                      teacher_visibility
            """
        ),
        {"h": code_hash(claim_code, pepper), "c": class_id},
    ).one_or_none()
    if slip is None:
        raise _ClaimRejected(class_id)

    declared_band = conn.execute(
        text("SELECT age_band FROM student WHERE id = :s"), {"s": student_id}
    ).scalar_one()
    conn.execute(
        text("UPDATE student SET age_band = :b, age_verified = true WHERE id = :s"),
        {"b": slip.verified_age_band, "s": student_id},
    )
    _record_slip_consent(conn, student_id, slip)
    if declared_band != slip.verified_age_band:
        conn.execute(
            text(
                "INSERT INTO flag (student_id, type, details) VALUES (:s, 'age_mismatch', CAST(:d AS jsonb))"
            ),
            {
                "s": student_id,
                "d": json.dumps({"declared_band": declared_band, "verified_band": slip.verified_age_band}),
            },
        )


def count_claim_failure(engine: Engine, class_id: UUID, subject: str) -> None:
    """Counts a wrong claim code against the phone or student that tried it, and against the class.

    The class count never blocks anyone: at 30 in an hour it writes one audit alert for the teacher (a
    pattern worth a look, such as a student trying codes from a classmate's slip).
    """
    hit(engine, f"{CLAIM_WRONG.name}:{digest(subject)}", CLAIM_WRONG.window_s)
    class_wrong, _ = hit(engine, f"{CLASS_ALERT.name}:{class_id}", CLASS_ALERT.window_s)
    if class_wrong == CLASS_ALERT.max_hits:
        _audit(engine, "claim_codes.many_failures", f"class:{class_id}")


def _record_slip_consent(conn: Connection, student_id: UUID, slip: Row[tuple[object, ...]]) -> None:
    # Form A (kind 'parent') is a parent's consent; Form C (kind 'self') is an adult student's own consent.
    # Both are school forms recorded by a teacher: method 'school_form', with the slip and the teacher.
    types = (
        [slip.kind]
        + (["research"] if slip.research_opt_in else [])
        + (["teacher_visibility"] if slip.teacher_visibility else [])
    )
    for consent_type in types:
        conn.execute(
            text(
                """
                INSERT INTO consent (student_id, type, method, notice_version, recorded_by, slip_id)
                VALUES (:s, :t, 'school_form', :v, :by, :slip)
                """
            ),
            {
                "s": student_id,
                "t": consent_type,
                "v": slip.notice_version,
                "by": slip.recorded_by,
                "slip": slip.id,
            },
        )


# ---------------------------------------------------------------------------------------------- re-link
@router.post("/student/relink", response_model=TokenPair)
def relink_device(
    body: RelinkRequest,
    request: Request,
    settings: Annotated[Settings, Depends(app_settings)],
) -> TokenPair:
    engine = get_engine(request)
    key_hash = digest(body.device.public_key)
    enforce(engine, DEVICE_LIMIT, body.device.public_key)
    enforce(engine, IP_LIMIT, _client_ip(request))
    if device_is_blocked(engine, key_hash):
        raise _device_blocked()
    wrong, retry_after = peek(engine, f"{RELINK_WRONG.name}:{key_hash}", RELINK_WRONG.window_s)
    if wrong >= RELINK_WRONG.max_hits:
        raise too_many(retry_after)

    pair: TokenPair | None = None
    with engine.begin() as conn:
        student_id: UUID | None = conn.execute(
            text(
                """
                UPDATE relink_code rc SET used_at = now()
                FROM student st
                WHERE rc.code_hash = :h AND rc.used_at IS NULL AND rc.expires_at > now()
                  AND st.id = rc.student_id AND st.archived_at IS NULL
                RETURNING rc.student_id
                """
            ),
            {"h": code_hash(body.relink_code, settings.code_pepper)},
        ).scalar_one_or_none()
        if student_id is not None:
            conn.execute(
                text(
                    "UPDATE refresh_token SET revoked_at = now() WHERE revoked_at IS NULL AND device_id IN "
                    "(SELECT id FROM device WHERE student_id = :s)"
                ),
                {"s": student_id},
            )
            device_id: UUID = conn.execute(
                text(
                    """
                    INSERT INTO device (student_id, device_tier, os_major, public_key, app_version)
                    VALUES (:s, :tier, :os, :key, :ver) RETURNING id
                    """
                ),
                {
                    "s": student_id,
                    "tier": body.device.device_tier,
                    "os": body.device.os_major,
                    "key": body.device.public_key,
                    "ver": body.device.app_version,
                },
            ).scalar_one()
            conn.execute(text("UPDATE student SET last_active_at = now() WHERE id = :s"), {"s": student_id})
            conn.execute(
                text(
                    "INSERT INTO audit_log (actor, action, object) "
                    "VALUES ('system:relink', 'student.relinked', :o)"
                ),
                {"o": f"student:{student_id}"},
            )
            pair = TokenPair(
                access_token=access_token(settings, student_id, device_id),
                refresh_token=_store_refresh_token(conn, settings, device_id, family_id=None),
                expires_in=settings.access_token_minutes * 60,
                student_id=student_id,
                consent_state=_consent_state(conn, student_id),
            )

    if pair is None:
        hit(engine, f"{RELINK_WRONG.name}:{key_hash}", RELINK_WRONG.window_s)
        raise ProblemError(
            404,
            "code_not_accepted",
            "That code didn't work",
            errors=[field_error("relink_code", "not_accepted")],
        )
    return pair


def _audit(engine: Engine, action: str, obj: str) -> None:
    # The teacher notification reads these entries (dashboard work, FYP-2).
    with engine.begin() as conn:
        conn.execute(
            text("INSERT INTO audit_log (actor, action, object) VALUES ('system:join', :a, :o)"),
            {"a": action, "o": obj},
        )


# --------------------------------------------------------------------------------------------- refresh
def _unauthorized() -> ProblemError:
    # One answer for unknown, expired, revoked, reused and wrongly signed tokens.
    return ProblemError(401, "unauthorized", "Please sign in again")


def _consent_state(conn: Connection, student_id: UUID) -> ConsentState:
    row = conn.execute(
        text(
            """
            SELECT bool_or(withdrawn_at IS NULL) AS active, count(*) AS total
            FROM consent WHERE student_id = :s AND type IN ('parent', 'self')
            """
        ),
        {"s": student_id},
    ).one()
    if row.active:
        return "granted"
    return "withdrawn" if row.total else "pending"


@router.post("/refresh", response_model=TokenPair)
def refresh_tokens(
    body: RefreshRequest,
    request: Request,
    settings: Annotated[Settings, Depends(app_settings)],
) -> TokenPair:
    engine = get_engine(request)
    enforce(engine, REFRESH_IP_LIMIT, _client_ip(request))

    pair: TokenPair | None = None
    with engine.begin() as conn:
        row = conn.execute(
            text(
                """
                SELECT rt.id, rt.family_id, rt.device_id, rt.used_at, rt.revoked_at,
                       rt.expires_at > now() AS live,
                       rt.used_at > now() - make_interval(secs => :grace) AS used_recently,
                       NOT EXISTS (SELECT 1 FROM refresh_token o
                                   WHERE o.family_id = rt.family_id AND o.used_at > rt.used_at)
                         AS newest_used,
                       d.public_key, d.student_id, st.archived_at IS NOT NULL AS archived
                FROM refresh_token rt JOIN device d ON d.id = rt.device_id
                JOIN student st ON st.id = d.student_id
                WHERE rt.token_hash = :h
                FOR UPDATE OF rt
                """
            ),
            {"h": digest(body.refresh_token), "grace": settings.refresh_reuse_grace_seconds},
        ).one_or_none()

        if row is None or row.revoked_at is not None or not row.live:
            pass  # unknown, revoked or expired: refuse
        elif row.archived:
            pass  # taken off the class (admin.py student-remove); nothing revoked, so a restore resumes it
        elif conn.execute(
            text("SELECT 1 FROM blocked_device WHERE key_hash = :h"), {"h": digest(row.public_key)}
        ).first():
            _revoke_family(conn, row.family_id)  # an admin blocked this phone (admin.py device-block)
        elif not verify_refresh_signature(row.public_key, body.refresh_token, body.signature):
            _revoke_family(conn, row.family_id)  # a copied token used on another device (TC-SEC-18)
        elif row.used_at is not None and not (row.used_recently and row.newest_used):
            _revoke_family(conn, row.family_id)  # an old token used again (TC-ONB-10)
        else:
            if row.used_at is None:
                conn.execute(text("UPDATE refresh_token SET used_at = now() WHERE id = :i"), {"i": row.id})
            else:
                # The same phone retrying after it lost the response: the pair it never received is revoked.
                conn.execute(
                    text(
                        "UPDATE refresh_token SET revoked_at = now() "
                        "WHERE family_id = :f AND used_at IS NULL AND revoked_at IS NULL"
                    ),
                    {"f": row.family_id},
                )
            conn.execute(
                text("UPDATE student SET last_active_at = now() WHERE id = :s"), {"s": row.student_id}
            )
            pair = TokenPair(
                access_token=access_token(settings, row.student_id, row.device_id),
                refresh_token=_store_refresh_token(conn, settings, row.device_id, row.family_id),
                expires_in=settings.access_token_minutes * 60,
                student_id=row.student_id,
                consent_state=_consent_state(conn, row.student_id),
            )

    if pair is None:  # raised after the commit, so a revocation is kept
        raise _unauthorized()
    return pair


def _revoke_family(conn: Connection, family_id: UUID) -> None:
    conn.execute(
        text("UPDATE refresh_token SET revoked_at = now() WHERE family_id = :f AND revoked_at IS NULL"),
        {"f": family_id},
    )
