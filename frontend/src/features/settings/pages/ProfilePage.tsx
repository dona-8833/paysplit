import { useState } from "react"
import { ArrowRight, ChevronRight } from "lucide-react"
import { Link } from "react-router"

import { AccountDetailsCard } from "@/components/common/AccountDetailsCard"
import { Button } from "@/components/ui/button"
import { SUPPORT_EMAIL } from "@/config/constants"
import { SectionError, SectionSkeleton } from "@/features/dashboard/components/SectionState"
import { walletStyle } from "@/features/destinations/format"
import { WalletTile } from "@/features/destinations/components/WalletTile"
import { useWallets } from "@/features/destinations/hooks"
import { useProfile, useTimeZone } from "@/features/onboarding/hooks"
import { SalaryAccountView } from "@/features/salary-account/components/SalaryAccountView"
import { TestAccountBadge } from "@/features/salary-account/components/TestMode"
import { useSalaryAccount } from "@/features/salary-account/hooks"
import { categoryLabel } from "@/features/transactions/labels"
import { formatNairaWhole } from "@/lib/format"

import { IncomeSourceForm } from "../components/IncomeSourceForm"
import { NotificationChannelTabs } from "../components/NotificationSettings"
import { ProfileCard } from "../components/ProfileCard"
import { ProfileForm } from "../components/ProfileForm"
import { ChangePasswordDialog } from "../components/SecuritySection"
import { SettingsPanel, SettingsSection } from "../components/SettingsSection"
import { settingsPath } from "../sections"

const SUPPORT_HREF = `mailto:${SUPPORT_EMAIL}`
const MAX_WALLETS = 3

/** /settings/profile (Figma "Profile & Setting"): who you are and your money on the left, your settings on the right. */
export function ProfilePage() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[420px_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-[30px]">
        <ProfileCard />
        <SettingsPanel>
          <AccountDetails />
          <WalletsList />
          <SettingsSection title="Here to help" cardClassName="flex flex-col gap-[22px] font-inter">
            <p className="text-sm leading-5 text-[#727272]">
              Questions about your account? Our support team is available around the clock.
            </p>
            <a href={SUPPORT_HREF} className="flex w-fit items-center gap-1 text-sm leading-5 text-blue-500 hover:underline">
              Contact support
              <ArrowRight aria-hidden="true" className="size-3.5" />
            </a>
          </SettingsSection>
        </SettingsPanel>
      </div>
      <SettingsPanel>
        <ProfileForm />
        <IncomeSourceForm />
        <NotificationChannelTabs />
        <SecurityRows />
      </SettingsPanel>
    </div>
  )
}

/** The salary account's details once it's active; otherwise its state and next step. */
function AccountDetails() {
  const account = useSalaryAccount()
  const data = account.capability.allowed ? account.data : undefined
  const active = data?.status === "active" && data.account_number ? data : null
  return (
    <SettingsSection title="Account Details" cardClassName={active ? "border-0 bg-transparent p-0" : "px-5 py-[18px]"}>
      {active ? (
        <AccountDetailsCard
          accountNumber={active.account_number!}
          details={[
            { label: "Account Name:", value: active.account_name ?? "" },
            {
              label: "Bank Name:",
              value: (
                <span className="inline-flex flex-wrap items-center gap-2">
                  {active.bank_name ?? ""}
                  {active.is_test && <TestAccountBadge />}
                </span>
              ),
            },
          ]}
        />
      ) : data?.status === "closed" ? (
        <p className="font-inter text-sm leading-5 text-ink-700">This salary account is closed.</p>
      ) : (
        <SalaryAccountView variant="summary" />
      )}
    </SettingsSection>
  )
}

