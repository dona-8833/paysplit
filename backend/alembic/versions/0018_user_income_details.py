"""Setup checklist income details on users: employer and monthly salary (kobo)."""

import sqlalchemy as sa

from alembic import op

revision = "0018_user_income_details"
down_revision = "0017_user_delete_cascades"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("employer_name", sa.String(100), nullable=True))
    op.add_column("users", sa.Column("monthly_salary_minor", sa.BigInteger(), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "monthly_salary_minor")
    op.drop_column("users", "employer_name")
