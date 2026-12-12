"""Deleting a user deletes everything of theirs: no foreign key blocks the delete any more.

- salary_payments go with the user (and with their salary account).
- Ledger journals keep the books balanced, so they're never deleted: their link to a deleted
  transaction is cleared instead.
- Links between a user's own rows (related transactions, split allocations' rule) are cleared.
"""

from alembic import op

revision = "0017_user_delete_cascades"
down_revision = "0016_payin_runs_cascade"
branch_labels = None
depends_on = None

# (constraint, table, column, referenced table, ON DELETE)
CHANGES = (
    ("salary_payments_user_id_fkey", "salary_payments", "user_id", "users", "CASCADE"),
    (
        "salary_payments_salary_account_id_fkey",
        "salary_payments",
        "salary_account_id",
        "salary_accounts",
        "CASCADE",
    ),
    (
        "fk_ledger_journals_transaction",
        "ledger_journals",
        "transaction_id",
        "transactions",
        "SET NULL",
    ),
    (
        "transactions_related_transaction_id_fkey",
        "transactions",
        "related_transaction_id",
        "transactions",
        "SET NULL",
    ),
    ("split_allocations_rule_id_fkey", "split_allocations", "rule_id", "split_rules", "SET NULL"),
)


def _replace(ondelete: str | None) -> None:
    for name, table, column, target, rule in CHANGES:
        op.drop_constraint(name, table, type_="foreignkey")
        op.create_foreign_key(
            name, table, target, [column], ["id"], ondelete=rule if ondelete else None
        )


def upgrade() -> None:
    _replace("set")


def downgrade() -> None:
    _replace(None)
