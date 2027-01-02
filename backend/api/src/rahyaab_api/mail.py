"""Staff emails: queued by the API or the admin command, sent by the jobs worker (SECURITY.md §5.2).

Queuing instead of sending keeps a reset request's answer and timing the same whether or not the account
exists. Messages to parents have their own queue (notify.py); students are never emailed.

Sending (jobs.py, `send_outbox`):
- MAIL_TRANSPORT=smtp (the default): SMTP_URL, for example `smtp://user:password@smtp.example.pk:587`
  (STARTTLS) or `smtps://user:password@smtp.example.pk:465` (TLS), and MAIL_FROM. Without SMTP_URL nothing is
  sent and the worker logs how many emails wait (never their content).
- MAIL_TRANSPORT=log, allowed only with APP_ENV=development or test: the email is written to the worker's
  log instead (`python tools/dev.py logs jobs`), so the invite and reset links can be tried on a computer
  with no mail server. The worker refuses to start with it anywhere else, so it can't reach a release.
  MAIL_PREVIEW=host:port also puts a copy in Mailpit, a local inbox (`preview`); it is read in this mode only.
"""

from __future__ import annotations

import logging
import smtplib
import ssl
from email.message import EmailMessage
from urllib.parse import unquote, urlsplit

from sqlalchemy import Connection, text

from rahyaab_api.email_design import Letter, compose

log = logging.getLogger("rahyaab.mail")

TEMPLATES = ("staff_invite", "staff_reset", "staff_password_changed")
_WHY = (
    "You got this because this address is used for a Rahyaab staff account. If that is a mistake, tell your "
    "school's Rahyaab admin."
)


def queue(conn: Connection, to_address: str, template: str, link: str | None = None) -> None:
    if template not in TEMPLATES:
        raise ValueError(f"unknown email template: {template}")
    conn.execute(
        text("INSERT INTO email_outbox (to_address, template, link) VALUES (:to, :t, :l)"),
        {"to": to_address, "t": template, "l": link},
    )


def letter(template: str, link: str | None) -> Letter:
    if template == "staff_invite":
        return Letter(
            subject="Set up your Rahyaab account",
            heading="Welcome to Rahyaab",
            paragraphs=(
                "Your school has given you a Rahyaab staff account. Choose a password to start using it.",
            ),
            button="Choose my password",
            link=link or "",
            after=(
                "The link works once, for 72 hours.",
                "You will also need an authenticator app on your phone, such as Google Authenticator or "
                "Microsoft Authenticator. The dashboard shows you how to set it up.",
            ),
            why=_WHY,
        )
    if template == "staff_reset":
        return Letter(
            subject="Reset your Rahyaab password",
            heading="Choose a new password",
            paragraphs=("Someone asked to reset the password of your Rahyaab staff account.",),
            button="Choose a new password",
            link=link or "",
            after=(
                "The link works once, for 30 minutes.",
                "If you didn't ask for this, ignore this email. You will still need the code from your "
                "authenticator app to sign in.",
            ),
            why=_WHY,
        )
    if template == "staff_password_changed":
        return Letter(
            subject="Your Rahyaab password was changed",
            heading="Your password was changed",
            paragraphs=(
                "The password of your Rahyaab staff account was just changed, and every device "
                "was signed out.",
                "If you didn't do this, tell your school's Rahyaab admin today.",
            ),
            why=_WHY,
        )
    raise ValueError(f"unknown email template: {template}")


def message(sender: str, to_address: str, template: str, link: str | None) -> EmailMessage:
    return compose(sender, to_address, letter(template, link))


def smtp_send(smtp_url: str, msg: EmailMessage) -> None:
    """Sends one message. smtps:// uses TLS from the start; smtp:// must use STARTTLS (never plain)."""
    parts = urlsplit(smtp_url)
    if parts.scheme not in ("smtp", "smtps") or not parts.hostname:
        raise ValueError("SMTP_URL must look like smtp://user:password@host:587 or smtps://...:465")
    context = ssl.create_default_context()
    port = parts.port or (465 if parts.scheme == "smtps" else 587)
    if parts.scheme == "smtps":
        server: smtplib.SMTP = smtplib.SMTP_SSL(parts.hostname, port, context=context, timeout=20)
    else:
        server = smtplib.SMTP(parts.hostname, port, timeout=20)
        server.starttls(context=context)
    with server:
        if parts.username:
            server.login(unquote(parts.username), unquote(parts.password or ""))
        server.send_message(msg)


def preview(address: str, msg: EmailMessage) -> None:
    """A copy for Mailpit on a developer's computer, at "host:port". Plain SMTP, so only the log transport may
    use it (jobs.py, notify.py). If Mailpit is off, the log still has the message and nothing else changes."""
    host, _, port = address.partition(":")
    try:
        with smtplib.SMTP(host, int(port or 1025), timeout=3) as server:
            server.send_message(msg)
    except (OSError, ValueError, smtplib.SMTPException) as exc:
        log.warning("no copy in Mailpit (%s); the message is in this log", type(exc).__name__)
