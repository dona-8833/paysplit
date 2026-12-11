"""FR-25 account settings: step-up tokens, email change requests and account closure."""

import sqlalchemy as sa

from alembic import op

revision = "0013_account_settings"
down_revision = "0012_notification_preferences"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_constraint("ck_auth_tokens_purpose", "auth_tokens", type_="check")
    op.create_check_constraint(
        "ck_auth_tokens_purpose",
        "auth_tokens",
        "purpose IN ('verify_email','reset_password','step_up')",
    )

    op.create_table(
        "email_change_requests",
        sa.Column("id", sa.UUID(), primary_key=True),
        sa.Column(
            "user_id", sa.UUID(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("new_email", sa.Text(), nullable=False),
        sa.Column("code_hash", sa.Text(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("failed_attempts", sa.SmallInteger(), nullable=False, server_default="0"),
        sa.Column("used_at", sa.DateTime(timezone=True)),
        sa.Column("cancelled_at", sa.DateTime(timezone=True)),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.create_index("ix_email_change_requests_user", "email_change_requests", ["user_id"])

    op.create_table(
        "account_closure_requests",
        sa.Column("id", sa.UUID(), primary_key=True),
        sa.Column(
            "user_id", sa.UUID(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("reason_code", sa.Text(), nullable=False),
        sa.Column("reason_text", sa.Text()),
        sa.Column("idempotency_key", sa.Text(), nullable=False, unique=True),
        sa.Column("balance_minor", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column(
            "requested_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column("resolved_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint(
            "status IN ('pending','completed','cancelled')", name="ck_account_closure_status"
        ),
    )
    # At most one open request per user.
    op.create_index(
        "uq_account_closure_pending",
        "account_closure_requests",
        ["user_id"],
        unique=True,
        postgresql_where=sa.text("status = 'pending'"),
    )

    op.drop_constraint("ck_salary_accounts_status", "salary_accounts", type_="check")
    op.create_check_constraint(
        "ck_salary_accounts_status",
        "salary_accounts",
        "status IN ('pending','active','failed','suspended','closed')",
    )


def downgrade() -> None:
    op.drop_constraint("ck_salary_accounts_status", "salary_accounts", type_="check")
    op.create_check_constraint(
        "ck_salary_accounts_status",
        "salary_accounts",
        "status IN ('pending','active','failed','suspended')",
    )
    op.drop_index("uq_account_closure_pending", table_name="account_closure_requests")
    op.drop_table("account_closure_requests")
    op.drop_index("ix_email_change_requests_user", table_name="email_change_requests")
    op.drop_table("email_change_requests")
    op.execute("DELETE FROM auth_tokens WHERE purpose = 'step_up'")
    op.drop_constraint("ck_auth_tokens_purpose", "auth_tokens", type_="check")
    op.create_check_constraint(
        "ck_auth_tokens_purpose", "auth_tokens", "purpose IN ('verify_email','reset_password')"
    )
