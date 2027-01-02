"""Class codes staff can see again, names and roll numbers, game progress, digital consent, notifications and
result sharing (FR-116 to FR-126; docs/project/FYP_MODIFICATIONS_PLAN.md).

Only adds: every new column is nullable or has a default, so students, classes, consents and results
made before this keep working. Idempotent, like the revisions before it: a database built by 0001 from
the current schema.sql already has everything here. Results stored before this get a `pending` release,
so a teacher can approve them.

Revision ID: 0019
Revises: 0018
Create Date: 2027-01-01
"""

from alembic import op

revision = "0019"
down_revision = "0018"
branch_labels = None
depends_on = None

COLUMNS = [
    "ALTER TABLE school ADD COLUMN IF NOT EXISTS teachers_create_classes boolean NOT NULL DEFAULT false",
    "ALTER TABLE school_class ADD COLUMN IF NOT EXISTS code_sealed bytea",
    "ALTER TABLE school_class ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true",
    "ALTER TABLE school_class ADD COLUMN IF NOT EXISTS auto_approve_results boolean NOT NULL DEFAULT false",
    "ALTER TABLE school_class ADD COLUMN IF NOT EXISTS data_version bigint NOT NULL DEFAULT 1",
    "ALTER TABLE school_class ADD COLUMN IF NOT EXISTS created_by uuid",
    "ALTER TABLE staff_user ADD COLUMN IF NOT EXISTS display_name text",
    "ALTER TABLE student ADD COLUMN IF NOT EXISTS name_sealed bytea",
    "ALTER TABLE student ADD COLUMN IF NOT EXISTS roll_number text",
    "ALTER TABLE guardian_contact ALTER COLUMN phone_e164_encrypted DROP NOT NULL",
    "ALTER TABLE guardian_contact ADD COLUMN IF NOT EXISTS email_encrypted bytea",
    "ALTER TABLE guardian_contact ADD COLUMN IF NOT EXISTS phone_hint text",
    "ALTER TABLE guardian_contact ADD COLUMN IF NOT EXISTS email_hint text",
    "ALTER TABLE guardian_contact ADD COLUMN IF NOT EXISTS recorded_by uuid",
    "ALTER TABLE guardian_contact ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now()",
    "ALTER TABLE share_link ADD COLUMN IF NOT EXISTS issued_by text NOT NULL DEFAULT 'student'",
    "ALTER TABLE otp_challenge ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now()",
    "ALTER TABLE otp_challenge ADD COLUMN IF NOT EXISTS pass_hash text",
    "ALTER TABLE otp_challenge ADD COLUMN IF NOT EXISTS pass_expires_at timestamptz",
]

# (table, constraint, definition): replaced by name, so running twice ends the same.
CONSTRAINTS = [
    (
        "school_class",
        "school_class_created_by_fkey",
        "FOREIGN KEY (created_by) REFERENCES staff_user (id) ON DELETE SET NULL",
    ),
    ("staff_user", "staff_user_display_name_check", "CHECK (length(display_name) BETWEEN 1 AND 60)"),
    ("student", "student_roll_number_check", "CHECK (roll_number ~ '^[A-Z0-9][A-Z0-9/-]{0,11}$')"),
    (
        "guardian_contact",
        "guardian_contact_recorded_by_fkey",
        "FOREIGN KEY (recorded_by) REFERENCES staff_user (id) ON DELETE SET NULL",
    ),
    (
        "guardian_contact",
        "guardian_contact_reach_check",
        "CHECK (phone_e164_encrypted IS NOT NULL OR email_encrypted IS NOT NULL)",
    ),
    ("share_link", "share_link_issued_by_check", "CHECK (issued_by IN ('student', 'school'))"),
]

