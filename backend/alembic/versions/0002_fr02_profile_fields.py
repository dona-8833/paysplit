"""FR-02 profile fields used by eligibility evaluation."""

import sqlalchemy as sa

from alembic import op

revision = "0002_fr02_profile_fields"
down_revision = "0001_auth_registration"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("country_code", sa.String(2)))
    op.add_column("users", sa.Column("phone_e164", sa.String(20)))
    op.add_column("users", sa.Column("expected_salary_day", sa.Integer()))


def downgrade() -> None:
    op.drop_column("users", "expected_salary_day")
    op.drop_column("users", "phone_e164")
    op.drop_column("users", "country_code")
