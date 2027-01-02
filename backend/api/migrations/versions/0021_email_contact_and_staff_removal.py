"""Parents are reached by email, and staff can be removed.

Nothing is deleted: students with no class, individual licences and phone numbers saved by an earlier version
stay as they are. The API loses its access to the phone columns, a text or WhatsApp message still waiting is
cancelled (this version cannot send it; the history stays), and those channels are marked as not set up.
staff_user.removed_at: a removed account keeps its row, because records point at it, but no name or email.
Idempotent, like the revisions before it.

Revision ID: 0021
Revises: 0020
Create Date: 2027-01-02
"""

from alembic import op

revision = "0021"
down_revision = "0020"
branch_labels = None
depends_on = None

STATEMENTS = [
    "UPDATE notification SET status = 'cancelled', payload_sealed = NULL "
    "WHERE status = 'queued' AND channel <> 'email'",
    "UPDATE notification_channel SET configured = false WHERE channel <> 'email'",
    "REVOKE SELECT (phone_hint), UPDATE (phone_e164_encrypted, phone_hint) ON guardian_contact FROM api_rw",
    "ALTER TABLE staff_user ADD COLUMN IF NOT EXISTS removed_at timestamptz",
]


def upgrade() -> None:
    for statement in STATEMENTS:
        op.execute(statement)


def downgrade() -> None:
    raise RuntimeError("Not reversible; restore from a backup instead.")
