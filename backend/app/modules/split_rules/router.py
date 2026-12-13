"""Split rule routes (FR-14 to FR-17)."""

from datetime import UTC, datetime
from typing import Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import require_capability
from app.core.exceptions import AppError
from app.db.session import get_db
from app.modules.audit.service import record
from app.modules.salary_account import service as salary_service
from app.modules.salary_account.models import SalaryPayment
from app.modules.split_rules import service
from app.modules.split_rules.models import SplitRule
from app.modules.split_rules.readiness import Reason, execute_denial, reasons_for
from app.modules.split_rules.schemas import (
    ActivateRequest,
    DestinationOut,
    Notice,
    Readiness,
    RuleCreate,
    RuleDetailOut,
    RuleExecutionOut,
    RuleExecutionPage,
    RulesSummaryOut,
    RuleSummaryOut,
    RuleUpdate,
)
from app.modules.splits.models import SplitAllocation, SplitExecution
from app.modules.splits.service import parse_cursor
from app.modules.users.eligibility import Action
from app.modules.users.models import User

router = APIRouter(prefix="/split-rules", tags=["split-rules"])
RESTRICTED_ROUTES = {"activate": Action.activate_split_rule, "resume": Action.activate_split_rule}

owner = require_capability(Action.manage_draft_rules)
activator = require_capability(Action.activate_split_rule)


def _destination(
    session: Session, rule: SplitRule
) -> tuple[DestinationOut, service.Destination | None]:
    found = service.resolve_destination(
        session, rule.user_id, rule.destination_type, rule.destination_id
    )
    out = DestinationOut(
        type=rule.destination_type,  # type: ignore[arg-type]
        id=rule.destination_id,
        name=found.name if found else "Removed destination",
        category=found.category if found else "other",
        masked_account=found.masked_account if found else None,
        archived=found is None or found.archived,
        bank_name=found.bank_name if found else None,
    )
    return out, found


def _month_start(user: User) -> datetime:
    today = salary_service.today_for(user)
    zone = ZoneInfo(salary_service.TIMEZONES.get(user.country_code or "", "UTC"))
    return datetime(today.year, today.month, 1, tzinfo=zone).astimezone(UTC)


def _allocated_this_month(session: Session, user: User, rule_ids: list[UUID]) -> dict[UUID, int]:
    if not rule_ids:
        return {}
    rows = session.execute(
        select(SplitAllocation.rule_id, func.coalesce(func.sum(SplitAllocation.actual_minor), 0))
        .join(SplitExecution, SplitExecution.id == SplitAllocation.execution_id)
        .where(
            SplitExecution.user_id == user.id,
            SplitExecution.executed_at >= _month_start(user),
            SplitAllocation.rule_id.in_(rule_ids),
            SplitAllocation.status == "successful",
        )
        .group_by(SplitAllocation.rule_id)
    ).all()
    return {rule_id: int(total) for rule_id, total in rows if rule_id is not None}


def _summary(
    session: Session, rule: SplitRule, denial: Reason | None, allocated: int = 0
) -> RuleSummaryOut:
    destination, found = _destination(session, rule)
    reasons = reasons_for(rule, found, denial)
    return RuleSummaryOut(
        id=rule.id,
        name=rule.name,
        destination=destination,
        method=rule.method,  # type: ignore[arg-type]
        fixed_amount_minor=rule.fixed_amount_minor,
        percentage_bp=rule.percentage_bp,
        priority=rule.priority,
        status=rule.status,  # type: ignore[arg-type]
        readiness=Readiness(
            can_execute=not reasons,
            reasons=[Notice(code=r.code, message=r.message) for r in reasons],
        ),
        created_at=rule.created_at,
        allocated_this_month_minor=allocated,
    )


def _last_salary(session: Session, user: User) -> int | None:
    return session.scalar(
        select(SalaryPayment.amount_minor)
        .where(SalaryPayment.user_id == user.id, SalaryPayment.status == "confirmed")
        .order_by(SalaryPayment.confirmed_at.desc())
        .limit(1)
    )


