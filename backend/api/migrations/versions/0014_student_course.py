"""My courses (FR-111, RFC-0006 section 3): the student_course table.

The student keeps a list of courses (saved, started, finished); a teacher can confirm one on the dashboard.
Only course ids, statuses and times; no certificates (ADR-0011). Idempotent: a database built by 0001 from the
current schema.sql already has the table.

Revision ID: 0014
Revises: 0013
Create Date: 2026-12-09
"""

from alembic import op

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS student_course (
          student_id        uuid NOT NULL REFERENCES student (id) ON DELETE CASCADE,
          course_id         text NOT NULL CHECK (course_id ~ '^[a-z0-9_]{1,64}$'),
          status            text NOT NULL CHECK (status IN ('saved', 'started', 'finished')),
          updated_at        timestamptz NOT NULL DEFAULT now(),
          confirmed_by      uuid REFERENCES staff_user (id) ON DELETE SET NULL,
          confirmed_status  text CHECK (confirmed_status IN ('started', 'finished')),
          confirmed_at      timestamptz,
          PRIMARY KEY (student_id, course_id)
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS student_course_confirmed_by_idx ON student_course (confirmed_by)")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON student_course TO api_rw")


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS student_course")
