"""Register m2-interim-rasch-2026.12.0, the interim ability scorer, so puzzle results count towards paths.

Results now read the students' puzzle answers (task_result, first attempts only, not in practice or accessible
mode), score each task family with a Rasch model on nominal item difficulties (backend/scoring
rahyaab_scoring/abilities.py, the same interim model Naya Shehar uses on the phone), and pass the measured
families to the recommender, whose congruence fit already weighs abilities at 0.35 (scoring.json). The
ability estimates are stored in trait_estimate under this model id. It is provisional, like m1-counts: the
calibrated M2 Rasch model replaces it after the pilot. Results without puzzles are unchanged (the model is
named in a result only when it was used). Idempotent.

Revision ID: 0011
Revises: 0010
Create Date: 2026-12-04
"""

from alembic import op

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None

STATEMENTS = [
    """
    INSERT INTO model_version (id, kind, class_mode, artifact_uri, artifact_sha256, active)
    VALUES ('m2-interim-rasch-2026.12.0', 'ability', 'matric',
            'code:backend/scoring/src/rahyaab_scoring/abilities.py',
            'code-in-repo (pinned by each result''s input_hash)', true)
    ON CONFLICT (id) DO NOTHING
    """,
]


def upgrade() -> None:
    for statement in STATEMENTS:
        op.execute(statement)


def downgrade() -> None:
    raise RuntimeError("Not reversible; restore from a backup instead.")
