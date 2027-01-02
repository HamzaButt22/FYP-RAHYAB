"""The one-time code that opens a student's report the school sent (FR-122, FR-126).

Having the link is not enough. The page first says only that a school sent it; the code goes to the email
the school has on record, never to an address typed on the page. Six digits, 10 minutes, one use, 5 tries a
code, 5 codes an hour and 10 a day per link, 30 seconds apart; the newest code is the only one that works.
Codes are stored as HMAC-SHA256(CODE_PEPPER, link id and code). A right code gives this browser a random pass
(HttpOnly cookie for this one link, 30 minutes; only its hash is stored). Consent links need no code.
"""

from __future__ import annotations

import hashlib
import hmac
import secrets
from uuid import UUID

from sqlalchemy import Connection, Engine, text

from rahyaab_api import notify
from rahyaab_api import staff_auth as sa
from rahyaab_api.ratelimit import digest, hit, peek

CODE_MINUTES = 10
PASS_MINUTES = 30
TRIES = 5
GAP_S = 30
LIMITS = ((5, 3600), (10, 86400))  # codes per link
IP_LIMIT = (20, 3600)  # codes per address, so one visitor cannot run up a school's message bill
COOKIE = "rahyaab_pass"


def _hash(pepper: str, link_id: UUID, code: str) -> str:
    return hmac.new(pepper.encode(), link_id.bytes + code.encode(), hashlib.sha256).hexdigest()


def options(conn: Connection, student_id: UUID) -> list[dict[str, str]]:
    """Where a code can go: [{channel, hint}], only channels that can really send now."""
    row = conn.execute(
        text("SELECT email_hint FROM guardian_contact WHERE student_id = :s"), {"s": student_id}
    ).one_or_none()
    if row is None:
        return []
    return [{"channel": "email", "hint": row.email_hint}] if "email" in notify.configured(conn) else []


def may_send(engine: Engine, link_id: UUID, ip: str) -> bool:
    """Counts this try; False when the link or the address must wait."""
    if peek(engine, f"otp_gap:{link_id}", GAP_S)[0]:
        return False
    hits = [hit(engine, f"otp_link{window}:{link_id}", window)[0] <= most for most, window in LIMITS]
    hits.append(hit(engine, f"otp_ip:{digest(ip)}", IP_LIMIT[1])[0] <= IP_LIMIT[0])
    if not all(hits):
        return False
    hit(engine, f"otp_gap:{link_id}", GAP_S)
    return True


def send(
    conn: Connection,
    master_key: bytes,
    pepper: str,
    *,
    link_id: UUID,
    student_id: UUID,
    channel: notify.Channel,
    release_id: UUID | None = None,
) -> str:
    """Makes a code, stops the older ones and queues the message. Returns the message's status."""
    code = f"{secrets.randbelow(10**6):06d}"
    conn.execute(
        text("UPDATE otp_challenge SET expires_at = now() WHERE share_link_id = :l AND used_at IS NULL"),
        {"l": link_id},
    )
    expires_at = conn.execute(
        text(
            "INSERT INTO otp_challenge (share_link_id, code_hash, expires_at) "
            "VALUES (:l, :h, now() + make_interval(mins => :m)) RETURNING expires_at"
        ),
        {"l": link_id, "h": _hash(pepper, link_id, code), "m": CODE_MINUTES},
    ).scalar_one()
    return notify.queue(
        conn,
        master_key,
        student_id=student_id,
        kind="otp",
        channel=channel,
        value=code,
        expires_at=expires_at,
        release_id=release_id,
    )


def check(conn: Connection, pepper: str, link_id: UUID, code: str) -> str | None:
    """The pass for a right code, or None. Every try is counted before the code is compared."""
    row = conn.execute(
        text(
            """
            UPDATE otp_challenge SET attempts = attempts + 1
            WHERE id = (SELECT id FROM otp_challenge WHERE share_link_id = :l AND used_at IS NULL
                          AND expires_at > now() ORDER BY created_at DESC LIMIT 1 FOR UPDATE)
              AND attempts < :tries
            RETURNING id, code_hash
            """
        ),
        {"l": link_id, "tries": TRIES},
    ).one_or_none()
    if row is None or not hmac.compare_digest(row.code_hash, _hash(pepper, link_id, code)):
        return None
    token = sa.new_session_token()
    conn.execute(
        text(
            "UPDATE otp_challenge SET used_at = now(), pass_hash = :h, "
            "pass_expires_at = now() + make_interval(mins => :m) WHERE id = :i"
        ),
        {"i": row.id, "h": sa.token_digest(token), "m": PASS_MINUTES},
    )
    return token


def has_pass(conn: Connection, link_id: UUID, cookie: str | None) -> bool:
    if not cookie or len(cookie) > 64:
        return False
    found = conn.execute(
        text(
            "SELECT 1 FROM otp_challenge WHERE share_link_id = :l AND pass_hash = :h AND "
            "pass_expires_at > now()"
        ),
        {"l": link_id, "h": sa.token_digest(cookie)},
    ).first()
    return found is not None
