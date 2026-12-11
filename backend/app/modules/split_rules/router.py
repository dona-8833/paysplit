"""Split rule routes (FR-14 to FR-17)."""

from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import require_capability
from app.core.exceptions import AppError
from app.db.session import get_db
from app.modules.audit.service import record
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
    )
    return out, found


def _summary(session: Session, rule: SplitRule, denial: Reason | None) -> RuleSummaryOut:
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
    warnings: list[Notice] = []
    if bp_total > service.MAX_BP:
        warnings.append(
            Notice(
                code="PERCENTAGE_OVER_100",
                message=f"Your active rules add up to {_percent(bp_total)} of your salary. "
                "Lower-priority rules may be skipped.",
            )
        )
    elif last_salary is not None:
        wanted = fixed_total + sum(
            service.requested_minor(r, last_salary) for r in active if r.method == "percentage"
        )
        if wanted > last_salary:
            warnings.append(
                Notice(
                    code="RULES_EXCEED_SALARY",
                    message=f"Your active rules ask for {_naira(wanted)}, "
                    "more than your last salary "
                    f"of {_naira(last_salary)}. Lower-priority rules may be skipped.",
                )
            )
    return RulesSummaryOut(
        active_percentage_bp_total=bp_total,
        active_fixed_total_minor=fixed_total,
        last_salary_minor=last_salary,
        warnings=warnings,
    )


def _detail(session: Session, user: User, rule: SplitRule) -> RuleDetailOut:
    summary = _summary(session, rule, execute_denial(session, user))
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
    return [
        _summary(session, rule, denial) for rule in service.list_rules(session, user.id, status)
    ]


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
