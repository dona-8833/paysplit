import type { ReactNode } from "react"
import { Loader2 } from "lucide-react"
import { Link } from "react-router"
import { cn } from "cn"

import { ErrorReference } from "@/components/common/ErrorReference"
import { StatusBadge, type BadgeTone } from "@/components/common/StatusBadge"
import { HintTooltip } from "@/components/common/HintTooltip"
import { Button } from "@/components/ui/button"
import { SectionError, SectionSkeleton } from "@/features/dashboard/components/SectionState"
import { MutedTag, TestTag } from "@/features/transactions/components/TransactionBits"

import { useAdminPageMeta } from "../lib/page-meta"
import { ROLE_CANT } from "../lib/permissions"
import { watDateTime } from "../lib/format"

export { MutedTag, TestTag }

type Crumb = { label: string; to?: string }

/** Page title (also the document title), optional breadcrumbs, description and actions. */
export function AdminPageHeader({
  title,
  metaTitle,
  breadcrumbs,
  description,
  actions,
}: {
  title: ReactNode
  /** Document title part; defaults to `title` when it's a string. */
  metaTitle?: string
  breadcrumbs?: Crumb[]
  description?: ReactNode
  actions?: ReactNode
}) {
  useAdminPageMeta(metaTitle ?? (typeof title === "string" ? title : "Admin"))
  return (
    <div className="flex flex-col gap-2 pb-5">
      {breadcrumbs && (
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1 text-sm text-[#555653]">
            {breadcrumbs.map((crumb, index) => (
              <li key={`${crumb.label}-${index}`} className="flex items-center gap-1">
                {index > 0 && <span aria-hidden="true">/</span>}
                {crumb.to ? (
                  <Link to={crumb.to} className="hover:text-blue-500 hover:underline">
                    {crumb.label}
                  </Link>
                ) : (
                  <span aria-current="page" className="text-[#171918]">
                    {crumb.label}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </nav>
      )}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-2xl leading-8 font-semibold text-[#171918]">{title}</h1>
          {description && <div className="text-sm leading-5 text-[#555653]">{description}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  )
}

/** A white card with a heading. */
export function Panel({
  title,
  id,
  actions,
  children,
  className,
}: {
  title: ReactNode
  id: string
  actions?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section aria-labelledby={id} className={cn("flex min-w-0 flex-col gap-3 rounded-[20px] border border-[#e4e4e4] bg-[#fff] p-4 sm:p-5", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={id} className="text-lg leading-[22px] font-medium text-[#171918]">
          {title}
        </h2>
        {actions}
      </div>
      {children}
    </section>
  )
}

/** Label/value pairs as a description list. */
export function DetailList({ items, className }: { items: [ReactNode, ReactNode][]; className?: string }) {
  return (
    <dl className={cn("grid gap-x-6 gap-y-3 text-sm leading-5 sm:grid-cols-2", className)}>
      {items.map(([label, value], index) => (
        <div key={index} className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-xs leading-4 text-[#555653]">{label}</dt>
          <dd className="min-w-0 break-words text-[#171918]">{value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Loading, error (with Retry and a request id for 500s) or the content. */
export function QueryBoundary({
  query,
  what,
  lines = 4,
  children,
}: {
  query: { isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown }
  what: string
  lines?: number
  children: () => ReactNode
}) {
  if (query.isPending) return <SectionSkeleton label={`Loading ${what}`} lines={lines} className="p-0" />
  if (query.isError) return <InlineError what={what} error={query.error} onRetry={() => void query.refetch()} />
  return <>{children()}</>
}

export function InlineError({ what, error, onRetry }: { what: string; error: unknown; onRetry: () => void }) {
  return (
    <div className="flex flex-col gap-1">
      <SectionError what={what} onRetry={onRetry} className="p-0" />
      <ErrorReference error={error} />
    </div>
  )
}

export function LoadMore({ hasNext, loading, onClick }: { hasNext: boolean; loading: boolean; onClick: () => void }) {
  if (!hasNext) return null
  return (
    <div className="flex justify-center pt-3">
      <Button type="button" variant="light-outline" className="h-10 rounded-[12px] px-4" disabled={loading} onClick={onClick}>
        {loading ? "Loading…" : "Load more"}
      </Button>
    </div>
  )
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 aria-hidden="true" className={cn("size-3.5 animate-spin", className)} />
}

/** The event list used on transaction pages: label over a WAT time, on a left rule. */
export function Timeline({ events, id = "timeline" }: { events: { at: string; label: string }[]; id?: string }) {
  return (
    <Panel id={id} title="Timeline (WAT)">
      {events.length === 0 ? (
        <p className="text-sm text-[#555653]">Nothing has happened yet.</p>
      ) : (
        <ol className="flex flex-col gap-3 border-l border-[#e4e4e4] pl-4">
          {events.map((event, index) => (
            <li key={`${event.at}-${index}`} className="flex flex-col text-sm leading-5">
              <span className="text-[#171918]">{event.label}</span>
              <time dateTime={event.at} className="text-xs text-[#555653]">
                {watDateTime(event.at)}
              </time>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  )
}

/** "Verified" in success style; "Unverified" in warning style with the KYC status in words. */
export function VerificationBadge({ verification, kycLabel }: { verification: string; kycLabel?: string | null }) {
  if (verification === "verified") return <StatusBadge tone="success" label="Verified" />
  return <StatusBadge tone="pending" label={kycLabel ? `Unverified · ${kycLabel}` : "Unverified"} />
}

const ACCOUNT_TONES: Record<string, BadgeTone> = { active: "success", closing: "pending", closed: "neutral", disabled: "danger", suspended: "danger" }

export function AccountStatusBadge({ status }: { status: string }) {
  const words = status.replace(/_/g, " ")
  return <StatusBadge tone={ACCOUNT_TONES[status] ?? "neutral"} label={words.charAt(0).toUpperCase() + words.slice(1)} />
}

/** "Paystack test mode", "Fake provider"… on every admin page. */
export function EnvironmentBadge({ label, className }: { label: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1.5 rounded-full border border-[#f5c46b] bg-[#fff8eb] px-2.5 text-xs leading-4 font-medium whitespace-nowrap text-[#8a5a00]",
        className,
      )}
    >
      <span aria-hidden="true" className="size-1.5 rounded-full bg-[#d98e04]" />
      <span className="sr-only">Environment: </span>
      {label}
    </span>
  )
}

/** Marks a salary payment that came from an admin test pay-in. */
export function TestPayinTag() {
  return (
    <span className="inline-flex h-5 items-center rounded-full border border-dashed border-[#7a5af8] bg-[#f4f3ff] px-2 text-[11px] leading-4 font-medium whitespace-nowrap text-[#5925dc]">
      Test pay-in
    </span>
  )
}

/** An action the role can't use: shown disabled, with the reason on hover and focus. */
export function RoleLockedButton({ label, className }: { label: string; className?: string }) {
  return (
    <HintTooltip hint={ROLE_CANT}>
      <Button type="button" variant="light-outline" disabled aria-disabled="true" className={cn("h-9 rounded-[10px] px-3", className)}>
        {label}
      </Button>
    </HintTooltip>
  )
}

/** In-shell state for a page the role can't open. The backend refuses the data either way. */
export function NoAccess() {
  useAdminPageMeta("No access")
  return (
    <div role="alert" className="flex flex-col items-start gap-2 rounded-[20px] border border-[#e4e4e4] bg-[#fff] p-6">
      <h1 className="text-xl leading-7 font-medium text-[#171918]">You don&apos;t have access to this page</h1>
      <p className="text-sm leading-5 text-[#555653]">Your role doesn&apos;t include this part of the console.</p>
      <Link to="/admin" className="text-sm text-blue-500 hover:underline">
        Back to the overview
      </Link>
    </div>
  )
}
