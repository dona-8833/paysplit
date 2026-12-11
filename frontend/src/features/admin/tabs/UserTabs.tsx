import { useId, type ReactNode } from "react"

import { CategoryTag } from "@/components/common/CategoryTag"
import { StatusBadge } from "@/components/common/StatusBadge"
import { FilterTabs, TableFooter, TablePanel, TableSearch } from "@/components/common/TablePanel"
import { ProgressBar } from "@/components/ui/progress-bar"
import { SectionError, SectionSkeleton } from "@/features/dashboard/components/SectionState"
import { barPercent, formatCreatedDate, walletStyle } from "@/features/destinations/format"
import { categoryLabel } from "@/features/destinations/types"
import { allocationValueText } from "@/features/split-rules/format"
import { formatDate, formatDateTime, formatMinorNaira } from "@/lib/format"
import { maskAccount } from "@/lib/mask"

import { ADMIN_PAGE_SIZE, type ListParams } from "../api"
import { AdminTable, type Column } from "../components/AdminTable"
import { DirectionIcon, MoneyStatus, SignedAmount } from "../components/AdminBits"
import { shortDate } from "../format"
import {
  useDebouncedValue,
  useListState,
  useUserBeneficiaries,
  useUserProfile,
  useUserSplitRules,
  useUserTransactions,
  useUserWalletActivity,
  useUserWallets,
} from "../hooks"
import type {
  AdminBeneficiary,
  AdminSplitRule,
  AdminUserTransaction,
  AdminWallet,
  AdminWalletActivity,
  BeneficiaryFilter,
  KycCheck,
  Page,
  RuleFilter,
  TransactionFilter,
  WalletActivityFilter,
} from "../types"

type ListState<F extends string> = ReturnType<typeof useListState<F>>

function footerFor<T>(data: Page<T> | undefined, list: { page: number; setPage: (page: number) => void }) {
  if (!data) return undefined
  return (
    <TableFooter
      shown={data.items.length}
      total={data.total}
      page={list.page}
      pageCount={Math.max(1, Math.ceil(data.total / ADMIN_PAGE_SIZE))}
      onPageChange={list.setPage}
    />
  )
}

/** Search box plus filter tabs, the tools on every tab's table. */
function Tools<F extends string>({ what, list, options }: { what: string; list: ListState<F>; options: readonly { value: F; label: string }[] }) {
  return (
    <>
      <TableSearch label={`Search ${what}`} value={list.query} onChange={list.setQuery} />
      <FilterTabs label={`Filter ${what}`} options={options} value={list.filter} onChange={list.setFilter} />
    </>
  )
}

function useParams<F extends string>(list: ListState<F>): ListParams {
  const q = useDebouncedValue(list.query)
  return { page: list.page, q, filter: list.filter }
}

const dateTime = (value: string) => <span className="whitespace-nowrap">{formatDateTime(value)}</span>

function Destination({ text, direction, kind }: { text: string; direction: "in" | "out" | "internal"; kind?: string }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <DirectionIcon direction={direction} kind={kind} />
      <span className="truncate">{text}</span>
    </span>
  )
}

// --- Transactions ---

const TRANSACTION_FILTERS = [
  { value: "all", label: "All" },
  { value: "wallet", label: "Wallet" },
  { value: "beneficiary", label: "Beneficiary" },
] as const satisfies readonly { value: TransactionFilter; label: string }[]

const TRANSACTION_COLUMNS: Column<AdminUserTransaction>[] = [
  { key: "ref", header: "Reference", width: "minmax(170px,1fr)", cell: (row) => <span className="block truncate">{row.reference}</span> },
  {
    key: "dest",
    header: "Destination",
    width: "minmax(200px,1.2fr)",
    cell: (row) => <Destination text={row.description} direction={row.direction} kind={row.kind} />,
  },
  {
    key: "cat",
    header: "Category",
    width: "150px",
    cell: (row) => (row.category ? <CategoryTag>{categoryLabel(row.category, row.kind === "beneficiary" ? "beneficiary" : "wallet")}</CategoryTag> : "—"),
  },
  { key: "date", header: "Date", width: "180px", cell: (row) => dateTime(row.created_at) },
  { key: "status", header: "Status", width: "150px", cell: (row) => <MoneyStatus status={row.display_status} uncertain={row.is_uncertain} /> },
  { key: "amount", header: "Amount", width: "130px", cell: (row) => <SignedAmount minor={row.amount_minor} direction={row.direction} kind={row.kind} /> },
]

