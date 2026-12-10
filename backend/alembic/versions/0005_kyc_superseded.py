"""Allow 'superseded' verifications: replaced by a newer session, closed for good."""

from alembic import op

revision = "0005_kyc_superseded"
down_revision = "0004_kyc_constraints"
branch_labels = None
depends_on = None

STATUSES = (
    "'not_started','in_progress','pending_review','action_required','approved','rejected',"
    "'reverification_required'"
)


def upgrade() -> None:
    op.drop_constraint("ck_kyc_overall_status", "kyc_verifications", type_="check")
    op.create_check_constraint(
        "ck_kyc_overall_status",
        "kyc_verifications",
        f"overall_status IN ({STATUSES},'superseded')",
    )


def downgrade() -> None:
    # The old constraint has no 'superseded'. 'rejected' is the closed status that can't collide
    # with the one-open-verification-per-user index.
    op.execute(
        "UPDATE kyc_verifications SET overall_status = 'rejected' "
        "WHERE overall_status = 'superseded'"
    )
    op.drop_constraint("ck_kyc_overall_status", "kyc_verifications", type_="check")
    op.create_check_constraint(
        "ck_kyc_overall_status", "kyc_verifications", f"overall_status IN ({STATUSES})"
    )
