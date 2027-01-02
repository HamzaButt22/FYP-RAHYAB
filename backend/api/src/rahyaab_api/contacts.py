"""A parent's or guardian's email (FR-122): one per student, typed by staff from the school's own records.

The app never asks a student for it and nothing is ever guessed. It is sealed
(restricted.py) under the student's id. The API's database role can write it but not read it back:
staff and the parent page see only a hint ("a…@example.pk"), and only the jobs worker opens it, to
send a message.

An email belongs to one person: two students cannot have the same parent email, and a parent cannot have a
staff member's. The sealed copies cannot be compared, so a keyed hash (HMAC-SHA256 under the server's pepper)
is kept beside them.
"""

from __future__ import annotations

import hashlib
import hmac
from uuid import UUID

from sqlalchemy import Connection, text

from rahyaab_api import restricted
from rahyaab_api.codes import MIN_PEPPER
from rahyaab_api.emails import checked_email


class EmailTaken(Exception):
    """Someone else already uses this email."""


def checked_parent_email(raw: str) -> str:
    return checked_email(raw.strip())


def email_hint(email: str) -> str:
    local, domain = email.split("@")
    return f"{local[0]}…@{domain}"


def _aad(student_id: UUID) -> bytes:
    return b"guardian-email:" + student_id.bytes


def email_hash(email: str, pepper: str) -> str:
    if len(pepper) < MIN_PEPPER:
        raise ValueError("CODE_PEPPER must be set (at least 32 characters)")
    return hmac.new(pepper.encode(), b"guardian-email:" + email.lower().encode(), hashlib.sha256).hexdigest()


def claim(conn: Connection, pepper: str, email: str, student_id: UUID | None = None) -> str:
    """Raises EmailTaken when a staff account or another student's parent has this email; else its hash. The
    lock makes two people saving the same email at the same moment wait for each other. A removed student
    gives the email up, so the child can join again with the same parent."""
    hashed = email_hash(email, pepper)
    conn.execute(text("SELECT pg_advisory_xact_lock(hashtextextended(:h, 0))"), {"h": hashed})
    conn.execute(
        text(
            "UPDATE guardian_contact SET email_hash = NULL WHERE email_hash = :h AND student_id IN "
            "(SELECT id FROM student WHERE archived_at IS NOT NULL)"
        ),
        {"h": hashed},
    )
    taken = conn.execute(
        text(
            "SELECT 1 FROM guardian_contact WHERE email_hash = :h "
            "AND student_id IS DISTINCT FROM CAST(:s AS uuid) "
            "UNION ALL SELECT 1 FROM staff_user WHERE email = :e"
        ),
        {"h": hashed, "s": student_id, "e": email.lower()},
    ).first()
    if taken:
        raise EmailTaken
    return hashed


def save(
    conn: Connection,
    master_key: bytes,
    pepper: str,
    student_id: UUID,
    relation: str,
    email: str,
    staff_id: UUID,
) -> None:
    """Replaces the contact, or raises EmailTaken. The role cannot read the sealed column, so this is an
    update, else an insert."""
    values = {
        "s": student_id,
        "relation": relation,
        "email": restricted.seal(email.encode(), master_key, _aad(student_id)),
        "eh": email_hint(email),
        "h": claim(conn, pepper, email, student_id),
        "by": staff_id,
    }
    changed = conn.execute(
        text(
            "UPDATE guardian_contact SET relation = :relation, email_encrypted = :email, email_hint = :eh, "
            "email_hash = :h, recorded_by = :by, updated_at = now() WHERE student_id = :s"
        ),
        values,
    ).rowcount
    if not changed:
        conn.execute(
            text(
                "INSERT INTO guardian_contact (student_id, relation, email_encrypted, email_hint, "
                "email_hash, recorded_by) VALUES (:s, :relation, :email, :eh, :h, :by)"
            ),
            values,
        )


def address(sealed: bytes | memoryview, master_key: bytes, student_id: UUID) -> str:
    """Only the jobs worker can call this usefully: no other role may read the sealed column."""
    return restricted.open_sealed(bytes(sealed), master_key, _aad(student_id)).decode()
