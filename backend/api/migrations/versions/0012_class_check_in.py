"""Class check-in (FR-101, screen S-31): when the student last confirmed their class.

Home asks "Has your class changed?" nine months after joining or after the last check-in; confirming the class
(changed or not) sets this. Null means never checked (the join date counts). Idempotent.

Revision ID: 0012
Revises: 0011
Create Date: 2026-12-06
"""

from alembic import op

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE student ADD COLUMN IF NOT EXISTS class_checked_at timestamptz")


def downgrade() -> None:
    op.execute("ALTER TABLE student DROP COLUMN IF EXISTS class_checked_at")
