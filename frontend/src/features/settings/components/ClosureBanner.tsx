import { Clock } from "lucide-react"
import { Link, useLocation } from "react-router"

import { useClosure } from "../hooks"
import { settingsPath } from "../sections"

/** App-wide notice while a closure request is waiting on support (FR-25). */
export function ClosureBanner() {
  const closure = useClosure()
  const { pathname } = useLocation()
  if (closure.data?.state !== "closing") return null
  const onClosePage = pathname === settingsPath("close-account")
  return (
    <div role="status" className="w-full border-b border-[#f5d9a8] bg-[#fff8ec] px-4 py-2.5 font-inter md:px-9">
      <p className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-3 gap-y-1 text-sm leading-5 text-ink-900">
        <Clock aria-hidden="true" className="size-4 shrink-0 text-[#8a5a12]" />
        <span>Account closure requested. Money can&apos;t move out until it&apos;s done.</span>
        {!onClosePage && (
          <Link to={settingsPath("close-account")} className="font-medium text-blue-500 underline">
            View request
          </Link>
        )}
      </p>
    </div>
  )
}
