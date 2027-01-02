"""Digital consent asked by the school (FR-121, FR-122): one request and one private link per student.

A teacher asks one student's parent or a whole class; each parent is emailed their own link (/c/<token>,
parent.py), which opens the form at once, and answers once. The link goes only to the address the school
has on record; having it is the proof, so there is no code to type. The request keeps exactly what was
asked; the database refuses any change to it or to the answer (schema.sql consent_request_guard). Asking
again, or after a "no", is a new request and the old one stays in the history.

The token is 22 random characters (about 131 bits); only its hash is stored, it opens one student's
request, it stops working when it is answered, replaced, revoked or past its date, and it says nothing
about the student.

An approval is stored as an ordinary consent (type parent, method parent_link), with teacher_visibility, which
the request states in plain words: the school asked, so the school sees the result. It uses a seat.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from sqlalchemy import Connection, text

from rahyaab_api import notify
from rahyaab_api import staff_auth as sa
from rahyaab_api.routers.student_auth import _active_licence_seats, _seat_is_free

NOTICE_VERSION = "school-digital-2027-02"  # email only, and no code to type
LINK_DAYS = 7
DEFAULT_PURPOSE = "Let your child use Rahyaab to explore study paths"
DEFAULT_TERMS = (
    "Your child plays three short games about what they enjoy and what they are good at. Rahyaab then "
    "suggests three "
    "study paths that may fit, with reasons and a Plan B. It is a starting point for a family talk, not "
    "a decision, and "
    "it never affects marks.\n\n"
    "Your child's teacher will see the game progress and the suggested paths. Nobody outside the school "
    "sees them.\n\n"
    "Taking part is free and your choice. Saying no has no effect on your child's school work. You can "
    "take your OK "
    "back at any time by telling the school."
)

# The status to show for a request (alias cr): a pending one past its date has expired even before the
# worker notes it, and an approved one whose consent was taken back another way is revoked.
STATUS = """
    CASE WHEN cr.status = 'pending' AND cr.expires_at <= now() THEN 'expired'
         WHEN cr.status = 'approved' AND NOT EXISTS (
           SELECT 1 FROM consent co WHERE co.student_id = cr.student_id
           AND co.type IN ('parent', 'self') AND co.withdrawn_at IS NULL) THEN 'revoked'
         ELSE cr.status END
"""


@dataclass(frozen=True)
class Asked:
    student_id: UUID
    request_id: UUID | None
    result: str  # asked | has_consent | pending | no_email
    messages: dict[str, str]  # channel -> status


def new_link(conn: Connection, student_id: UUID, days: int) -> tuple[UUID, str, datetime]:
    token = sa.new_link_token()
    row = conn.execute(
        text(
            "INSERT INTO share_link (token_hash, student_id, scope, expires_at, issued_by) "
            "VALUES (:h, :s, 'consent', now() + make_interval(days => :d), 'school') RETURNING id, expires_at"
        ),
        {"h": sa.token_digest(token), "s": student_id, "d": days},
    ).one()
    return row.id, token, row.expires_at


def _send(
    conn: Connection,
    master_key: bytes,
    student_id: UUID,
    request_id: UUID,
    url: str,
    expires_at: datetime,
    channels: list[notify.Channel],
    staff_id: UUID,
) -> dict[str, str]:
    return {
        channel: notify.queue(
            conn,
            master_key,
            student_id=student_id,
            kind="consent_request",
            channel=channel,
            value=url,
            expires_at=expires_at,
            created_by=staff_id,
            consent_request_id=request_id,
        )
        for channel in channels
    }


def ask(
    conn: Connection,
    master_key: bytes,
    *,
    student_id: UUID,
    class_id: UUID,
    batch_id: UUID,
    purpose: str,
    terms: str,
    days: int,
    channels: list[notify.Channel] | None,
    replace: bool,
    base_url: str,
    staff_id: UUID,
) -> Asked:
    """One student's request. The caller has locked the student and checked the class is theirs."""
    consented = conn.execute(
        text(
            "SELECT 1 FROM consent WHERE student_id = :s AND type IN ('parent', 'self') AND "
            "withdrawn_at IS NULL"
        ),
        {"s": student_id},
    ).first()
    if consented is not None:
        return Asked(student_id, None, "has_consent", {})
    can_reach = notify.reachable(conn, student_id)
    use = notify.pick(channels, can_reach, notify.configured(conn))
    if not use:
        return Asked(student_id, None, "no_email", {})
    open_one = conn.execute(
        text(
            "SELECT id, expires_at > now() AS live FROM consent_request WHERE student_id = :s AND "
            "status = 'pending'"
        ),
        {"s": student_id},
    ).one_or_none()
    if open_one is not None:
        if open_one.live and not replace:
            return Asked(student_id, open_one.id, "pending", {})
        close(conn, open_one.id, "revoked" if open_one.live else "expired", "replaced")
    link_id, token, expires_at = new_link(conn, student_id, days)
    request_id: UUID = conn.execute(
        text(
            "INSERT INTO consent_request (student_id, class_id, batch_id, created_by, purpose, terms, "
            "notice_version, share_link_id, expires_at) "
            "VALUES (:s, :c, :b, :by, :p, :t, :v, :l, :e) RETURNING id"
        ),
        {
            "s": student_id,
            "c": class_id,
            "b": batch_id,
            "by": staff_id,
            "p": purpose,
            "t": terms,
            "v": NOTICE_VERSION,
            "l": link_id,
            "e": expires_at,
        },
    ).scalar_one()
    sent = _send(conn, master_key, student_id, request_id, f"{base_url}/c/{token}", expires_at, use, staff_id)
    return Asked(student_id, request_id, "asked", sent)


