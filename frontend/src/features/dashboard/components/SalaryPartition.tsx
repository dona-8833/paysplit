import { Link } from "react-router"

import { formatNaira } from "@/lib/format"
import type { DashboardData } from "../data"

const RADIUS = 88
const STROKE = 13
const CIRCUMFERENCE = 2 * Math.PI * RADIUS
/** Gap between arc segments, in px along the ring (round caps eat into it). */
const GAP = 4 + STROKE

type Segment = { value: number; color: string }

/** Ring of arcs starting at 12 o'clock, clockwise, each proportional to its value. */
function Donut({ segments }: { segments: Segment[] }) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0)
  const visible = segments.filter((segment) => segment.value > 0)
  let offset = 0

  return (
    <svg width={196} height={196} viewBox="0 0 196 196" aria-hidden="true" className="absolute inset-0 -rotate-90">
      {total === 0 || visible.length < 2 ? (
        <circle cx={98} cy={98} r={RADIUS} fill="none" strokeWidth={STROKE} stroke={visible[0]?.color ?? "#e4e4e4"} />
      ) : (
        visible.map((segment) => {
          const length = (segment.value / total) * CIRCUMFERENCE
          const arc = (
            <circle
              key={segment.color}
              cx={98}
              cy={98}
              r={RADIUS}
              fill="none"
              stroke={segment.color}
              strokeWidth={STROKE}
              strokeLinecap="round"
              strokeDasharray={`${Math.max(length - GAP, 0.01)} ${CIRCUMFERENCE}`}
              strokeDashoffset={-(offset + GAP / 2)}
            />
          )
          offset += length
          return arc
        })
      )}
    </svg>
  )
}

type PartitionItemProps = { amount: number; label: string; color: string; to: string }

function PartitionItem({ amount, label, color, to }: PartitionItemProps) {
  return (
    <Link to={to} className="group flex min-w-0 flex-1 items-center gap-[10px] rounded-[8px] py-px pr-2 hover:bg-[#f9f9f9]">
      <span className="h-[38px] w-1 shrink-0 rounded-[2px]" style={{ backgroundColor: color }} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-lg leading-[22px] font-medium text-[#171918]">{amount ? formatNaira(amount) : "₦0.0"}</span>
        <span className="text-xs leading-[15px] text-[#555653]">{label}</span>
      </span>
      <img
        src="/images/dashboard/chevron-right-sm.svg"
        alt=""
        width={20}
        height={20}
        className="block size-5 transition-transform group-hover:translate-x-0.5"
      />
    </Link>
  )
}

type SalaryPartitionProps = { partition: DashboardData["partition"] }

export function SalaryPartition({ partition }: SalaryPartitionProps) {
  const total = partition.remaining + partition.wallets + partition.beneficiaries
  const leftPercent = total ? `${Math.round((partition.remaining / total) * 100)}%` : "-%"

  return (
    <section
      aria-labelledby="partition-title"
      className="flex flex-col rounded-[24px] border border-[#e4e4e4] bg-[#f9f9f9] p-[7px] pt-0"
    >
      <div className="flex h-[57px] items-center justify-between px-5">
        <h2 id="partition-title" className="text-lg leading-[22px] text-[#171918]">
          Salary Partition
        </h2>
        <Link to="/split-rules" className="flex items-center gap-[6px] text-base leading-5 text-blue-500 hover:underline">
          See rules
          <img src="/images/dashboard/chevron-right-blue.svg" alt="" width={20} height={20} className="block size-5" />
        </Link>
      </div>
      <div className="flex flex-col items-center rounded-[20px] border border-[#e4e4e4] bg-[#fff] px-[19px] pt-[81px] pb-[19px]">
        <div className="relative size-[196px]">
          <Donut
            segments={[
              { value: partition.beneficiaries, color: "#171918" },
              { value: partition.remaining, color: "#e4e4e4" },
              { value: partition.wallets, color: "#33a7f5" },
            ]}
          />
          <div className="absolute inset-[24px] flex flex-col items-center justify-center rounded-full bg-[#fff] shadow-[0_2px_12px_rgb(0_0_0/3%)]">
            <div className="absolute inset-0 rounded-full border border-dashed border-[#d9d9d9]" />
            <span className="text-[10px] leading-3 text-[#171918]">Salary Remaining</span>
            <span className="mt-[9px] text-[22px] leading-[27px] font-semibold text-[#171918]">
              {partition.remaining ? formatNaira(partition.remaining) : "₦0.0"}
            </span>
            <span className="mt-[9px] text-[10px] leading-3 text-[#11b01e]">{leftPercent} Left</span>
          </div>
        </div>
        <div className="mt-[58px] flex w-full gap-6">
          <PartitionItem amount={partition.wallets} label="Wallets" color="#33a7f5" to="/wallet" />
          <PartitionItem amount={partition.beneficiaries} label="Beneficiaries" color="#171918" to="/wallet" />
        </div>
      </div>
    </section>
  )
}
