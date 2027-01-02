"""A student's name and roll number (FR-116): the rules for both, and the name's encryption.

The name is sealed (restricted.py) under the student's id, so a copied database shows nobody's name and
a value moved to another row cannot be opened. It is shown to the student, to staff who may see the student's
class and to the parent after their one-time code; it is never in the research export. A roll number
belongs to one class: `07`, `7` and ` 7 ` are the same number, so one student cannot be added twice by
typing it differently.
"""

from __future__ import annotations

import re
import unicodedata
from uuid import UUID

from pydantic_core import PydanticCustomError

from rahyaab_api import restricted
from rahyaab_api.join_rules import PHONE_DIGITS, clean_nickname

NAME_MIN, NAME_MAX = 2, 60
ROLL = re.compile(r"^[A-Z0-9][A-Z0-9/-]{0,11}$")
ROLL_KEY = "student_class_roll_key"  # unique (class, roll number), schema.sql


def checked_name(raw: str) -> str:
    """For a Pydantic validator: the tidy name, or a field error that never repeats what was typed."""
    name = clean_nickname(raw)
    if "@" in name or sum(ch.isdecimal() for ch in name) >= PHONE_DIGITS:
        raise PydanticCustomError("contains_phone", "name is not allowed")
    if len(name) < NAME_MIN:
        raise PydanticCustomError("too_short", "name is too short")
    if len(name) > NAME_MAX:
        raise PydanticCustomError("too_long", "name is too long")
    if not all(ch in " .'’-" or unicodedata.category(ch)[0] in ("L", "M") for ch in name):
        raise PydanticCustomError("format", "name is not allowed")
    if not any(unicodedata.category(ch)[0] == "L" for ch in name):
        raise PydanticCustomError("format", "name is not allowed")
    return name


def checked_roll(raw: str) -> str:
    roll = "".join(raw.split()).upper()
    if not roll:
        raise PydanticCustomError("required", "roll number is missing")
    if roll.isascii() and roll.isdigit():
        roll = roll.lstrip("0") or "0"
    if len(roll) > 12:
        raise PydanticCustomError("too_long", "roll number is too long")
    if not ROLL.match(roll):
        raise PydanticCustomError("format", "roll number is not allowed")
    return roll


def label_for(roll: str) -> str:
    """What the class list calls a student who chose no nickname (20 characters at most, like a nickname)."""
    return f"Student {roll}"


def seal_name(name: str, master_key: bytes, student_id: UUID) -> bytes:
    return restricted.seal(name.encode("utf-8"), master_key, b"student-name:" + student_id.bytes)


def open_name(sealed: bytes | memoryview | None, master_key: bytes, student_id: UUID) -> str | None:
    """None for students who joined before names were asked."""
    if sealed is None:
        return None
    return restricted.open_sealed(bytes(sealed), master_key, b"student-name:" + student_id.bytes).decode(
        "utf-8"
    )
