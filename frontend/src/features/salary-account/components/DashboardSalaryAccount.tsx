import { useState } from "react"
import { Link } from "react-router"

import { CopyButton } from "@/components/common/CopyButton"
import { LockedAction } from "@/components/common/LockedAction"
import { formatNaira } from "@/lib/format"

import { useSalaryAccount } from "../hooks"
import { ExpectedSalary } from "./SalarySchedule"
import { TestAccountBadge, TestModeHint } from "./TestMode"
import { SalaryAccountView } from "./SalaryAccountView"

/** Dashboard "Salary Account Balance": the balance and account once active, otherwise its state and next step. */
export function DashboardSalaryAccount() {
  const [showBalance, setShowBalance] = useState(true)
  const account = useSalaryAccount()
  const active = account.data?.status === "active" ? account.data : null
  // The balance comes from the salary account itself (kobo in PaySplit's ledger).
  const balance = formatNaira((active?.balance_minor ?? 0) / 100)

  return (
    <div className="flex flex-col xl:pt-[39px]">
      <h2 className="text-base leading-5 text-[#171918]">Salary Account Balance</h2>
      {active?.account_number ? (
        <>
          <div className="mt-[21px] flex items-center gap-4">
            <p className="text-[44px] leading-[54px] font-bold text-[#171918]">{showBalance ? balance : "₦*****"}</p>
            <button
              type="button"
              onClick={() => setShowBalance((value) => !value)}
              aria-label={showBalance ? "Hide balance" : "Show balance"}
              aria-pressed={!showBalance}
              className="flex size-10 items-center justify-center rounded-full transition-colors hover:bg-[#eef2f6]"
            >
              <img src="/images/auth/eye.svg" alt="" width={24} height={24} className="block size-9" />
            </button>
          </div>
          <p className="mt-[10px] flex flex-wrap items-center gap-x-[13px] text-sm leading-5 text-[#555653]">
            <span className="inline-flex flex-wrap items-center gap-2">
              {active.account_number} · {active.bank_name}
              {active.is_test && <TestAccountBadge />}
            </span>
            <CopyButton value={active.account_number} label="account number" className="-my-1" />
            <LockedAction action="view_salary_account" display="compact">
              <Link to="/salary-account" className="text-blue-500 hover:underline">
                View Account Details
              </Link>
            </LockedAction>
          </p>
          {active.is_test && <TestModeHint className="mt-1" />}
        </>
      ) : (
        <SalaryAccountView variant="summary" className="mt-[21px]" />
      )}
      <ExpectedSalary className="mt-3" />
    </div>
  )
}
