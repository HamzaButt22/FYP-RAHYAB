"""Results to parents (FR-125, FR-126): a teacher says yes, or the class does it automatically; then
the parent gets a private link.

Every new result of a student in a class gets a release, `pending`. It is never computed here: the
release points at the stored recommendation. Approving checks again that the result is the student's
latest, every game is completed with answers on the server, and the family's OK still stands. The link
(/p/<token>) shows that one result, needs the parent's one-time code, lasts 30 days and can be revoked.
Without an email the result is approved but not shared, and can be sent once the school has added one.
An approved release cannot be changed (schema.sql result_release_guard).
"""

from __future__ import annotations

from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import Connection, text

from rahyaab_api import completion, notify
from rahyaab_api import staff_auth as sa

LINK_DAYS = 30


@dataclass(frozen=True)
class Shared:
    shared: bool
    reason: str | None  # why not: no_email
    messages: dict[str, str]


def problem(conn: Connection, student_id: UUID, recommendation_id: UUID) -> str | None:
    """Why this result may not go to a parent now: no_consent, superseded or games_incomplete."""
    consented = conn.execute(
        text(
            "SELECT 1 FROM consent WHERE student_id = :s AND type IN ('parent', 'self') AND "
            "withdrawn_at IS NULL"
        ),
        {"s": student_id},
    ).first()
    if consented is None:
        return "no_consent"
    latest = conn.execute(
        text("SELECT id FROM recommendation WHERE student_id = :s ORDER BY created_at DESC LIMIT 1"),
        {"s": student_id},
    ).scalar_one_or_none()
    if latest != recommendation_id:
        return "superseded"
    return None if completion.read(conn, student_id).eligible else "games_incomplete"


def share(
    conn: Connection,
    master_key: bytes,
    *,
    release_id: UUID,
    student_id: UUID,
    recommendation_id: UUID,
    base_url: str,
    channels: list[notify.Channel] | None = None,
    staff_id: UUID | None = None,
) -> Shared:
    """A new private link for an approved release, and the messages that carry it. Older school links stop."""
    use = notify.pick(channels, notify.reachable(conn, student_id), notify.configured(conn))
    if not use:
        return Shared(False, "no_email", {})
    stop(conn, student_id)
    token = sa.new_link_token()
    link = conn.execute(
        text(
            "INSERT INTO share_link (token_hash, student_id, recommendation_id, scope, expires_at, "
            "issued_by) "
            "VALUES (:h, :s, :r, 'report', now() + make_interval(days => :d), 'school') RETURNING id, "
            "expires_at"
        ),
        {"h": sa.token_digest(token), "s": student_id, "r": recommendation_id, "d": LINK_DAYS},
    ).one()
    conn.execute(
        text("UPDATE result_release SET share_link_id = :l, shared_at = now() WHERE id = :i"),
        {"i": release_id, "l": link.id},
    )
    return Shared(
        True,
        None,
        {
            channel: notify.queue(
                conn,
                master_key,
                student_id=student_id,
                kind="result_ready",
                channel=channel,
                value=f"{base_url}/p/{token}",
                expires_at=link.expires_at,
                created_by=staff_id,
                release_id=release_id,
            )
            for channel in use
        },
    )


def stop(conn: Connection, student_id: UUID) -> int:
    """Revokes the school's report links of this student (the student's own links stay theirs)."""
    for release_id in conn.execute(
        text("SELECT id FROM result_release WHERE student_id = :s"), {"s": student_id}
    ).scalars():
        notify.cancel(conn, release_id=release_id)
    return int(
        conn.execute(
            text(
                "UPDATE share_link SET revoked_at = now() WHERE student_id = :s AND scope = 'report' "
                "AND issued_by = 'school' AND revoked_at IS NULL"
            ),
            {"s": student_id},
        ).rowcount
    )


def after_result(
    conn: Connection, master_key: bytes | None, student_id: UUID, recommendation_id: UUID, base_url: str
) -> None:
    """Called when a result is stored, and again when the same one is asked for (the class may have
    switched to automatic since)."""
    cls = conn.execute(
        text(
            "SELECT c.auto_approve_results AS auto FROM student st JOIN school_class c ON c.id = st.class_id "
            "WHERE st.id = :s"
        ),
        {"s": student_id},
    ).one_or_none()
    if cls is None:
        return
    conn.execute(
        text(
            "INSERT INTO result_release (recommendation_id, student_id) VALUES (:r, :s) "
            "ON CONFLICT (recommendation_id) DO NOTHING"
        ),
        {"r": recommendation_id, "s": student_id},
    )
    if not cls.auto or master_key is None or problem(conn, student_id, recommendation_id) is not None:
        return
    release_id = conn.execute(
        text(
            "UPDATE result_release SET status = 'approved', mode = 'automatic', decided_at = now() "
            "WHERE recommendation_id = :r AND status = 'pending' RETURNING id"
        ),
        {"r": recommendation_id},
    ).scalar_one_or_none()
    if release_id is None:
        return
    conn.execute(
        text(
            "INSERT INTO audit_log (actor, action, object) VALUES ('system:auto-approve', "
            "'result.approved', :o)"
        ),
        {"o": f"release:{release_id}"},
    )
    share(
        conn,
        master_key,
        release_id=release_id,
        student_id=student_id,
        recommendation_id=recommendation_id,
        base_url=base_url,
    )
