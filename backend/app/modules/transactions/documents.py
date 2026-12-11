"""Receipts and statements (FR-23): the data, and its PDF and CSV renderings."""

import csv
import io
from dataclasses import dataclass
from datetime import UTC, date, datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.pdf import PAGE_HEIGHT, PdfDocument
from app.modules.beneficiaries.models import Beneficiary
from app.modules.ledger.models import LedgerAccount, LedgerEntry, LedgerJournal
from app.modules.ledger.service import entry_side, get_balance_at
from app.modules.salary_account.models import SalaryAccount
from app.modules.splits.models import SplitAllocation, SplitExecution
from app.modules.transactions.models import Transaction
from app.modules.transactions.schemas import (
    ReceiptData,
    ReceiptIssuer,
    ReceiptParty,
    ReceiptSource,
)
from app.modules.transactions.service import LABELS, LAGOS, bounds, receipt_available
from app.modules.users.models import User
from app.modules.wallets.models import Wallet

RECEIPT_TITLES = {
    "salary_credit": "Salary receipt",
    "wallet_allocation": "Wallet allocation receipt",
    "beneficiary_transfer": "Transfer receipt",
    "wallet_to_salary": "Wallet transfer receipt",
    "transfer_reversal": "Reversal receipt",
}


def naira(minor: int, *, symbol: str = "NGN ") -> str:
    """Kobo as text with integer maths only: 123456 -> "NGN 1,234.56"."""
    sign = "-" if minor < 0 else ""
    whole, kobo = divmod(abs(minor), 100)
    return f"{sign}{symbol}{whole:,}.{kobo:02d}"


def plain_amount(minor: int) -> str:
    """Kobo as a CSV number: 123456 -> "1234.56"."""
    sign = "-" if minor < 0 else ""
    whole, kobo = divmod(abs(minor), 100)
    return f"{sign}{whole}.{kobo:02d}"


def wat(moment: datetime) -> str:
    """A timestamp in Lagos time: "1 Dec 2026, 10:00 AM WAT"."""
    local = moment.astimezone(LAGOS)
    return f"{local.day} {local:%b %Y, %I:%M %p} WAT".replace(", 0", ", ")


def masked(number: str | None) -> str | None:
    return f"******{number[-4:]}" if number else None


# Receipts


def receipt_number(row: Transaction) -> str:
    return f"PS-RCT-{row.id.hex[:12].upper()}"


def _party(
    session: Session, user: User, kind: str | None, party_id: UUID | None, label: str | None
) -> ReceiptParty:
    """A receipt's source or destination; account numbers only ever appear masked."""
    if kind == "salary_account":
        account = session.scalar(select(SalaryAccount).where(SalaryAccount.user_id == user.id))
        return ReceiptParty(
            label=label or "Salary account",
            masked_account=masked(account.account_number if account else None),
            bank_name=account.bank_name if account else None,
        )
    if kind == "beneficiary" and party_id:
        person = session.scalar(
            select(Beneficiary).where(Beneficiary.id == party_id, Beneficiary.user_id == user.id)
        )
        if person:
            return ReceiptParty(
                label=label or person.name,
                masked_account=f"******{person.account_last4}",
                bank_name=person.bank_name,
            )
    return ReceiptParty(label=label or "—", masked_account=None, bank_name=None)