def _naira(minor: int) -> str:
    whole, kobo = divmod(minor, 100)
    return f"₦{whole:,}" + (f".{kobo:02d}" if kobo else "")


def _percent(bp: int) -> str:
    whole, part = divmod(bp, 100)
    return f"{whole}%" if not part else f"{whole}.{part:02d}".rstrip("0") + "%"


def _overview(session: Session, user: User) -> RulesSummaryOut:
    active = service.active_rules(session, user.id)
    bp_total = sum(r.percentage_bp or 0 for r in active if r.method == "percentage")
    fixed_total = sum(r.fixed_amount_minor or 0 for r in active if r.method == "fixed")
    last_salary = _last_salary(session, user)
    # Splits take percentages of the confirmed salary (see splits.engine); until one arrives, the
    # monthly salary from setup stands in for this estimate only.
    base = last_salary or user.monthly_salary_minor
    warnings: list[Notice] = []
    if bp_total > service.MAX_BP:
        warnings.append(
            Notice(
                code="PERCENTAGE_OVER_100",
                message=f"Your active rules add up to {_percent(bp_total)} of your salary. "
                "Lower-priority rules may be skipped.",
            )
        )
    elif base:
        wanted = fixed_total + sum(
            service.requested_minor(r, base) for r in active if r.method == "percentage"
        )
        if wanted > base:
            warnings.append(
                Notice(
                    code="RULES_EXCEED_SALARY",
                    message=f"Your active rules ask for {_naira(wanted)}, "
                    f"more than your monthly salary of {_naira(base)}. "
                    "Lower-priority rules that don't fit will be skipped.",
                )
            )
    return RulesSummaryOut(
        active_percentage_bp_total=bp_total,
        active_fixed_total_minor=fixed_total,
        last_salary_minor=last_salary,
        monthly_salary_minor=user.monthly_salary_minor,
        warnings=warnings,
    )


def _detail(session: Session, user: User, rule: SplitRule) -> RuleDetailOut:
    allocated = _allocated_this_month(session, user, [rule.id]).get(rule.id, 0)
    summary = _summary(session, rule, execute_denial(session, user), allocated)
    warnings = []
    if summary.destination.archived:
        warnings.append(
            Notice(code="DESTINATION_ARCHIVED", message="This rule's destination was removed.")
        )
    return RuleDetailOut(
        **summary.model_dump(),
        version=rule.version,
        activated_at=rule.activated_at,
        paused_at=rule.paused_at,
        updated_at=rule.updated_at,
        warnings=warnings,
    )


def _audit(session: Session, event: str, user: User, rule: SplitRule, **extra: object) -> None:
    record(session, event, user.id, metadata={"rule_id": str(rule.id), **extra})


@router.get("", response_model=list[RuleSummaryOut])
def list_rules(
    status: Literal["all", "active", "paused", "draft"] = "all",
    user: User = Depends(owner),
    session: Session = Depends(get_db),
) -> list[RuleSummaryOut]:
    denial = execute_denial(session, user)
    found = service.list_rules(session, user.id, status)
    allocated = _allocated_this_month(session, user, [rule.id for rule in found])
    return [_summary(session, rule, denial, allocated.get(rule.id, 0)) for rule in found]


@router.get("/summary", response_model=RulesSummaryOut)
def rules_summary(
    user: User = Depends(owner), session: Session = Depends(get_db)
) -> RulesSummaryOut:
    return _overview(session, user)


@router.post("", response_model=RuleDetailOut, status_code=201)
def create_rule(
    data: RuleCreate, user: User = Depends(owner), session: Session = Depends(get_db)
) -> RuleDetailOut:
    rule = service.create_rule(session, user.id, **data.model_dump())
    _audit(session, "split_rule.created", user, rule)
    session.commit()
    return _detail(session, user, rule)


@router.get("/{rule_id}", response_model=RuleDetailOut)
def get_rule(
    rule_id: UUID, user: User = Depends(owner), session: Session = Depends(get_db)
) -> RuleDetailOut:
    return _detail(session, user, service.get_owned(session, user.id, rule_id))


