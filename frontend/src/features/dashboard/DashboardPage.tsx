import { useFirstName } from "@/features/auth/hooks"
import { downloadCsv } from "@/lib/csv"
import { KYC_STATUS_TEXT, unlockPhrase } from "@/features/onboarding/copy"
import { useOnboarding } from "@/features/onboarding/hooks"
import type { Onboarding } from "@/features/onboarding/types"
import { CashFlowChart } from "./components/CashFlowChart"
import { DashboardHero } from "./components/DashboardHero"
import { OnboardingCard } from "./components/Onboarding"
import { OverviewCards } from "./components/OverviewCards"
import { RecentActivity } from "./components/RecentActivity"
import { SalaryPartition } from "./components/SalaryPartition"
import { WalletsPanel } from "./components/WalletsPanel"
import { EMPTY_DASHBOARD, type Activity } from "./data"

function downloadActivityCsv(activities: Activity[]) {
  downloadCsv("paysplit-activity.csv", [
    ["Destination", "Type", "Category", "Date", "Status", "Amount (NGN)"],
    ...activities.map((activity) => [
      activity.destination,
      activity.kind,
      activity.category,
      activity.date,
      activity.status,
      String(activity.amount),
    ]),
  ])
}

/** Hero notification slides, from the user's real onboarding state. */
function notificationMessages(onboarding: Onboarding | undefined): string[] {
  if (!onboarding) return ["Loading your updates…"]
  if (onboarding.is_complete) return ["You're all set. Split updates will appear here."]
  const messages = []
  if (onboarding.next_step) messages.push(`Next step: ${unlockPhrase(onboarding.next_step).toLowerCase()}.`)
  messages.push(KYC_STATUS_TEXT[onboarding.kyc_status])
  return messages
}

/**
 * Signed-in home. FR-02: reachable while onboarding is incomplete; the onboarding card shows
 * what's left. Figures stay empty until the accounts and splits APIs are wired (no placeholder numbers).
 */
export function DashboardPage() {
  const firstName = useFirstName()
  const onboarding = useOnboarding()
  const data = EMPTY_DASHBOARD

  return (
    <div className="flex w-full flex-col items-center">
      <DashboardHero
        firstName={firstName}
        notifications={notificationMessages(onboarding.data)}
        onExport={() => downloadActivityCsv(data.activities)}
      />

      <div className="flex w-full max-w-[1440px] flex-col px-4 md:px-9">
        <OnboardingCard />

        <div className="pt-10">
          <OverviewCards data={data} />
        </div>

        <div className="mt-5 grid gap-x-[17px] gap-y-4 rounded-[32px] border border-[#e4e4e4] bg-[#fff] p-4 md:-mx-[17px] xl:grid-cols-[minmax(0,1fr)_420px] xl:pl-[17px]">
          <CashFlowChart cashFlow={data.cashFlow} />
          <SalaryPartition partition={data.partition} />
          <RecentActivity activities={data.activities} total={data.totalActivities} />
          <WalletsPanel wallets={data.walletList} />
        </div>
      </div>
    </div>
  )
}