export function TransactionsTab({ userId }: { userId: string }) {
  const titleId = useId()
  const list = useListState<TransactionFilter>("all")
  const params = useParams(list)
  const rows = useUserTransactions(userId, params)
  return (
    <TablePanel title="Financial Activity" titleId={titleId} tools={<Tools what="transactions" list={list} options={TRANSACTION_FILTERS} />} footer={footerFor(rows.data, list)}>
      <AdminTable
        labelledBy={titleId}
        columns={TRANSACTION_COLUMNS}
        rows={rows.data?.items}
        rowKey={(row) => row.id}
        rowLabel={(row) => row.reference}
        minWidth={1100}
        isPending={rows.isPending}
        isError={rows.isError}
        onRetry={() => void rows.refetch()}
        what="this user's transactions"
        empty={{ title: "No transactions found", message: params.q || params.filter !== "all" ? "Try another search or filter." : "Nothing has moved yet." }}
      />
    </TablePanel>
  )
}

// --- Split rules ---

const RULE_FILTERS = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
] as const satisfies readonly { value: RuleFilter; label: string }[]

const RULE_COLUMNS: Column<AdminSplitRule>[] = [
  { key: "name", header: "Rule Name", width: "minmax(180px,1.2fr)", cell: (row) => <span className="block truncate">{row.name}</span> },
  { key: "dest", header: "Destination", width: "minmax(200px,1.3fr)", cell: (row) => <span className="block truncate">{row.destination_label}</span> },
  { key: "method", header: "Method", width: "110px", cell: (row) => allocationValueText(row.method, row.value) },
  { key: "created", header: "Date Created", width: "180px", cell: (row) => dateTime(row.created_at) },
  { key: "month", header: "Allocated This Month", width: "160px", cell: (row) => <span className="font-medium">{formatMinorNaira(row.allocated_this_month_minor)}</span> },
]

export function SplitRulesTab({ userId }: { userId: string }) {
  const titleId = useId()
  const list = useListState<RuleFilter>("all")
  const params = useParams(list)
  const rows = useUserSplitRules(userId, params)
  return (
    <TablePanel title="All Split Rules" titleId={titleId} tools={<Tools what="split rules" list={list} options={RULE_FILTERS} />} footer={footerFor(rows.data, list)}>
      <AdminTable
        labelledBy={titleId}
        columns={RULE_COLUMNS}
        rows={rows.data?.items}
        rowKey={(row) => row.id}
        rowLabel={(row) => row.name}
        minWidth={960}
        isPending={rows.isPending}
        isError={rows.isError}
        onRetry={() => void rows.refetch()}
        what="this user's split rules"
        empty={{ title: "No split rules found", message: params.q || params.filter !== "all" ? "Try another search or filter." : "This user hasn't set up a split rule." }}
      />
    </TablePanel>
  )
}

// --- Wallets ---

function AdminWalletCard({ wallet }: { wallet: AdminWallet }) {
  const { tint, icon } = walletStyle(wallet.category)
  const percent = barPercent(wallet.progress_percent)
  return (
    <article
      aria-label={wallet.name}
      style={{ backgroundImage: `linear-gradient(180deg, ${tint} 0%, rgb(255 255 255 / 0%) 100%)` }}
      className="@container flex min-w-0 flex-col rounded-[22px] px-5 pt-[30px] pb-8 sm:px-[30px]"
    >
      <div className="flex flex-wrap items-center gap-x-[9px] gap-y-3">
        <img src={icon} alt="" width={53} height={53} className="block size-[53px] shrink-0" />
        <div className="flex min-w-0 flex-1 flex-col">
          <h3 className="truncate text-base leading-5 text-[#000]">{wallet.name}</h3>
          <span className="text-xs leading-5 text-[#555653]">{categoryLabel(wallet.category)}</span>
        </div>
        <span className="w-full text-[28px] leading-[34px] text-[#171918] @[360px]:w-auto">{formatMinorNaira(wallet.balance_minor)}</span>
      </div>
      {wallet.target_amount_minor !== null ? (
        <>
          <div className="mt-[34px] flex items-center justify-between text-xs leading-[15px]">
            <span className="text-[#696969]">Target: {formatMinorNaira(wallet.target_amount_minor)}</span>
            <span className="font-bold text-[#000]">{percent ?? 0}%</span>
          </div>
          <ProgressBar value={percent ?? 0} label={`${wallet.name} goal progress`} className="mt-2" />
        </>
      ) : (
        <p className="mt-[34px] flex h-[49px] items-center text-xs leading-[15px] text-[#696969]">No target amount</p>
      )}
      <div className="mt-10 border-t border-dashed border-[#e7e7f4]" />
      <p className="mt-[27px] text-center text-sm leading-5 text-[#727272]">
        Created: <span className="ml-1.5">{formatCreatedDate(wallet.created_at)}</span>
      </p>
    </article>
  )
}

