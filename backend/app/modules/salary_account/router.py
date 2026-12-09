"""Virtual salary account and expected pay date routes."""

from app.modules.users.eligibility import Action

# Future salary-account endpoints must use require_capability(Action.view_salary_account).
RESTRICTED_ROUTES = {"salary_account": Action.view_salary_account}
