"""Jobs worker against a real PostgreSQL. Fixtures are in conftest.py; skipped without a test database."""

import json
from typing import Any

from sqlalchemy import Connection, Engine, text
from support import World

from rahyaab_api.jobs import (
    HANDLED_QUIET_DAYS,
    purge_rate_limits,
    purge_school_files,
    purge_unconsented_students,
    refresh_flags,
)


def test_old_rate_limit_windows_are_purged(admin: Engine) -> None:
    keys = ["test:purge:old", "test:purge:new"]
    with admin.begin() as conn:
        conn.execute(text("DELETE FROM rate_limit WHERE key = ANY(:k)"), {"k": keys})
        conn.execute(
            text(
                "INSERT INTO rate_limit (key, window_start, hits) VALUES "
                "('test:purge:old', now() - interval '3 days', 5), ('test:purge:new', now(), 1)"
            )
        )
    assert purge_rate_limits(admin) >= 1
    with admin.begin() as conn:
        query = text("SELECT key FROM rate_limit WHERE key = ANY(:k)")
        left = conn.execute(query, {"k": keys}).scalars().all()
        conn.execute(text("DELETE FROM rate_limit WHERE key = ANY(:k)"), {"k": keys})
    assert left == ["test:purge:new"]


def test_never_consented_profiles_are_deleted_after_30_days(admin: Engine, world: World) -> None:
    class_id, _ = world.add_class()
    with admin.begin() as conn:
        ids = conn.execute(
            text(
                "INSERT INTO student (class_id, nickname, grade, age_band, created_at) VALUES "
                "(:c, 'old_pending', 9, '13-15', now() - interval '31 days'), "
                "(:c, 'new_pending', 9, '13-15', now() - interval '5 days'), "
                "(:c, 'old_consented', 9, '13-15', now() - interval '31 days') RETURNING id, nickname"
            ),
            {"c": class_id},
        ).all()
        by_name = {name: sid for sid, name in ids}
        conn.execute(
            text(
                "INSERT INTO consent (student_id, type, method, notice_version) "
                "VALUES (:s, 'self', 'in_app', '2026-11')"
            ),
            {"s": by_name["old_consented"]},
        )
    purge_unconsented_students(admin)
    with admin.begin() as conn:
        left = (
            conn.execute(
                text("SELECT nickname FROM student WHERE class_id = :c ORDER BY nickname"), {"c": class_id}
            )
            .scalars()
            .all()
        )
    assert left == ["new_pending", "old_consented"]


def test_an_archived_profile_is_kept_30_days_after_archiving(admin: Engine, world: World) -> None:
    class_id, _ = world.add_class()
    with admin.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO student (class_id, nickname, grade, age_band, created_at, archived_at, "
                "archived_reason) VALUES "
                "(:c, 'recent_archive', 9, '13-15', now() - interval '40 days', "
                "now() - interval '2 days', 'left'), "
                "(:c, 'old_archive', 9, '13-15', now() - interval '80 days', "
                "now() - interval '31 days', 'left')"
            ),
            {"c": class_id},
        )
    purge_unconsented_students(admin)
    with admin.connect() as conn:
        left = (
            conn.execute(
                text("SELECT nickname FROM student WHERE class_id = :c ORDER BY nickname"), {"c": class_id}
            )
            .scalars()
            .all()
        )
    assert left == ["recent_archive"]


def test_school_file_password_backups_are_deleted_after_400_days(admin: Engine, world: World) -> None:
    class_id, _ = world.add_class()
    with admin.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO school_file (id, class_id, kind, file_names, sealed_password, created_at) "
                "VALUES "
                "(gen_random_uuid(), :c, 'class_list', 'old.xlsx', '\\x00', now() - interval '401 days'), "
                "(gen_random_uuid(), :c, 'class_list', 'new.xlsx', '\\x00', now() - interval '399 days')"
            ),
            {"c": class_id},
        )
    purge_school_files(admin)
    with admin.connect() as conn:
        left = (
            conn.execute(text("SELECT file_names FROM school_file WHERE class_id = :c"), {"c": class_id})
            .scalars()
            .all()
        )
    assert left == ["new.xlsx"]


