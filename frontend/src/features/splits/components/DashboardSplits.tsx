import { Link } from "react-router"

import { MoneyText } from "@/components/common/MoneyText"
import { StatusBadge } from "@/components/common/StatusBadge"
import { useTimeZone } from "@/features/onboarding/hooks"
import { formatDate } from "@/lib/format"

import { executionBadge, executionPath, TRIGGER_LABELS } from "../format"
import { useSplitsOverview } from "../hooks"
import { RunNowButton } from "./RunNowButton"

/** Dashboard (FR-21): salary waiting to be split with Run Now, and the last split with a link to it. */
export function DashboardSplits() {
  const overview = useSplitsOverview()
  const timeZone = useTimeZone()
  const data = overview.data
  const last = data?.last_execution ?? null

  return (
    <section aria-labelledby="splits-card-title" className="grid gap-5 rounded-[24px] border border-[#e4e4e4] bg-[#fff] p-5 md:grid-cols-2">
      <div className="flex flex-col gap-3">
        <h2 id="splits-card-title" className="text-lg leading-[22px] text-[#171918]">
          Salary splits
        </h2>
        {overview.isError ? (
          <p className="text-sm leading-5 text-ink-600">We couldn&apos;t load your splits right now.</p>
        ) : (
          <>
            <p className="text-sm leading-5 text-[#555653]">
              Not split yet:{" "}
              {data ? <MoneyText minor={data.unallocated_minor} className="font-semibold text-[#171918]" /> : "…"}
            </p>
            {data?.next_expected_split_date && (
              <p className="text-sm leading-5 text-[#555653]">
                Next expected split: {formatDate(data.next_expected_split_date)} (estimate)
              </p>
            )}
          </>
        )}
        <RunNowButton className="self-start" />
      </div>

      <div className="flex flex-col gap-2 rounded-[16px] bg-[#f9f9f9] p-4">
        <h3 className="text-sm leading-5 font-medium text-[#555653]">Last split</h3>
        {last ? (
          <>
            <p className="flex flex-wrap items-center gap-2 text-sm leading-5 text-[#171918]">
              {formatDate(last.executed_at, { timeZone })} · {TRIGGER_LABELS[last.trigger] ?? last.trigger}
              <StatusBadge {...executionBadge(last.status)} />
            </p>
            <dl className="grid grid-cols-3 gap-3 text-sm leading-5">
              <div>
                <dt className="text-xs text-[#555653]">To Wallets</dt>
                <dd>
                  <MoneyText minor={last.allocated_wallets_minor} />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#555653]">To Beneficiaries</dt>
                <dd>
                  <MoneyText minor={last.transferred_beneficiaries_minor} />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#555653]">Remaining</dt>
                <dd>
                  <MoneyText minor={last.remaining_minor} />
                </dd>
              </div>
            </dl>
            <Link to={executionPath(last.id)} className="self-start text-sm text-blue-500 hover:underline">
              View split details
            </Link>
          </>
        ) : (
          <p className="text-sm leading-5 text-[#555653]">{data ? "No splits yet." : "…"}</p>
        )}
      </div>
    </section>
  )
}
