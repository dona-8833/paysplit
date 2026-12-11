import { useRef, type KeyboardEvent } from "react"
import { useParams, useSearchParams } from "react-router"
import { cn } from "cn"

import { ResourceNotFound } from "@/components/common/ResourceNotFound"
import { isNotFound } from "@/lib/errors"

import { AccountStatusBadge, AdminPageHeader, InlineError, VerificationBadge } from "../../components/AdminUi"
import { RequirePermission } from "../../components/IfPermitted"
import { PayinAction } from "../../components/PayinAction"
import { SectionSkeleton } from "@/features/dashboard/components/SectionState"
import type { Permission } from "../../auth/schemas"
import { useAdminMe } from "../../auth/hooks"
import { useUser } from "../hooks"
import { BeneficiariesTab, ProfileTab, RulesTab, SalaryPaymentsTab, SplitsTab, WalletsTab } from "../components/UserTabs"

const TABS: { id: string; label: string; permission: Permission }[] = [
  { id: "profile", label: "Profile and verification", permission: "users_read" },
  { id: "salary-payments", label: "Salary payments", permission: "salary_payments_read" },
  { id: "wallets", label: "Wallets", permission: "destinations_read" },
  { id: "beneficiaries", label: "Beneficiaries", permission: "destinations_read" },
  { id: "split-rules", label: "Split rules", permission: "rules_read" },
  { id: "splits", label: "Splits", permission: "executions_read" },
]

export function UserDetailPage() {
  return (
    <RequirePermission permission="users_read">
      <UserDetail />
    </RequirePermission>
  )
}

/** /admin/users/:userId (FR-30, FR-31). Each tab loads only when it is opened; the tab is in ?tab=. */
function UserDetail() {
  const { userId = "" } = useParams()
  const [params, setParams] = useSearchParams()
  const permissions = useAdminMe().data?.permissions ?? []
  const tabs = TABS.filter((tab) => permissions.includes(tab.permission))
  const active = tabs.find((tab) => tab.id === params.get("tab")) ?? tabs[0]
  const user = useUser(userId)
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const crumbs = [{ label: "Users", to: "/admin/users" }, { label: user.data ? `${user.data.profile.first_name} ${user.data.profile.last_name}` : "User" }]

  if (user.isError && isNotFound(user.error)) {
    return (
      <div className="flex w-full max-w-[1280px] flex-col">
        <AdminPageHeader title="User" breadcrumbs={crumbs} />
        <ResourceNotFound backTo="/admin/users" backLabel="Back to users" />
      </div>
    )
  }
  if (user.isError) {
    return (
      <div className="flex w-full max-w-[1280px] flex-col">
        <AdminPageHeader title="User" breadcrumbs={crumbs} />
        <InlineError what="this user" error={user.error} onRetry={() => void user.refetch()} />
      </div>
    )
  }
  if (!user.data) return <SectionSkeleton label="Loading user" lines={5} />

  const data = user.data
  const name = `${data.profile.first_name} ${data.profile.last_name}`.trim()
  const select = (id: string) => setParams((current) => {
    const next = new URLSearchParams(current)
    next.set("tab", id)
    return next
  }, { replace: true })

  function onKey(event: KeyboardEvent, index: number) {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0
    if (!step) return
    event.preventDefault()
    const next = tabs[(index + step + tabs.length) % tabs.length]
    select(next.id)
    tabRefs.current[next.id]?.focus()
  }

  return (
    <div className="flex w-full max-w-[1280px] flex-col">
      <AdminPageHeader
        title={name}
        metaTitle={`User · ${name}`}
        breadcrumbs={crumbs}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span className="break-all">{data.profile.email}</span>
            <VerificationBadge verification={data.verification.status} kycLabel={data.verification.kyc_status_label} />
            <AccountStatusBadge status={data.profile.account_status} />
          </span>
        }
        actions={<PayinAction userId={data.profile.id} name={name} payin={data.payin} />}
      />
      <div role="tablist" aria-label="User details" className="flex gap-1 overflow-x-auto border-b border-[#e4e4e4]">
        {tabs.map((tab, index) => (
          <button
            key={tab.id}
            ref={(element) => {
              tabRefs.current[tab.id] = element
            }}
            role="tab"
            type="button"
            id={`tab-${tab.id}`}
            aria-selected={tab.id === active?.id}
            aria-controls={`panel-${tab.id}`}
            tabIndex={tab.id === active?.id ? 0 : -1}
            onClick={() => select(tab.id)}
            onKeyDown={(event) => onKey(event, index)}
            className={cn(
              "border-b-2 border-transparent px-3 py-2.5 text-sm whitespace-nowrap text-[#555653] hover:text-[#171918]",
              tab.id === active?.id && "border-blue-500 font-medium text-[#171918]",
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {active && (
        <div role="tabpanel" id={`panel-${active.id}`} aria-labelledby={`tab-${active.id}`} className="pt-5">
          {active.id === "profile" && <ProfileTab user={data} />}
          {active.id === "salary-payments" && <SalaryPaymentsTab userId={userId} />}
          {active.id === "wallets" && <WalletsTab userId={userId} />}
          {active.id === "beneficiaries" && <BeneficiariesTab userId={userId} />}
          {active.id === "split-rules" && <RulesTab userId={userId} />}
          {active.id === "splits" && <SplitsTab userId={userId} />}
        </div>
      )}
    </div>
  )
}
