import type { ReactNode } from "react"
import { cn } from "cn"
import { AlertCircle, Clock, Loader2, ShieldAlert } from "lucide-react"
import { Link } from "react-router"

import { AccountDetailsCard } from "@/components/common/AccountDetailsCard"
import { RestrictionNotice } from "@/components/common/RestrictionNotice"
import { StatusBadge } from "@/components/common/StatusBadge"
import { Button } from "@/components/ui/button"
import { SUPPORT_EMAIL } from "@/config/constants"
import { describeRestriction } from "@/lib/restrictions"

import { stepPath } from "@/features/onboarding/step-routes"

import { useRetrySalaryAccount, useSalaryAccount } from "../hooks"
import { failedMessage, shareText, type SalaryAccount } from "../types"
import { RequestAccountForm } from "./RequestAccountForm"
import { ShareAccount } from "./ShareAccount"
import { TestAccountBadge, TestModeHint } from "./TestMode"

const SUPPORT_HREF = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Salary account")}`

function StateMessage({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex items-start gap-3 font-inter">
      <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-[#eef5fb] text-blue-500">
        {icon}
      </span>
      <div className="flex min-w-0 flex-col items-start gap-1">
        <p className="text-base leading-6 font-medium text-ink-900">{title}</p>
        {children}
      </div>
    </div>
  )
}

function Body({ children }: { children: ReactNode }) {
  return <p className="text-sm leading-5 text-ink-600">{children}</p>
}

function SupportLink() {
  return (
    <a href={SUPPORT_HREF} className="text-sm leading-5 font-medium text-blue-500 underline">
      Contact support
    </a>
  )
}

/**
 * The way forward from a failed account, from the server's next_action: Retry, Complete profile (the
 * profile step: something the provider needs is missing) or Contact support.
 */
export function FailedNextAction({ account }: { account: SalaryAccount }) {
  const retry = useRetrySalaryAccount()
  const code = account.next_action?.code
  return (
    <>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        {code === "RETRY" && (
          <Button type="button" variant="brand" disabled={retry.isPending} onClick={() => retry.mutate()}>
            {retry.isPending ? "Trying again…" : "Retry"}
          </Button>
        )}
        {code === "COMPLETE_PROFILE" ? (
          <Link
            to={stepPath("profile")}
            className="flex h-8 items-center rounded-lg bg-blue-500 px-3 text-sm leading-5 font-medium text-[#fff] hover:bg-blue-600"
          >
            Complete profile
          </Link>
        ) : (
          <SupportLink />
        )}
      </div>
      {retry.isError && (
        <p role="alert" className="text-sm leading-5 text-destructive">
          {describeRestriction(retry.error)?.message ?? "That didn't work. Please try again in a few minutes."}
        </p>
      )}
    </>
  )
}

function FailedState({ account }: { account: SalaryAccount }) {
  return (
    <StateMessage icon={<AlertCircle aria-hidden="true" className="size-5" />} title="We couldn't open your account">
      <Body>{failedMessage(account)}</Body>
      <FailedNextAction account={account} />
    </StateMessage>
  )
}

/** Account name, number and bank, with copy and share. */
export function ActiveAccount({ account, compact = false }: { account: SalaryAccount; compact?: boolean }) {
  const text = account.share_text ?? shareText(account)
  if (!account.account_number) return null
  return (
    <div className="flex flex-col gap-4">
      <AccountDetailsCard
        accountNumber={account.account_number}
        className={cn(compact && "border-0 px-0 pt-0 pb-0")}
        details={[
          { label: "Account Name:", value: account.account_name ?? "" },
          {
            label: "Bank Name:",
            value: (
              <span className="inline-flex flex-wrap items-center gap-2">
                {account.bank_name ?? ""}
                {account.is_test && <TestAccountBadge />}
              </span>
            ),
          },
        ]}
      />
      {account.is_test && <TestModeHint />}
      {text && !compact && <ShareAccount text={text} />}
    </div>
  )
}

type SalaryAccountViewProps = {
  /** "page": full states, including the request form. "summary": one short state for cards and menus. */
  variant?: "page" | "summary"
  className?: string
}

/** FR-07: the salary account in whichever state the server reports, with the next step. */
export function SalaryAccountView({ variant = "page", className }: SalaryAccountViewProps) {
  const account = useSalaryAccount()
  const summary = variant === "summary"
  const { capability } = account

  let content: ReactNode
  if (capability.isLoading || (capability.allowed && account.isPending)) {
    content = (
      <div role="status" aria-label="Loading salary account" className="flex flex-col gap-2">
        <span className="h-4 w-28 animate-pulse rounded bg-[#eef0f2]" />
        <span className="h-9 w-48 animate-pulse rounded bg-[#eef0f2]" />
      </div>
    )
  } else if (!capability.allowed) {
    const restriction = describeRestriction({
      code: "ACTION_RESTRICTED",
      message: capability.message,
      details: { action: "request_salary_account", reason_code: capability.reasonCode, unlock_step: capability.unlockStep },
    })
    content = (
      <StateMessage icon={<ShieldAlert aria-hidden="true" className="size-5" />} title="Salary account is locked">
        {restriction && <RestrictionNotice restriction={restriction} />}
      </StateMessage>
    )
  } else if (account.isError || !account.data) {
    content = (
      <div role="alert" className="flex flex-col items-start gap-2 font-inter">
        <Body>We couldn&apos;t load your salary account.</Body>
        <Button type="button" variant="light-outline" onClick={() => void account.refetch()}>
          Try again
        </Button>
      </div>
    )
  } else {
    const data = account.data
    switch (data.status) {
      case "active":
        content = summary ? (
          <div className="flex flex-col gap-2">
            <ActiveAccount account={data} compact />
            <Link to="/salary-account" className="text-sm leading-5 font-medium text-blue-500 underline">
              Share account details
            </Link>
          </div>
        ) : (
          <ActiveAccount account={data} />
        )
        break
      case "not_requested":
        content =
          data.required_fields.length > 0 ? (
            summary ? (
              <StateMessage icon={<Clock aria-hidden="true" className="size-5" />} title="Request your salary account">
                <Body>A few details and your account is ready.</Body>
                <Link to="/salary-account" className="text-sm leading-5 font-medium text-blue-500 underline">
                  Request account
                </Link>
              </StateMessage>
            ) : (
              <RequestAccountForm fields={data.required_fields} />
            )
          ) : (
            <StateMessage
              icon={<Clock aria-hidden="true" className="size-5" />}
              title="We're creating your salary account"
            >
              <Body>This starts automatically after your ID is verified.</Body>
            </StateMessage>
          )
        break
      case "pending":
        content = (
          <StateMessage
            icon={<Loader2 aria-hidden="true" className="size-5 animate-spin motion-reduce:animate-none" />}
            title="Opening your salary account"
          >
            <Body>This usually takes a few minutes. This page updates on its own.</Body>
          </StateMessage>
        )
        break
      case "failed":
        content = <FailedState account={data} />
        break
      case "closed":
        content = (
          <StateMessage icon={<ShieldAlert aria-hidden="true" className="size-5" />} title="This salary account is closed.">
            <Body>Payments into it are no longer accepted.</Body>
          </StateMessage>
        )
        break
      case "suspended":
        content = (
          <StateMessage icon={<ShieldAlert aria-hidden="true" className="size-5" />} title="Your salary account is suspended">
            <Body>
              {data.next_action?.message ?? "Payments into this account are on hold. Contact support to restore it."}
            </Body>
            <SupportLink />
          </StateMessage>
        )
        break
    }
  }

  const status = account.data?.status
  return (
    <div className={cn("flex flex-col gap-4", className)}>
      {!summary && status && (
        <StatusBadge
          tone={status === "active" ? "success" : status === "pending" ? "pending" : status === "not_requested" || status === "closed" ? "neutral" : "attention"}
          label={STATUS_LABELS[status]}
          className="self-start"
        />
      )}
      {/* Status changes (pending -> active) are announced. */}
      <div aria-live="polite">{content}</div>
    </div>
  )
}

const STATUS_LABELS: Record<SalaryAccount["status"], string> = {
  not_requested: "Not requested",
  pending: "Opening",
  active: "Active",
  failed: "Needs attention",
  suspended: "Suspended",
  closed: "Closed",
}
