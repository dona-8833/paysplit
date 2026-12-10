"""FR-07 salary collection accounts and payments."""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "0006_salary_accounts"
down_revision = "0005_kyc_superseded"
branch_labels = None
depends_on = None


def upgrade() -> None:
    uuid = postgresql.UUID(as_uuid=True)
    op.create_check_constraint(
        "ck_users_salary_day",
        "users",
        "expected_salary_day IS NULL OR expected_salary_day BETWEEN 1 AND 31",
    )
    op.create_table(
        "salary_accounts",
        sa.Column("id", uuid, primary_key=True),
        sa.Column(
            "user_id",
            uuid,
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column("provider", sa.Text(), nullable=False),
        sa.Column("provider_customer_ref", sa.Text()),
        sa.Column("provider_account_ref", sa.Text()),
        sa.Column("account_number", sa.Text()),
        sa.Column("account_name", sa.Text()),
        sa.Column("bank_name", sa.Text()),
        sa.Column("bank_code", sa.Text()),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("failure_code", sa.Text()),
        sa.Column("failure_message", sa.Text()),
        sa.Column("attempts", sa.SmallInteger(), server_default="0", nullable=False),
        sa.Column("ledger_account_id", uuid, unique=True),
        sa.Column(
            "requested_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("provisioned_at", sa.DateTime(timezone=True)),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "status IN ('pending','active','failed','suspended')", name="ck_salary_accounts_status"
        ),
    )
    op.create_index(
        "uq_salary_provider_account_number",
        "salary_accounts",
        ["provider", "account_number"],
        unique=True,
        postgresql_where=sa.text("account_number IS NOT NULL"),
    )
    op.create_table(
        "salary_payments",
        sa.Column("id", uuid, primary_key=True),
        sa.Column("user_id", uuid, sa.ForeignKey("users.id"), nullable=False),
        sa.Column("salary_account_id", uuid, sa.ForeignKey("salary_accounts.id"), nullable=False),
        sa.Column("provider", sa.Text(), nullable=False),
        sa.Column("provider_reference", sa.Text(), nullable=False, unique=True),
        sa.Column("amount_minor", sa.BigInteger(), nullable=False),
        sa.Column("currency", sa.String(3), server_default="NGN", nullable=False),
        sa.Column("sender_name", sa.Text()),
        sa.Column("sender_account_masked", sa.Text()),
        sa.Column("narration", sa.Text()),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("split_status", sa.Text(), server_default="unsplit", nullable=False),
        sa.Column("is_test", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column(
            "received_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("confirmed_at", sa.DateTime(timezone=True)),
        sa.Column("ledger_journal_id", uuid),
        sa.Column("transaction_id", uuid),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("amount_minor > 0", name="ck_salary_payments_amount"),
        sa.CheckConstraint(
            "status IN ('received','confirmed','reversed')", name="ck_salary_payments_status"
        ),
        sa.CheckConstraint(
            "split_status IN ('unsplit','split','not_eligible')",
            name="ck_salary_payments_split_status",
        ),
    )
    op.create_index(
        "ix_salary_payments_user_confirmed", "salary_payments", ["user_id", "confirmed_at"]
    )
    op.create_table(
        "unmatched_credits",
        sa.Column("id", uuid, primary_key=True),
        sa.Column("provider", sa.Text(), nullable=False),
        sa.Column("provider_reference", sa.Text(), unique=True, nullable=False),
        sa.Column("receiver_account_number", sa.Text(), nullable=False),
        sa.Column("amount_minor", sa.BigInteger(), nullable=False),
        sa.Column("payload_redacted", postgresql.JSONB(), nullable=False),
        sa.Column("status", sa.Text(), server_default="open", nullable=False),
        sa.Column("ledger_journal_id", uuid),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("status IN ('open','resolved')", name="ck_unmatched_credits_status"),
    )


def downgrade() -> None:
    op.drop_table("unmatched_credits")
    op.drop_index("ix_salary_payments_user_confirmed", table_name="salary_payments")
    op.drop_table("salary_payments")
    op.drop_index("uq_salary_provider_account_number", table_name="salary_accounts")
    op.drop_table("salary_accounts")
    op.drop_constraint("ck_users_salary_day", "users", type_="check")
