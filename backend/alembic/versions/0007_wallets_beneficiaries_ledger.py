"""FR-09 to FR-13 wallet, ledger, and beneficiary tables."""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "0007_wallets"
down_revision = "0006_salary_accounts"
branch_labels = None
depends_on = None


def upgrade() -> None:
    uuid = postgresql.UUID(as_uuid=True)
    op.create_table(
        "ledger_accounts",
        sa.Column("id", uuid, primary_key=True),
        sa.Column("code", sa.Text(), unique=True, nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("normal_side", sa.Text(), nullable=False),
        sa.Column("owner_user_id", uuid),
        sa.Column("wallet_id", uuid),
        sa.Column("currency", sa.String(3), server_default="NGN", nullable=False),
        sa.Column("balance_minor", sa.BigInteger(), server_default="0", nullable=False),
        sa.Column("version", sa.Integer(), server_default="0", nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
    )
    op.create_table(
        "ledger_journals",
        sa.Column("id", uuid, primary_key=True),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("idempotency_key", sa.Text(), unique=True, nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column(
            "posted_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
    )
    op.create_table(
        "ledger_entries",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("journal_id", uuid, sa.ForeignKey("ledger_journals.id"), nullable=False),
        sa.Column("account_id", uuid, sa.ForeignKey("ledger_accounts.id"), nullable=False),
        sa.Column("side", sa.String(1), nullable=False),
        sa.Column("amount_minor", sa.BigInteger(), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
    )
    op.create_table(
        "wallets",
        sa.Column("id", uuid, primary_key=True),
        sa.Column("user_id", uuid, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(40), nullable=False),
        sa.Column("category", sa.Text(), nullable=False),
        sa.Column("target_amount_minor", sa.BigInteger()),
        sa.Column("description", sa.Text()),
        sa.Column("currency", sa.String(3), server_default="NGN", nullable=False),
        sa.Column(
            "ledger_account_id",
            uuid,
            sa.ForeignKey("ledger_accounts.id"),
            unique=True,
            nullable=False,
        ),
        sa.Column("archived_at", sa.DateTime(timezone=True)),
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
            "category IN ('savings','emergency','rent','bills','education','travel','investment','other')",  # noqa: E501
            name="ck_wallets_category",
        ),
        sa.CheckConstraint(
            "target_amount_minor IS NULL OR target_amount_minor > 0", name="ck_wallets_target"
        ),
    )
    op.create_index(
        "uq_wallet_active_name",
        "wallets",
        ["user_id", sa.text("lower(name)")],
        unique=True,
        postgresql_where=sa.text("archived_at IS NULL"),
    )
    op.create_table(
        "beneficiaries",
        sa.Column("id", uuid, primary_key=True),
        sa.Column("user_id", uuid, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(60), nullable=False),
        sa.Column("category", sa.Text(), nullable=False),
        sa.Column("bank_code", sa.Text(), nullable=False),
        sa.Column("bank_name", sa.Text(), nullable=False),
        sa.Column("account_number_enc", postgresql.BYTEA(), nullable=False),
        sa.Column("account_number_hmac", sa.Text(), nullable=False),
        sa.Column("account_last4", sa.String(4), nullable=False),
        sa.Column("account_name", sa.Text()),
        sa.Column("name_verified_at", sa.DateTime(timezone=True)),
        sa.Column("narration", sa.String(50)),
        sa.Column("provider_recipient_ref", sa.Text()),
        sa.Column("archived_at", sa.DateTime(timezone=True)),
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
    )
    op.create_index(
        "uq_beneficiary_active_details",
        "beneficiaries",
        ["user_id", "bank_code", "account_number_hmac"],
        unique=True,
        postgresql_where=sa.text("archived_at IS NULL"),
    )


def downgrade() -> None:
    op.drop_index("uq_beneficiary_active_details", table_name="beneficiaries")
    op.drop_table("beneficiaries")
    op.drop_index("uq_wallet_active_name", table_name="wallets")
    op.drop_table("wallets")
    op.drop_table("ledger_entries")
    op.drop_table("ledger_journals")
    op.drop_table("ledger_accounts")
