"""FR-29 to FR-33 admin console: admin tokens, recovery codes, pay-in runs, payment origin."""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "0015_admin_console"
down_revision = "0014_admin_identity"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("admins", sa.Column("phone_e164", sa.String(20)))
    op.add_column("admins", sa.Column("totp_last_step", sa.BigInteger()))

    op.create_table(
        "admin_tokens",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "admin_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("admins.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("purpose", sa.Text(), nullable=False),
        sa.Column("token_hash", sa.Text(), nullable=False, unique=True),
        sa.Column("secret_ciphertext", postgresql.BYTEA()),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True)),
        sa.Column("failed_attempts", sa.SmallInteger(), nullable=False, server_default="0"),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint(
            "purpose IN ('mfa_verify','mfa_enrol','reset_password','invite','step_up')",
            name="ck_admin_tokens_purpose",
        ),
    )
    op.create_index("ix_admin_tokens_admin", "admin_tokens", ["admin_id", "purpose"])

    op.create_table(
        "admin_recovery_codes",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "admin_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("admins.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("code_hash", sa.Text(), nullable=False, unique=True),
        sa.Column("used_at", sa.DateTime(timezone=True)),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.create_index("ix_admin_recovery_codes_admin", "admin_recovery_codes", ["admin_id"])

    op.create_table(
        "payin_runs",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("reference", sa.Text(), nullable=False, unique=True),
        sa.Column(
            "user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=False
        ),
        sa.Column(
            "admin_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("admins.id"), nullable=False
        ),
        sa.Column("method", sa.Text(), nullable=False),
        sa.Column("amount_submitted_minor", sa.BigInteger(), nullable=False),
        sa.Column("note", sa.String(200)),
        sa.Column("narration", sa.Text(), nullable=False, unique=True),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("idempotency_key", sa.Text(), nullable=False, unique=True),
        sa.Column("request_hash", sa.Text(), nullable=False),
        sa.Column("salary_payment_id", postgresql.UUID(as_uuid=True)),
        sa.Column("provider_reference", sa.Text()),
        sa.Column("failure_reason", sa.Text()),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_checked_at", sa.DateTime(timezone=True)),
        sa.Column("closed_at", sa.DateTime(timezone=True)),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint("amount_submitted_minor > 0", name="ck_payin_runs_amount"),
        sa.CheckConstraint(
            "status IN ('awaiting_payment','payment_received','confirmed','cancelled','expired',"
            "'failed')",
            name="ck_payin_runs_status",
        ),
    )
    op.create_index("ix_payin_runs_user_status", "payin_runs", ["user_id", "status"])
    op.create_index("ix_payin_runs_created", "payin_runs", ["created_at"])

    op.add_column(
        "salary_payments",
        sa.Column("origin", sa.Text(), nullable=False, server_default="customer"),
    )
    op.add_column("salary_payments", sa.Column("payin_run_id", postgresql.UUID(as_uuid=True)))
    op.add_column("salary_payments", sa.Column("auto_split_skipped_reason", sa.Text()))
    op.create_check_constraint(
        "ck_salary_payments_origin",
        "salary_payments",
        "origin IN ('customer','admin_test_payin')",
    )


def downgrade() -> None:
    op.drop_constraint("ck_salary_payments_origin", "salary_payments", type_="check")
    op.drop_column("salary_payments", "auto_split_skipped_reason")
    op.drop_column("salary_payments", "payin_run_id")
    op.drop_column("salary_payments", "origin")
    op.drop_index("ix_payin_runs_created", table_name="payin_runs")
    op.drop_index("ix_payin_runs_user_status", table_name="payin_runs")
    op.drop_table("payin_runs")
    op.drop_index("ix_admin_recovery_codes_admin", table_name="admin_recovery_codes")
    op.drop_table("admin_recovery_codes")
    op.drop_index("ix_admin_tokens_admin", table_name="admin_tokens")
    op.drop_table("admin_tokens")
    op.drop_column("admins", "totp_last_step")
    op.drop_column("admins", "phone_e164")
