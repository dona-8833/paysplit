import { useState } from "react"
import { cn } from "cn"

import { LockedAction } from "@/components/common/LockedAction"

import { useRunNowState } from "../hooks"
import { RunNowModal } from "./RunNowModal"

/** "Run Now" with the reason it's unavailable, and the Run Now modal. */
export function RunNowButton({ className }: { className?: string }) {
  const [open, setOpen] = useState(false)
  const state = useRunNowState()
  return (
    <>
      <LockedAction action="run_split_now" state={state} className={className}>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={cn(
            "flex h-[60px] items-center justify-center gap-2 rounded-[12px] border border-blue-500 bg-[#fff] px-4 text-sm leading-5 text-blue-500 transition-colors hover:bg-[#eaf6ff]",
          )}
        >
          <img src="/images/destinations/refresh-blue.svg" alt="" width={16} height={16} className="block size-4" />
          Run Now
        </button>
      </LockedAction>
      <RunNowModal open={open} onClose={() => setOpen(false)} />
    </>
  )
}
