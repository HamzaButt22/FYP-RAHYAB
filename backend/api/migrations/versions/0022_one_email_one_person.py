"""One email belongs to one person: a keyed hash beside the sealed parent email, so duplicates can be refused.

A contact saved before this revision has no hash until staff save it again (the key is not in the database).
Idempotent, like the revisions before it.

Revision ID: 0022
Revises: 0021
Create Date: 2027-01-02
"""

from alembic import op

revision = "0022"
down_revision = "0021"
branch_labels = None
depends_on = None

STATEMENTS = [
    "ALTER TABLE guardian_contact ADD COLUMN IF NOT EXISTS email_hash text",
    "ALTER TABLE guardian_contact DROP CONSTRAINT IF EXISTS guardian_contact_email_hash_key",
    "ALTER TABLE guardian_contact ADD CONSTRAINT guardian_contact_email_hash_key UNIQUE (email_hash)",
    "GRANT SELECT (email_hash), UPDATE (email_hash) ON guardian_contact TO api_rw",
]


def upgrade() -> None:
    for statement in STATEMENTS:
        op.execute(statement)


def downgrade() -> None:
    raise RuntimeError("Not reversible; restore from a backup instead.")
