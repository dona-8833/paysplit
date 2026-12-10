"""Paystack provider bank metadata for salary accounts."""

import sqlalchemy as sa

from alembic import op

revision = "0008_paystack"
down_revision = "0007_wallets"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("salary_accounts", sa.Column("provider_bank_slug", sa.Text()))


def downgrade() -> None:
    op.drop_column("salary_accounts", "provider_bank_slug")
