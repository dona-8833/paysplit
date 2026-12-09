from importlib import import_module

from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    pass


_model_modules = tuple(
    import_module(module_name)
    for module_name in (
        "app.modules.admin.models",
        "app.modules.audit.models",
        "app.modules.auth.models",
        "app.modules.beneficiaries.models",
        "app.modules.documents.models",
        "app.modules.kyc.models",
        "app.modules.ledger.models",
        "app.modules.notifications.models",
        "app.modules.salary_account.models",
        "app.modules.split_rules.models",
        "app.modules.splits.models",
        "app.modules.transactions.models",
        "app.modules.users.models",
        "app.modules.wallets.models",
    )
)
