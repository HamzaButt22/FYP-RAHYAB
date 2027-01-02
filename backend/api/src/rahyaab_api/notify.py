"""Emails to parents (FR-123).

The API only queues a message (`queue`); the jobs worker sends it (`send_due`) with the sender set up for
email (`senders`).

Honest statuses, as the dashboard shows them:
    queued          waiting for the worker
    sent            the provider accepted it (not proof that it was read)
    failed          refused, or no luck after TRIES attempts, or too late to be useful
    not_configured  no provider is set up for that channel, so nothing was sent
    dev_log         written to a developer's log instead of being sent (never outside development)
    cancelled       withdrawn before it was sent

Set up (docs/devops/NOTIFICATIONS.md):
- SMTP_URL and MAIL_FROM, the same as staff emails.
- MAIL_TRANSPORT=log (development and test only) writes each email to the worker's log, and with
  MAIL_PREVIEW=host:port also puts a copy in Mailpit.

Messages name no student. The link or code is sealed in the queue, opened only to send it, and removed
afterwards. Nothing here logs a link, a code or an address, except MAIL_TRANSPORT=log on a
developer's computer.
"""

from __future__ import annotations

import logging
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from datetime import datetime
from typing import Literal
from uuid import UUID, uuid4

from sqlalchemy import Connection, Engine, text

from rahyaab_api import contacts, mail, restricted
from rahyaab_api.email_design import Letter, compose, plain

log = logging.getLogger("rahyaab.notify")

Channel = Literal["email"]
Kind = Literal["consent_request", "result_ready", "otp"]
CHANNELS: tuple[Channel, ...] = ("email",)
TRIES = 5
BATCH = 20
RETRY_S = (15, 60, 300, 900)


class Refused(Exception):
    """The provider will never accept this message (a wrong address, a wrong key): do not try again."""


@dataclass(frozen=True)
class Sender:
    provider: str
    send: Callable[[str, Kind, str], str | None]  # (address, kind, link or code) -> the provider's reference


# ------------------------------------------------------------------------------------------------ words
_WHY = (
    "You got this because your child's school gave us this address. "
    "If that is a mistake, please tell the school."
)


def letter(kind: Kind, value: str) -> Letter:
    """The email. No student, school or result is named: an email can be read by others."""
    private = "This link is only for you. Please do not forward it."
    if kind == "consent_request":
        return Letter(
            subject="Your child's school is asking for your OK",
            heading="Please read and answer a short form",
            paragraphs=(
                "Your child's school uses Rahyaab, an app that helps students explore study paths and "
                "careers.",
                "The app needs the OK of a parent or guardian first. Open the form, read it, and choose "
                "Approve or Reject. There is no account to make and no code to type.",
            ),
            button="Open the form",
            link=value,
            after=(private,),
            why=_WHY,
        )
    if kind == "result_ready":
        return Letter(
            subject="A report from your child's school is ready",
            heading="A report is ready for you",
            paragraphs=(
                "Your child's school has shared a Rahyaab report with you.",
                "To keep it private, the page first emails you a 6-digit code.",
            ),
            button="Open the report",
            link=value,
            after=(private,),
            why=_WHY,
        )
    return Letter(
        subject="Your Rahyaab code",
        heading="Your code",
        paragraphs=("Type this code on the page you have open.",),
        code=value,
        after=("It works for 10 minutes. Nobody from the school will ask you for it.",),
        why=_WHY,
    )


# ------------------------------------------------------------------------------------------------ queue
def configured(conn: Connection) -> dict[Channel, str]:
    """channel -> provider, for the channels the worker said it can send on."""
    rows = conn.execute(text("SELECT channel, provider FROM notification_channel WHERE configured")).all()
    return {r.channel: r.provider for r in rows}


def reachable(conn: Connection, student_id: UUID) -> list[Channel]:
    """["email"] when the school has saved this student's parent's email, else nothing."""
    row = conn.execute(
        text("SELECT 1 FROM guardian_contact WHERE student_id = :s AND email_hint IS NOT NULL"),
        {"s": student_id},
    ).one_or_none()
    return [] if row is None else ["email"]


def pick(
    wanted: list[Channel] | None, can_reach: list[Channel], ready: Mapping[Channel, str]
) -> list[Channel]:
    """The channels to use: what was asked for, else every one that can really send, else the first
    possible one (so the dashboard shows "not set up" instead of nothing)."""
    if wanted:
        return [c for c in can_reach if c in wanted]
    return [c for c in can_reach if c in ready] or can_reach[:1]


def _aad(notification_id: UUID) -> bytes:
    return b"notification:" + notification_id.bytes


def queue(
    conn: Connection,
    master_key: bytes,
    *,
    student_id: UUID,
    kind: Kind,
    channel: Channel,
    value: str,
    expires_at: datetime,
    created_by: UUID | None = None,
    consent_request_id: UUID | None = None,
    release_id: UUID | None = None,
) -> str:
    """Queues one message and returns its status. Without a provider nothing is kept but the fact."""
    ready = channel in configured(conn)
    new_id = uuid4()
    status = "queued" if ready else "not_configured"
    conn.execute(
        text(
            "INSERT INTO notification (id, student_id, kind, channel, consent_request_id, release_id, "
            "payload_sealed, status, created_by, expires_at) "
            "VALUES (:id, :s, :k, :c, :cr, :rel, :p, :st, :by, :exp)"
        ),
        {
            "id": new_id,
            "s": student_id,
            "k": kind,
            "c": channel,
            "cr": consent_request_id,
            "rel": release_id,
            "p": restricted.seal(value.encode(), master_key, _aad(new_id)) if ready else None,
            "st": status,
            "by": created_by,
            "exp": expires_at,
        },
    )
    return status


