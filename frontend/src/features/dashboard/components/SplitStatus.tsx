import { useState } from "react"

import { LockedAction } from "@/components/common/LockedAction"
import { MoneyText } from "@/components/common/MoneyText"
import { useCapability, type CapabilityState } from "@/features/onboarding/hooks"
import { CycleBadge, EstimateHint } from "@/features/salary-account/components/SalarySchedule"
import { RunNowModal } from "@/features/splits/components/RunNowModal"
import { runNowReason } from "@/features/splits/format"
import { formatDate } from "@/lib/format"

import type { DashboardSummary } from "../types"

/** Run Now from the summary: shown when allowed, explained when blocked, hidden when there's nothing to split. */
function RunNow({ runNow }: { runNow: DashboardSummary["run_now"] }) {
  const [open, setOpen] = useState(false)
  const capability = useCapability("run_split_now")
  if (capability.allowed && !runNow.allowed && runNow.reason_code === "NO_UNALLOCATED_FUNDS") return null

  // Onboarding blocks first (with its own "How to unlock"); then the server's reason.
  const state: CapabilityState | undefined =
    capability.allowed && !runNow.allowed
      ? {
          allowed: false,
          message: runNowReason(runNow.reason_code, runNow.message),
          reasonCode: runNow.reason_code,
          unlockStep: null,
          isLoading: false,
        }
      : undefined

  return (
    <div id="run-now" className="flex flex-col items-start gap-2">
      {runNow.allowed && runNow.unallocated_minor > 0 && (
        <p className="text-sm leading-5 text-[#171918]">
          <MoneyText minor={runNow.unallocated_minor} className="font-semibold" /> ready to split
        </p>
      )}
      <LockedAction action="run_split_now" state={state}>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex h-11 items-center justify-center gap-2 rounded-[12px] border border-blue-500 bg-[#fff] px-4 text-sm leading-5 text-blue-500 transition-colors hover:bg-[#eaf6ff]"
        >
          <img src="/images/destinations/refresh-blue.svg" alt="" width={16} height={16} className="block size-4" />
          Run Now
        </button>
      </LockedAction>
      <RunNowModal open={open} onClose={() => setOpen(false)} />
    </div>
  )
}

/** Expected salary and split dates (always estimates) and Run Now. */
export function SplitStatus({ summary }: { summary: DashboardSummary }) {
  const { schedule, run_now: runNow } = summary

  return (
    <section aria-labelledby="split-status-title" className="flex flex-wrap items-start justify-between gap-5 rounded-[24px] border border-[#e4e4e4] bg-[#fff] p-5 font-inter">
      <div className="flex flex-col gap-2">
        <h2 id="split-status-title" className="text-lg leading-[22px] text-[#171918]">
          Salary and splits
        </h2>
        <p className="flex flex-wrap items-center gap-1 text-sm leading-5 text-[#555653]">
          Expected next salary:{" "}
          <span className="text-[#171918]">
            {schedule.next_expected_salary_date ? formatDate(schedule.next_expected_salary_date) : "Set your salary day"}
          </span>
          {schedule.next_expected_salary_date && <EstimateHint />}
          <CycleBadge schedule={schedule} />
        </p>
        <p className="flex flex-wrap items-center gap-1 text-sm leading-5 text-[#555653]">
          Expected next split:{" "}
          <span className="text-[#171918]">{schedule.next_expected_split_date ? formatDate(schedule.next_expected_split_date) : "—"}</span>
          {schedule.next_expected_split_date && <EstimateHint />}
        </p>
      </div>
      <RunNow runNow={runNow} />
    </section>
  )
}
