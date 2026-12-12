import type { ReactNode } from "react"
import { ChevronRight } from "lucide-react"
import { Link } from "react-router"
import { cn } from "cn"

type StatCardProps = {
  label: string
  /** undefined while loading: a placeholder bar is shown. */
  value: ReactNode
  note?: ReactNode
  /** A link (with the chevron)… */
  to?: string
  /** …or a button, e.g. to switch tabs. */
  onClick?: () => void
  /** Full width on phones, where the others sit two to a row. */
  wide?: boolean
}

/** Figma admin count card: title with a chevron, a big number and a note, on a pale blue fade. */
export function StatCard({ label, value, note, to, onClick, wide = false }: StatCardProps) {
  const action = Boolean(to || onClick)
  const body = (
    <>
      <span className="flex items-start justify-between gap-2 text-left text-[15px] leading-5 text-[#171918] sm:items-center sm:text-lg sm:leading-6">
        {label}
        {action && <ChevronRight aria-hidden="true" className="size-[18px] shrink-0 text-[#171918] sm:size-5" />}
      </span>
      <span className="mt-auto flex flex-col gap-1 pt-4 text-left sm:gap-1.5 sm:pt-8">
        {value === undefined ? (
          <span aria-hidden="true" className="block h-8 w-20 animate-pulse rounded-[8px] bg-[#dcebf7] sm:h-9" />
        ) : (
          <span className="text-2xl leading-8 font-semibold break-words text-[#171918] sm:text-[32px] sm:leading-10">{value}</span>
        )}
        {/* An empty line when there's no note, so the numbers line up across a row of cards. */}
        <span aria-hidden={note ? undefined : true} className="min-h-4 text-xs leading-4 text-[#555653] sm:min-h-5 sm:text-sm sm:leading-5">
          {note}
        </span>
      </span>
    </>
  )
  const className = cn(
    "group flex min-h-[124px] min-w-0 flex-col rounded-[16px] bg-[linear-gradient(180deg,#eaf5fe_0%,#f6fbff_70%,#fafcff_100%)] px-4 pt-4 pb-3.5 outline-none sm:min-h-[162px] sm:rounded-[20px] sm:px-5 sm:pt-5 sm:pb-4",
    wide && "max-sm:col-span-2",
    action && "transition-shadow hover:shadow-[0_0_0_1px_#cfe6f8] focus-visible:ring-2 focus-visible:ring-blue-500",
  )
  if (to) {
    return (
      <Link to={to} className={className}>
        {body}
      </Link>
    )
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={className}>
        {body}
      </button>
    )
  }
  return <div className={className}>{body}</div>
}
