"""TC-VAL-11: one strict email rule for staff sign-in, password reset and invites (FR-71, FR-80, FR-106)."""

import pytest

from rahyaab_api.emails import email_problem

GOOD = [
    "sana@ggfhs.edu.pk",
    "t.ahmed+class7@school.pk",
    "o'brien@example.test",
    "admin@sub-domain.school.edu.pk",
    "a@b.co",
    "nobody-1@test.invalid",
    "first_last@xn--mgbai9azgqp6j.pk",
]

BAD_FORMAT = [
    "",
    "not-an-email",
    "user@localhost",  # no TLD
    "12212,com",  # a comma is never part of an address
    "go@go,com",
    "12212.com",
    "user@",
    "@school.pk",
    "a@@school.pk",
    "a@b@school.pk",
    "a..b@school.pk",  # double dot in the name
    ".sana@school.pk",
    "sana.@school.pk",
    "sana@school..pk",  # double dot in the domain
    "sana@.school.pk",
    "sana@school.pk.",
    "sana@-school.pk",
    "sana@school-.pk",
    "sana@school.p",  # one-letter TLD
    "sana@school.123",  # numbers-only TLD
    "sana@192.168.1.10",
    "sana@[192.168.1.10]",
    "sa na@school.pk",
    "sana@sch ool.pk",
    "sana@school_pk.pk",
    "sana(at)school.pk",
    "a" * 65 + "@school.pk",
    "a@" + "b" * 64 + ".pk",  # a 64-letter domain label
    "a@" + ("b" * 60 + ".") * 5 + "pk",  # over 254 in all
]


@pytest.mark.parametrize("value", GOOD)
def test_tc_val_11_real_school_emails_pass(value: str) -> None:
    assert email_problem(value) is None
    assert email_problem(value.upper()) is None


@pytest.mark.parametrize("value", BAD_FORMAT)
def test_tc_val_11_malformed_emails_are_refused(value: str) -> None:
    assert email_problem(value) == "format"


@pytest.mark.parametrize(
    "value", [" sana@school.pk", "sana@school.pk ", "\tsana@school.pk", "sana@school.pk\n"]
)
def test_tc_val_11_spaces_before_or_after_are_refused_with_their_own_code(value: str) -> None:
    assert email_problem(value) == "spaces"


@pytest.mark.parametrize("value", ["x@mailinator.com", "x@YOPMAIL.com", "x@inbox.guerrillamail.com"])
def test_tc_val_11_throwaway_domains_are_refused_only_for_new_accounts(value: str) -> None:
    assert email_problem(value, new_account=True) == "disposable"
    assert email_problem(value) is None  # sign-in and reset never say whether an address is allowed
