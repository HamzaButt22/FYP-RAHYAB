"""Academic history and the class stages (docs/CLASS_WISE_RECOMMENDATIONS.md).

- academic_record: the class, board and group a student had at each point, append-only. Before this, moving up
  a class erased the old group. Nothing is filled in for existing students: their first record is written the
  next time they change their details (it keeps what they had before the change).
- recommendation.mode: three more labels (explore, continue, summary). Old results keep theirs.

The model registry is not touched: the trained interest model (0018) and m3-congruence-2026.11.1 stay active,
because the stages choose what is shown and never how it is ranked. Idempotent.

Revision ID: 0020
Revises: 0019
Create Date: 2027-01-01
"""

from alembic import op

revision = "0020"
down_revision = "0019"
branch_labels = None
depends_on = None

STATEMENTS = [
    """
    CREATE TABLE IF NOT EXISTS academic_record (
      id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      student_id   uuid NOT NULL REFERENCES student (id) ON DELETE CASCADE,
      grade        smallint NOT NULL CHECK (grade BETWEEN 8 AND 12),
      board        text,
      study_group  text,
      source       text NOT NULL CHECK (source IN ('profile', 'recalled')),
      recorded_at  timestamptz NOT NULL DEFAULT now()
    )
    """,
    "CREATE INDEX IF NOT EXISTS academic_record_student ON academic_record (student_id, id DESC)",
    "GRANT SELECT, INSERT ON academic_record TO api_rw",
    "GRANT USAGE ON SEQUENCE academic_record_id_seq TO api_rw, jobs",  # as schema.sql does for every table
    "DROP TRIGGER IF EXISTS academic_record_immutable ON academic_record",
    "CREATE TRIGGER academic_record_immutable BEFORE UPDATE ON academic_record "
    "FOR EACH ROW EXECUTE FUNCTION forbid_change()",
    "ALTER TABLE recommendation DROP CONSTRAINT IF EXISTS recommendation_mode_check",
    "ALTER TABLE recommendation ADD CONSTRAINT recommendation_mode_check CHECK (mode IN "
    "('matric', 'inter', 'university', 'alevel', 'explore', 'continue', 'summary'))",
]


def upgrade() -> None:
    for statement in STATEMENTS:
        op.execute(statement)


def downgrade() -> None:
    raise RuntimeError("Not reversible; restore from a backup instead.")
