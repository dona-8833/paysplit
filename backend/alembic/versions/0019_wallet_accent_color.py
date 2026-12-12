"""Wallet accent colour, chosen when creating or editing a wallet."""

import sqlalchemy as sa

from alembic import op

revision = "0019_wallet_accent_color"
down_revision = "0018_user_income_details"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("wallets", sa.Column("accent_color", sa.String(16), nullable=True))


def downgrade() -> None:
    op.drop_column("wallets", "accent_color")
