from __future__ import annotations

from collections.abc import Iterator
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from itertools import count
from pathlib import Path
from typing import Any, cast
from uuid import UUID

import pytest
from fakes.email import FakeEmailClient
from fastapi import Depends
from fastapi.testclient import TestClient
from sqlalchemy import BigInteger, DefaultClause, Table, create_engine, event, text
from sqlalchemy.dialects.postgresql import BYTEA, CITEXT, INET
from sqlalchemy.engine import Engine
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import Session, sessionmaker

from app.api.deps import require_email_verified
from app.core.rate_limit import limiter
from app.db.base import Base
from app.db.session import get_db
from app.main import create_app
from app.modules.admin.models import Admin, AdminRecoveryCode, AdminToken, PayinRun
from app.modules.audit.models import AuditLog
from app.modules.auth import service as auth_service
from app.modules.auth.models import AuthToken, EmailChangeRequest, RefreshSession
from app.modules.beneficiaries.models import Beneficiary
from app.modules.kyc.models import KycEvent, KycVerification, WebhookEvent
from app.modules.ledger.models import LedgerAccount, LedgerEntry, LedgerJournal
from app.modules.notifications.models import Notification, NotificationPreference
from app.modules.salary_account.models import SalaryAccount, SalaryPayment, UnmatchedCredit
from app.modules.split_rules.models import SplitRule
from app.modules.splits.models import SplitAllocation, SplitExecution
from app.modules.transactions.models import Transaction
from app.modules.users.avatar import UserAvatar
from app.modules.users.models import AccountClosureRequest, User
from app.modules.wallets.models import Wallet


@compiles(CITEXT, "sqlite")
def compile_citext_for_sqlite(type_: CITEXT, compiler: Any, **kw: Any) -> str:
    return "TEXT"


@compiles(INET, "sqlite")
def compile_inet_for_sqlite(type_: INET, compiler: Any, **kw: Any) -> str:
    return "TEXT"


@compiles(BYTEA, "sqlite")
def compile_bytea_for_sqlite(type_: BYTEA, compiler: Any, **kw: Any) -> str:
    return "BLOB"


@compiles(BigInteger, "sqlite")
def compile_bigint_for_sqlite(type_: BigInteger, compiler: Any, **kw: Any) -> str:
    return "INTEGER"


@dataclass
class ManualClock:
    now: datetime = field(default_factory=lambda: datetime.now(UTC).replace(tzinfo=None))
    monotonic_now: float = 10_000.0

    def advance(self, delta: timedelta) -> None:
        self.now += delta
        self.monotonic_now += delta.total_seconds()

    def monotonic(self) -> float:
        return self.monotonic_now


@pytest.fixture
def clock(monkeypatch: pytest.MonkeyPatch) -> ManualClock:
    clock = ManualClock()
    monkeypatch.setattr(auth_service, "utc_now", lambda: clock.now)
    monkeypatch.setattr("app.modules.auth.step_up.utc_now", lambda: clock.now)
    monkeypatch.setattr("app.modules.users.email_change.utc_now", lambda: clock.now)
    monkeypatch.setattr("app.core.rate_limit.monotonic", clock.monotonic)
    return clock


@pytest.fixture(autouse=True)
def reset_rate_limiter() -> Iterator[None]:
    with limiter._lock:
        limiter._events.clear()
    yield
    with limiter._lock:
        limiter._events.clear()


@pytest.fixture(autouse=True)
def notification_delivery(monkeypatch: pytest.MonkeyPatch) -> FakeEmailClient:
    """Notifications sent after a commit go out in place, to a fake, never to the provider."""
    fake = FakeEmailClient()
    monkeypatch.setattr("app.modules.notifications.delivery._submit", lambda job: job())
    monkeypatch.setattr("app.modules.notifications.dispatcher.get_email_client", lambda: fake)
    return fake


@pytest.fixture
def fake_email_client(
    monkeypatch: pytest.MonkeyPatch, notification_delivery: FakeEmailClient
) -> FakeEmailClient:
    fake = FakeEmailClient()
    monkeypatch.setattr("app.modules.notifications.service.get_email_client", lambda: fake)
    monkeypatch.setattr("app.modules.notifications.dispatcher.get_email_client", lambda: fake)
    monkeypatch.setattr("app.modules.users.email_change.get_email_client", lambda: fake)
    return fake


@pytest.fixture
def database(tmp_path: Path) -> Iterator[tuple[Engine, sessionmaker[Session]]]:
    database_path = tmp_path / "fr01.sqlite"
    engine = create_engine(
        f"sqlite:///{database_path}",
        connect_args={"check_same_thread": False, "timeout": 30},
    )

    @event.listens_for(engine, "connect")
    def setup_sqlite_connection(connection: Any, _: Any) -> None:
        connection.execute("PRAGMA foreign_keys=ON")
        connection.create_function("now", 0, lambda: datetime.now(UTC).isoformat(" "))

    audit_column = cast(Table, AuditLog.__table__).c.metadata
    audit_default = audit_column.server_default
    audit_column.server_default = DefaultClause(text("'{}'"))
    models = (
        User,
        AuthToken,
        RefreshSession,
        Notification,
        NotificationPreference,
        AuditLog,
        KycVerification,
        KycEvent,
        WebhookEvent,
        SalaryAccount,
        SalaryPayment,
        UnmatchedCredit,
        LedgerAccount,
        LedgerJournal,
        LedgerEntry,
        Wallet,
        Beneficiary,
        SplitRule,
        SplitExecution,
        SplitAllocation,
        Transaction,
        EmailChangeRequest,
        AccountClosureRequest,
        Admin,
        AdminToken,
        AdminRecoveryCode,
        PayinRun,
        UserAvatar,
    )
    tables = [cast(Table, model.__table__) for model in models]
    Base.metadata.create_all(engine, tables=tables)
    audit_column.server_default = audit_default
    factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    try:
        yield engine, factory
    finally:
        Base.metadata.drop_all(engine, tables=tables)
        engine.dispose()


@pytest.fixture
def db_session(database: tuple[Engine, sessionmaker[Session]]) -> Iterator[Session]:
    _, factory = database
    with factory() as session:
        yield session


@pytest.fixture
def client(
    database: tuple[Engine, sessionmaker[Session]],
    fake_email_client: FakeEmailClient,
    clock: ManualClock,
    deterministic_codes: None,
    monkeypatch: pytest.MonkeyPatch,
) -> Iterator[TestClient]:
    _, factory = database
    api = create_app()

    def override_get_db() -> Iterator[Session]:
        with factory() as session:
            yield session

    api.dependency_overrides[get_db] = override_get_db

    def test_verified_route(user: User = Depends(require_email_verified)) -> dict[str, UUID]:
        return {"id": user.id}

    api.add_api_route("/__test__/verified", test_verified_route, methods=["GET"])
    yield TestClient(api)
    api.dependency_overrides.clear()


@pytest.fixture
def deterministic_codes(monkeypatch: pytest.MonkeyPatch) -> None:
    codes = count(100_001)
    monkeypatch.setattr(auth_service, "generate_code", lambda: f"{next(codes):06d}")
    monkeypatch.setattr(
        "app.modules.users.email_change.generate_code", lambda: f"{next(codes):06d}"
    )
