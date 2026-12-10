"""FR-03/04/05 KYC verification persistence."""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "0003_kyc_verification"
down_revision = "0002_fr02_profile_fields"
branch_labels = None
depends_on = None


def upgrade() -> None:
    uuid = postgresql.UUID(as_uuid=True)
    op.create_table(
        "kyc_verifications",
        sa.Column("id", uuid, primary_key=True),
        sa.Column("user_id", uuid, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("country_code", sa.String(2), nullable=False),
        sa.Column("method", sa.Text(), nullable=False),
        sa.Column("provider", sa.Text(), nullable=False),
        sa.Column("provider_session_id", sa.Text()),
        sa.Column("provider_session_url", sa.Text()),
        sa.Column("workflow_id", sa.Text(), nullable=False),
        sa.Column("provider_status", sa.Text()),
        sa.Column("identity_status", sa.Text(), server_default="not_started", nullable=False),
        sa.Column("liveness_status", sa.Text(), server_default="not_started", nullable=False),
        sa.Column("overall_status", sa.Text(), server_default="not_started", nullable=False),
        sa.Column("id_last4", sa.String(4)),
        sa.Column("id_hmac", sa.Text()),
        sa.Column("name_match", sa.Text()),
        sa.Column("next_action_code", sa.Text()),
        sa.Column("reason", sa.Text()),
        sa.Column("provider_updated_at", sa.DateTime(timezone=True)),
        sa.Column("last_checked_at", sa.DateTime(timezone=True)),
        sa.Column("approved_at", sa.DateTime(timezone=True)),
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
        sa.UniqueConstraint("provider", "provider_session_id"),
    )
    op.create_table(
        "kyc_events",
        sa.Column("id", uuid, primary_key=True),
        sa.Column(
            "verification_id",
            uuid,
            sa.ForeignKey("kyc_verifications.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("from_overall", sa.Text()),
        sa.Column("to_overall", sa.Text()),
        sa.Column("from_identity", sa.Text()),
        sa.Column("to_identity", sa.Text()),
        sa.Column("from_liveness", sa.Text()),
        sa.Column("to_liveness", sa.Text()),
        sa.Column("provider_status", sa.Text()),
        sa.Column("source", sa.Text(), nullable=False),
        sa.Column("provider_event_id", sa.Text()),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
    )
    op.create_table(
        "webhook_events",
        sa.Column("id", uuid, primary_key=True),
        sa.Column("provider", sa.Text(), nullable=False),
        sa.Column("external_id", sa.Text(), nullable=False),
        sa.Column("event_type", sa.Text(), nullable=False),
        sa.Column("signature_ok", sa.Boolean(), nullable=False),
        sa.Column("payload_redacted", postgresql.JSONB(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("attempts", sa.Integer(), server_default="0", nullable=False),
        sa.Column("last_error", sa.Text()),
        sa.Column("processed_at", sa.DateTime(timezone=True)),
        sa.UniqueConstraint("provider", "external_id"),
    )


def downgrade() -> None:
    op.drop_table("webhook_events")
    op.drop_table("kyc_events")
    op.drop_table("kyc_verifications")