TABLES = [
    """
    CREATE TABLE IF NOT EXISTS game_progress (
      student_id    uuid NOT NULL REFERENCES student (id) ON DELETE CASCADE,
      game_id       text NOT NULL CHECK (game_id IN ('valley-explorer', 'apna-mela', 'naya-shehar')),
      status        text NOT NULL CHECK (status IN ('not_started', 'in_progress', 'completed', 'skipped')),
      done_units    smallint NOT NULL CHECK (done_units >= 0),
      total_units   smallint NOT NULL CHECK (total_units BETWEEN 1 AND 500),
      attempt_from  uuid,
      updated_at    timestamptz NOT NULL DEFAULT now(),
      completed_at  timestamptz,
      PRIMARY KEY (student_id, game_id),
      CONSTRAINT game_progress_units_check CHECK (done_units <= total_units),
      CONSTRAINT game_progress_complete_check CHECK ((status = 'completed') = (done_units = total_units))
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS consent_request (
      id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      student_id      uuid NOT NULL REFERENCES student (id) ON DELETE CASCADE,
      class_id        uuid NOT NULL REFERENCES school_class (id) ON DELETE CASCADE,
      batch_id        uuid NOT NULL,
      created_by      uuid REFERENCES staff_user (id) ON DELETE SET NULL,
      purpose         text NOT NULL CHECK (length(purpose) BETWEEN 3 AND 200),
      terms           text NOT NULL CHECK (length(terms) BETWEEN 20 AND 4000),
      notice_version  text NOT NULL,
      share_link_id   uuid UNIQUE REFERENCES share_link (id) ON DELETE SET NULL,
      status          text NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'approved', 'rejected', 'expired', 'revoked')),
      created_at      timestamptz NOT NULL DEFAULT now(),
      expires_at      timestamptz NOT NULL,
      decided_at      timestamptz,
      relation        text CHECK (relation IN ('mother', 'father', 'guardian')),
      closed_at       timestamptz,
      closed_reason   text CHECK (closed_reason IN ('replaced', 'staff', 'parent')),
      CONSTRAINT consent_request_decided_check CHECK (
        status NOT IN ('approved', 'rejected') OR (decided_at IS NOT NULL AND relation IS NOT NULL))
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS result_release (
      id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      recommendation_id  uuid NOT NULL UNIQUE REFERENCES recommendation (id) ON DELETE CASCADE,
      student_id         uuid NOT NULL REFERENCES student (id) ON DELETE CASCADE,
      status             text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved',
      'rejected')), mode               text CHECK (mode IN ('teacher', 'automatic')),
      decided_by         uuid REFERENCES staff_user (id) ON DELETE SET NULL,
      decided_at         timestamptz,
      reason             text CHECK (length(reason) <= 200),
      share_link_id      uuid REFERENCES share_link (id) ON DELETE SET NULL,
      shared_at          timestamptz,
      created_at         timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT result_release_decided_check CHECK (
        (status = 'pending') = (decided_at IS NULL) AND (status = 'pending') = (mode IS NULL))
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS notification (
      id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      student_id          uuid NOT NULL REFERENCES student (id) ON DELETE CASCADE,
      kind                text NOT NULL CHECK (kind IN ('consent_request', 'result_ready', 'otp')),
      channel             text NOT NULL CHECK (channel IN ('sms', 'email', 'whatsapp')),
      consent_request_id  uuid REFERENCES consent_request (id) ON DELETE CASCADE,
      release_id          uuid REFERENCES result_release (id) ON DELETE CASCADE,
      payload_sealed      bytea,
      status              text NOT NULL CHECK (status IN
                          ('queued', 'sent', 'failed', 'not_configured', 'dev_log', 'cancelled')),
      attempts            smallint NOT NULL DEFAULT 0,
      error               text CHECK (length(error) <= 60),
      provider            text,
      provider_ref        text CHECK (length(provider_ref) <= 120),
      created_by          uuid REFERENCES staff_user (id) ON DELETE SET NULL,
      created_at          timestamptz NOT NULL DEFAULT now(),
      next_try_at         timestamptz NOT NULL DEFAULT now(),
      expires_at          timestamptz NOT NULL,
      sent_at             timestamptz
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS notification_channel (
      channel     text PRIMARY KEY CHECK (channel IN ('sms', 'email', 'whatsapp')),
      configured  boolean NOT NULL,
      provider    text NOT NULL,
      checked_at  timestamptz NOT NULL DEFAULT now()
    )
    """,
]

