import { useState } from "react"

import { useProfile } from "@/lib/profile"
import { downloadCsv } from "@/lib/csv"
import { useOnboardingProgress } from "@/lib/onboarding-progress"
import { CashFlowChart } from "./components/CashFlowChart"
import { DashboardHero } from "./components/DashboardHero"
import { OnboardingBanner, OnboardingDialog } from "./components/Onboarding"
import { OverviewCards } from "./components/OverviewCards"
import { RecentActivity } from "./components/RecentActivity"
import { SalaryPartition } from "./components/SalaryPartition"
import { WalletsPanel } from "./components/WalletsPanel"
import { EMPTY_DASHBOARD, NOTIFICATIONS, POPULATED_DASHBOARD, type Activity } from "./data"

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

/** Signed-in home: salary balance, split overview, cash flow, partition, activity and wallets. */
export function DashboardPage() {
  const progress = useOnboardingProgress()
  const profile = useProfile()
  const [onboardingOpen, setOnboardingOpen] = useState(false)
  const onboarded = progress.kyc && progress.setup
  const data = progress.setup ? POPULATED_DASHBOARD : EMPTY_DASHBOARD

  return (
    <div className="flex w-full flex-col items-center">
      <DashboardHero
        firstName={profile.firstName}
        notifications={onboarded ? NOTIFICATIONS.populated : NOTIFICATIONS.empty}
        onExport={() => downloadActivityCsv(data.activities)}
      />

      <div className="flex w-full max-w-[1440px] flex-col px-4 md:px-9">
        {!onboarded && (
          <>
            <OnboardingBanner onOpen={() => setOnboardingOpen(true)} />
            <OnboardingDialog open={onboardingOpen} onClose={() => setOnboardingOpen(false)} progress={progress} />
          </>
        )}

        <div className={onboarded ? "pt-5" : "pt-10"}>
          <OverviewCards data={data} />
        </div>

        <div className="mt-5 grid gap-x-[17px] gap-y-4 rounded-[32px] border border-[#e4e4e4] bg-[#fff] p-4 md:-mx-[17px] xl:grid-cols-[minmax(0,1fr)_420px] xl:pl-[17px]">
          <CashFlowChart key={progress.setup ? "populated" : "empty"} cashFlow={data.cashFlow} />
          <SalaryPartition partition={data.partition} />
          <RecentActivity activities={data.activities} total={data.totalActivities} />
          <WalletsPanel wallets={data.walletList} />
        </div>
      </div>
    </div>
  )
}