# ------------------------------------------------------------------------- staff emails and sessions
def _outbox_rows(admin: Engine, to: str) -> list[tuple[str, int]]:
    with admin.begin() as conn:
        rows = conn.execute(
            text("SELECT template, attempts FROM email_outbox WHERE to_address = :t ORDER BY template"),
            {"t": to},
        ).all()
    return [(r[0], int(r[1])) for r in rows]


def test_queued_staff_emails_are_sent_then_deleted(admin: Engine) -> None:
    from rahyaab_api import mail
    from rahyaab_api.jobs import send_outbox

    to = "jobs-mail-ok@test.invalid"
    with admin.begin() as conn:
        conn.execute(text("DELETE FROM email_outbox WHERE to_address = :t"), {"t": to})
        mail.queue(conn, to, "staff_reset", "http://localhost:5174/reset#token=" + "A" * 22)
        mail.queue(conn, to, "staff_password_changed")
    sent: list[object] = []
    ok, failed = send_outbox(admin, sent.append, "Rahyaab <no-reply@rahyaab.pk>")
    mine = [m for m in sent if m["To"] == to]  # type: ignore[index]
    assert len(mine) == 2 and ok >= 2 and failed == 0
    reset = next(m for m in mine if "Reset" in m["Subject"])  # type: ignore[index, operator]
    assert "reset#token=" + "A" * 22 in reset.get_body(("plain",)).get_content()  # type: ignore[attr-defined]
    assert _outbox_rows(admin, to) == []


def test_a_failed_send_is_retried_then_given_up(admin: Engine) -> None:
    from rahyaab_api import mail
    from rahyaab_api.jobs import purge_staff_auth, send_outbox

    to = "jobs-mail-fail@test.invalid"
    with admin.begin() as conn:
        conn.execute(text("DELETE FROM email_outbox WHERE to_address = :t"), {"t": to})
        mail.queue(conn, to, "staff_password_changed")

    def broken(msg: object) -> None:
        if msg["To"] == to:  # type: ignore[index]
            raise OSError("mail server down")

    for _ in range(5):
        send_outbox(admin, broken, "no-reply@rahyaab.pk")
    assert _outbox_rows(admin, to) == [("staff_password_changed", 5)]
    send_outbox(admin, broken, "no-reply@rahyaab.pk")  # 5 tries: not tried again
    assert _outbox_rows(admin, to) == [("staff_password_changed", 5)]
    purge_staff_auth(admin)  # given-up emails are removed
    assert _outbox_rows(admin, to) == []


def test_old_staff_sessions_links_and_emails_are_purged(admin: Engine, world: World) -> None:
    from rahyaab_api.jobs import purge_staff_auth

    with admin.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO staff_session (staff_id, token_hash, expires_at, revoked_at) VALUES "
                "(:s, :a, now() - interval '2 days', NULL), "
                "(:s, :b, now() + interval '1 hour', now() - interval '2 days'), "
                "(:s, :c, now() + interval '1 hour', NULL)"
            ),
            {
                "s": world.staff_id,
                "a": "old-" + world.staff_id.hex,
                "b": "rev-" + world.staff_id.hex,
                "c": "live-" + world.staff_id.hex,
            },
        )
        conn.execute(
            text(
                "INSERT INTO password_reset (token_hash, staff_id, expires_at) VALUES "
                "(:a, :s, now() - interval '8 days'), (:b, :s, now() - interval '2 days')"
            ),
            {"s": world.staff_id, "a": "oldr-" + world.staff_id.hex, "b": "newr-" + world.staff_id.hex},
        )
        conn.execute(
            text(
                "INSERT INTO email_outbox (to_address, template, created_at) VALUES "
                "('jobs-old@test.invalid', 'staff_password_changed', now() - interval '4 days')"
            )
        )
    purge_staff_auth(admin)
    with admin.begin() as conn:
        sessions = (
            conn.execute(
                text("SELECT token_hash FROM staff_session WHERE staff_id = :s"), {"s": world.staff_id}
            )
            .scalars()
            .all()
        )
        resets = (
            conn.execute(
                text("SELECT token_hash FROM password_reset WHERE staff_id = :s"), {"s": world.staff_id}
            )
            .scalars()
            .all()
        )
        old_mail = conn.execute(
            text("SELECT count(*) FROM email_outbox WHERE to_address = 'jobs-old@test.invalid'")
        ).scalar()
    assert sessions == ["live-" + world.staff_id.hex]
    assert resets == ["newr-" + world.staff_id.hex]
    assert old_mail == 0


