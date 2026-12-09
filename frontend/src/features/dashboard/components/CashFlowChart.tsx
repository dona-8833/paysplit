import { useId, useState } from "react"
import { cn } from "cn"

import { formatNaira } from "@/lib/format"
import { DATE_RANGES, type CashFlowPoint, type DashboardData } from "../data"

const PLOT_HEIGHT = 298
/** Distance from the top of the plot to the zero line. */
const ZERO_Y = 148
const TICK_STEP_PX = 42
/** Axis ticks, in thousands of naira; they are evenly spaced although the values are not. */
const TICKS = [0, 25, 45, 65]
const Y_LABELS = [65, 45, 25, 0, -25, -45, -65]
const COLUMN_WIDTH = 95
const TOOLTIP_WIDTH = 165

/** Height in px of a bar for a value, interpolated between the uneven ticks. */
function barHeight(value: number) {
  for (let i = 1; i < TICKS.length; i++) {
    if (value <= TICKS[i]) {
      const span = TICKS[i] - TICKS[i - 1]
      return (i - 1 + (value - TICKS[i - 1]) / span) * TICK_STEP_PX
    }
  }
  const last = TICKS.length - 1
  const slope = TICK_STEP_PX / (TICKS[last] - TICKS[last - 1])
  return Math.min(ZERO_Y, last * TICK_STEP_PX + (value - TICKS[last]) * slope)
}

function tickLabel(value: number) {
  return value < 0 ? `-₦${-value}` : `₦${value}`
}

function detailFor(point: CashFlowPoint) {
  return (
    point.detail ?? {
      date: point.label,
      inflow: point.wallets * 10_000,
      outflow: point.beneficiaries * 10_000,
      inflowChange: 2.5,
      outflowChange: 2.5,
    }
  )
}

function Tooltip({ point }: { point: CashFlowPoint }) {
  const detail = detailFor(point)
  return (
    <div className="flex w-[165px] flex-col gap-[7px] rounded-[12px] border border-[#e4e4e4] bg-[#fff] px-[11px] pt-[11px] pb-3 shadow-[0_4px_12px_rgb(0_0_0/4%)]">
      <p className="text-xs leading-[15px] text-[#555653]">{detail.date}</p>
      <p className="flex items-center gap-[7px] text-sm leading-[17px] font-medium text-[#171918]">
        <span className="size-[7px] rounded-full bg-blue-500" />
        +{formatNaira(detail.inflow)}
        <span className="text-[10px] leading-3 font-normal text-[#11b01e]">↑ {detail.inflowChange}%</span>
      </p>
      <p className="flex items-center gap-[7px] text-sm leading-[17px] font-medium text-[#171918]">
        <span className="size-[7px] rounded-full bg-[#171918]" />
        -{formatNaira(detail.outflow)}
        <span className="text-[10px] leading-3 font-normal text-[#e65d48]">↓ {detail.outflowChange}%</span>
      </p>
    </div>
  )
}

type CashFlowChartProps = { cashFlow: DashboardData["cashFlow"] }

