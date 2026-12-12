"""Pay-in runs are deleted along with their user, like the user's other records."""

from alembic import op

revision = "0016_payin_runs_cascade"
down_revision = "0015_admin_console"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_constraint("payin_runs_user_id_fkey", "payin_runs", type_="foreignkey")
    op.create_foreign_key(
        "payin_runs_user_id_fkey",
        "payin_runs",
        "users",
        ["user_id"],
        ["id"],
        ondelete="CASCADE",
    )


def downgrade() -> None:
    op.drop_constraint("payin_runs_user_id_fkey", "payin_runs", type_="foreignkey")
    op.create_foreign_key("payin_runs_user_id_fkey", "payin_runs", "users", ["user_id"], ["id"])
