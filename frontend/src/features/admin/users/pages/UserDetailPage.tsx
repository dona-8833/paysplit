import { useRef, type KeyboardEvent } from "react"
import { useParams, useSearchParams } from "react-router"
import { cn } from "cn"

import { ResourceNotFound } from "@/components/common/ResourceNotFound"
import { formatOrdinalDay } from "@/features/destinations/format"
import { SectionSkeleton } from "@/features/dashboard/components/SectionState"
import { isNotFound } from "@/lib/errors"
import { formatMinorNaira } from "@/lib/format"

import { AccountStatusBadge, InlineError, VerificationBadge } from "../../components/AdminUi"
import { RequirePermission } from "../../components/IfPermitted"
import { PayinAction } from "../../components/PayinAction"
import { StatCard } from "../../components/StatCard"
import type { Permission } from "../../auth/schemas"
import { useAdminMe } from "../../auth/hooks"
import { useUser } from "../hooks"
import { Frame, UsersHeader } from "../components/ManageUi"
import { BeneficiaryTab, ProfileTab, SplitTab, TransactionsTab, WalletsTab } from "../components/UserDetailTabs"
import { countryName, ordinal } from "../manage-format"
import type { AdminUserDetail } from "../schemas"

type TabId = "transactions" | "split" | "wallets" | "beneficiary" | "profile"

const TABS: { id: TabId; label: string; permission: Permission }[] = [
  { id: "transactions", label: "Transactions", permission: "executions_read" },
  { id: "split", label: "Split", permission: "rules_read" },
  { id: "wallets", label: "Wallets", permission: "destinations_read" },
  { id: "beneficiary", label: "Beneficiary", permission: "destinations_read" },
  { id: "profile", label: "Profile & Verification", permission: "users_read" },
]

export function UserDetailPage() {
  return (
    <RequirePermission permission="users_read">
      <UserDetail />
    </RequirePermission>
  )
}

const day = (value: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date(value))

