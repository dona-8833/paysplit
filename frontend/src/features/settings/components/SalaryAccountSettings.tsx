import { AccountDetailsCard } from "@/components/common/AccountDetailsCard"
import { SalaryAccountView } from "@/features/salary-account/components/SalaryAccountView"
import { ExpectedSalary, SalaryDayForm } from "@/features/salary-account/components/SalarySchedule"
import { ShareAccount } from "@/features/salary-account/components/ShareAccount"
import { TestAccountBadge, TestModeHint } from "@/features/salary-account/components/TestMode"
import { useSalaryAccount } from "@/features/salary-account/hooks"
import { shareText, type SalaryAccount } from "@/features/salary-account/types"
import { formatDate } from "@/lib/format"

import { SettingsPanel, SettingsSection } from "./SettingsSection"

const HELP = "Give these details to your employer or payroll team. They stay the same every month."

/** /settings/salary-account: the account's details (or its state and next step) and the salary day. */
export function SalaryAccountSettings() {
  const account = useSalaryAccount()
  const data = account.capability.allowed ? account.data : undefined

  return (
    <SettingsPanel>
      <SettingsSection title="Salary account" cardClassName="flex flex-col gap-4 px-5 py-[18px]">
        {data?.status === "active" && data.account_number ? (
          <ActiveDetails account={data} accountNumber={data.account_number} />
        ) : data?.status === "closed" ? (
          <p className="font-inter text-sm leading-5 text-ink-700">This salary account is closed.</p>
        ) : (
          // Locked, loading, failed to load, not requested, opening, failed or suspended (FR-07).
          <SalaryAccountView />
        )}
      </SettingsSection>
      <SettingsSection title="Salary schedule" anchor="salary-schedule" cardClassName="flex flex-col gap-4 px-5 py-[18px]">
        <SalaryDayForm confirmChange />
        <ExpectedSalary />
      </SettingsSection>
    </SettingsPanel>
  )
}

function ActiveDetails({ account, accountNumber }: { account: SalaryAccount; accountNumber: string }) {
  const text = account.share_text ?? shareText(account)
  return (
    <div className="flex flex-col gap-4 font-inter">
      <p className="text-sm leading-5 text-ink-600">{HELP}</p>
      <AccountDetailsCard
        accountNumber={accountNumber}
        details={[
          {
            label: "Account Name:",
            value: account.account_name ?? "",
            copy: { value: account.account_name ?? "", label: "account name" },
          },
          {
            label: "Bank Name:",
            value: (
              <span className="inline-flex flex-wrap items-center gap-2">
                {account.bank_name ?? ""}
                {account.is_test && <TestAccountBadge />}
              </span>
            ),
            copy: { value: account.bank_name ?? "", label: "bank name" },
          },
        ]}
      />
      {account.provisioned_at && (
        <p className="text-sm leading-5 text-ink-600">Opened on {formatDate(account.provisioned_at, { timeZone: "Africa/Lagos" })}</p>
      )}
      {account.is_test && <TestModeHint />}
      {text && <ShareAccount text={text} />}
    </div>
  )
}