INDEXES = [
    "CREATE UNIQUE INDEX IF NOT EXISTS student_class_roll_key ON student (class_id, roll_number) "
    "WHERE class_id IS NOT NULL AND archived_at IS NULL",
    "CREATE UNIQUE INDEX IF NOT EXISTS consent_request_one_pending ON consent_request (student_id) "
    "WHERE status = 'pending'",
    "CREATE INDEX IF NOT EXISTS consent_request_student ON consent_request (student_id, created_at DESC)",
    "CREATE INDEX IF NOT EXISTS consent_request_class ON consent_request (class_id)",
    "CREATE INDEX IF NOT EXISTS consent_request_created_by ON consent_request (created_by)",
    "CREATE INDEX IF NOT EXISTS result_release_student ON result_release (student_id, created_at DESC)",
    "CREATE INDEX IF NOT EXISTS result_release_link ON result_release (share_link_id)",
    "CREATE INDEX IF NOT EXISTS result_release_decided_by ON result_release (decided_by)",
    "CREATE INDEX IF NOT EXISTS notification_queue ON notification (next_try_at) WHERE status = 'queued'",
    "CREATE INDEX IF NOT EXISTS notification_student ON notification (student_id)",
    "CREATE INDEX IF NOT EXISTS notification_request ON notification (consent_request_id)",
    "CREATE INDEX IF NOT EXISTS notification_release ON notification (release_id)",
    "CREATE INDEX IF NOT EXISTS notification_created_by ON notification (created_by)",
    "CREATE INDEX IF NOT EXISTS school_class_created_by ON school_class (created_by)",
    "CREATE INDEX IF NOT EXISTS guardian_contact_recorded_by ON guardian_contact (recorded_by)",
]

GRANTS = [
    "GRANT SELECT, INSERT, UPDATE ON game_progress, consent_request, result_release TO api_rw",
    "GRANT INSERT ON notification TO api_rw",
    "GRANT SELECT (id, student_id, kind, channel, consent_request_id, release_id, status, attempts, error, "
    "provider, created_by, created_at, sent_at, expires_at) ON notification TO api_rw",
    "GRANT UPDATE (status, payload_sealed) ON notification TO api_rw",
    "GRANT SELECT ON notification_channel TO api_rw",
    "GRANT INSERT, DELETE ON guardian_contact TO api_rw",
    "GRANT UPDATE (phone_e164_encrypted, email_encrypted, phone_hint, email_hint, relation, recorded_by, "
    "updated_at) ON guardian_contact TO api_rw",
    "GRANT SELECT (id, student_id, relation, phone_hint, email_hint, updated_at) ON guardian_contact TO "
    "api_rw",
    "GRANT SELECT ON guardian_contact, consent_request, result_release TO jobs",
    "GRANT UPDATE (status, closed_at) ON consent_request TO jobs",
    "GRANT SELECT, UPDATE, DELETE ON notification TO jobs",
    "GRANT SELECT, INSERT, UPDATE ON notification_channel TO jobs",
]

