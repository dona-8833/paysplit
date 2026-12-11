import type { ReactNode } from "react"
import { Tooltip } from "radix-ui"

type HintTooltipProps = {
  /** The explanation, shown on hover and focus and read by screen readers. */
  hint: string
  /** The element the hint explains; it's wrapped in a focusable trigger. */
  children: ReactNode
}

/** Hover/focus tooltip for a short explanation, e.g. why a transfer is still waiting. */
export function HintTooltip({ hint, children }: HintTooltipProps) {
  return (
    <Tooltip.Provider delayDuration={150}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <span tabIndex={0} className="inline-flex rounded-full outline-none focus-visible:ring-3 focus-visible:ring-blue-500/30">
            {children}
            <span className="sr-only">. {hint}</span>
          </span>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            side="top"
            sideOffset={6}
            className="z-[70] max-w-[240px] rounded-[10px] bg-ink-900 px-3 py-2 font-inter text-xs leading-4 text-[#fff] shadow-lg"
          >
            {hint}
            <Tooltip.Arrow className="fill-ink-900" />
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  )
}
