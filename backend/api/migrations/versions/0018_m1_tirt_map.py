"""Register m1-tirt-map-2026.12.0, the calibrated M1 interest scorer, for live results (TC-SCORE-28).

Results now read the students' reaction taps (Naya Shehar's "how was it?", 0 meh, 1 okay, 2 loved it) along
with their forced choices, and score interests with the Thurstonian IRT model (MAP) in
backend/scoring rahyaab_scoring/data/m1_item_params.json whenever its estimate is ready (at least 40 valid
answers touching all six types). Otherwise, and for students without taps, the same deployment falls back to
m1-counts. The registry allows one active irt model per class mode, so m1-counts is deactivated here and the
API accepts its fallback results while m1-tirt-map is the active one; re-activating m1-counts with the admin
command is the rollback (results then ignore the taps). Like m1-counts, this model is provisional: its
parameters were pre-calibrated on simulated answers from public data (V1 report, A-02) and are replaced after
the pilot. The sha256 is of the parameter file as stored in git (LF line endings). Idempotent.

Revision ID: 0018
Revises: 0017
Create Date: 2026-12-13
"""

from alembic import op

revision = "0018"
down_revision = "0017"
branch_labels = None
depends_on = None

STATEMENTS = [
    """
    INSERT INTO model_version (id, kind, class_mode, artifact_uri, artifact_sha256, eval_report_uri, active)
    VALUES ('m1-tirt-map-2026.12.0', 'irt', 'matric',
            'file:backend/scoring/src/rahyaab_scoring/data/m1_item_params.json',
            '2dbfbdf5c4cae3f17bc85fc940a5db256415b83b5f57ee524e1d091c5331163c',
            'docs/testing/V1_M1_SIMULATION_REPORT.md', false)
    ON CONFLICT (id) DO NOTHING
    """,
    # one active irt model per class mode (one_active_model): swap them in this order
    "UPDATE model_version SET active = false WHERE id = 'm1-counts-2026.11.0'",
    "UPDATE model_version SET active = true WHERE id = 'm1-tirt-map-2026.12.0'",
]


def upgrade() -> None:
    for statement in STATEMENTS:
        op.execute(statement)


def downgrade() -> None:
    raise RuntimeError("Not reversible; restore from a backup instead.")
