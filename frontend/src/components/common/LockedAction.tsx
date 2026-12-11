import {
  cloneElement,
  useId,
  type ComponentProps,
  type MouseEvent,
  type ReactElement,
} from "react"
import { cn } from "cn"
import { Lock } from "lucide-react"
import { Tooltip } from "radix-ui"

import { useCapability, type CapabilityState } from "@/features/onboarding/hooks"
import type { Action } from "@/features/onboarding/types"
import { describeRestriction } from "@/lib/restrictions"
import { toast } from "@/lib/toast"

import { RestrictionNotice } from "./RestrictionNotice"

type ControlProps = Pick<
  ComponentProps<"button">,
  "className" | "onClick" | "disabled" | "aria-describedby" | "aria-disabled"
>

type LockedActionProps = {
  action: Action
  /** The button (or link) to guard. It renders untouched when the action is allowed. */
  children: ReactElement<ControlProps>
  /**
   * "inline" (default): a visible note with "How to unlock" under the control.
   * "compact": the note shows as a tooltip, for small icon buttons in tables.
   */
  display?: "inline" | "compact"
  /** Classes for the wrapper, e.g. "w-full" when the button fills its row. */
  className?: string
  /**
   * Overrides the capability, for actions the server also gates elsewhere (e.g. Run Now's
   * availability from /splits/overview). Its message is shown as given.
   */
  state?: CapabilityState
}

const CHECKING = "Checking what you can do…"

/**
 * Explains an action the user can't take yet (FR-02). The backend enforces the rule; this only
 * tells people why and how to unlock it. The control stays focusable (aria-disabled, not disabled)
 * so keyboard and screen-reader users can reach the explanation; pressing it shows the reason.
 */
export function LockedAction({ action, children, display = "inline", className, state }: LockedActionProps) {
  const fromServer = useCapability(action)
  const capability = state ?? fromServer
  const noteId = useId()

  if (capability.allowed) return children

  // A denied capability is the same restriction the server would answer with (403 ACTION_RESTRICTED).
  const restriction = capability.isLoading
    ? { code: "ACTION_RESTRICTED" as const, message: CHECKING, next: null }
    : describeRestriction({
        code: "ACTION_RESTRICTED",
        message: capability.message,
        details: { action, reason_code: capability.reasonCode, unlock_step: capability.unlockStep },
      })!
  const message = restriction.message
  const unlockTo = restriction.next?.kind === "unlock" ? restriction.next.to : null

  function explain(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault()
    event.stopPropagation()
    if (capability.isLoading) return
    toast({ message, action: unlockTo ? { label: "How to unlock", to: unlockTo } : undefined })
  }

  const control = cloneElement(children, {
    disabled: false,
    "aria-disabled": true,
    "aria-describedby": [children.props["aria-describedby"], noteId].filter(Boolean).join(" "),
    onClick: explain,
    className: cn(children.props.className, "cursor-not-allowed opacity-60"),
  })

  const lockedControl = (
    <span
      className={cn("relative max-w-full", display === "compact" ? "inline-flex" : "flex")}
      data-locked-action={action}
    >
      {control}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full border border-[#e4e4e4] bg-[#fff] text-ink-600 shadow-ui-xs"
      >
        <Lock className="size-3" strokeWidth={2.25} />
      </span>
    </span>
  )

  if (display === "compact") {
    return (
      <Tooltip.Provider delayDuration={150}>
        <Tooltip.Root>
          <Tooltip.Trigger asChild>{lockedControl}</Tooltip.Trigger>
          <Tooltip.Portal>
            <Tooltip.Content
              side="top"
              sideOffset={6}
              className="z-[70] max-w-[240px] rounded-[10px] bg-ink-900 px-3 py-2 font-inter text-xs leading-4 text-[#fff] shadow-lg"
            >
              {message}
              <Tooltip.Arrow className="fill-ink-900" />
            </Tooltip.Content>
          </Tooltip.Portal>
        </Tooltip.Root>
        <span id={noteId} className="sr-only">
          {message}
        </span>
      </Tooltip.Provider>
    )
  }

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {lockedControl}
      <RestrictionNotice restriction={restriction} id={noteId} />
    </div>
  )
}
