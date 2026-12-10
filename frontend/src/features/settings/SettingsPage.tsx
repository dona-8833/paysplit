import { PageHeader } from "@/components/layout/AppShell"
import { KycStatusCard } from "@/features/onboarding/components/KycStatusCard"
import { ExpectedSalary, SalaryDayForm } from "@/features/salary-account/components/SalarySchedule"
import { AccountSidebar } from "./components/AccountSidebar"
import { NotificationSettings } from "./components/NotificationSettings"
import { ProfileCard } from "./components/ProfileCard"
import { ProfileForm } from "./components/ProfileForm"
import { SecuritySection } from "./components/SecuritySection"
import { SettingsPanel, SettingsSection } from "./components/SettingsSection"

/** Profile, salary details, notification preferences and security. */
export function SettingsPage() {
  return (
    <div className="flex w-full max-w-[1440px] flex-col">
      <PageHeader title="Profile & Setting" breadcrumbs={[{ label: "Dashboard", to: "/dashboard" }, { label: "Profile & Setting" }]} />
      <div className="px-2 md:px-5">
        <div className="grid items-start gap-4 rounded-[32px] border border-[#e4e4e4] bg-[#fff] p-2 md:p-[15px] xl:grid-cols-[420px_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-[9px]">
            <ProfileCard />
            <KycStatusCard compact />
            <AccountSidebar />
          </div>
          <SettingsPanel>
            <ProfileForm />
            <SettingsSection title="Salary schedule" anchor="salary-schedule" cardClassName="flex flex-col gap-4">
              <SalaryDayForm />
              <ExpectedSalary />
            </SettingsSection>
            <NotificationSettings />
            <SecuritySection />
          </SettingsPanel>
        </div>
      </div>
    </div>
  )
}
