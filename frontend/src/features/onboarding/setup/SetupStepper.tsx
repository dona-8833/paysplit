import { cn } from "cn"

import { SETUP_STEPS } from "./setup"

/**
 * Connector artwork for each active step, as [asset, left, top] in px within the 486px-wide step row.
 * Blue segments (ending in a dot) lead to the current step; grey arrows point at the steps still ahead.
 */
const CONNECTORS: Array<Array<[string, number, number]>> = [
  [
    ["line-1-a", 80, 19.17],
    ["line-1-b", 117.5, 21.61],
    ["line-1-c", 204.5, 21.61],
  ],
  [
    ["line-2-a", 80, 19.17],
    ["line-2-b", 257.5, 21.61],
  ],
  [
    ["line-3-a", 80, 19.17],
    ["line-3-b", 380.5, 22.11],
  ],
  [["line-4", 80, 20.17]],
]

/** `done`: setup step keys the server reports complete (salary_date -> income, first_rule -> rules). */
export function SetupStepper({ current, done = [] }: { current: number; done?: readonly string[] }) {
  return (
    <div className="relative flex w-full justify-center">
      <ol aria-label="Setup progress" className="relative flex w-full items-start gap-1 sm:w-[486px] sm:shrink-0 sm:gap-[10px]">
        {CONNECTORS[current].map(([asset, left, top]) => (
          <img
            key={asset}
            src={`/images/setup/${asset}.svg`}
            alt=""
            className="pointer-events-none absolute block max-w-none max-sm:hidden"
            style={{ left, top }}
          />
        ))}
        {SETUP_STEPS.map((step, index) => {
          const finished = index < current || done.includes(step.key)
          const reached = index <= current || finished
          return (
            <li
              key={step.key}
              aria-current={index === current ? "step" : undefined}
              // Phones: the four steps share the width; the connector artwork is laid out for 486px.
              className="relative flex min-w-0 flex-1 flex-col items-center gap-2 sm:w-[114px] sm:flex-none sm:shrink-0"
            >
              <span
                className={cn(
                  "flex rounded-[12px] p-3",
                  reached ? "bg-[#d2edff]" : "border border-[#c8c8c8] bg-[#fff] p-[11px]",
                )}
              >
                <img
                  src={`/images/setup/${step.icon}${reached && step.key !== "income" ? "-active" : ""}.svg`}
                  alt=""
                  width={24}
                  height={24}
                  className="block size-6"
                />
              </span>
              <span className="flex w-full flex-col items-center gap-1 text-center">
                <span
                  className={cn(
                    "max-w-full truncate text-base leading-[1.2] tracking-[-0.48px] max-sm:text-xs",
                    index === 0 ? "text-[#000]" : "text-[#1c1c1c]",
                  )}
                >
                  {step.title}
                </span>
                <span
                  className={cn(
                    "text-xs leading-[1.2] tracking-[-0.36px] max-sm:sr-only",
                    index === 0 ? "text-[#000]" : "text-[#525252]",
                  )}
                >
                  {step.subtitle}
                  {finished && <span className="sr-only"> (done)</span>}
                </span>
              </span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
