import { KycStatusCard } from "@/features/onboarding/components/KycStatusCard"

import { CloseAccount } from "../components/CloseAccount"
import { NotificationSettings } from "../components/NotificationSettings"
import { SalaryAccountSettings } from "../components/SalaryAccountSettings"
import { SecuritySection } from "../components/SecuritySection"
import { SettingsPanel, SettingsSection } from "../components/SettingsSection"
import { ProfilePage } from "./ProfilePage"

/** /settings/profile: the full profile page, without the settings nav. */
export function ProfileSettingsPage() {
  return <ProfilePage />
}

/** /settings/verification: the FR-05 status card, with the server's next step. */
export function VerificationSettingsPage() {
  return (
    <SettingsPanel>
      <SettingsSection title="Verification" cardClassName="flex flex-col gap-3 border-0 bg-transparent p-0">
        <p className="px-1 font-inter text-sm leading-5 text-[#727272]">
          Verifying your identity unlocks your salary account and split rules.
        </p>
        <KycStatusCard />
      </SettingsSection>
    </SettingsPanel>
  )
}

/** /settings/salary-account */
export function SalaryAccountSettingsPage() {
  return <SalaryAccountSettings />
}

/** /settings/notifications */
export function NotificationSettingsPage() {
  return <NotificationSettings />
}

/** /settings/security */
export function SecuritySettingsPage() {
  return <SecuritySection />
}

/** /settings/close-account */
export function CloseAccountPage() {
  return <CloseAccount />
}
