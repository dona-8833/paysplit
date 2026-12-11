"""FR-21 to FR-23 transaction records and ledger attribution."""

import sqlalchemy as sa

from alembic import op

revision = "0011_transactions"
down_revision = "0010_splits"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "transactions",
        sa.Column("id", sa.UUID(), primary_key=True),
        sa.Column(
            "user_id", sa.UUID(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("reference", sa.String(40), nullable=False),
        sa.Column("type", sa.String(), nullable=False),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("direction", sa.String(), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("source_label", sa.Text()),
        sa.Column("destination_label", sa.Text()),
        sa.Column("destination_category", sa.String()),
        sa.Column("source_type", sa.String()),
        sa.Column("source_id", sa.UUID()),
        sa.Column("destination_type", sa.String()),
        sa.Column("destination_id", sa.UUID()),
        sa.Column("amount_minor", sa.BigInteger(), nullable=False),
        sa.Column("fee_minor", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("currency", sa.String(3), nullable=False, server_default="NGN"),
        sa.Column("salary_payment_id", sa.UUID()),
        sa.Column("provider_reference", sa.String()),
        sa.Column("failure_reason", sa.Text()),
        sa.Column("is_test", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("split_execution_id", sa.UUID()),
        sa.Column("split_allocation_id", sa.UUID()),
        sa.Column("split_rule_id", sa.UUID()),
        sa.Column("related_transaction_id", sa.UUID(), sa.ForeignKey("transactions.id")),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column("completed_at", sa.DateTime(timezone=True)),
        sa.UniqueConstraint("reference"),
        sa.CheckConstraint(
            "type IN ("
            "'salary_credit','wallet_allocation','beneficiary_transfer',"
            "'wallet_to_salary','transfer_reversal','fee','refund')",
            name="ck_transactions_type",
        ),
        sa.CheckConstraint(
            "direction IN ('in','out','internal')", name="ck_transactions_direction"
        ),
    )
    op.create_index("ix_transactions_user_created", "transactions", ["user_id", "created_at", "id"])
    op.create_index(
        "ix_transactions_user_type_status",
        "transactions",
        ["user_id", "type", "status", "created_at"],
    )
    op.create_index(
        "uq_transactions_provider_reference",
        "transactions",
        ["type", "provider_reference"],
        unique=True,
        postgresql_where=sa.text("provider_reference IS NOT NULL"),
    )
    op.add_column("ledger_journals", sa.Column("transaction_id", sa.UUID(), nullable=True))
    op.create_foreign_key(
        "fk_ledger_journals_transaction",
        "ledger_journals",
        "transactions",
        ["transaction_id"],
        ["id"],
    )


def downgrade() -> None:
    op.drop_index("uq_transactions_provider_reference", table_name="transactions")
    op.drop_index("ix_transactions_user_type_status", table_name="transactions")
    op.drop_index("ix_transactions_user_created", table_name="transactions")
    op.drop_table("transactions")
    op.drop_constraint("fk_ledger_journals_transaction", "ledger_journals", type_="foreignkey")
    op.drop_column("ledger_journals", "transaction_id")