def build_receipt(session: Session, user: User, row: Transaction) -> ReceiptData:
    if not receipt_available(row):
        raise AppError(
            "RECEIPT_NOT_AVAILABLE",
            "Receipts are available once a transaction is successful.",
            409,
            details={"status": row.status},
        )
    settings = get_settings()
    split_reference = rule_name = None
    if row.split_execution_id:
        split_reference = session.scalar(
            select(SplitExecution.reference).where(SplitExecution.id == row.split_execution_id)
        )
    if row.split_allocation_id:
        rule_name = session.scalar(
            select(SplitAllocation.rule_name).where(SplitAllocation.id == row.split_allocation_id)
        )
    source = _party(session, user, row.source_type, row.source_id, row.source_label)
    destination = _party(
        session, user, row.destination_type, row.destination_id, row.destination_label
    )
    return ReceiptData(
        receipt_number=receipt_number(row),
        title=RECEIPT_TITLES.get(row.type, "Transaction receipt"),
        reference=row.reference,
        type_label=LABELS.get(row.type, row.type),
        amount_minor=row.amount_minor,
        fee_minor=row.fee_minor,
        total_minor=row.amount_minor + row.fee_minor,
        currency=row.currency,
        status_label="Successful",
        date_time=row.completed_at or row.created_at,
        source=ReceiptSource(label=source.label, masked_account=source.masked_account),
        destination=destination,
        provider_reference=row.provider_reference,
        split_reference=split_reference,
        rule_name=rule_name,
        issuer=ReceiptIssuer(
            name=settings.receipt_issuer_name, support_email=settings.receipt_support_email
        ),
        generated_at=datetime.now(UTC),
        is_test=row.is_test,
    )


def receipt_pdf(receipt: ReceiptData) -> bytes:
    doc = PdfDocument(f"{receipt.title} {receipt.reference}")
    left, right = 60, 535
    y = 70.0
    if receipt.is_test:
        doc.box(left, y - 14, right - left, 22, gray=0.93)
        doc.text(left + 10, y + 2, "TEST MODE - NO REAL MONEY MOVED", size=9, font="bold")
        y += 34
    doc.text(left, y, receipt.issuer.name, size=14, font="bold")
    y += 30
    doc.text(left, y, receipt.title, size=18, font="bold")
    y += 18
    doc.text(left, y, f"Receipt no. {receipt.receipt_number}", size=9, gray=0.4)
    y += 40
    doc.text(left, y, naira(receipt.total_minor), size=24, font="bold")
    y += 18
    doc.text(left, y, receipt.status_label, size=10, gray=0.4)
    y += 24

    def to_text(party: ReceiptSource) -> str:
        bank = party.bank_name if isinstance(party, ReceiptParty) else None
        extra = " · ".join(value for value in (party.masked_account, bank) if value)
        return f"{party.label}  {extra}" if extra else party.label

    rows = [
        ("Date and time", wat(receipt.date_time)),
        ("Type", receipt.type_label),
        ("Reference", receipt.reference),
        ("From", to_text(receipt.source)),
        ("To", to_text(receipt.destination)),
        ("Amount", naira(receipt.amount_minor)),
        ("Fee", naira(receipt.fee_minor)),
        ("Total", naira(receipt.total_minor)),
    ]
    if receipt.provider_reference:
        rows.append(("Bank reference", receipt.provider_reference))
    if receipt.split_reference:
        rows.append(("Split reference", receipt.split_reference))
    if receipt.rule_name:
        rows.append(("Rule", receipt.rule_name))
    for label, value in rows:
        doc.rule(left, y, right)
        y += 20
        doc.text(left, y, label, size=10, gray=0.4)
        doc.text(
            right, y, value, size=10, font="bold" if label == "Total" else "regular", align="right"
        )
        y += 10
    doc.rule(left, y, right)
    y += 30
    doc.text(left, y, f"Generated {wat(receipt.generated_at)}.", size=8, gray=0.4)
    if receipt.issuer.support_email:
        doc.text(left, y + 12, f"Questions? {receipt.issuer.support_email}", size=8, gray=0.4)
    return doc.render()


# Statements


@dataclass
class StatementLine:
    at: datetime
    reference: str
    description: str
    type_label: str
    money_in: int
    money_out: int
    balance: int


@dataclass
class Statement:
    account_label: str
    masked_account: str | None
    start: date
    end: date
    opening_minor: int
    closing_minor: int
    total_in_minor: int
    total_out_minor: int
    lines: list[StatementLine]
    holder: str
    is_test: bool


