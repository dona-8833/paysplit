import { useCallback, useMemo, useState, type ReactNode } from "react"
import { useSearchParams } from "react-router"

import { useFirstName } from "@/features/auth/hooks"
import { PaySalaryCard } from "@/features/demo/PaySalaryCard"
import { KYC_STATUS_TEXT, unlockPhrase } from "@/features/onboarding/copy"
import { useOnboarding, useTimeZone } from "@/features/onboarding/hooks"
import { stepPath } from "@/features/onboarding/step-routes"
import { SALARY_SCHEDULE_PATH } from "@/features/settings/sections"
import { useSplitRules } from "@/features/split-rules/hooks"
import { routeFor } from "@/features/transactions/links"
import type { Onboarding } from "@/features/onboarding/types"
import type { SalaryAccountStatus, SalarySchedule } from "@/features/salary-account/types"
import { StatementModal } from "@/features/transactions/components/StatementModal"
import { formatDate, previousMonthName } from "@/lib/format"

import { CashFlowChart } from "./components/CashFlowChart"
import { DashboardHero, SalaryBalance, type HeroNotification } from "./components/DashboardHero"
import { OnboardingCard } from "./components/Onboarding"
import { OverviewCards } from "./components/OverviewCards"
import { PeriodSelector } from "./components/PeriodSelector"
import { RecentActivity } from "./components/RecentActivity"
import { SalaryPartition } from "./components/SalaryPartition"
import { SectionError, SectionSkeleton } from "./components/SectionState"
import { WalletsPanel } from "./components/WalletsPanel"
import { periodRange } from "./format"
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

/**
 * Hero notification slides, from the user's real onboarding, account, schedule and what needs
 * attention; each links to where it's dealt with.
 */
function notificationMessages(onboarding: Onboarding | undefined, summary: DashboardSummary | undefined): HeroNotification[] {
  if (!onboarding) return [{ text: "Loading your updates…", to: "/dashboard" }]
  const messages: HeroNotification[] = []
  if (!onboarding.is_complete && onboarding.next_step) {
    messages.push({
      text: `Welcome to Paysplit. Your next step: ${unlockPhrase(onboarding.next_step).toLowerCase()}.`,
      to: stepPath(onboarding.next_step),
    })
  }
  const accountText = summary && ACCOUNT_TEXT[summary.salary_account.status]
  if (accountText) messages.push({ text: accountText, to: "/salary-account" })
  for (const item of summary?.attention ?? []) {
    if (item.code === "SALARY_ACCOUNT_NOT_READY") continue
    messages.push({ text: item.message, to: routeFor(item.link?.kind, item.link?.id) ?? "/transactions" })
  }
  const salaryText = scheduleText(summary?.schedule)
  if (salaryText) messages.push({ text: salaryText, to: SALARY_SCHEDULE_PATH })
  if (!onboarding.is_complete && onboarding.kyc_status !== "approved") {
    messages.push({ text: KYC_STATUS_TEXT[onboarding.kyc_status], to: "/kyc" })
  }
  return messages.length ? messages : [{ text: "You're all set. Split updates will appear here.", to: "/transactions" }]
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
  const activeRules = useSplitRules("active").data?.length
  const periodControl = (
    <PeriodSelector
      value={period}
      onChange={setPeriod}
      rangeLabel={summary ? periodRange(summary.period.from, summary.period.to) : undefined}
    />
  )

  return (
    <div className="flex w-full flex-col items-center">
      <DashboardHero
        firstName={firstName}
        notifications={notificationMessages(onboarding.data, summary)}
        onDownloadStatement={() => setStatementOpen(true)}
      />

      <div className="flex w-full max-w-[1440px] flex-col gap-5 px-4 pb-10 md:px-9">
        <OnboardingCard />
        <PaySalaryCard />

        <div className="grid grid-cols-[minmax(0,1fr)] gap-5 pt-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,920px)] xl:items-end">
          <SummarySection query={query} what="your salary account" lines={3}>
            {(data) => <SalaryBalance account={data.salary_account} balances={data.balances} />}
          </SummarySection>
          <SummarySection query={query} what="your totals" lines={4}>
            {(data) => <OverviewCards summary={data} activeRules={activeRules} />}
          </SummarySection>
        </div>
        {/* Without figures yet the chart, and the period control in it, isn't shown: offer the dates here. */}
        {!ready && summary === undefined && periodControl}

        <div className="grid grid-cols-[minmax(0,1fr)] gap-x-[17px] gap-y-4 rounded-[32px] border border-[#e4e4e4] bg-[#fff] p-4 md:-mx-[17px] xl:grid-cols-[minmax(0,1fr)_420px] xl:pl-[17px]">
          <SummarySection query={query} what="your cash flow" lines={6}>
            {(data) => <CashFlowChart flow={data.monthly_flow} salaryMinor={data.period_totals.salary_received_minor} period={periodControl} />}
          </SummarySection>
          <SummarySection query={query} what="your salary partition" lines={4}>
            {(data) => <SalaryPartition totals={data.period_totals} />}
          </SummarySection>
          <SummarySection query={query} what="your recent activity" lines={5}>
            {(data) => <RecentActivity transactions={data.recent_transactions} timeZone={timeZone} />}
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