const ACTIVITY_FILTERS = [
  { value: "all", label: "All" },
  { value: "in", label: "Money in" },
  { value: "out", label: "Money out" },
] as const satisfies readonly { value: WalletActivityFilter; label: string }[]

const ACTIVITY_COLUMNS: Column<AdminWalletActivity>[] = [
  { key: "ref", header: "Reference", width: "minmax(170px,1fr)", cell: (row) => <span className="block truncate">{row.reference}</span> },
  {
    key: "dest",
    header: "Destination",
    width: "minmax(200px,1.2fr)",
    cell: (row) => <Destination text={row.description} direction={row.direction} kind="wallet" />,
  },
  { key: "cat", header: "Category", width: "150px", cell: (row) => (row.category ? <CategoryTag>{categoryLabel(row.category)}</CategoryTag> : "—") },
  { key: "date", header: "Date", width: "180px", cell: (row) => dateTime(row.created_at) },
  { key: "status", header: "Status", width: "150px", cell: (row) => <MoneyStatus status={row.display_status} uncertain={row.is_uncertain} /> },
  {
    key: "amount",
    header: "Amount",
    width: "130px",
    cell: (row) => <SignedAmount minor={row.amount_minor} direction={row.direction} kind="wallet" />,
  },
]

export function WalletsTab({ userId }: { userId: string }) {
  const titleId = useId()
  const wallets = useUserWallets(userId)
  const list = useListState<WalletActivityFilter>("all")
  const params = useParams(list)
  const rows = useUserWalletActivity(userId, params)

  return (
    <div className="flex flex-col gap-6">
      <section aria-label="Wallets">
        {wallets.isPending ? (
          <SectionSkeleton label="Loading wallets" lines={3} />
        ) : wallets.isError ? (
          <SectionError what="this user's wallets" onRetry={() => void wallets.refetch()} />
        ) : wallets.data.length === 0 ? (
          <p className="p-5 text-sm text-[#555653]">This user has no wallets.</p>
        ) : (
          <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {wallets.data.map((wallet) => (
              <li key={wallet.id}>
                <AdminWalletCard wallet={wallet} />
              </li>
            ))}
          </ul>
        )}
      </section>
      <TablePanel title="All Wallet Activity" titleId={titleId} tools={<Tools what="wallet activity" list={list} options={ACTIVITY_FILTERS} />} footer={footerFor(rows.data, list)}>
        <AdminTable
          labelledBy={titleId}
          columns={ACTIVITY_COLUMNS}
          rows={rows.data?.items}
          rowKey={(row) => row.id}
          rowLabel={(row) => row.reference}
          minWidth={1100}
          isPending={rows.isPending}
          isError={rows.isError}
          onRetry={() => void rows.refetch()}
          what="wallet activity"
          empty={{ title: "No wallet activity", message: params.q || params.filter !== "all" ? "Try another search or filter." : "Nothing has moved in or out of a wallet yet." }}
        />
      </TablePanel>
    </div>
  )
}

// --- Beneficiaries ---

const BENEFICIARY_FILTERS = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
] as const satisfies readonly { value: BeneficiaryFilter; label: string }[]

const BENEFICIARY_COLUMNS: Column<AdminBeneficiary>[] = [
  { key: "name", header: "Recipient / Entity", width: "minmax(180px,1.2fr)", cell: (row) => <span className="block truncate">{row.name}</span> },
  { key: "bank", header: "Bank Name", width: "minmax(160px,1fr)", cell: (row) => <span className="block truncate">{row.bank_name}</span> },
  { key: "account", header: "Account Number", width: "150px", cell: (row) => <span className="tracking-[0.3px]">{maskAccount(row.account_masked)}</span> },
  { key: "cat", header: "Category", width: "170px", cell: (row) => <CategoryTag>{categoryLabel(row.category, "beneficiary")}</CategoryTag> },
  {
    key: "next",
    header: "Next split",
    width: "130px",
    cell: (row) => (row.next_split_date ? <span className="font-medium whitespace-nowrap">{shortDate(row.next_split_date)}</span> : <span className="text-[#727272]">No rule</span>),
  },
]

