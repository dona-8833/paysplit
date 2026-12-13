"""Database guards for business rule 9.2.

- ck_ledger_accounts_non_negative: a customer's salary or wallet balance can't go below zero.
- uq_split_executions_auto_cycle: one automatic split per customer per pay cycle.

Neither guard may break a deploy. If existing rows already break one (a negative balance, two
automatic splits in one month), that guard is skipped with a warning and the app keeps enforcing
the rule in code; fix the rows, then run `alembic downgrade 0021_user_avatars && alembic upgrade
head` to add it.
"""

import warnings

import sqlalchemy as sa

from alembic import op

revision = "0022_money_safety"
down_revision = "0021_user_avatars"
branch_labels = None
depends_on = None

NEGATIVE = "SELECT count(*) FROM ledger_accounts WHERE kind <> 'external' AND balance_minor < 0"
DUPLICATE_CYCLES = (
    "SELECT count(*) FROM (SELECT 1 FROM split_executions WHERE trigger = 'automatic' "
    "GROUP BY user_id, pay_cycle HAVING count(*) > 1) AS d"
)


def _count(sql: str) -> int:
    return int(op.get_bind().execute(sa.text(sql)).scalar() or 0)


def upgrade() -> None:
    negative = _count(NEGATIVE)
    if negative:
        warnings.warn(
            f"{negative} salary/wallet ledger account(s) are below zero; "
            "ck_ledger_accounts_non_negative was NOT added.",
            stacklevel=1,
        )
    else:
        op.create_check_constraint(
            "ck_ledger_accounts_non_negative",
            "ledger_accounts",
            "kind = 'external' OR balance_minor >= 0",
        )

    duplicates = _count(DUPLICATE_CYCLES)
    if duplicates:
        warnings.warn(
            f"{duplicates} customer pay cycle(s) already have more than one automatic split; "
            "uq_split_executions_auto_cycle was NOT added.",
            stacklevel=1,
        )
    else:
        op.create_index(
            "uq_split_executions_auto_cycle",
            "split_executions",
            ["user_id", "pay_cycle"],
            unique=True,
            postgresql_where=sa.text("trigger = 'automatic'"),
        )


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS uq_split_executions_auto_cycle")
    op.execute(
        "ALTER TABLE ledger_accounts DROP CONSTRAINT IF EXISTS ck_ledger_accounts_non_negative"
    )
