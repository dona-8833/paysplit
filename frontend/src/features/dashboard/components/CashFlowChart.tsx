import { useState, type ReactNode } from "react"
import { cn } from "cn"
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"

import { MoneyText } from "@/components/common/MoneyText"
import { formatCompactMinor, formatNairaWhole } from "@/lib/format"

import type { MonthlyFlow } from "../types"

const WALLETS = "#33a7f5"
const BENEFICIARIES = "#1a1a1a"
/** Smallest axis range, also used when nothing has moved yet: ₦10k either side of zero. */
const EMPTY_RANGE = 1_000_000

type Point = {
  month: string
  label: string
  name: string
  wallets: number
  /** Negative: money out to beneficiaries is drawn below zero. */
  beneficiaries: number
  walletsChange: number | null
  beneficiariesChange: number | null
}

/** "2026-12" or "2026-12-01" -> a Date in that month (UTC). */
function monthDate(month: string) {
  const [year, value] = month.split("-").map(Number)
  return year && value ? new Date(Date.UTC(year, value - 1, 15)) : null
}

function monthLabel(month: string, format: Intl.DateTimeFormatOptions) {
  const date = monthDate(month)
  return date ? new Intl.DateTimeFormat("en-US", { ...format, timeZone: "UTC" }).format(date) : month
}

/** Percent change from the month before, to one decimal; none without a month before. */
function percentChange(current: number, previous: number | undefined) {
  if (previous === undefined || previous <= 0) return null
  return Math.round(((current - previous) / previous) * 1000) / 10
}

/** Three even steps either side of zero, each a round amount (1, 2, 2.5 or 5 × 10ⁿ kobo). */
function axisTicks(largest: number) {
  const raw = Math.max(largest, EMPTY_RANGE) / 3
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const step = ([1, 2, 2.5, 5, 10].find((factor) => factor * magnitude >= raw) ?? 10) * magnitude
  return [-3, -2, -1, 0, 1, 2, 3].map((index) => index * step)
}

function toPoints(flow: MonthlyFlow[]): Point[] {
  return flow.map((point, index) => {
    const previous = flow[index - 1]
    return {
      month: point.month,
      // "Jun 25"
      label: monthLabel(point.month, { month: "short", year: "2-digit" }),
      name: monthLabel(point.month, { month: "long", year: "numeric" }),
      wallets: point.to_wallets_minor,
      beneficiaries: -point.to_beneficiaries_minor,
      walletsChange: percentChange(point.to_wallets_minor, previous?.to_wallets_minor),
      beneficiariesChange: percentChange(point.to_beneficiaries_minor, previous?.to_beneficiaries_minor),
    }
  })
}

function Change({ value, invert = false }: { value: number | null; invert?: boolean }) {
  if (value === null) return null
  const up = value >= 0
  return (
    <span className={cn("text-xs", up !== invert ? "text-[#0f9d2d]" : "text-[#e5484d]")}>
      {up ? "↑" : "↓"} {Math.abs(value)}%
    </span>
  )
}

type BarShapeProps = { x?: number; y?: number; width?: number; height?: number; index?: number }

/** A month's bar: faint with an accent edge, or solid while that month is active. */
function monthBar(kind: "wallets" | "beneficiaries", active: number | null) {
  return function MonthBar({ x = 0, y = 0, width = 0, height = 0, index }: BarShapeProps) {
    const top = Math.min(y, y + height)
    const size = Math.abs(height)
    if (size === 0) return <g />
    const solid = index === active
    const color = kind === "wallets" ? WALLETS : BENEFICIARIES
    const edge = kind === "wallets" ? top : top + size
    return (
      <g>
        <rect
          x={x}
          y={top}
          width={width}
          height={size}
          rx={solid ? 12 : 10}
          fill={solid ? color : `url(#flow-${kind})`}
        />
        <line x1={x} x2={x + width} y1={edge} y2={edge} stroke={color} strokeWidth={2} />
      </g>
    )
  }
}

type TooltipProps = { active?: boolean; payload?: { payload: Point }[] }

function FlowTooltip({ active, payload }: TooltipProps) {
  const point = payload?.[0]?.payload
  if (!active || !point) return null
  return (
    <div className="flex flex-col gap-2 rounded-[12px] border border-[#e4e4e4] bg-[#fff] px-3 py-2.5 font-inter shadow-[0_4px_16px_rgb(0_0_0/6%)]">
      <p className="text-xs leading-4 text-[#555653]">{point.name}</p>
      <p className="flex items-center gap-2 text-sm leading-5 text-[#171918]">
        <span aria-hidden="true" className="size-2 rounded-full" style={{ background: WALLETS }} />+
        {formatNairaWhole(point.wallets)}
        <Change value={point.walletsChange} />
      </p>
      <p className="flex items-center gap-2 text-sm leading-5 text-[#171918]">
        <span aria-hidden="true" className="size-2 rounded-full" style={{ background: BENEFICIARIES }} />-
        {formatNairaWhole(-point.beneficiaries)}
        <Change value={point.beneficiariesChange} invert />
      </p>
    </div>
  )
}