export function CashFlowChart({ cashFlow }: CashFlowChartProps) {
  const rangeId = useId()
  const [range, setRange] = useState<string>(DATE_RANGES[0])
  const hasData = cashFlow.points.some((point) => point.wallets || point.beneficiaries)
  const defaultIndex = cashFlow.points.findIndex((point) => point.detail)
  const [selected, setSelected] = useState(hasData ? Math.max(defaultIndex, 0) : -1)
  const plotWidth = cashFlow.points.length * COLUMN_WIDTH
  const selectedPoint = cashFlow.points[selected]
  const markerX = (selected + 1) * COLUMN_WIDTH
  const tooltipLeft = markerX + 12 + TOOLTIP_WIDTH > plotWidth ? markerX - 12 - TOOLTIP_WIDTH : markerX + 12

  return (
    <section aria-labelledby="cash-flow-title" className="flex min-w-0 flex-col px-[19px] pt-[14px]">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-[11px]">
          <h2 id="cash-flow-title" className="text-base leading-5 text-[#171918]">
            Salary Allocation &amp; Split Cash Flow
          </h2>
          <p className="flex items-baseline gap-[11px]">
            <span className="text-[32px] leading-[39px] font-semibold text-[#171918]">
              {cashFlow.total ? formatNaira(cashFlow.total) : "₦0.0"}
            </span>
            {cashFlow.total > 0 && (
              <>
                <span className="text-xs leading-[15px] text-[#11b01e]">+{cashFlow.changePercent}%</span>
                <span className="-ml-1 text-xs leading-[15px] text-[#555653]">from last month</span>
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <ul className="flex items-center gap-[18px] text-sm leading-5 text-[#171918]">
            <li className="flex items-center gap-[9px]">
              <span className="size-[7px] rounded-full bg-blue-500" />
              Wallets
            </li>
            <li className="flex items-center gap-[9px]">
              <span className="size-[7px] rounded-full bg-[#171918]" />
              Beneficiaries
            </li>
          </ul>
          <label htmlFor={rangeId} className="sr-only">
            Date range
          </label>
          <select
            id={rangeId}
            value={range}
            onChange={(event) => setRange(event.target.value)}
            className="h-[39px] w-[162px] cursor-pointer appearance-none rounded-[12px] border border-[#e4e4e4] bg-[#faf9f6] bg-[url(/images/dashboard/chevron-down.svg)] bg-[position:right_10px_center] bg-no-repeat pr-[34px] pl-[14px] text-sm leading-5 text-[#171918] outline-none focus-visible:ring-3 focus-visible:ring-blue-500/30"
          >
            {DATE_RANGES.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-[23px] overflow-x-auto pb-1">
        <div className="flex min-w-max">
          <div aria-hidden="true" className="relative w-[39px] shrink-0" style={{ height: PLOT_HEIGHT }}>
            {Y_LABELS.map((value) => (
              <span
                key={value}
                style={{ top: ZERO_Y - (value === 0 ? 0 : Math.sign(value) * TICKS.indexOf(Math.abs(value)) * TICK_STEP_PX) }}
                className="absolute left-0 -translate-y-[11px] text-[10px] leading-3 whitespace-nowrap text-[#555653]"
              >
                {tickLabel(value)}
              </span>
            ))}
          </div>

          <div className="flex flex-col">
            <div
              className="relative border-b border-l border-[#e4e4e4]"
              style={{ width: plotWidth, height: PLOT_HEIGHT }}
            >
              {[1, 2, 3].flatMap((step) => [-step, step]).map((step) => (
                <div
                  key={step}
                  aria-hidden="true"
                  className="absolute inset-x-0 h-0 border-t-[0.6px] border-[#f1f1f1]"
                  style={{ top: ZERO_Y - step * TICK_STEP_PX + 2 }}
                />
              ))}
              {cashFlow.points.slice(1).map((point, index) => (
                <div
                  key={point.label}
                  aria-hidden="true"
                  className="absolute inset-y-0 w-0 border-l border-dashed border-[#d9d9d9]"
                  style={{ left: (index + 1) * COLUMN_WIDTH }}
                />
              ))}

              {cashFlow.points.map((point, index) => {
                const isSelected = index === selected
                const up = barHeight(point.wallets)
                const down = barHeight(point.beneficiaries)
                return (
                  <button
                    key={point.label}
                    type="button"
                    disabled={!hasData}
                    aria-pressed={isSelected}
                    aria-label={`${point.label}: wallets ${formatNaira(point.wallets * 1000)}, beneficiaries ${formatNaira(point.beneficiaries * 1000)}`}
                    onMouseEnter={() => setSelected(index)}
                    onFocus={() => setSelected(index)}
                    onClick={() => setSelected(index)}
                    className="absolute inset-y-0 outline-none focus-visible:bg-blue-500/5"
                    style={{ left: index * COLUMN_WIDTH, width: COLUMN_WIDTH }}
                  >
                    {point.wallets > 0 && (
                      <span className="absolute inset-x-[10px]" style={{ bottom: PLOT_HEIGHT - ZERO_Y, height: up }}>
                        <span
                          className={cn(
                            "absolute inset-0 rounded-t-[20px]",
                            isSelected ? "bg-blue-500" : "bg-[linear-gradient(180deg,#eaf6ff,rgb(255_255_255/0%))]",
                          )}
                        />
                        <span className="absolute inset-x-0 top-0 h-0.5 bg-blue-500" />
                      </span>
                    )}
                    {point.beneficiaries > 0 && (
                      <span className="absolute inset-x-[10px]" style={{ top: ZERO_Y, height: down }}>
                        <span
                          className={cn(
                            "absolute inset-0 rounded-b-[20px]",
                            isSelected ? "bg-[#191a19]" : "bg-[linear-gradient(180deg,rgb(255_255_255/0%),#f4f4f3)]",
                          )}
                        />
                        <span className="absolute inset-x-0 bottom-0 h-0.5 bg-[#171918]" />
                      </span>
                    )}
                  </button>
                )
              })}

              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 h-0 border-t-[1.5px] border-dashed border-[#555653]"
                style={{ top: ZERO_Y }}
              />

              {selectedPoint && (
                <>
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 w-0 border-l-[1.5px] border-dashed border-[#555653]"
                    style={{ left: markerX }}
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute size-[11px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-blue-500 bg-[#d6efff]"
                    style={{ left: markerX + 0.75, top: ZERO_Y }}
                  />
                  <div className="pointer-events-none absolute top-10" style={{ left: tooltipLeft }}>
                    <Tooltip point={selectedPoint} />
                  </div>
                </>
              )}
            </div>
            <div aria-hidden="true" className="flex pt-[14px]">
              {cashFlow.points.map((point) => (
                <span key={point.label} className="text-center text-sm leading-5 text-[#555653]" style={{ width: COLUMN_WIDTH }}>
                  {point.label}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