/** /admin/users/:userId (FR-30, FR-31, Figma "Manage Users" user page). The tab is in ?tab=. */
function UserDetail() {
  const { userId = "" } = useParams()
  const [params, setParams] = useSearchParams()
  const permissions = useAdminMe().data?.permissions ?? []
  const tabs = TABS.filter((tab) => permissions.includes(tab.permission))
  const active = tabs.find((tab) => tab.id === params.get("tab")) ?? tabs[0]
  const user = useUser(userId)
  const tabRefs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({})
  const name = user.data ? `${user.data.profile.first_name} ${user.data.profile.last_name}`.trim() : "User"
  const crumbs = [{ label: "Dashboard", to: "/admin" }, { label: "Manage Users", to: "/admin/users" }, { label: name }]

  if (user.isError) {
    return (
      <div className="flex w-full flex-col">
        <UsersHeader metaTitle="User" crumbs={crumbs} />
        {isNotFound(user.error) ? (
          <ResourceNotFound backTo="/admin/users" backLabel="Back to users" />
        ) : (
          <InlineError what="this user" error={user.error} onRetry={() => void user.refetch()} />
        )}
      </div>
    )
  }
  if (!user.data) return <SectionSkeleton label="Loading user" lines={5} />

  const data = user.data
  const can = (id: TabId) => tabs.some((tab) => tab.id === id)
  const select = (id: TabId) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.set("tab", id)
        return next
      },
      { replace: true },
    )

  function onKey(event: KeyboardEvent, index: number) {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0
    if (!step) return
    event.preventDefault()
    const next = tabs[(index + step + tabs.length) % tabs.length]
    select(next.id)
    tabRefs.current[next.id]?.focus()
  }

  const expectedDay = data.schedule?.expected_day
  const nextSplit = data.schedule?.next_expected_date ? formatOrdinalDay(data.schedule.next_expected_date) : null

  return (
    <div className="flex w-full flex-col">
      <UsersHeader metaTitle={`User · ${name}`} crumbs={crumbs} />
      <ProfileCard user={data} name={name} />

      <section aria-label="Summary" className="grid grid-cols-2 gap-3 pt-5 sm:gap-4 xl:grid-cols-4 xl:gap-5">
        <StatCard
          label="Active Wallet"
          value={data.counts.wallets.toLocaleString("en-NG")}
          note={`Cumulative balance: ${formatMinorNaira(data.balances.wallets_total_minor).replace("₦", "NGN ")}`}
          onClick={can("wallets") ? () => select("wallets") : undefined}
        />
        <StatCard
          label="Saved Beneficiaries"
          value={data.counts.beneficiaries.toLocaleString("en-NG")}
          note={
            data.counts.beneficiary_categories !== undefined
              ? `Across ${data.counts.beneficiary_categories} ${data.counts.beneficiary_categories === 1 ? "category" : "categories"}`
              : undefined
          }
          onClick={can("beneficiary") ? () => select("beneficiary") : undefined}
        />
        <StatCard label="Active Split Rule" value={data.counts.active_rules.toLocaleString("en-NG")} onClick={can("split") ? () => select("split") : undefined} />
        <StatCard
          label="Expected Salary Date"
          value={expectedDay ? `${ordinal(expectedDay)} of month` : "Not set"}
          note={nextSplit ? `Next: ${nextSplit}` : undefined}
          onClick={can("profile") ? () => select("profile") : undefined}
        />
      </section>

      {tabs.length > 0 && (
        <div className="py-6 sm:overflow-x-auto sm:py-[22px]">
          <div role="tablist" aria-label="User details" className="inline-flex flex-wrap items-center gap-0.5 rounded-[12px] sm:h-10 sm:flex-nowrap border border-[#ececec] bg-[#f4f4f4] p-[3px] sm:ml-4">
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
                  "h-[34px] rounded-[9px] px-3 text-sm leading-5 whitespace-nowrap text-[#8a8a8a] outline-none hover:text-[#171918] focus-visible:ring-2 focus-visible:ring-blue-500",
                  tab.id === active?.id && "bg-[#e9e9e9] font-medium text-[#171918]",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      )}
      {active && (
        <div role="tabpanel" id={`panel-${active.id}`} aria-labelledby={`tab-${active.id}`}>
          {active.id === "transactions" && <TransactionsTab userId={userId} />}
          {active.id === "split" && <SplitTab userId={userId} />}
          {active.id === "wallets" && <WalletsTab userId={userId} />}
          {active.id === "beneficiary" && <BeneficiaryTab userId={userId} nextSplit={nextSplit} />}
          {active.id === "profile" && <ProfileTab user={data} />}
        </div>
      )}
    </div>
  )
}

/** Photo, name with the verification badge, email, country and join date (Figma user header). */
function ProfileCard({ user, name }: { user: AdminUserDetail; name: string }) {
  const { profile, verification } = user
  const initials = `${profile.first_name[0] ?? ""}${profile.last_name[0] ?? ""}`.toUpperCase()
  return (
    <Frame className="rounded-[24px] bg-[#f7f7f7] p-4 sm:border-0 sm:bg-[#f7f7f7] sm:px-7 sm:py-10">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-4">
        {profile.avatar_url ? (
          <img src={profile.avatar_url} alt="" width={72} height={72} className="block size-14 shrink-0 rounded-full object-cover sm:size-[72px]" />
        ) : (
          <span aria-hidden="true" className="flex size-14 shrink-0 items-center justify-center rounded-full bg-[#e3e6ea] text-lg font-semibold text-[#667085] sm:size-[72px] sm:text-xl">
            {initials}
          </span>
        )}
        <div className="flex min-w-0 flex-1 basis-[200px] flex-col gap-1.5">
          <span className="flex flex-wrap items-center gap-2">
            <h2 className="text-2xl leading-8 font-normal text-[#171918] sm:text-[30px] sm:leading-9">{name}</h2>
            <VerificationBadge verification={verification.status} kycLabel={verification.kyc_status_label} />
            {profile.account_status !== "active" && <AccountStatusBadge status={profile.account_status} />}
          </span>
          <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm leading-5 text-[#171918]">
            <span className="text-base break-all sm:text-lg">{profile.email}</span>
            <span>Country: {countryName(profile.country_code)}</span>
            <span>Joined: {day(profile.created_at)}</span>
          </span>
        </div>
        <div className="max-sm:w-full">
          <PayinAction userId={profile.id} name={name} payin={user.payin} />
        </div>
      </div>
    </Frame>
  )
}
