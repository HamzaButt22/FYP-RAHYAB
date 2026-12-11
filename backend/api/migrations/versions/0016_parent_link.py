"""Individual sign-up (FR-03 individual path, RFC-0004 as built 10 Dec 2026): consent method 'parent_link'.

A student with no class gets the family OK through a link the family opens (P-02). Idempotent: the check is
replaced by name, so a database built by 0001 from the current schema.sql ends the same.

Revision ID: 0016
Revises: 0015
Create Date: 2026-12-10
"""

from alembic import op

revision = "0016"
down_revision = "0015"
branch_labels = None
depends_on = None

NEW = "('school_form', 'otp', 'in_app', 'self', 'parent_link')"
OLD = "('school_form', 'otp', 'in_app', 'self')"


def upgrade() -> None:
    op.execute("ALTER TABLE consent DROP CONSTRAINT IF EXISTS consent_method_check")
    op.execute(f"ALTER TABLE consent ADD CONSTRAINT consent_method_check CHECK (method IN {NEW})")


def downgrade() -> None:
    op.execute("DELETE FROM consent WHERE method = 'parent_link'")
    op.execute("ALTER TABLE consent DROP CONSTRAINT IF EXISTS consent_method_check")
    op.execute(f"ALTER TABLE consent ADD CONSTRAINT consent_method_check CHECK (method IN {OLD})")
