import { useCallback, useMemo, useState, type ReactNode } from "react"
import { useSearchParams } from "react-router"

import { useFirstName } from "@/features/auth/hooks"
import { KYC_STATUS_TEXT, unlockPhrase } from "@/features/onboarding/copy"
import { useOnboarding, useTimeZone } from "@/features/onboarding/hooks"
import type { Onboarding } from "@/features/onboarding/types"
import type { SalaryAccountStatus, SalarySchedule } from "@/features/salary-account/types"
import { StatementModal } from "@/features/transactions/components/StatementModal"
import { formatDate, previousMonthName } from "@/lib/format"

import { AttentionList } from "./components/AttentionList"
import { CashFlowChart } from "./components/CashFlowChart"
import { DashboardHero, SalaryAccountHero } from "./components/DashboardHero"
import { OnboardingCard } from "./components/Onboarding"
import { OverviewCards } from "./components/OverviewCards"
import { PeriodSelector } from "./components/PeriodSelector"
import { RecentActivity } from "./components/RecentActivity"
import { SalaryPartition } from "./components/SalaryPartition"
import { SectionError, SectionSkeleton } from "./components/SectionState"
import { SplitStatus } from "./components/SplitStatus"
import { WalletsPanel } from "./components/WalletsPanel"
import { isPeriodReady, periodFromParams, useDashboardSummary } from "./hooks"
import type { DashboardPeriodQuery, DashboardSummary } from "./types"

const ACCOUNT_TEXT: Partial<Record<SalaryAccountStatus, string>> = {
  pending: "Your salary account is being opened. This usually takes a few minutes.",
  failed: "Your salary account needs attention. Open it to see what to do.",
  suspended: "Your salary account is suspended. Contact support to restore it.",
}

/** One line about this month's salary; awaited is never worded as a success. */
function scheduleText(schedule: SalarySchedule | undefined) {
  const date = schedule?.next_expected_salary_date
  if (!schedule || !date) return null
  if (schedule.cycle_status === "awaited") return `Salary for ${previousMonthName(date)} hasn't arrived yet.`
  if (schedule.cycle_status === "received") return "Salary received."
  return `Next expected salary: ${formatDate(date)} (estimate).`
}

/** Hero notification slides, from the user's real onboarding, account and schedule state. */
function notificationMessages(
  onboarding: Onboarding | undefined,
  accountStatus: SalaryAccountStatus | undefined,
  schedule: SalarySchedule | undefined,
): string[] {
  if (!onboarding) return ["Loading your updates…"]
  const messages = []
  const accountText = accountStatus && ACCOUNT_TEXT[accountStatus]
  if (accountText) messages.push(accountText)
  const salaryText = scheduleText(schedule)
  if (salaryText) messages.push(salaryText)
  if (onboarding.is_complete) return messages.length ? messages : ["You're all set. Split updates will appear here."]
  if (onboarding.next_step) messages.unshift(`Next step: ${unlockPhrase(onboarding.next_step).toLowerCase()}.`)
  messages.push(KYC_STATUS_TEXT[onboarding.kyc_status])
  return messages
}

type SummarySectionProps = {
  query: ReturnType<typeof useDashboardSummary>
  /** What the section shows, for its loading and error text, e.g. "your totals". */
  what: string
  lines?: number
  className?: string
  children: (summary: DashboardSummary) => ReactNode
}

/** Renders a dashboard section from the summary, or its own skeleton or inline retry. */
function SummarySection({ query, what, lines, className, children }: SummarySectionProps) {
  if (query.data) return <>{children(query.data)}</>
  if (query.isError) return <SectionError what={what} onRetry={() => void query.refetch()} className={className} />
  if (query.isPending && query.fetchStatus === "idle") return null
  return <SectionSkeleton label={`Loading ${what}`} lines={lines} className={className} />
}

/**
 * FR-21: the signed-in home. Every figure comes from GET /dashboard/summary for the period in the
 * URL (?period=); sections load and fail on their own. Reachable while onboarding is incomplete.
 */
export function DashboardPage() {
  const firstName = useFirstName()
  const onboarding = useOnboarding()
  const timeZone = useTimeZone() ?? "Africa/Lagos"
  const [params, setParams] = useSearchParams()
  const period = useMemo(() => periodFromParams(params), [params])
  const query = useDashboardSummary(period)
  const [statementOpen, setStatementOpen] = useState(false)
  // Keep showing the last good figures while a custom range is half-entered.
  const ready = isPeriodReady(period)

  const setPeriod = useCallback(
    (next: DashboardPeriodQuery) =>
      setParams(
        (current) => {
          const updated = new URLSearchParams(current)
          updated.set("period", next.key)
          updated.delete("from")
          updated.delete("to")
          if (next.key === "custom") {
            if (next.from) updated.set("from", next.from)
            if (next.to) updated.set("to", next.to)
          }
          return updated
        },
        { replace: true },
      ),
    [setParams],
  )

  const summary = query.data

  return (
    <div className="flex w-full flex-col items-center">
      <DashboardHero
        firstName={firstName}
        notifications={notificationMessages(onboarding.data, summary?.salary_account.status, summary?.schedule)}
        onDownloadStatement={() => setStatementOpen(true)}
      />

      <div className="flex w-full max-w-[1440px] flex-col gap-5 px-4 md:px-9">
        <OnboardingCard />

        <div className="flex flex-wrap items-end justify-between gap-4 pt-5">
          <h2 className="font-arimo text-2xl leading-8 text-[#000]">Overview</h2>
          <PeriodSelector value={period} onChange={setPeriod} />
        </div>
        {!ready && summary === undefined && (
          <p className="text-sm text-[#555653]">Choose a start and end date to see your totals.</p>
        )}

        <div className="grid gap-5 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)] xl:items-start">
          <SummarySection query={query} what="your salary account" lines={4}>
            {(data) => <SalaryAccountHero account={data.salary_account} balances={data.balances} />}
          </SummarySection>
          <SummarySection query={query} what="your totals" lines={4}>
            {(data) => <OverviewCards summary={data} />}
          </SummarySection>
        </div>

        <SummarySection query={query} what="what needs your attention" lines={2}>
          {(data) => <AttentionList items={data.attention} />}
        </SummarySection>

        <SummarySection query={query} what="your salary schedule" lines={2}>
          {(data) => <SplitStatus summary={data} />}
        </SummarySection>

        <div className="grid gap-x-[17px] gap-y-4 rounded-[32px] border border-[#e4e4e4] bg-[#fff] p-4 md:-mx-[17px] xl:grid-cols-[minmax(0,1fr)_420px] xl:pl-[17px]">
          <SummarySection query={query} what="your cash flow" lines={6}>
            {(data) => <CashFlowChart flow={data.monthly_flow} />}
          </SummarySection>
          <SummarySection query={query} what="your last split" lines={4}>
            {(data) => <SalaryPartition execution={data.last_execution} timeZone={timeZone} />}
          </SummarySection>
          <SummarySection query={query} what="your recent activity" lines={5}>
            {(data) => <RecentActivity splits={data.recent_splits} transactions={data.recent_transactions} timeZone={timeZone} />}
          </SummarySection>
          <SummarySection query={query} what="your wallets" lines={4}>
            {(data) => <WalletsPanel wallets={data.wallets} />}
          </SummarySection>
        </div>
      </div>

      <StatementModal open={statementOpen} onClose={() => setStatementOpen(false)} />
    </div>
  )
}
