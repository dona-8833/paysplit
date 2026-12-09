import type { ReactNode } from "react"
import { Link } from "react-router"

import { PageHeader } from "@/components/layout/AppShell"

type DestinationsFrameProps = {
  /** Name of the wallet or beneficiary being viewed, added to the breadcrumbs. */
  current?: string
  children: ReactNode
}

/** "Destinations" page header and the white panel every destinations screen sits in. */
export function DestinationsFrame({ current, children }: DestinationsFrameProps) {
  return (
    <div className="flex w-full max-w-[1440px] flex-col">
      <PageHeader
        title="Destinations"
        breadcrumbs={[
          { label: "Dashboard", to: "/dashboard" },
          current ? { label: "Destinations", to: "/wallet" } : { label: "Destinations" },
          ...(current ? [{ label: current }] : []),
        ]}
      />
      <div className="px-2 md:px-5">
        <div className="flex flex-col rounded-[32px] border border-[#e4e4e4] bg-[#fff] p-2 md:p-[15px]">{children}</div>
      </div>
    </div>
  )
}

type DetailHeaderProps = { title: string; backTo: string; actions?: ReactNode }

/** Back arrow and name at the top of a wallet or beneficiary page. */
export function DetailHeader({ title, backTo, actions }: DetailHeaderProps) {
  return (
    <div className="flex min-h-[37px] flex-wrap items-center justify-between gap-3 pt-0.5 pr-4 pl-[14px]">
      <div className="flex min-w-0 items-center gap-2">
        <Link to={backTo} aria-label="Back to destinations" className="rounded-[8px] p-1 transition-colors hover:bg-[#f2f2f2]">
          <img src="/images/destinations/arrow-left.svg" alt="" width={24} height={24} className="block size-6" />
        </Link>
        <h2 className="truncate text-lg leading-[22px] text-[#171918]">{title}</h2>
      </div>
      {actions && <div className="flex items-center gap-7">{actions}</div>}
    </div>
  )
}
