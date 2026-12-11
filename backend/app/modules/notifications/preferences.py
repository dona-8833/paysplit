from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.notifications.catalog import CATALOGUE, GROUPS
from app.modules.notifications.models import NotificationPreference


def available_channels(settings: object) -> list[str]:
    return [
        value.strip()
        for value in str(getattr(settings, "notification_channels", "email")).split(",")
        if value.strip()
    ]


def view(session: Session, user_id, settings: object) -> dict[str, object]:
    channels = available_channels(settings)
    rows = session.scalars(
        select(NotificationPreference).where(NotificationPreference.user_id == user_id)
    ).all()
    values = {(row.type, row.channel): row.enabled for row in rows}
    groups = []
    for category, label in GROUPS:
        items = []
        for kind in CATALOGUE.values():
            if kind.category != category:
                continue
            item_channels = {}
            for channel in sorted(set(channels) | set(kind.channels)):
                available = channel in channels and channel in kind.channels
                item_channels[channel] = {
                    "enabled": True
                    if kind.mandatory
                    else values.get((kind.key, channel), kind.default_enabled)
                    if available
                    else False,
                    "locked": kind.mandatory,
                    "available": available,
                    "reason": "Required for your account's security and service."
                    if kind.mandatory
                    else None,
                }
            items.append(
                {
                    "type": kind.key,
                    "label": kind.label,
                    "description": kind.description,
                    "mandatory": kind.mandatory,
                    "channels": item_channels,
                }
            )
        if items:
            groups.append(
                {
                    "category": category,
                    "label": label,
                    "mandatory": category != "transactional",
                    "items": items,
                }
            )
    return {
        "channels": [
            {"key": channel, "label": channel.title(), "available": channel in channels}
            for channel in ("email", "push", "sms")
        ],
        "groups": groups,
    }