def _ledger_for_statement(
    session: Session, user: User, account: str
) -> tuple[LedgerAccount | None, str, str | None]:
    """The ledger account behind "salary" or "wallet:<id>", and its label; 404 if not theirs."""
    if account == "salary":
        salary = session.scalar(select(SalaryAccount).where(SalaryAccount.user_id == user.id))
        if salary is None or salary.status not in {"active", "suspended"}:
            raise AppError("ACCOUNT_NOT_FOUND", "You don't have an active salary account yet.", 404)
        ledger = (
            session.get(LedgerAccount, salary.ledger_account_id)
            if salary.ledger_account_id
            else None
        )
        return ledger, "Salary account", masked(salary.account_number)
    if account.startswith("wallet:"):
        try:
            wallet_id = UUID(account.removeprefix("wallet:"))
        except ValueError:
            wallet_id = None
        wallet = (
            session.scalar(select(Wallet).where(Wallet.id == wallet_id, Wallet.user_id == user.id))
            if wallet_id
            else None
        )
        if wallet is None:
            raise AppError("ACCOUNT_NOT_FOUND", "Wallet not found.", 404)
        ledger = session.get(LedgerAccount, wallet.ledger_account_id)
        return ledger, f"{wallet.name} wallet", None
    raise AppError(
        "VALIDATION_ERROR",
        "Choose the salary account or a wallet.",
        422,
        fields={"account": "Invalid"},
    )


def check_range(start: date, end: date, today: date) -> None:
    settings = get_settings()
    if start > end or end > today or (end - start).days + 1 > settings.statement_max_days:
        raise AppError(
            "STATEMENT_RANGE_INVALID",
            "Choose a date range of up to 12 months, ending today or earlier.",
            422,
            details={"max_days": settings.statement_max_days},
        )


def build_statement(
    session: Session, user: User, account: str, start: date, end: date
) -> Statement:
    today = datetime.now(LAGOS).date()
    check_range(start, end, today)
    ledger, label, masked_number = _ledger_for_statement(session, user, account)
    lo, hi = bounds(start, end)
    assert lo is not None and hi is not None
    lines: list[StatementLine] = []
    opening = balance = 0
    total_in = total_out = 0
    if ledger is not None:
        limit = get_settings().statement_max_lines
        rows = session.execute(
            select(LedgerEntry, LedgerJournal, Transaction)
            .join(LedgerJournal, LedgerJournal.id == LedgerEntry.journal_id)
            .outerjoin(Transaction, Transaction.id == LedgerJournal.transaction_id)
            .where(
                LedgerEntry.account_id == ledger.id,
                LedgerEntry.created_at >= lo,
                LedgerEntry.created_at < hi,
            )
            .order_by(LedgerEntry.created_at, LedgerEntry.id)
            .limit(limit + 1)
        ).all()
        if len(rows) > limit:
            raise AppError(
                "STATEMENT_TOO_LARGE",
                "This statement has too many transactions. Choose a shorter date range.",
                422,
                details={"max_lines": limit},
            )
        opening = balance = get_balance_at(session, ledger.id, lo)
        normal = entry_side(ledger.normal_side)
        for entry, journal, transaction in rows:
            increases = entry.side == normal
            balance += entry.amount_minor if increases else -entry.amount_minor
            total_in += entry.amount_minor if increases else 0
            total_out += 0 if increases else entry.amount_minor
            lines.append(
                StatementLine(
                    at=entry.created_at,
                    reference=transaction.reference
                    if transaction
                    else f"PS-JRN-{journal.id.hex[:12].upper()}",
                    description=transaction.description if transaction else journal.description,
                    type_label=LABELS.get(transaction.type, transaction.type)
                    if transaction
                    else journal.kind.title(),
                    money_in=entry.amount_minor if increases else 0,
                    money_out=0 if increases else entry.amount_minor,
                    balance=balance,
                )
            )
    salary = session.scalar(select(SalaryAccount).where(SalaryAccount.user_id == user.id))
    return Statement(
        account_label=label,
        masked_account=masked_number,
        start=start,
        end=end,
        opening_minor=opening,
        closing_minor=balance,
        total_in_minor=total_in,
        total_out_minor=total_out,
        lines=lines,
        holder=" ".join(part for part in (user.first_name, user.last_name) if part) or user.email,
        is_test=bool(salary and salary.is_test),
    )


def _safe_cell(value: str) -> str:
    """Neutralise spreadsheet formulas in free text (CSV injection)."""
    return f"'{value}" if value[:1] in {"=", "+", "-", "@", "\t", "\r"} else value


