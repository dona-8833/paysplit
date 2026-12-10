import { cn } from "cn"
import { Link } from "react-router"

import { MaskedField } from "@/components/common/MaskedField"
import { StatusBadge } from "@/components/common/StatusBadge"
import { Button } from "@/components/ui/button"

import { useKycStatus } from "../hooks"
import { KYC_STATUS_BADGES, kycStatusAction, kycStatusMessage } from "../kyc-status"
import type { KycStatusOut } from "../kyc-types"
import type { KycStatus } from "../types"

export function KycStatusBadge({ status, className }: { status: KycStatus; className?: string }) {
  const badge = KYC_STATUS_BADGES[status] ?? KYC_STATUS_BADGES.not_started
  const Icon = badge.icon
  return (
    <StatusBadge
      tone={badge.tone}
      label={badge.label}
      icon={<Icon aria-hidden="true" className="size-3.5" />}
      className={className}
    />
  )
}

const METHOD_NAMES: Record<string, string> = { bvn: "BVN", nin: "NIN" }

type KycStatusViewProps = {
  status: KycStatusOut
  /** Hide the action button, e.g. on the screen that action would open. */
  hideAction?: boolean
  compact?: boolean
  className?: string
}

/** The verification status, the server's next step and, when there is one, a button for it. */
export function KycStatusView({ status, hideAction, compact, className }: KycStatusViewProps) {
  const action = hideAction ? null : kycStatusAction(status)
  const methodName = status.method ? (METHOD_NAMES[status.method] ?? status.method.toUpperCase()) : "ID number"
  return (
    <div
      className={cn(
        "flex flex-col items-start gap-3 rounded-[20px] border border-[#e4e4e4] bg-[#fff] font-inter",
        compact ? "p-4" : "p-6",
        className,
      )}
    >
      <div className="flex w-full flex-wrap items-center justify-between gap-2">
        <h2 className={cn("font-semibold text-ink-900", compact ? "text-base leading-5" : "text-lg leading-6")}>
          Identity verification
        </h2>
        {/* Announces status changes (polling, sync) to screen readers. */}
        <div aria-live="polite" aria-atomic="true">
          <span className="sr-only">Verification status: </span>
          <KycStatusBadge status={status.overall_status} />
        </div>
      </div>
      <p className="text-sm leading-5 text-ink-700">{kycStatusMessage(status)}</p>
      {status.id_masked && (
        <MaskedField label={methodName} value={status.id_masked} className="text-sm leading-5 text-ink-600" />
      )}
      {action?.kind === "link" && (
        <Button asChild variant="brand">
          <Link to={action.to}>{action.label}</Link>
        </Button>
      )}
      {action?.kind === "external" && (
        <Button asChild variant="brand">
          <a href={action.href}>{action.label}</a>
        </Button>
      )}
    </div>
  )
}

/**
 * GET /kyc/status as a card, for the dashboard, KYC pages and settings. `poll` keeps it fresh while
 * a verification is in progress or in review (KYC pages only).
 */
export function KycStatusCard({
  poll = false,
  hideAction,
  compact,
  className,
}: { poll?: boolean } & Omit<KycStatusViewProps, "status">) {
  const status = useKycStatus({ poll })
  if (status.isPending) {
    return (
      <div role="status" aria-label="Loading verification status" className={cn("flex flex-col gap-2 p-4", className)}>
        <span className="h-4 w-40 animate-pulse rounded bg-[#e9ecef]" />
        <span className="h-3 w-64 max-w-full animate-pulse rounded bg-[#e9ecef]" />
      </div>
    )
  }
  if (status.isError) {
    return (
      <div role="alert" className={cn("flex flex-wrap items-center gap-3 p-4 font-inter text-sm text-ink-700", className)}>
        We couldn&apos;t load your verification status.
        <Button type="button" variant="light-outline" size="sm" onClick={() => void status.refetch()}>
          Try again
        </Button>
      </div>
    )
  }
  return <KycStatusView status={status.data} hideAction={hideAction} compact={compact} className={className} />
}