FUNCTIONS = [
    """
    CREATE OR REPLACE FUNCTION consent_request_guard() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF (NEW.student_id, NEW.class_id, NEW.purpose, NEW.terms, NEW.notice_version, NEW.created_at)
         IS DISTINCT FROM
         (OLD.student_id, OLD.class_id, OLD.purpose, OLD.terms, OLD.notice_version, OLD.created_at) THEN
        RAISE EXCEPTION 'what a family was asked cannot be changed; make a new consent request';
      END IF;
      IF OLD.status <> 'pending' AND (
           (NEW.decided_at, NEW.relation) IS DISTINCT FROM (OLD.decided_at, OLD.relation)
           OR (NEW.status <> OLD.status AND NOT (OLD.status = 'approved' AND NEW.status = 'revoked'))) THEN
        RAISE EXCEPTION 'a family decision cannot be changed; make a new consent request';
      END IF;
      RETURN NEW;
    END $$
    """,
    """
    CREATE OR REPLACE FUNCTION result_release_guard() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.recommendation_id <> OLD.recommendation_id OR NEW.student_id <> OLD.student_id
         OR (OLD.status = 'approved' AND (NEW.status, NEW.mode, NEW.decided_at)
             IS DISTINCT FROM (OLD.status, OLD.mode, OLD.decided_at)) THEN
        RAISE EXCEPTION 'an approved result cannot be changed';
      END IF;
      RETURN NEW;
    END $$
    """,
    # The class lists the dashboard caches are keyed by school_class.data_version (class_cache.py). The
    # database raises it on every change that shows there, whoever makes it, so a cached list is never
    # out of date. SECURITY DEFINER: the jobs role may not change classes, but its changes must count too.
    """
    CREATE OR REPLACE FUNCTION bump_class_version() RETURNS trigger LANGUAGE plpgsql
    SECURITY DEFINER SET search_path = public, pg_temp AS $$
    DECLARE
      sid uuid;
    BEGIN
      IF TG_TABLE_NAME = 'student' THEN
        IF TG_OP <> 'INSERT' THEN
          UPDATE school_class SET data_version = data_version + 1 WHERE id = OLD.class_id;
        END IF;
        IF TG_OP <> 'DELETE' AND (TG_OP = 'INSERT' OR NEW.class_id IS DISTINCT FROM OLD.class_id) THEN
          UPDATE school_class SET data_version = data_version + 1 WHERE id = NEW.class_id;
        END IF;
        RETURN NULL;
      END IF;
      IF TG_OP = 'DELETE' THEN sid := OLD.student_id; ELSE sid := NEW.student_id; END IF;
      UPDATE school_class SET data_version = data_version + 1
      WHERE id = (SELECT class_id FROM student WHERE id = sid);
      RETURN NULL;
    END $$
    """,
]

# (trigger, table, when, function)
TRIGGERS = [
    ("consent_request_decided", "consent_request", "BEFORE UPDATE", "consent_request_guard"),
    ("result_release_final", "result_release", "BEFORE UPDATE", "result_release_guard"),
    (
        "class_version_student",
        "student",
        "AFTER INSERT OR DELETE OR UPDATE OF class_id, nickname, name_sealed, roll_number, archived_at, "
        "age_band",
        "bump_class_version",
    ),
    *(
        (f"class_version_{table}", table, "AFTER INSERT OR UPDATE OR DELETE", "bump_class_version")
        for table in (
            "consent",
            "consent_request",
            "notification",
            "guardian_contact",
            "game_progress",
            "recommendation",
            "result_release",
        )
    ),
]

BACKFILL = """
    INSERT INTO result_release (recommendation_id, student_id)
    SELECT DISTINCT ON (r.student_id) r.id, r.student_id
    FROM recommendation r JOIN student st ON st.id = r.student_id
    WHERE st.class_id IS NOT NULL AND st.archived_at IS NULL
    ORDER BY r.student_id, r.created_at DESC
    ON CONFLICT (recommendation_id) DO NOTHING
"""


def upgrade() -> None:
    for statement in COLUMNS:
        op.execute(statement)
    for table, name, definition in CONSTRAINTS:
        op.execute(f"ALTER TABLE {table} DROP CONSTRAINT IF EXISTS {name}")
        op.execute(f"ALTER TABLE {table} ADD CONSTRAINT {name} {definition}")
    for statement in [*TABLES, *INDEXES, *GRANTS, *FUNCTIONS]:
        op.execute(statement)
    for name, table, when, function in TRIGGERS:
        op.execute(f"DROP TRIGGER IF EXISTS {name} ON {table}")
        op.execute(f"CREATE TRIGGER {name} {when} ON {table} FOR EACH ROW EXECUTE FUNCTION {function}()")
    op.execute(BACKFILL)


def downgrade() -> None:
    raise RuntimeError("Not reversible; restore from a backup instead.")