def test_tc_sec_04_log_only_email_is_refused_outside_development() -> None:
    import pytest

    from rahyaab_api.jobs import mail_transport

    assert mail_transport({"APP_ENV": "development", "MAIL_TRANSPORT": "log"}) == "log"
    assert mail_transport({"APP_ENV": "production"}) == "smtp"
    for env in ("staging", "production"):
        with pytest.raises(ValueError, match="MAIL_TRANSPORT"):
            mail_transport({"APP_ENV": env, "MAIL_TRANSPORT": "log"})
    with pytest.raises(ValueError, match="MAIL_TRANSPORT"):
        mail_transport({"APP_ENV": "development", "MAIL_TRANSPORT": "carrier-pigeon"})


def test_mailpit_gets_a_copy_only_in_the_log_transport(monkeypatch) -> None:  # type: ignore[no-untyped-def]
    from rahyaab_api import mail, notify
    from rahyaab_api.jobs import _deliverer

    copies: list[tuple[str, str, str]] = []
    monkeypatch.setattr(mail, "preview", lambda a, m: copies.append((a, m["To"], m["Subject"])))
    dev = {"APP_ENV": "development", "MAIL_TRANSPORT": "log", "MAIL_PREVIEW": "mailpit:1025"}
    deliver = _deliverer(dev)
    assert deliver is not None
    deliver(mail.message("a@x.test", "t@x.test", "staff_invite", "http://x/reset#token=t"))
    parents = notify.senders(dev, dev_log=True)
    parents["email"].send("p@x.test", "otp", "123456")
    assert [(a, to) for a, to, _ in copies] == [
        ("mailpit:1025", "t@x.test"),
        ("mailpit:1025", "p@x.test"),
    ]
    assert list(parents) == ["email"]
    # Real sending never uses it, even when the setting is there.
    assert _deliverer({"APP_ENV": "production", "MAIL_PREVIEW": "mailpit:1025"}) is None
    assert notify.senders({"MAIL_PREVIEW": "mailpit:1025"}, dev_log=False) == {}


def test_every_email_looks_like_it_came_from_the_system() -> None:
    from rahyaab_api import mail, notify
    from rahyaab_api.email_design import AUTOMATIC, compose

    link = "https://rahyaab.example.pk/c/abc?a=1&b=2"
    letters = [mail.letter(t, link) for t in mail.TEMPLATES]
    letters += [notify.letter(k, link) for k in ("consent_request", "result_ready")]
    letters.append(notify.letter("otp", "123456"))
    for words in letters:
        msg = compose("Rahyaab <no-reply@rahyaab.pk>", "p@x.test", words)
        plain, html = (msg.get_body((kind,)).get_content() for kind in ("plain", "html"))  # type: ignore[union-attr]
        for part in (plain, html):
            assert AUTOMATIC in part and "rahyaab" in part.lower()
        assert msg["Auto-Submitted"] == "auto-generated"
        assert "<img" not in html and "<script" not in html and "http-equiv" not in html  # nothing is loaded
        if words.link:
            assert words.link in plain and link.replace("&", "&amp;") in html
        if words.code:
            assert "123456" in plain and "123456" in html


def test_a_stopped_mailpit_never_blocks_a_message() -> None:
    from rahyaab_api import mail

    mail.preview("127.0.0.1:1", mail.message("a@x.test", "t@x.test", "staff_invite", "http://x/"))


RANKED = json.dumps([{"stream_id": s, "fit_band": "worth_a_look"} for s in ("a", "b", "c")])


