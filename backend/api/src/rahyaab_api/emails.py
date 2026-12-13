"""One email rule for staff sign-in, password reset and invites (FR-71, FR-80, FR-106; TC-VAL-11).

Stricter than "something@something.something": it refuses double dots, a dot at either end of the name,
domain parts that start or end with a hyphen, a domain with no real top-level part (`user@localhost`,
`a@192.168.1.10`), and spaces anywhere. Spaces before or after get their own code so the dashboard can say
exactly what to fix. New accounts also refuse well-known throwaway inboxes: an invite link must reach a
person the school can contact again. The list is short on purpose and is not a full blocklist.
"""

import re

from pydantic_core import PydanticCustomError

_LOCAL = re.compile(r"^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$")
_LABEL = re.compile(r"^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?$")
_TLD = re.compile(r"^([A-Za-z]{2,63}|xn--[A-Za-z0-9-]{1,59})$")

# Public throwaway-inbox services; a subdomain of one is refused too.
DISPOSABLE_DOMAINS = frozenset(
    {
        "10minutemail.com",
        "dispostable.com",
        "fakeinbox.com",
        "getnada.com",
        "guerrillamail.com",
        "guerrillamail.net",
        "maildrop.cc",
        "mailinator.com",
        "sharklasers.com",
        "temp-mail.org",
        "tempmail.com",
        "throwawaymail.com",
        "trashmail.com",
        "yopmail.com",
    }
)


def _disposable(domain: str) -> bool:
    parts = domain.split(".")
    return any(".".join(parts[i:]) in DISPOSABLE_DOMAINS for i in range(len(parts) - 1))


def email_problem(value: str, *, new_account: bool = False) -> str | None:
    """None when the address is fine, else the field code: `spaces`, `format` or `disposable`."""
    if value != value.strip():
        return "spaces"
    if len(value) > 254 or value.count("@") != 1:
        return "format"
    local, domain = value.split("@")
    if not 1 <= len(local) <= 64 or not _LOCAL.match(local):
        return "format"
    labels = domain.split(".")
    if len(labels) < 2 or not all(_LABEL.match(label) for label in labels) or not _TLD.match(labels[-1]):
        return "format"
    if new_account and _disposable(domain.lower()):
        return "disposable"
    return None


def checked_email(value: str, *, new_account: bool = False) -> str:
    """For a Pydantic validator: the address in lower case, or a field error with its code."""
    problem = email_problem(value, new_account=new_account)
    if problem:
        raise PydanticCustomError(problem, "email is not valid")  # the value is never echoed (NFR-74)
    return value.lower()