/** Up to three wallets as tinted, stacked rows, each opening its page. */
function WalletsList() {
  const wallets = useWallets()
  const open = (wallets.data ?? []).filter((wallet) => !wallet.archived_at)
  return (
    <section aria-labelledby="profile-wallets" className="flex flex-col font-inter">
      <div className="flex items-center justify-between px-5 pt-[19px] pb-[17px]">
        <h2 id="profile-wallets" className="text-lg leading-[22px] text-[#171918]">
          Wallets
        </h2>
        {open.length > MAX_WALLETS && (
          <Link to="/wallet" className="text-sm leading-5 text-blue-500 hover:underline">
            View all
          </Link>
        )}
      </div>
      {wallets.isPending ? (
        <SectionSkeleton label="Loading your wallets" lines={3} className="px-3 py-0" />
      ) : wallets.isError ? (
        <SectionError what="your wallets" onRetry={() => void wallets.refetch()} className="px-3 py-0" />
      ) : open.length === 0 ? (
        <div className="flex flex-col items-start gap-2 rounded-[20px] border border-[#e4e4e4] bg-[#fff] p-[14px]">
          <p className="text-sm leading-5 text-[#727272]">You have no wallet yet.</p>
          <Link to="/wallet" className="text-sm leading-5 font-medium text-blue-500 hover:underline">
            Create a wallet
          </Link>
        </div>
      ) : (
        <ul className="flex flex-col">
          {open.slice(0, MAX_WALLETS).map((wallet, index) => {
            const { tint } = walletStyle(wallet)
            return (
              <li key={wallet.id} className={index > 0 ? "-mt-[13px]" : undefined}>
                <Link
                  to={`/wallet/${encodeURIComponent(wallet.id)}`}
                  style={{ backgroundImage: `linear-gradient(180deg, ${tint} 0%, #f9f9f9 100%)` }}
                  className="relative flex items-center justify-between gap-3 rounded-[18px] px-4 pt-[17px] pb-[30px] transition-[filter] hover:brightness-[0.98]"
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <WalletTile wallet={wallet} size={40} className="rounded-[8px]" />
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-base leading-5 font-medium text-[#171918]">{wallet.name}</span>
                      <span className="text-sm leading-5 text-[#555653]">{categoryLabel(wallet.category)}</span>
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1 text-base leading-6 text-[#171918] sm:gap-2 sm:text-xl">
                    {formatNairaWhole(wallet.available_balance_minor)}
                    <ChevronRight aria-hidden="true" className="size-5" />
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/** "24.04.2024": the day as the design writes it, in the user's time zone. */
function dottedDate(value: string, timeZone: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  const parts = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone }).formatToParts(date)
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? ""
  return `${part("day")}.${part("month")}.${part("year")}`
}

/** Password, with links to the rest of the security settings. */
function SecurityRows() {
  const profile = useProfile()
  const timeZone = useTimeZone()
  const [changing, setChanging] = useState(false)
  const changedAt = profile.data?.password_updated_at
  const lastUpdated = changedAt ? dottedDate(changedAt, timeZone ?? "Africa/Lagos") : null
  return (
    <SettingsSection title="Security" cardClassName="flex flex-col gap-4 py-[18px] font-inter">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-base leading-6 text-[#000]">Password</p>
          <p className="text-sm leading-5 text-[#727272]">
            {lastUpdated ? `Last updated ${lastUpdated}` : "Changing it signs you out on your other devices."}
          </p>
        </div>
        <Button
          type="button"
          variant="light-outline"
          className="h-10 rounded-[12px] border-blue-500 px-6 text-blue-500"
          disabled={!profile.data}
          onClick={() => setChanging(true)}
        >
          Change password
        </Button>
      </div>
      <nav aria-label="More settings" className="flex flex-wrap gap-x-5 gap-y-2 border-t border-[#efefef] pt-3 text-sm leading-5">
        <Link to={settingsPath("security")} className="text-blue-500 hover:underline">
          Sign-in email and activity
        </Link>
        <Link to={settingsPath("verification")} className="text-blue-500 hover:underline">
          Identity verification
        </Link>
        <Link to={settingsPath("close-account")} className="text-[#d92d20] hover:underline">
          Close account
        </Link>
      </nav>
      {changing && profile.data && <ChangePasswordDialog email={profile.data.email} onClose={() => setChanging(false)} />}
    </SettingsSection>
  )
}
