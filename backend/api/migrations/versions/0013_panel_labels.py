"""Let the API keep the counsellor panel's labels (FR-79, D-08, POST /research/labels).

The panel_label table existed from the first schema, readable by the research role only. The API now saves
each rater's ranked top 3 (and replaces it when the rater changes their mind), so it needs SELECT, INSERT and
UPDATE on it. Nothing else changes. Idempotent.

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-06
"""

from alembic import op

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("GRANT SELECT, INSERT, UPDATE ON panel_label TO api_rw")


def downgrade() -> None:
    op.execute("REVOKE SELECT, INSERT, UPDATE ON panel_label FROM api_rw")
