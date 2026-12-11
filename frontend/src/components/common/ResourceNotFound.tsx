import { Link } from "react-router"
import { cn } from "cn"

import { NOT_FOUND_MESSAGE } from "@/lib/errors"

type ResourceNotFoundProps = {
  /** The list to go back to, e.g. "/transactions". */
  backTo: string
  /** e.g. "Back to transactions". */
  backLabel: string
  className?: string
}

/**
 * A detail page whose resource came back 404. The wording is the same whether the id never
 * existed or belongs to someone else, so the page never confirms that an id exists (FR-26).
 */
export function ResourceNotFound({ backTo, backLabel, className }: ResourceNotFoundProps) {
  return (
    <div
      role="alert"
      className={cn("flex flex-col items-start gap-3 rounded-[24px] border border-[#e4e4e4] bg-[#fff] p-6 font-inter", className)}
    >
      <p className="text-base leading-6 text-[#171918]">{NOT_FOUND_MESSAGE}</p>
      <Link to={backTo} className="text-sm text-blue-500 hover:underline">
        {backLabel}
      </Link>
    </div>
  )
}
