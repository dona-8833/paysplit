from calendar import monthrange
from dataclasses import dataclass
from datetime import date, datetime, timedelta


@dataclass(frozen=True)
class SalarySchedule:
    next_expected_salary_date: date
    current_cycle_expected_date: date
    cycle_status: str
    next_expected_split_date: date


def expected_date_for_month(year: int, month: int, day: int) -> date:
    return date(year, month, min(day, monthrange(year, month)[1]))


def compute(
    today: date, day: int, last_confirmed_salary_at: datetime | None, early_window_days: int
) -> SalarySchedule:
    current = expected_date_for_month(today.year, today.month, day)
    received = bool(
        last_confirmed_salary_at
        and current - timedelta(days=early_window_days) <= last_confirmed_salary_at.date() <= today
    )
    if received:
        cycle_status = "received"
        next_month = 1 if today.month == 12 else today.month + 1
        next_year = today.year + 1 if today.month == 12 else today.year
        next_expected = expected_date_for_month(next_year, next_month, day)
    elif today > current:
        cycle_status = "awaited"
        next_month = 1 if today.month == 12 else today.month + 1
        next_year = today.year + 1 if today.month == 12 else today.year
        next_expected = expected_date_for_month(next_year, next_month, day)
    else:
        cycle_status, next_expected = "upcoming", current
    # Estimate only; salary confirmation, never this schedule, starts money movement.
    return SalarySchedule(next_expected, current, cycle_status, next_expected)
