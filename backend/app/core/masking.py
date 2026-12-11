"""Canonical masking functions for data leaving the service."""

import re


def mask_account_number(value: str | None) -> str | None:
    return f"••{value[-4:]}" if value else None


def mask_email(value: str | None) -> str | None:
    if not value or "@" not in value:
        return None
    local, domain = value.split("@", 1)
    return f"{local[:1]}***@{domain}"


def mask_phone(value: str | None) -> str | None:
    return f"••••••••{value[-2:]}" if value else None


def mask_id(value: str | None) -> str | None:
    return f"••{value[-4:]}" if value else None


def mask_ip(value: str | None) -> str | None:
    if not value:
        return None
    if ":" in value:
        return ":".join(value.split(":")[:2]) + ":x"
    parts = value.split(".")
    return ".".join(parts[:2] + ["x", "x"]) if len(parts) == 4 else value


def contains_sensitive_digits(value: str) -> bool:
    return bool(re.search(r"(?<![A-Za-z0-9])\d{10,}(?![A-Za-z0-9])", value))