def test_audit_g_005_stalled_low_confidence_and_the_quiet_days_after_handling(
    admin: Engine, world: World
) -> None:
    """refresh_flags (FR-73): stalled after 14 quiet days; low_confidence only from a non-provisional scorer;
    a flag a teacher handled stays quiet for HANDLED_QUIET_DAYS. Only this test's students are checked."""
    class_id, _ = world.add_class()
    pack = "p-flags-test"

    def open_flags(conn: Connection, ids: list[Any]) -> set[tuple[Any, str]]:
        rows = conn.execute(
            text("SELECT student_id, type FROM flag WHERE student_id = ANY(:ids) AND resolved_at IS NULL"),
            {"ids": ids},
        ).all()
        return {(r.student_id, r.type) for r in rows}

    with admin.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO content_pack (id, class_mode, min_app, sha256, signature, manifest, size_bytes, "
                "storage_uri) VALUES (:p, 'matric', '0.1.0', 'x', 'x', '{}', 1, 'test://none') "
                "ON CONFLICT (id) DO NOTHING"
            ),
            {"p": pack},
        )
        stalled, provisional, calibrated = (
            conn.execute(
                text(
                    "INSERT INTO student (class_id, nickname, grade, age_band, last_active_at) VALUES "
                    "(:c, 'flag_stalled', 9, '13-15', now() - interval '15 days'), "
                    "(:c, 'flag_counts', 9, '13-15', now()), "
                    "(:c, 'flag_irt', 9, '13-15', now()) RETURNING id"
                ),
                {"c": class_id},
            )
            .scalars()
            .all()
        )
        device = conn.execute(
            text(
                "INSERT INTO device (student_id, device_tier, os_major, public_key, app_version) "
                "VALUES (:s, 'low', 13, 'test-key', '0.1.0') RETURNING id"
            ),
            {"s": stalled},
        ).scalar_one()
        sitting = conn.execute(
            text(
                "INSERT INTO sitting (id, student_id, device_id, started_at) "
                "VALUES (gen_random_uuid(), :s, :d, now() - interval '15 days') RETURNING id"
            ),
            {"s": stalled, "d": device},
        ).scalar_one()
        conn.execute(
            text(
                "INSERT INTO game_run (id, sitting_id, week, story_version, content_version, practice) "
                "VALUES (gen_random_uuid(), :sit, 1, 'test@1.0.0', :p, false)"
            ),
            {"sit": sitting, "p": pack},
        )
        for sid, irt in ((provisional, "m1-counts-2026.11.0"), (calibrated, "m1-irt-2027.01.0")):
            conn.execute(
                text(
                    "INSERT INTO recommendation (student_id, mode, ranked, features, contributions, "
                    "rules_applied, confidence, model_version, model_versions, content_version, input_hash) "
                    "VALUES (:s, 'matric', CAST(:ranked AS jsonb), '{}', '{}', '[]', 'low', "
                    "'m3-congruence-2026.11.1', jsonb_build_object('irt', CAST(:irt AS text)), :p, :h)"
                ),
                {"s": sid, "irt": irt, "p": pack, "h": f"flags-{irt}", "ranked": RANKED},
            )
    ids = [stalled, provisional, calibrated]
    refresh_flags(admin)
    with admin.begin() as conn:
        # The provisional (m1-counts) result raises no low_confidence flag; the calibrated one does.
        assert open_flags(conn, ids) == {(stalled, "stalled"), (calibrated, "low_confidence")}
        conn.execute(
            text(
                "UPDATE flag SET resolved_at = now() - make_interval(days => :d), resolved_by = :u "
                "WHERE student_id = :s"
            ),
            {"d": HANDLED_QUIET_DAYS - 4, "u": world.staff_id, "s": stalled},
        )
    refresh_flags(admin)
    with admin.begin() as conn:
        assert (stalled, "stalled") not in open_flags(conn, ids)  # handled 10 days ago: still quiet
        conn.execute(
            text("UPDATE flag SET resolved_at = now() - make_interval(days => :d) WHERE student_id = :s"),
            {"d": HANDLED_QUIET_DAYS + 1, "s": stalled},
        )
    refresh_flags(admin)
    with admin.begin() as conn:
        assert (stalled, "stalled") in open_flags(conn, ids)  # the quiet days are over and it still holds
        conn.execute(text("DELETE FROM student WHERE id = ANY(:ids)"), {"ids": ids})
        conn.execute(text("DELETE FROM content_pack WHERE id = :p"), {"p": pack})
