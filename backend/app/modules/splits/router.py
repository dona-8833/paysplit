"""Split execution, history, and Run Now routes."""

from app.modules.users.eligibility import Action

# Future Run Now endpoint must use require_capability(Action.run_split_now).
RESTRICTED_ROUTES = {"run_now": Action.run_split_now}
