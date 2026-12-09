import type { ReactNode } from "react"
import { cn } from "cn"
import { Link } from "react-router"

type StatCardProps = {
  title: string
  /** Makes the whole card a link with a chevron. */
  to?: string
  value?: ReactNode
  footer?: ReactNode
  /** Custom body in place of value and footer, e.g. a progress bar. */
  children?: ReactNode
  className?: string
}

const cardClass =
  "group flex h-[168px] min-w-0 flex-col rounded-[20px] bg-[linear-gradient(180deg,#eaf6ff_0%,rgb(234_246_255/0%)_100%)] px-5 pt-5"

/** Light-blue summary card: title, large figure and a caption (Figma "Overview" cards). */
export function StatCard({ title, to, value, footer, children, className }: StatCardProps) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-base leading-5 text-[#171918]">{title}</span>
        {to && (
          <img
            src="/images/dashboard/chevron-right.svg"
            alt=""
            width={20}
            height={20}
            className="block size-5 transition-transform group-hover:translate-x-0.5"
          />
        )}
      </div>
      {children ?? (
        <>
          <p className="mt-[37px] truncate text-[32px] leading-[39px] font-semibold text-[#171918]">{value}</p>
          <div className="mt-[9px] flex items-center justify-between gap-2 text-sm leading-[17px] text-[#555653]">
            {footer}
          </div>
        </>
      )}
    </>
  )

  if (!to) return <div className={cn(cardClass, className)}>{body}</div>
  return (
    <Link
      to={to}
      className={cn(cardClass, "transition-shadow hover:shadow-[0_4px_16px_rgb(51_167_245/12%)]", className)}
    >
      {body}
    </Link>
  )
}
