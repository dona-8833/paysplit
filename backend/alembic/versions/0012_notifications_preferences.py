"""FR-24 notification preferences and delivery metadata."""

import sqlalchemy as sa

from alembic import op

revision = "0012_notification_preferences"
down_revision = "0011_transactions"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_constraint("ck_notifications_status", "notifications", type_="check")
    op.create_check_constraint(
        "ck_notifications_status",
        "notifications",
        "status IN ('queued','sending','sent','failed','suppressed')",
    )
    op.drop_constraint("notifications_event_key_key", "notifications", type_="unique")
    op.create_unique_constraint(
        "uq_notifications_event_channel", "notifications", ["event_key", "channel"]
    )
    op.add_column("notifications", sa.Column("type", sa.Text(), nullable=True))
    op.add_column("notifications", sa.Column("category", sa.Text()))
    op.add_column("notifications", sa.Column("recipient_email_masked", sa.Text()))
    op.add_column(
        "notifications",
        sa.Column("attempts", sa.SmallInteger(), nullable=False, server_default="0"),
    )
    op.add_column("notifications", sa.Column("last_error", sa.Text()))
    op.add_column("notifications", sa.Column("suppressed_reason", sa.Text()))
    op.add_column(
        "notifications", sa.Column("payload", sa.JSON(), nullable=False, server_default="{}")
    )
    op.execute("UPDATE notifications SET type = split_part(event_key, ':', 1) WHERE type IS NULL")
    op.alter_column("notifications", "type", nullable=False)
    op.create_index("ix_notifications_user_created", "notifications", ["user_id", "created_at"])
    op.create_table(
        "notification_preferences",
        sa.Column(
            "user_id", sa.UUID(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
        ),
        sa.Column("type", sa.Text(), primary_key=True),
        sa.Column("channel", sa.Text(), primary_key=True),
        sa.Column("enabled", sa.Boolean(), nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )


def downgrade() -> None:
    op.drop_table("notification_preferences")
    op.drop_index("ix_notifications_user_created", table_name="notifications")
    op.drop_column("notifications", "payload")
    op.drop_column("notifications", "suppressed_reason")
    op.drop_column("notifications", "last_error")
    op.drop_column("notifications", "attempts")
    op.drop_column("notifications", "recipient_email_masked")
    op.drop_column("notifications", "category")
    op.drop_column("notifications", "type")
    op.drop_constraint("uq_notifications_event_channel", "notifications", type_="unique")
    op.create_unique_constraint("notifications_event_key_key", "notifications", ["event_key"])
    op.drop_constraint("ck_notifications_status", "notifications", type_="check")
    op.create_check_constraint(
        "ck_notifications_status", "notifications", "status IN ('queued','sent','failed')"
    )
