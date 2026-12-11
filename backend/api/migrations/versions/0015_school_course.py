"""Courses from your school (FR-115, RFC-0006 addendum): the school_course table.

A school admin adds courses the school has access to, for its own students, while its licence is active.
School content only; removing one sets removed_at. Idempotent: a database built by 0001 from the current
schema.sql already has the table.

Revision ID: 0015
Revises: 0014
Create Date: 2026-12-10
"""

from alembic import op

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS school_course (
          id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          school_id   uuid NOT NULL REFERENCES school (id) ON DELETE CASCADE,
          title       text NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
          provider    text NOT NULL CHECK (length(provider) BETWEEN 1 AND 80),
          summary     text NOT NULL DEFAULT '' CHECK (length(summary) <= 200),
          url         text CHECK (url ~ '^https://' AND length(url) <= 300),
          mode        text NOT NULL CHECK (mode IN ('online', 'physical', 'both')),
          cost        text NOT NULL CHECK (cost IN ('free', 'school_paid', 'paid')),
          paths       text[] NOT NULL,
          class_ids   uuid[],
          topics      text[] NOT NULL DEFAULT '{}',
          min_class   smallint CHECK (min_class BETWEEN 8 AND 12),
          created_by  uuid REFERENCES staff_user (id) ON DELETE SET NULL,
          created_at  timestamptz NOT NULL DEFAULT now(),
          updated_at  timestamptz NOT NULL DEFAULT now(),
          removed_at  timestamptz
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS school_course_school_id_idx ON school_course (school_id)")
    op.execute("GRANT SELECT, INSERT, UPDATE ON school_course TO api_rw")


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS school_course")