export function BeneficiariesTab({ userId }: { userId: string }) {
  const titleId = useId()
  const list = useListState<BeneficiaryFilter>("all")
  const params = useParams(list)
  const rows = useUserBeneficiaries(userId, params)
  return (
    <TablePanel title="All Beneficiaries" titleId={titleId} tools={<Tools what="beneficiaries" list={list} options={BENEFICIARY_FILTERS} />} footer={footerFor(rows.data, list)}>
      <AdminTable
        labelledBy={titleId}
        columns={BENEFICIARY_COLUMNS}
        rows={rows.data?.items}
        rowKey={(row) => row.id}
        rowLabel={(row) => row.name}
        minWidth={900}
        isPending={rows.isPending}
        isError={rows.isError}
        onRetry={() => void rows.refetch()}
        what="this user's beneficiaries"
        empty={{ title: "No beneficiaries found", message: params.q || params.filter !== "all" ? "Try another search or filter." : "This user hasn't saved a beneficiary." }}
      />
    </TablePanel>
  )
}

// --- Profile & verification ---

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-sm leading-5 text-[#727272]">{label}</dt>
      <dd className="text-base leading-6 text-[#000]">{children}</dd>
    </div>
  )
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col rounded-[24px] border border-[#e4e4e4] bg-[#f9f9f9] px-[7px] pb-[7px]">
      <h2 className="px-4 py-4 text-lg leading-[22px] text-[#171918]">{title}</h2>
      <div className="rounded-[20px] border border-[#e4e4e4] bg-[#fff] p-4">{children}</div>
    </section>
  )
}

const CHECK_STATUS: Record<string, { tone: "success" | "pending" | "danger" | "neutral"; label: string }> = {
  approved: { tone: "success", label: "Approved" },
  pending: { tone: "pending", label: "In review" },
  rejected: { tone: "danger", label: "Rejected" },
  not_started: { tone: "neutral", label: "Not started" },
}

function CheckRow({ check }: { check: KycCheck }) {
  const status = CHECK_STATUS[check.status] ?? { tone: "neutral" as const, label: check.status }
  return (
    <li className="flex flex-wrap items-start justify-between gap-2 py-2">
      <div className="flex flex-col">
        <span className="text-base leading-6 text-[#171918]">{check.label}</span>
        <span className="text-sm leading-5 text-[#727272]">{check.submitted_at ? `Submitted: ${formatDate(check.submitted_at)}` : "Not submitted"}</span>
      </div>
      <div className="flex flex-col items-end gap-1">
        <StatusBadge tone={status.tone} label={status.label} />
        {check.reviewed_by && <span className="text-sm leading-5 text-[#727272]">by: {check.reviewed_by}</span>}
      </div>
    </li>
  )
}

export function ProfileTab({ userId }: { userId: string }) {
  const profile = useUserProfile(userId)
  if (profile.isPending) return <SectionSkeleton label="Loading profile and verification" lines={6} />
  if (profile.isError) return <SectionError what="this user's profile" onRetry={() => void profile.refetch()} />
  const { salary_account: account, kyc_checks: checks } = profile.data

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(300px,420px)_1fr]">
      <div className="flex flex-col gap-4">
        <Card title="Account Details">
          {account ? (
            <dl className="flex flex-col gap-4">
              <div className="flex flex-col gap-0.5">
                <dt className="text-sm leading-5 text-[#727272]">Account Number</dt>
                <dd className="text-[40px] leading-[48px] tracking-[0.5px] text-[#000]">{maskAccount(account.account_masked)}</dd>
              </div>
              <Detail label="Account Name">{account.account_name}</Detail>
              <Detail label="Bank Name">{account.bank_name}</Detail>
            </dl>
          ) : (
            <p className="text-sm text-[#555653]">No salary account yet.</p>
          )}
        </Card>
        <Card title="Other Details">
          <dl className="flex flex-col gap-4">
            <Detail label="Salary Amount">{profile.data.salary_amount_minor === null ? "Not set" : formatMinorNaira(profile.data.salary_amount_minor)}</Detail>
            <Detail label="Phone Number">{profile.data.phone_masked ?? "Not given"}</Detail>
            <Detail label="Government ID / BVN / NIN">{profile.data.government_id_masked ?? "Not given"}</Detail>
          </dl>
        </Card>
      </div>
      <section className="flex flex-col self-start rounded-[24px] border border-[#e4e4e4] bg-[#f9f9f9] px-[7px] pb-[7px]">
        <h2 className="px-4 py-4 text-lg leading-[22px] text-[#171918]">KYC Verification Checklist</h2>
        <div className="rounded-[20px] border border-[#e4e4e4] bg-[#fff] px-4 py-2">
          {checks.length === 0 ? (
            <p className="py-2 text-sm text-[#555653]">No verification checks submitted yet.</p>
          ) : (
            <ul className="flex flex-col">
              {checks.map((check) => (
                <CheckRow key={check.key} check={check} />
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  )
}
