"""Add KYC status and uniqueness constraints."""

import sqlalchemy as sa

from alembic import op

revision = "0004_kyc_constraints"
down_revision = "0003_kyc_verification"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_check_constraint(
        "ck_kyc_identity_status",
        "kyc_verifications",
        "identity_status IN ('not_started','in_progress','passed','failed','pending_review','not_required')",  # noqa: E501
    )
    op.create_check_constraint(
        "ck_kyc_liveness_status",
        "kyc_verifications",
        "liveness_status IN ('not_started','in_progress','passed','failed','pending_review','not_required')",  # noqa: E501
    )
    op.create_check_constraint(
        "ck_kyc_overall_status",
        "kyc_verifications",
        "overall_status IN ('not_started','in_progress','pending_review','action_required','approved','rejected','reverification_required')",  # noqa: E501
    )
    op.create_check_constraint(
        "ck_kyc_approved_requirements",
        "kyc_verifications",
        "overall_status <> 'approved' OR (identity_status = 'passed' AND liveness_status IN ('passed','not_required'))",  # noqa: E501
    )
    op.create_index(
        "uq_kyc_open_user",
        "kyc_verifications",
        ["user_id"],
        unique=True,
        postgresql_where=sa.text(
            "overall_status IN ('in_progress','pending_review','action_required')"
        ),
    )
    op.create_index(
        "uq_kyc_approved_identity",
        "kyc_verifications",
        ["method", "id_hmac"],
        unique=True,
        postgresql_where=sa.text("overall_status = 'approved'"),
    )


def downgrade() -> None:
    op.drop_index("uq_kyc_approved_identity", table_name="kyc_verifications")
    op.drop_index("uq_kyc_open_user", table_name="kyc_verifications")
    op.drop_constraint("ck_kyc_approved_requirements", "kyc_verifications", type_="check")
    op.drop_constraint("ck_kyc_overall_status", "kyc_verifications", type_="check")
    op.drop_constraint("ck_kyc_liveness_status", "kyc_verifications", type_="check")
    op.drop_constraint("ck_kyc_identity_status", "kyc_verifications", type_="check")
