"""In-app notifications: when the customer read each one."""

import sqlalchemy as sa

from alembic import op

revision = "0020_notification_read_at"
down_revision = "0019_wallet_accent_color"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("notifications", sa.Column("read_at", sa.DateTime(timezone=True), nullable=True))
    # The bell's unread count and the inbox read by user and channel, newest first.
    op.create_index(
        "ix_notifications_user_channel_created",
        "notifications",
        ["user_id", "channel", "created_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_notifications_user_channel_created", table_name="notifications")
    op.drop_column("notifications", "read_at")