def statement_csv(statement: Statement) -> bytes:
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["PaySplit statement"])
    writer.writerow(["Account", statement.account_label, statement.masked_account or ""])
    writer.writerow(["Account holder", _safe_cell(statement.holder)])
    writer.writerow(
        ["Period", statement.start.isoformat(), statement.end.isoformat(), "Africa/Lagos (WAT)"]
    )
    writer.writerow(["Opening balance (NGN)", plain_amount(statement.opening_minor)])
    writer.writerow(["Closing balance (NGN)", plain_amount(statement.closing_minor)])
    writer.writerow([])
    writer.writerow(
        [
            "Date (WAT)",
            "Reference",
            "Description",
            "Type",
            "Money in (NGN)",
            "Money out (NGN)",
            "Balance (NGN)",
        ]
    )
    for line in statement.lines:
        writer.writerow(
            [
                line.at.astimezone(LAGOS).strftime("%Y-%m-%d %H:%M"),
                _safe_cell(line.reference),
                _safe_cell(line.description),
                line.type_label,
                plain_amount(line.money_in) if line.money_in else "",
                plain_amount(line.money_out) if line.money_out else "",
                plain_amount(line.balance),
            ]
        )
    # A BOM so spreadsheet apps read UTF-8 names correctly.
    return ("﻿" + buffer.getvalue()).encode("utf-8")


def statement_pdf(statement: Statement) -> bytes:
    doc = PdfDocument(f"PaySplit statement {statement.start} to {statement.end}")
    left, right = 40, 555
    columns = [
        (left, "Date (WAT)", "left"),
        (128, "Reference", "left"),
        (232, "Description", "left"),
        (440, "In", "right"),
        (495, "Out", "right"),
        (right, "Balance", "right"),
    ]

    def header(y: float) -> float:
        doc.box(left - 4, y - 11, right - left + 8, 16, gray=0.94)
        for x, title, align in columns:
            doc.text(x, y, title, size=8, font="bold", align=align)
        return y + 18

    y = 60.0
    if statement.is_test:
        doc.text(left, y, "TEST MODE - NO REAL MONEY MOVED", size=9, font="bold")
        y += 18
    doc.text(left, y, "PaySplit statement", size=18, font="bold")
    y += 22
    account = statement.account_label + (
        f"  {statement.masked_account}" if statement.masked_account else ""
    )
    for text in (
        f"{statement.holder} · {account}",
        f"{statement.start:%d %b %Y} to {statement.end:%d %b %Y} · Times in West Africa Time (WAT)",
        f"Opening balance {naira(statement.opening_minor)}   "
        f"Money in {naira(statement.total_in_minor)}   "
        f"Money out {naira(statement.total_out_minor)}   "
        f"Closing balance {naira(statement.closing_minor)}",
    ):
        doc.text(left, y, text, size=9, gray=0.25)
        y += 14
    y = header(y + 14)
    if not statement.lines:
        doc.text(left, y + 4, "No transactions in this period.", size=9, gray=0.4)
    for line in statement.lines:
        if y > PAGE_HEIGHT - 60:
            doc.new_page()
            y = header(50)
        description = (
            line.description if len(line.description) <= 44 else line.description[:43] + "…"
        )
        doc.text(left, y, line.at.astimezone(LAGOS).strftime("%d %b %Y %H:%M"), size=8)
        doc.text(128, y, line.reference, size=7, font="mono")
        doc.text(232, y, description, size=8)
        if line.money_in:
            doc.text(440, y, naira(line.money_in, symbol=""), size=8, align="right")
        if line.money_out:
            doc.text(495, y, naira(line.money_out, symbol=""), size=8, align="right")
        doc.text(right, y, naira(line.balance, symbol=""), size=8, align="right")
        doc.rule(left, y + 5, right, gray=0.9)
        y += 16
    doc.text(
        left,
        PAGE_HEIGHT - 30,
        f"Generated {wat(datetime.now(UTC))}. Amounts in NGN.",
        size=7,
        gray=0.5,
    )
    return doc.render()