def close(conn: Connection, request_id: UUID, status: str, reason: str) -> None:
    """Ends a request without an answer, or takes back an approval; its link and waiting messages stop."""
    conn.execute(
        text(
            "UPDATE consent_request SET status = :st, closed_at = now(), closed_reason = :r WHERE id = :i "
            "AND status IN ('pending', 'approved')"
        ),
        {"i": request_id, "st": status, "r": reason},
    )
    conn.execute(
        text(
            "UPDATE share_link SET revoked_at = now() WHERE revoked_at IS NULL "
            "AND id = (SELECT share_link_id FROM consent_request WHERE id = :i)"
        ),
        {"i": request_id},
    )
    notify.cancel(conn, consent_request_id=request_id)


def resend(
    conn: Connection,
    master_key: bytes,
    *,
    request_id: UUID,
    student_id: UUID,
    days: int,
    channels: list[notify.Channel] | None,
    base_url: str,
    staff_id: UUID,
) -> dict[str, str] | None:
    """The same request with a fresh link and date; the old link stops. None when the parent's
    email is missing."""
    use = notify.pick(channels, notify.reachable(conn, student_id), notify.configured(conn))
    if not use:
        return None
    notify.cancel(conn, consent_request_id=request_id)
    conn.execute(
        text(
            "UPDATE share_link SET revoked_at = now() WHERE revoked_at IS NULL "
            "AND id = (SELECT share_link_id FROM consent_request WHERE id = :i)"
        ),
        {"i": request_id},
    )
    link_id, token, expires_at = new_link(conn, student_id, days)
    conn.execute(
        text("UPDATE consent_request SET share_link_id = :l, expires_at = :e WHERE id = :i"),
        {"i": request_id, "l": link_id, "e": expires_at},
    )
    return _send(conn, master_key, student_id, request_id, f"{base_url}/c/{token}", expires_at, use, staff_id)


def decide(conn: Connection, *, request_id: UUID, link_id: UUID, approve: bool, relation: str) -> str:
    """The parent's answer, once: 'approved', 'rejected', 'gone' (answered, replaced or too late) or
    'no_seat'."""
    row = conn.execute(
        text(
            "SELECT cr.student_id, c.school_id FROM consent_request cr JOIN school_class c ON c.id = "
            "cr.class_id "
            "WHERE cr.id = :i"
        ),
        {"i": request_id},
    ).one()
    conn.execute(text("SELECT 1 FROM student WHERE id = :s FOR UPDATE"), {"s": row.student_id})
    if approve:
        seats = _active_licence_seats(conn, row.school_id)  # 403 without a licence; the caller explains it
        if not _seat_is_free(conn, row.school_id, seats):
            return "no_seat"
    used = conn.execute(
        text(
            "UPDATE share_link SET revoked_at = now() WHERE id = :l AND revoked_at IS NULL AND "
            "expires_at > now() "
            "RETURNING id"
        ),
        {"l": link_id},
    ).first()
    status = "approved" if approve else "rejected"
    changed = (
        used
        and conn.execute(
            text(
                "UPDATE consent_request SET status = :st, decided_at = now(), relation = :rel "
                "WHERE id = :i AND status = 'pending' AND share_link_id = :l RETURNING id"
            ),
            {"i": request_id, "st": status, "rel": relation, "l": link_id},
        ).first()
    )
    if not changed:
        return "gone"
    if approve:
        for consent_type in ("parent", "teacher_visibility"):
            conn.execute(
                text(
                    "INSERT INTO consent (student_id, type, method, notice_version) "
                    "SELECT :s, :t, 'parent_link', :v WHERE NOT EXISTS (SELECT 1 FROM consent "
                    "WHERE student_id = :s AND type = :t AND withdrawn_at IS NULL)"
                ),
                {"s": row.student_id, "t": consent_type, "v": NOTICE_VERSION},
            )
    conn.execute(
        text("INSERT INTO audit_log (actor, action, object) VALUES ('system:family', :a, :o)"),
        {"a": f"consent_request.{status}", "o": f"request:{request_id} relation:{relation}"},
    )
    return status
