import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"

import { EmptyState } from "@/components/common/EmptyState"
import { MoneyText } from "@/components/common/MoneyText"
import { formatCompactMinor, formatMinorNaira } from "@/lib/format"

import type { MonthlyFlow } from "../types"

/** Validated together (lightness band, chroma, CVD and contrast on white). */
const SERIES = [
  { key: "salary_received_minor", label: "Salary received", color: "#6d4fd8" },
  { key: "to_wallets_minor", label: "To wallets", color: "#2b9be6" },
  { key: "to_beneficiaries_minor", label: "To beneficiaries", color: "#d0622a" },
] as const

/** "2026-12" or "2026-12-01" -> "Dec 2026". */
function monthLabel(month: string) {
  const [year, value] = month.split("-").map(Number)
  if (!year || !value) return month
  return new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, value - 1, 15)))
}

/** Month by month: salary in, then where it went. Bars for people who see; a table for everyone. */
export function CashFlowChart({ flow }: { flow: MonthlyFlow[] }) {
  const data = flow.map((point) => ({ ...point, label: monthLabel(point.month) }))
  const hasData = flow.some((point) => point.salary_received_minor || point.to_wallets_minor || point.to_beneficiaries_minor)

  return (
    <section aria-labelledby="cash-flow-title" className="flex min-w-0 flex-col px-[19px] pt-[14px] font-inter">
      <h2 id="cash-flow-title" className="text-base leading-5 text-[#171918]">
        Salary and split cash flow
      </h2>
      <p className="text-xs text-[#555653]">Successful money movements per month (WAT)</p>

      {hasData ? (
        <>
          <div aria-hidden="true" className="mt-4 h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} barGap={2} barCategoryGap="24%" margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
                <CartesianGrid vertical={false} stroke="#f1f1f1" />
                <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "#e4e4e4" }} tick={{ fill: "#555653", fontSize: 12 }} />
                <YAxis
                  tickFormatter={(value: number) => formatCompactMinor(value)}
                  tickLine={false}
                  axisLine={false}
                  width={64}
                  tick={{ fill: "#555653", fontSize: 11 }}
                />
                <Tooltip
                  cursor={{ fill: "rgb(0 0 0 / 3%)" }}
                  formatter={(value) => formatMinorNaira(Number(value))}
                  contentStyle={{ borderRadius: 12, border: "1px solid #e4e4e4", fontSize: 12 }}
                />
                <Legend iconType="square" wrapperStyle={{ fontSize: 12, color: "#171918" }} />
                {SERIES.map((series) => (
                  <Bar key={series.key} dataKey={series.key} name={series.label} fill={series.color} radius={[4, 4, 0, 0]} maxBarSize={18} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
          <table className="sr-only">
            <caption>Monthly cash flow</caption>
            <thead>
              <tr>
                <th scope="col">Month</th>
                {SERIES.map((series) => (
                  <th key={series.key} scope="col">
                    {series.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((point) => (
                <tr key={point.month}>
                  <th scope="row">{point.label}</th>
                  {SERIES.map((series) => (
                    <td key={series.key}>
                      <MoneyText minor={point[series.key]} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : (
        <EmptyState className="py-10" message="No money movements yet" description="Salary payments and splits will be charted here by month." />
      )}
    </section>
  )
}
