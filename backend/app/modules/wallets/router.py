"""Wallet balance and activity routes."""

from app.modules.users.eligibility import Action

# Future wallet-to-salary endpoint must use require_capability(Action.move_wallet_to_salary).
RESTRICTED_ROUTES = {"move_to_salary": Action.move_wallet_to_salary}