type CashFlowChartProps = {
  flow: MonthlyFlow[]
  /** Salary received in the chosen period: the headline figure. */
  salaryMinor: number
  /** The period control, top right. */
  period: ReactNode
}

/** "Salary Allocation & Split Cash Flow": per month, to wallets above zero and to beneficiaries below. */
export function CashFlowChart({ flow, salaryMinor, period }: CashFlowChartProps) {
  const data = toPoints(flow)
  const [hovered, setHovered] = useState<number | null>(null)
  // Without a hover, the latest month with money in it stands out.
  let latest = -1
  data.forEach((point, index) => {
    if (point.wallets || point.beneficiaries) latest = index
  })
  const active = hovered ?? (latest >= 0 ? latest : null)
  const largest = Math.max(0, ...data.map((point) => Math.max(point.wallets, -point.beneficiaries)))
  const ticks = axisTicks(largest)
  const salaries = flow.map((point) => point.salary_received_minor)
  const change = percentChange(salaries.at(-1) ?? 0, salaries.at(-2))

  return (
    <section aria-labelledby="cash-flow-title" className="flex min-w-0 flex-col px-[19px] pt-5 font-inter">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-3">
          <h2 id="cash-flow-title" className="text-base leading-5 text-[#171918]">
            Salary Allocation &amp; Split Cash Flow
          </h2>
          <p className="flex items-baseline gap-3">
            <span className="text-[32px] leading-[39px] font-medium text-[#171918]">{formatNairaWhole(salaryMinor)}</span>
            {change !== null && (
              <span className="text-xs leading-4">
                <span className={change >= 0 ? "text-[#0f9d2d]" : "text-[#e5484d]"}>
                  {change >= 0 ? "+" : ""}
                  {change}%
                </span>{" "}
                <span className="text-[#555653]">from last month</span>
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-6">
          <ul aria-label="Legend" className="flex items-center gap-5 text-sm leading-5 text-[#171918]">
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="size-1.5 rounded-full" style={{ background: WALLETS }} />
              Wallets
            </li>
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="size-1.5 rounded-full" style={{ background: BENEFICIARIES }} />
              Beneficiaries
            </li>
          </ul>
          {period}
        </div>
      </div>

      <div aria-hidden="true" className="mt-6 h-[330px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            stackOffset="sign"
            barCategoryGap="20%"
            maxBarSize={78}
            margin={{ top: 8, right: 0, bottom: 0, left: 0 }}
            onMouseMove={(state) => {
              const index = state?.activeTooltipIndex
              setHovered(typeof index === "number" ? index : index == null ? null : Number(index))
            }}
            onMouseLeave={() => setHovered(null)}
          >
            <defs>
              <linearGradient id="flow-wallets" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={WALLETS} stopOpacity={0.14} />
                <stop offset="100%" stopColor={WALLETS} stopOpacity={0} />
              </linearGradient>
              <linearGradient id="flow-beneficiaries" x1="0" y1="1" x2="0" y2="0">
                <stop offset="0%" stopColor="#000" stopOpacity={0.06} />
                <stop offset="100%" stopColor="#000" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="#ececec" strokeDasharray="4 4" />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={{ stroke: "#e4e4e4" }}
              tick={{ fill: "#555653", fontSize: 14 }}
              tickMargin={14}
            />
            <YAxis
              domain={[ticks[0], ticks[ticks.length - 1]]}
              ticks={ticks}
              interval={0}
              tickFormatter={(value: number) => formatCompactMinor(value)}
              tickLine={false}
              axisLine={{ stroke: "#e4e4e4" }}
              width={58}
              tick={{ fill: "#555653", fontSize: 11 }}
            />
            <ReferenceLine y={0} stroke="#555653" strokeDasharray="8 6" strokeWidth={1.5} />
            <Tooltip
              cursor={{ stroke: "#555653", strokeDasharray: "6 4", strokeWidth: 1.5 }}
              content={<FlowTooltip />}
              isAnimationActive={false}
            />
            <Bar dataKey="wallets" stackId="flow" shape={monthBar("wallets", active)} isAnimationActive={false} />
            <Bar dataKey="beneficiaries" stackId="flow" shape={monthBar("beneficiaries", active)} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* sr-only on the wrapper: a table ignores the 1px width and overflow, and would widen the page. */}
      <div className="sr-only">
      <table>
        <caption>Money split each month</caption>
        <thead>
          <tr>
            <th scope="col">Month</th>
            <th scope="col">To wallets</th>
            <th scope="col">To beneficiaries</th>
          </tr>
        </thead>
        <tbody>
          {data.map((point) => (
            <tr key={point.month}>
              <th scope="row">{point.name}</th>
              <td>
                <MoneyText minor={point.wallets} />
              </td>
              <td>
                <MoneyText minor={-point.beneficiaries} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </section>
  )
}
