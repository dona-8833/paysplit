"""FR-14 to FR-20: split rules, split executions and their allocations."""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "0010_splits"
down_revision = "0009_salary_is_test"
branch_labels = None
depends_on = None


def _timestamps() -> list[sa.Column]:  # type: ignore[type-arg]
    return [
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
    ]


def upgrade() -> None:
    uuid = postgresql.UUID(as_uuid=True)
    op.create_table(
        "split_rules",
        sa.Column("id", uuid, primary_key=True),
        sa.Column("user_id", uuid, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(60), nullable=False),
        sa.Column("destination_type", sa.Text(), nullable=False),
        sa.Column("destination_id", uuid, nullable=False),
        sa.Column("method", sa.Text(), nullable=False),
        sa.Column("fixed_amount_minor", sa.BigInteger()),
        sa.Column("percentage_bp", sa.Integer()),
        sa.Column("priority", sa.Integer(), nullable=False),
        sa.Column("status", sa.Text(), server_default="draft", nullable=False),
        sa.Column("version", sa.Integer(), server_default="1", nullable=False),
        sa.Column("activated_at", sa.DateTime(timezone=True)),
        sa.Column("paused_at", sa.DateTime(timezone=True)),
        sa.Column("deleted_at", sa.DateTime(timezone=True)),
        *_timestamps(),
        sa.CheckConstraint(
            "destination_type IN ('wallet', 'beneficiary')", name="ck_split_rules_destination_type"
        ),
        sa.CheckConstraint("method IN ('fixed', 'percentage')", name="ck_split_rules_method"),
        sa.CheckConstraint("status IN ('draft', 'active', 'paused')", name="ck_split_rules_status"),
        sa.CheckConstraint("priority BETWEEN 1 AND 10", name="ck_split_rules_priority"),
        sa.CheckConstraint(
            "(method = 'fixed' AND fixed_amount_minor > 0 AND percentage_bp IS NULL) OR "
            "(method = 'percentage' AND percentage_bp BETWEEN 1 AND 10000"
            " AND fixed_amount_minor IS NULL)",
            name="ck_split_rules_value",
        ),
    )
    op.create_index("ix_split_rules_user", "split_rules", ["user_id"])
    op.create_index(
        "uq_split_rules_destination",
        "split_rules",
        ["destination_type", "destination_id"],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
    )

    op.create_table(
        "split_executions",
        sa.Column("id", uuid, primary_key=True),
        sa.Column("user_id", uuid, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("reference", sa.Text(), unique=True, nullable=False),
        sa.Column("trigger", sa.Text(), nullable=False),
        sa.Column("idempotency_key", sa.Text(), unique=True),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("pay_cycle", sa.Text()),
        sa.Column("salary_amount_minor", sa.BigInteger(), nullable=False),
        sa.Column("available_minor", sa.BigInteger(), nullable=False),
        sa.Column("allocated_wallets_minor", sa.BigInteger(), nullable=False),
        sa.Column("transferred_beneficiaries_minor", sa.BigInteger(), nullable=False),
        sa.Column("pending_minor", sa.BigInteger(), nullable=False),
        sa.Column("remaining_minor", sa.BigInteger(), nullable=False),
        sa.Column("executed_at", sa.DateTime(timezone=True), nullable=False),
        *_timestamps(),
    )
    op.create_index("ix_split_executions_user_time", "split_executions", ["user_id", "executed_at"])

    op.create_table(
        "split_allocations",
        sa.Column("id", uuid, primary_key=True),
        sa.Column(
            "execution_id",
            uuid,
            sa.ForeignKey("split_executions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("priority", sa.Integer(), nullable=False),
        sa.Column("rule_id", uuid, sa.ForeignKey("split_rules.id")),
        sa.Column("rule_name", sa.Text(), nullable=False),
        sa.Column("destination_type", sa.Text(), nullable=False),
        sa.Column("destination_id", uuid, nullable=False),
        sa.Column("destination_name", sa.Text(), nullable=False),
        sa.Column("destination_category", sa.Text(), nullable=False),
        sa.Column("destination_masked", sa.Text()),
        sa.Column("method", sa.Text(), nullable=False),
        sa.Column("value", sa.BigInteger(), nullable=False),
        sa.Column("requested_minor", sa.BigInteger(), nullable=False),
        sa.Column("actual_minor", sa.BigInteger(), nullable=False),
        sa.Column("available_before_minor", sa.BigInteger(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("reason_code", sa.Text()),
        sa.Column("reason_message", sa.Text()),
        sa.Column("ledger_journal_id", uuid),
        sa.Column("transaction_status", sa.Text()),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
    )
    op.create_index("ix_split_allocations_rule", "split_allocations", ["rule_id"])

    op.add_column("salary_payments", sa.Column("split_execution_id", uuid))
    op.create_index(
        "ix_salary_payments_unsplit", "salary_payments", ["user_id", "status", "split_status"]
    )


def downgrade() -> None:
    op.drop_index("ix_salary_payments_unsplit", table_name="salary_payments")
    op.drop_column("salary_payments", "split_execution_id")
    op.drop_index("ix_split_allocations_rule", table_name="split_allocations")
    op.drop_table("split_allocations")
    op.drop_index("ix_split_executions_user_time", table_name="split_executions")
    op.drop_table("split_executions")
    op.drop_index("uq_split_rules_destination", table_name="split_rules")
    op.drop_index("ix_split_rules_user", table_name="split_rules")
    op.drop_table("split_rules")
