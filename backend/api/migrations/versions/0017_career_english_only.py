"""English only (ADR-0016, AUDIT-1-009): drop career.title_ur and career.summary_ur.

Nothing reads or writes them (the career pages are planned, x-status in openapi.yaml). Idempotent, so a
database built by 0001 from the current schema.sql ends the same.

Revision ID: 0017
Revises: 0016
Create Date: 2026-12-13
"""

from alembic import op

revision = "0017"
down_revision = "0016"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE career DROP COLUMN IF EXISTS title_ur, DROP COLUMN IF EXISTS summary_ur")


def downgrade() -> None:
    op.execute(
        "ALTER TABLE career ADD COLUMN IF NOT EXISTS title_ur text, ADD COLUMN IF NOT EXISTS summary_ur text"
    )
