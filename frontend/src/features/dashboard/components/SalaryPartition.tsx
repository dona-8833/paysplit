import { Link } from "react-router"

import { formatNairaWhole } from "@/lib/format"

import type { PeriodTotals } from "../types"

const WALLETS = "#33a7f5"
const BENEFICIARIES = "#1a1a1a"
const SIZE = 196
const CENTER = SIZE / 2
const RADIUS = 88
const STROKE = 12
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

/** An arc from 12 o'clock: clockwise, or anticlockwise when mirrored. */
function Arc({ fraction, color, mirrored = false }: { fraction: number; color: string; mirrored?: boolean }) {
  if (fraction <= 0) return null
  // Leave room for the round caps so two arcs never touch.
  const length = Math.max(1, fraction * CIRCUMFERENCE - STROKE)
  return (
    <circle
      cx={CENTER}
      cy={CENTER}
      r={RADIUS}
      fill="none"
      stroke={color}
      strokeWidth={STROKE}
      strokeLinecap="round"
      strokeDasharray={`${length} ${CIRCUMFERENCE}`}
      strokeDashoffset={-STROKE / 2}
      transform={mirrored ? `translate(${SIZE} 0) scale(-1 1) rotate(-90 ${CENTER} ${CENTER})` : `rotate(-90 ${CENTER} ${CENTER})`}
    />
  )
}

function Share({ label, minor, color, to }: { label: string; minor: number; color: string; to: string }) {
  return (
    <Link to={to} className="group flex min-w-0 flex-1 items-center justify-between gap-2 rounded-[8px] py-1 pr-1 hover:bg-[#fafafa]">
      <span className="flex min-w-0 items-stretch gap-3">
        <span aria-hidden="true" className="w-[3px] shrink-0 rounded-full" style={{ background: color }} />
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-lg leading-[22px] font-medium text-[#171918]">{formatNairaWhole(minor)}</span>
          <span className="text-xs leading-4 text-[#555653]">{label}</span>
        </span>
      </span>
      <img src="/images/dashboard/chevron-right.svg" alt="" width={20} height={20} className="block size-5 shrink-0" />
    </Link>
  )
}

/**
 * "Salary Partition": the period's salary as a ring. Wallets run anticlockwise from the top,
 * beneficiaries clockwise, and the grey track is what stayed in (or came back to) the salary account.
 */
export function SalaryPartition({ totals }: { totals: PeriodTotals }) {
  const salary = totals.salary_received_minor
  // What the wallets still hold from this period: money moved back counts as salary again.
  const wallets = Math.max(0, totals.allocated_to_wallets_minor - (totals.moved_back_from_wallets_minor ?? 0))
  const beneficiaries = totals.transferred_to_beneficiaries_minor
  const remaining = Math.max(0, salary - wallets - beneficiaries)
  const left = salary > 0 ? Math.round((remaining / salary) * 100) : null
  const fraction = (value: number) => (salary > 0 ? Math.min(1, value / salary) : 0)

  return (
    <section aria-labelledby="partition-title" className="flex flex-col rounded-[24px] border border-[#e4e4e4] bg-[#f9f9f9] p-[7px] pt-0 font-inter">
      <div className="flex h-[57px] items-center justify-between px-5">
        <h2 id="partition-title" className="text-lg leading-[22px] text-[#171918]">
          Salary Partition
        </h2>
        <Link to="/split-rules" className="flex items-center gap-[6px] text-base leading-5 text-blue-500 hover:underline">
          See rules
          <img src="/images/dashboard/chevron-right-blue.svg" alt="" width={20} height={20} className="block size-5" />
        </Link>
      </div>
      <div className="flex flex-1 flex-col justify-between gap-10 rounded-[20px] border border-[#e4e4e4] bg-[#fff] px-5 pt-[72px] pb-5">
        <div className="relative mx-auto size-[196px]">
          <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true" className="block">
            <circle cx={CENTER} cy={CENTER} r={RADIUS} fill="none" stroke="#e4e4e4" strokeWidth={STROKE} />
            <circle cx={CENTER} cy={CENTER} r={RADIUS - 22} fill="none" stroke="#cfcfcf" strokeWidth={1} strokeDasharray="6 5" />
            <Arc fraction={fraction(beneficiaries)} color={BENEFICIARIES} />
            <Arc fraction={fraction(wallets)} color={WALLETS} mirrored />
          </svg>
          <p className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-center">
            <span className="text-xs leading-4 font-medium text-[#171918]">Salary Remaining</span>
            <span className="text-[24px] leading-[29px] font-semibold text-[#171918]">{formatNairaWhole(remaining)}</span>
            <span className="text-xs leading-4 text-[#0f9d2d]">{left === null ? "-" : left}% Left</span>
          </p>
        </div>
        <div className="flex gap-6">
          <Share label="Wallets" minor={wallets} color={WALLETS} to="/wallet" />
          <Share label="Beneficiaries" minor={beneficiaries} color={BENEFICIARIES} to="/wallet?tab=beneficiaries" />
        </div>
      </div>
    </section>
  )
}
