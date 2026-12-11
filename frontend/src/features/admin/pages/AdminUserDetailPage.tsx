import { useId, useRef, type KeyboardEvent } from "react"
import { cn } from "cn"
import { useParams, useSearchParams } from "react-router"

import { ResourceNotFound } from "@/components/common/ResourceNotFound"
import { StatCard } from "@/components/common/StatCard"
import { PageHeader } from "@/components/layout/AppShell"
import { SectionError, SectionSkeleton } from "@/features/dashboard/components/SectionState"
import { formatDate, formatMinorNaira, ordinal } from "@/lib/format"
import { isNotFound } from "@/lib/errors"

import { AdminAvatar, ContentFrame, KycBadge } from "../components/AdminBits"
import { useAdminUser } from "../hooks"
import { BeneficiariesTab, ProfileTab, SplitRulesTab, TransactionsTab, WalletsTab } from "../tabs/UserTabs"
import type { AdminUserDetail } from "../types"

const TABS = [
  { value: "transactions", label: "Transactions", Panel: TransactionsTab },
  { value: "split", label: "Split", Panel: SplitRulesTab },
  { value: "wallets", label: "Wallets", Panel: WalletsTab },
  { value: "beneficiaries", label: "Beneficiary", Panel: BeneficiariesTab },
  { value: "profile", label: "Profile & Verification", Panel: ProfileTab },
] as const

type TabValue = (typeof TABS)[number]["value"]

function ProfileHeader({ user }: { user: AdminUserDetail }) {
  const name = `${user.first_name} ${user.last_name}`
  return (
    <section aria-label="User" className="flex flex-wrap items-center gap-4 rounded-[24px] bg-[#f9f9f9] px-6 py-8 sm:px-7">
      <AdminAvatar name={name} size={72} />
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-arimo text-[28px] leading-9 text-[#171918] sm:text-[32px]">{name}</h2>
          <KycBadge status={user.kyc_status} />
        </div>
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-[#171918]">
          <span className="text-lg break-all">{user.email}</span>
          <span>Country: {user.country ?? "—"}</span>
          <span>Joined: {formatDate(user.joined_at, { timeZone: "Africa/Lagos" })}</span>
        </p>
      </div>
    </section>
  )
}

function UserStats({ user }: { user: AdminUserDetail }) {
  const { stats } = user
  const cards: { title: string; tab: TabValue; value: string | number; footer?: string }[] = [
    { title: "Active Wallets", tab: "wallets", value: stats.wallets, footer: `Total balance: ${formatMinorNaira(stats.wallets_balance_minor)}` },
    { title: "Saved Beneficiaries", tab: "beneficiaries", value: stats.beneficiaries, footer: `Across ${stats.beneficiary_categories} categories` },
    { title: "Active Split Rules", tab: "split", value: stats.active_split_rules },
    {
      title: "Expected Salary Date",
      tab: "profile",
      value: stats.expected_salary_day ? `${ordinal(stats.expected_salary_day)} of month` : "Not set",
    },
  ]
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((card) => (
        <StatCard key={card.title} title={card.title} to={`?tab=${card.tab}`} value={card.value} footer={card.footer && <span>{card.footer}</span>} />
      ))}
    </div>
  )
}

/** Accessible tabs (arrow keys move between them), styled like the Figma pill menu. */
function UserTabList({ value, onChange, panelId }: { value: TabValue; onChange: (tab: TabValue) => void; panelId: string }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  function onKeyDown(event: KeyboardEvent, index: number) {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0
    if (!step) return
    event.preventDefault()
    const next = (index + step + TABS.length) % TABS.length
    onChange(TABS[next].value)
    refs.current[next]?.focus()
  }
  return (
    <div role="tablist" aria-label="User details" className="flex w-fit max-w-full flex-wrap items-center rounded-[14px] bg-[#f9f9f9] p-[3px]">
      {TABS.map((tab, index) => {
        const selected = tab.value === value
        return (
          <button
            key={tab.value}
            ref={(node) => {
              refs.current[index] = node
            }}
            type="button"
            role="tab"
            id={`${panelId}-${tab.value}`}
            aria-selected={selected}
            aria-controls={panelId}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={cn(
              "border px-3 py-2 text-sm whitespace-nowrap transition-colors focus-visible:ring-3 focus-visible:ring-blue-500/30 focus-visible:outline-none",
              selected ? "rounded-[12px] border-[#fff] bg-[rgb(0_0_0/5%)] font-medium text-[#000]" : "rounded-[8px] border-transparent text-[#888] hover:text-[#000]",
            )}
          >
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}

/** Admin › Manage Users › a user (Figma "Admin / User details"), one tab at a time from ?tab=. */
export function AdminUserDetailPage() {
  const { userId = "" } = useParams()
  const [params, setParams] = useSearchParams()
  const panelId = useId()
  const user = useAdminUser(userId)
  const tab = TABS.find((entry) => entry.value === params.get("tab")) ?? TABS[0]
  const name = user.data ? `${user.data.first_name} ${user.data.last_name}` : "User"

  const openTab = (value: TabValue) =>
    setParams(value === TABS[0].value ? {} : { tab: value }, { replace: true })

  return (
    <div className="flex w-full max-w-[1440px] flex-col">
      <PageHeader title="Users" breadcrumbs={[{ label: "Dashboard", to: "/admin" }, { label: "Manage Users", to: "/admin/users" }, { label: name }]} />
      <div className="flex flex-col gap-6 px-4 md:px-9">
        {user.isPending ? (
          <SectionSkeleton label="Loading user" lines={4} />
        ) : user.isError ? (
          isNotFound(user.error) ? (
            <ResourceNotFound backTo="/admin/users" backLabel="Back to users" />
          ) : (
            <SectionError what="this user" onRetry={() => void user.refetch()} />
          )
        ) : (
          <>
            <ProfileHeader user={user.data} />
            <UserStats user={user.data} />
            <UserTabList value={tab.value} onChange={openTab} panelId={panelId} />
            <ContentFrame>
              <div role="tabpanel" id={panelId} aria-labelledby={`${panelId}-${tab.value}`}>
                <tab.Panel key={tab.value} userId={userId} />
              </div>
            </ContentFrame>
          </>
        )}
      </div>
    </div>
  )
}
