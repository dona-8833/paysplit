"""salary_accounts.is_test: accounts opened in a provider's test mode (Paystack test DVAs)."""

import sqlalchemy as sa

from alembic import op

revision = "0009_salary_is_test"
down_revision = "0008_paystack"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "salary_accounts",
        sa.Column("is_test", sa.Boolean(), server_default=sa.false(), nullable=False),
    )


def downgrade() -> None:
    op.drop_column("salary_accounts", "is_test")