@router.patch("/{rule_id}", response_model=RuleDetailOut)
def update_rule(
    rule_id: UUID, data: RuleUpdate, user: User = Depends(owner), session: Session = Depends(get_db)
) -> RuleDetailOut:
    rule = service.get_owned(session, user.id, rule_id)
    changes = {key: getattr(data, key) for key in data.model_fields_set}
    missing = [key for key, value in changes.items() if value is None]
    if missing:
        raise AppError(
            "VALIDATION_ERROR",
            "These fields can't be empty.",
            422,
            fields={key: "Required" for key in missing},
        )
    service.update_rule(session, rule, changes)
    _audit(session, "split_rule.updated", user, rule, fields=sorted(changes))
    session.commit()
    return _detail(session, user, rule)


@router.delete("/{rule_id}", status_code=204, response_class=Response)
def delete_rule(
    rule_id: UUID, user: User = Depends(owner), session: Session = Depends(get_db)
) -> Response:
    rule = service.get_owned(session, user.id, rule_id)
    service.delete(rule)
    _audit(session, "split_rule.deleted", user, rule)
    session.commit()
    return Response(status_code=204)


@router.post("/{rule_id}/activate", response_model=RuleDetailOut)
def activate_rule(
    rule_id: UUID,
    data: ActivateRequest,
    user: User = Depends(activator),
    session: Session = Depends(get_db),
) -> RuleDetailOut:
    if not data.confirm:
        raise AppError(
            "CONFIRMATION_REQUIRED",
            "Confirm that you want this rule to move your salary.",
            422,
            fields={"confirm": "Confirm to activate."},
        )
    rule = service.get_owned(session, user.id, rule_id)
    service.activate(session, user.id, rule)
    _audit(session, "split_rule.activated", user, rule)
    session.commit()
    return _detail(session, user, rule)


@router.post("/{rule_id}/pause", response_model=RuleDetailOut)
def pause_rule(
    rule_id: UUID, user: User = Depends(owner), session: Session = Depends(get_db)
) -> RuleDetailOut:
    rule = service.get_owned(session, user.id, rule_id)
    service.pause(rule)
    _audit(session, "split_rule.paused", user, rule)
    session.commit()
    return _detail(session, user, rule)


@router.post("/{rule_id}/resume", response_model=RuleDetailOut)
def resume_rule(
    rule_id: UUID, user: User = Depends(activator), session: Session = Depends(get_db)
) -> RuleDetailOut:
    rule = service.get_owned(session, user.id, rule_id)
    service.resume(session, user.id, rule)
    _audit(session, "split_rule.resumed", user, rule)
    session.commit()
    return _detail(session, user, rule)


@router.get("/{rule_id}/executions", response_model=RuleExecutionPage)
def rule_executions(
    rule_id: UUID,
    cursor: str | None = None,
    limit: int = Query(default=20, ge=1, le=100),
    user: User = Depends(owner),
    session: Session = Depends(get_db),
) -> RuleExecutionPage:
    rule = service.get_owned(session, user.id, rule_id)
    offset = parse_cursor(cursor)
    rows = session.execute(
        select(SplitAllocation, SplitExecution)
        .join(SplitExecution, SplitExecution.id == SplitAllocation.execution_id)
        .where(SplitAllocation.rule_id == rule.id, SplitExecution.user_id == user.id)
        .order_by(SplitExecution.executed_at.desc(), SplitExecution.id.desc())
        .offset(offset)
        .limit(limit + 1)
    ).all()
    return RuleExecutionPage(
        items=[
            RuleExecutionOut(
                execution_id=execution.id,
                execution_reference=execution.reference,
                executed_at=execution.executed_at,
                requested_minor=allocation.requested_minor,
                actual_minor=allocation.actual_minor,
                status=allocation.status,
                reason_code=allocation.reason_code,
            )
            for allocation, execution in rows[:limit]
        ],
        next_cursor=str(offset + limit) if len(rows) > limit else None,
    )