def cancel(
    conn: Connection, *, consent_request_id: UUID | None = None, release_id: UUID | None = None
) -> None:
    """Messages still waiting must not go out with a link that no longer works."""
    conn.execute(
        text(
            "UPDATE notification SET status = 'cancelled', payload_sealed = NULL WHERE status = 'queued' "
            "AND (consent_request_id = CAST(:cr AS uuid) OR release_id = CAST(:rel AS uuid))"
        ),
        {"cr": consent_request_id, "rel": release_id},
    )


# ---------------------------------------------------------------------------------------------- senders
def _email_sender(smtp_url: str, sender: str) -> Sender:
    def send(to: str, kind: Kind, value: str) -> str | None:
        mail.smtp_send(smtp_url, compose(sender, to, letter(kind, value)))
        return None

    return Sender("smtp", send)


def _log_sender(preview: str = "") -> Sender:
    def send(to: str, kind: Kind, value: str) -> str | None:
        words = letter(kind, value)
        log.info("DEVELOPMENT ONLY, not sent to %s: %s", to, plain(words))
        if preview:
            mail.preview(preview, compose("Rahyaab <no-reply@rahyaab.test>", to, words))
        return None

    return Sender("dev_log", send)


def senders(env: Mapping[str, str], dev_log: bool) -> dict[Channel, Sender]:
    """What this worker can send on. `dev_log` is MAIL_TRANSPORT=log, already refused outside development."""
    if dev_log:
        return {"email": _log_sender(env.get("MAIL_PREVIEW", ""))}
    if env.get("SMTP_URL"):
        sender = env.get("MAIL_FROM") or "Rahyaab <no-reply@rahyaab.pk>"
        return {"email": _email_sender(env["SMTP_URL"], sender)}
    return {}


def announce(engine: Engine, ready: Mapping[Channel, Sender]) -> None:
    """Tells the API which channels really work (the dashboard shows it, `queue` reads it)."""
    with engine.begin() as conn:
        for channel in CHANNELS:
            conn.execute(
                text(
                    "INSERT INTO notification_channel (channel, configured, provider) VALUES (:c, :ok, :p) "
                    "ON CONFLICT (channel) DO UPDATE SET configured = :ok, provider = :p, checked_at = now()"
                ),
                {
                    "c": channel,
                    "ok": channel in ready,
                    "p": ready[channel].provider if channel in ready else "none",
                },
            )


# ------------------------------------------------------------------------------------------------- send
_NEXT = text(
    """
    SELECT n.id, n.student_id, n.kind, n.channel, n.payload_sealed, n.attempts, n.expires_at <= now() AS late,
           g.email_encrypted
    FROM notification n LEFT JOIN guardian_contact g ON g.student_id = n.student_id
    WHERE n.status = 'queued' AND n.next_try_at <= now()
    ORDER BY n.kind = 'otp' DESC, n.next_try_at
    LIMIT 1 FOR UPDATE OF n SKIP LOCKED
    """
)
_DONE = text(
    """
    UPDATE notification SET status = :status, error = :error, provider = :provider, provider_ref = :ref,
      attempts = attempts + 1, sent_at = CASE WHEN :status IN ('sent', 'dev_log') THEN now() END,
      payload_sealed = CASE WHEN :status = 'queued' THEN payload_sealed END,
      next_try_at = now() + make_interval(secs => :wait)
    WHERE id = :id
    """
)


def send_due(engine: Engine, master_key: bytes, ready: Mapping[Channel, Sender]) -> tuple[int, int]:
    """Sends the messages that are due, one transaction each. Returns (sent, not sent)."""
    sent = missed = 0
    for _ in range(BATCH):
        with engine.begin() as conn:
            row = conn.execute(_NEXT).one_or_none()
            if row is None:
                break
            status, error, ref, wait = "failed", None, None, 0
            sender = ready.get(row.channel)
            if row.late:
                error = "expired"
            elif row.email_encrypted is None:
                error = "no_email"
            elif sender is None:
                status = "not_configured"
            else:
                try:
                    to = contacts.address(row.email_encrypted, master_key, row.student_id)
                    value = restricted.open_sealed(
                        bytes(row.payload_sealed), master_key, _aad(row.id)
                    ).decode()
                    ref = sender.send(to, row.kind, value)
                    status = "dev_log" if sender.provider == "dev_log" else "sent"
                except Refused as e:
                    error = str(e)[:60]
                except Exception as e:  # a provider or network hiccup must not stop the other messages
                    error = type(e).__name__[:60]
                    if row.attempts + 1 < TRIES:
                        status, wait = "queued", RETRY_S[min(row.attempts, len(RETRY_S) - 1)]
            conn.execute(
                _DONE,
                {
                    "id": row.id,
                    "status": status,
                    "error": error,
                    "provider": sender.provider if sender else None,
                    "ref": ref,
                    "wait": wait,
                },
            )
        if status in ("sent", "dev_log"):
            sent += 1
        else:
            missed += 1
            log.warning("a %s message was not sent (%s)", row.channel, error or status)
    return sent, missed
