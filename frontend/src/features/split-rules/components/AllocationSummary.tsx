import { formatNairaWhole } from "@/lib/format"
import { stripes } from "@/lib/stripes"
import type { AllocationPlan } from "../format"

/** Segment fills in the order rules run, repeating after the sixth (Figma allocation bar). */
const SEGMENT_STYLES = [
  { dot: "#33a7f5", fill: stripes("#33a7f5", "#45b0f6") },
  { dot: "#33f5f1", fill: "#33f5f1" },
  { dot: "#171918", fill: stripes("#121212", "#313c44") },
  { dot: "#0c466d", fill: stripes("#0c466d", "#1b5174") },
  { dot: "#0f3795", fill: stripes("#0f3795", "#2b4990") },
  { dot: "#33a7f5", fill: stripes("#33a7f5", "#45b0f6") },
]

type AllocationSummaryProps = {
  /** The monthly salary baseline (from setup, else the last salary), in kobo; null if neither. A planning
   * estimate: splits use the confirmed salary. */
  salaryMinor: number | null
  plan: AllocationPlan
}

function Figure({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-xs leading-[15px] text-[#555653]">{label}</dt>
      <dd className={className ?? "text-[22px] leading-[27px] text-[#171918]"}>{value}</dd>
    </div>
  )
}

/** Salary baseline, how much the active rules take, and a bar showing each rule's share. */
export function AllocationSummary({ salaryMinor, plan }: AllocationSummaryProps) {
  const { allocated, remainder, percent, segments } = plan
  const salary = salaryMinor ?? 0
  return (
    <section
      aria-label="Salary allocation"
      className="rounded-[24px] bg-[linear-gradient(180deg,#eaf6ff_0%,rgb(234_246_255/0%)_100%)] px-5 pt-[30px] pb-7 sm:px-[30px]"
    >
      <dl className="flex flex-wrap items-start justify-between gap-x-10 gap-y-4">
        <Figure
          label="Monthly Salary Baseline"
          value={salaryMinor === null ? "Not set" : formatNairaWhole(salaryMinor)}
          className="text-[36px] leading-[44px] text-[#171918]"
        />
        <div className="flex gap-10 sm:pt-1">
          <Figure label="Total Allocated" value={formatNairaWhole(allocated)} />
          <Figure
            label="Spend Account Remainder"
            value={formatNairaWhole(remainder)}
            className="text-[22px] leading-[27px] text-[#0f9523]"
          />
        </div>
      </dl>

      <div className="mt-[27px] flex flex-wrap items-center justify-between gap-2 text-sm leading-5">
        <p className="text-[#555653]">
          Allocation Progress:<span className="font-medium text-[#171918]">{percent}% of Salary</span>
        </p>
        <p className="text-[#727272]">{formatNairaWhole(remainder)} unallocated</p>
      </div>

      <div
        role="img"
        aria-label={`${percent}% of salary allocated across ${segments.length} rules`}
        className="mt-[11px] flex h-[26px] w-full overflow-hidden rounded-full bg-[rgb(236_236_236/67%)]"
      >
        {segments.map(({ rule, amount }, index) => (
          <span
            key={rule.id}
            title={`${rule.destination.name}: ${formatNairaWhole(amount)}`}
            className="h-full shrink-0"
            style={{ width: `${salary ? (amount / salary) * 100 : 0}%`, background: SEGMENT_STYLES[index % SEGMENT_STYLES.length].fill }}
          />
        ))}
      </div>

      <ul className="mt-[11px] flex flex-wrap items-center gap-x-[18px] gap-y-2 text-sm leading-5 text-[#171918]">
        {segments.map(({ rule, amount }, index) => (
          <li key={rule.id} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="size-[10px] shrink-0 rounded-full"
              style={{ backgroundColor: SEGMENT_STYLES[index % SEGMENT_STYLES.length].dot }}
            />
            {rule.destination.name}
            <span className="sr-only">: {formatNairaWhole(amount)}</span>
          </li>
        ))}
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="size-[10px] shrink-0 rounded-full bg-[#d7d7d7]" />
          Spend Balance
          <span className="sr-only">: {formatNairaWhole(remainder)}</span>
        </li>
      </ul>
    </section>
  )
}
