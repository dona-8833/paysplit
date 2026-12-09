"""Split rule CRUD and priority routes."""

from app.modules.users.eligibility import Action

# Future activation/resume endpoints must use require_capability(Action.activate_split_rule).
RESTRICTED_ROUTES = {"activate": Action.activate_split_rule}
