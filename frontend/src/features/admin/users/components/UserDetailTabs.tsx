import { useId, useMemo, useState, type ReactNode } from "react"
import { Eye, X } from "lucide-react"
import { Dialog } from "radix-ui"
import { cn } from "cn"

import { CategoryTag } from "@/components/common/CategoryTag"
import { FilterTabs, TableEmpty, TablePanel, TableSearch } from "@/components/common/TablePanel"
import { MoneyText } from "@/components/common/MoneyText"
import { StatusBadge, type BadgeTone } from "@/components/common/StatusBadge"
import { Button } from "@/components/ui/button"
import { WalletCard } from "@/features/destinations/components/WalletCard"
import type { AccentColor, WalletSummary } from "@/features/destinations/types"
import { ruleValueText } from "@/features/split-rules/format"
import { TransactionHistoryPanel, type HistoryScope } from "@/features/transactions/components/TransactionHistoryPanel"
import type { HistorySource } from "@/features/transactions/hooks"
import { rowDateTime } from "@/features/transactions/rows"
import { errorMessage } from "@/lib/errors"

import { InlineError } from "../../components/AdminUi"
import { IfPermitted } from "../../components/IfPermitted"
import { ADMIN_TIME_ZONE, humanize, watDate } from "../../lib/format"
import { adminKeys } from "../../lib/keys"
import { executionPath } from "../../lib/paths"
import { getUserTrace, getUserTransactions } from "../api"
import { useRecheckUserKyc, useUserBeneficiaries, useUserRules, useUserWallets } from "../hooks"
import type { AdminBeneficiary, AdminRule, AdminUserDetail, AdminWallet } from "../schemas"
import { Frame } from "./ManageUi"

/** The customer's own transactions, read through the admin API, with the admin trace. */
function useHistorySource(userId: string): HistorySource {
  return useMemo(
    () => ({
      key: adminKeys.userPart(userId, "transactions"),
      load: (filters, page, limit) => getUserTransactions(userId, filters, page, limit),
      trace: (transactionId) => ({
        queryKey: adminKeys.trace(userId, transactionId),
        load: () => getUserTrace(userId, transactionId),
        executionPath: (id) => executionPath(userId, id),
        transactionPath: () => null,
      }),
    }),
    [userId],
  )
}

const ACTIVITY_SCOPES: HistoryScope[] = [
  { value: "all", label: "All", types: [] },
  { value: "wallet", label: "Wallet", types: ["wallet_allocation", "wallet_to_salary"] },
  { value: "beneficiary", label: "Beneficiary", types: ["beneficiary_transfer", "transfer_reversal"] },
]

const WALLET_SCOPES: HistoryScope[] = [
  { value: "all", label: "All", types: ["wallet_allocation", "wallet_to_salary"] },
  { value: "in", label: "Money in", types: ["wallet_allocation"] },
  { value: "out", label: "Money out", types: ["wallet_to_salary"] },
]

// ---- Transactions -----------------------------------------------------------------------------

export function TransactionsTab({ userId }: { userId: string }) {
  const source = useHistorySource(userId)
  return (
    <Frame>
      <TransactionHistoryPanel title="Financial Activity" filters={{}} scopes={ACTIVITY_SCOPES} source={source} emptyMessage="This customer has no transactions yet." />
    </Frame>
  )
}

// ---- Split rules ------------------------------------------------------------------------------

const RULE_SHOW = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
] as const

const th = "h-[45px] px-3 text-left text-[13px] leading-4 font-normal whitespace-nowrap text-[#555653] first:pl-4 last:pr-4"
const td = "h-[50px] px-3 align-middle text-sm leading-5 text-[#171918] first:pl-4 last:pr-4"

function matches(text: string, q: string) {
  return text.toLowerCase().includes(q.trim().toLowerCase())
}

function destinationLabel(rule: AdminRule) {
  const where = rule.destination.type === "wallet" ? "wallet" : rule.destination.masked_account ? `acct ${rule.destination.masked_account}` : "beneficiary"
  return `${rule.destination.name} (${where})`
}

function TableState({ query, what }: { query: { isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown }; what: string }) {
  if (query.isPending) {
    return (
      <div role="status" aria-label={`Loading ${what}`} className="flex flex-col gap-2 p-4">
        {Array.from({ length: 3 }, (_, index) => (
          <div key={index} className="h-10 animate-pulse rounded-[8px] bg-[#f2f2f2]" />
        ))}
      </div>
    )
  }
  return (
    <div className="p-4">
      <InlineError what={what} error={query.error} onRetry={() => void query.refetch()} />
    </div>
  )
}

function Showing({ shown, total }: { shown: number; total: number }) {
  return (
    <p className="py-4 pl-[9px] text-sm leading-5 text-[#555653]">
      Showing {shown} of {total} {total === 1 ? "entry" : "entries"}
    </p>
  )
}

export function SplitTab({ userId }: { userId: string }) {
  const titleId = useId()
  const rules = useUserRules(userId, "all")
  const [show, setShow] = useState<(typeof RULE_SHOW)[number]["value"]>("all")
  const [q, setQ] = useState("")
  const all = (rules.data ?? []).filter((rule) => rule.status !== "deleted" && !rule.deleted_at)
  const rows = all.filter((rule) => (show === "all" || rule.status === show) && (!q.trim() || matches(`${rule.name} ${rule.destination.name}`, q)))

  return (
    <Frame>
      <TablePanel
        title="All Split Rules"
        titleId={titleId}
        tools={
          <>
            <TableSearch label="Search split rules" value={q} onChange={setQ} />
            <FilterTabs label="Show" options={RULE_SHOW} value={show} onChange={setShow} />
          </>
        }
        footer={rules.data ? <Showing shown={rows.length} total={all.length} /> : undefined}
      >
        {!rules.data ? (
          <TableState query={rules} what="split rules" />
        ) : rows.length === 0 ? (
          <TableEmpty title={all.length ? "No matching rules" : "No split rules yet"} message={all.length ? "Try another search or filter." : "This customer hasn't set up any rules."} />
        ) : (
          <>
          <ul aria-label="Split rules" className="md:hidden">
            {rows.map((rule) => (
              <li key={rule.id} className="flex flex-col gap-2 border-[#ececec] px-3 py-3.5 not-first:border-t">
                <span className="flex items-start justify-between gap-3">
                  <span className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-[#171918]">
                    {rule.name}
                    {rule.status !== "active" && <StatusBadge tone="neutral" label={humanize(rule.status)} />}
                    {rule.status === "active" && !rule.readiness.can_execute && <StatusBadge tone="pending" label="Not running" />}
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-0.5">
                    <span className="text-sm font-semibold tabular-nums">
                      <MoneyText whole minor={rule.allocated_this_month_minor ?? 0} />
                    </span>
                    <span className="text-xs leading-4 text-[#8a8a8a]">this month</span>
                  </span>
                </span>
                <span className="text-xs leading-4 text-[#555653]">
                  {ruleValueText(rule)} → {destinationLabel(rule)}
                </span>
                <span className="text-xs leading-4 text-[#8a8a8a]">Created {rowDateTime(rule.created_at, ADMIN_TIME_ZONE)}</span>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto md:block">
            <table aria-labelledby={titleId} className="w-full min-w-[820px] border-collapse">
              <thead>
                <tr>
                  <th scope="col" className={th}>Rule Name</th>
                  <th scope="col" className={th}>Destination</th>
                  <th scope="col" className={th}>Method</th>
                  <th scope="col" className={th}>Date Created</th>
                  <th scope="col" className={th}>Allocated This Month</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((rule) => (
                  <tr key={rule.id} className="border-t border-[#ececec]">
                    <td className={td}>
                      <span className="flex flex-wrap items-center gap-2">
                        {rule.name}
                        {rule.status !== "active" && <StatusBadge tone="neutral" label={humanize(rule.status)} />}
                        {rule.status === "active" && !rule.readiness.can_execute && <StatusBadge tone="pending" label="Not running" />}
                      </span>
                    </td>
                    <td className={td}>{destinationLabel(rule)}</td>
                    <td className={cn(td, "tabular-nums")}>{ruleValueText(rule)}</td>
                    <td className={cn(td, "whitespace-nowrap")}>{rowDateTime(rule.created_at, ADMIN_TIME_ZONE)}</td>
                    <td className={cn(td, "font-semibold tabular-nums")}>
                      <MoneyText whole minor={rule.allocated_this_month_minor ?? 0} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </TablePanel>
    </Frame>
  )
}

// ---- Wallets ----------------------------------------------------------------------------------

const asCard = (wallet: AdminWallet): WalletSummary => ({
  id: wallet.id,
  name: wallet.name,
  category: wallet.category,
  accent_color: (wallet.accent_color as AccentColor | null | undefined) ?? null,
  target_amount_minor: wallet.target_amount_minor,
  available_balance_minor: wallet.balance_minor,
  progress_percent: wallet.progress_percent,
  linked_rule: null,
  archived_at: wallet.archived_at,
  created_at: wallet.created_at,
})

export function WalletsTab({ userId }: { userId: string }) {
  const wallets = useUserWallets(userId)
  const source = useHistorySource(userId)
  const open = (wallets.data ?? []).filter((wallet) => !wallet.archived_at)
  return (
    <Frame className="flex flex-col gap-5">
      {!wallets.data ? (
        <TableState query={wallets} what="wallets" />
      ) : open.length === 0 ? (
        <p className="rounded-[20px] bg-[#f9f9f9] p-6 text-center text-sm text-[#555653]">This customer has no wallets.</p>
      ) : (
        <section aria-label="Wallets" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {open.map((wallet) => (
            <WalletCard key={wallet.id} wallet={asCard(wallet)} link={false} />
          ))}
        </section>
      )}
      <TransactionHistoryPanel title="All Wallet Activity" filters={{}} scopes={WALLET_SCOPES} perspective="wallet" source={source} emptyMessage="No money has moved in or out of wallets yet." />
    </Frame>
  )
}

// ---- Beneficiaries ----------------------------------------------------------------------------

const BENEFICIARY_SHOW = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
] as const

/** "Active" when its rule runs, "Paused" when its rule is paused or there is none. */
const beneficiaryState = (item: AdminBeneficiary) => (item.linked_rule?.status === "active" ? "active" : "paused")

export function BeneficiaryTab({ userId, nextSplit }: { userId: string; nextSplit: string | null }) {
  const titleId = useId()
  const beneficiaries = useUserBeneficiaries(userId)
  const [show, setShow] = useState<(typeof BENEFICIARY_SHOW)[number]["value"]>("all")
  const [q, setQ] = useState("")
  const [open, setOpen] = useState<AdminBeneficiary | null>(null)
  const all = (beneficiaries.data ?? []).filter((item) => !item.archived_at)
  const rows = all.filter((item) => (show === "all" || beneficiaryState(item) === show) && (!q.trim() || matches(`${item.name} ${item.bank_name} ${item.account_name}`, q)))

  return (
    <Frame>
      <TablePanel
        title="All Beneficiary"
        titleId={titleId}
        tools={
          <>
            <TableSearch label="Search beneficiaries" value={q} onChange={setQ} />
            <FilterTabs label="Show" options={BENEFICIARY_SHOW} value={show} onChange={setShow} />
          </>
        }
        footer={beneficiaries.data ? <Showing shown={rows.length} total={all.length} /> : undefined}
      >
        {!beneficiaries.data ? (
          <TableState query={beneficiaries} what="beneficiaries" />
        ) : rows.length === 0 ? (
          <TableEmpty title={all.length ? "No matching beneficiaries" : "No beneficiaries yet"} message={all.length ? "Try another search or filter." : "This customer hasn't saved anyone to pay."} />
        ) : (
          <>
          <ul aria-label="Beneficiaries" className="md:hidden">
            {rows.map((item) => (
              <li key={item.id} className="flex items-start justify-between gap-3 border-[#ececec] px-3 py-3.5 not-first:border-t">
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="text-sm text-[#171918]">{item.name}</span>
                  <span className="text-xs leading-4 break-words text-[#555653] tabular-nums">
                    {item.bank_name} · {item.account_number_masked}
                  </span>
                  <span className="flex flex-wrap items-center gap-2 text-xs leading-4 text-[#8a8a8a]">
                    <CategoryTag>{item.category_label}</CategoryTag>
                    {beneficiaryState(item) === "active" && nextSplit ? `Next split: ${nextSplit}` : "Paused"}
                  </span>
                </span>
                <ViewBeneficiary item={item} onOpen={setOpen} />
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto md:block">
            <table aria-labelledby={titleId} className="w-full min-w-[820px] border-collapse">
              <thead>
                <tr>
                  <th scope="col" className={th}>Recipient / Entity</th>
                  <th scope="col" className={th}>Bank Name</th>
                  <th scope="col" className={th}>Account Number</th>
                  <th scope="col" className={th}>Category</th>
                  <th scope="col" className={th}>Next split</th>
                  <th scope="col" className={cn(th, "text-right")}>Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((item) => (
                  <tr key={item.id} className="border-t border-[#ececec]">
                    <td className={td}>{item.name}</td>
                    <td className={td}>{item.bank_name}</td>
                    <td className={cn(td, "tabular-nums")}>{item.account_number_masked}</td>
                    <td className={td}>
                      <CategoryTag>{item.category_label}</CategoryTag>
                    </td>
                    <td className={cn(td, "font-medium")}>{beneficiaryState(item) === "active" && nextSplit ? nextSplit : <span className="font-normal text-[#8a8a8a]">—</span>}</td>
                    <td className={cn(td, "text-right")}>
                      <ViewBeneficiary item={item} onOpen={setOpen} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </TablePanel>
      <BeneficiarySheet userId={userId} beneficiary={open} onClose={() => setOpen(null)} />
    </Frame>
  )
}

function ViewBeneficiary({ item, onOpen }: { item: AdminBeneficiary; onOpen: (item: AdminBeneficiary) => void }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(item)}
      aria-label={`View ${item.name}`}
      className="inline-flex size-8 shrink-0 items-center justify-center rounded-[8px] text-[#3a3a3a] hover:bg-[#f2f4f7] focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none"
    >
      <Eye aria-hidden="true" className="size-5" />
    </button>
  )
}

/** A beneficiary's details and the transfers to them, in a sheet from the right. */
function BeneficiarySheet({ userId, beneficiary, onClose }: { userId: string; beneficiary: AdminBeneficiary | null; onClose: () => void }) {
  const source = useHistorySource(userId)
  return (
    <Dialog.Root open={Boolean(beneficiary)} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[rgb(0_0_0/30%)] backdrop-blur-[6px]" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed top-0 right-0 z-50 flex max-h-dvh w-full flex-col overflow-y-auto bg-[#fff] font-inter text-[#171918] shadow-ui-xl outline-none sm:w-[640px]"
        >
          {beneficiary && (
            <>
              <div className="flex h-[73px] shrink-0 items-center justify-between gap-4 px-4 sm:px-6">
                <Dialog.Title className="text-lg leading-6 font-medium">{beneficiary.name}</Dialog.Title>
                <Dialog.Close aria-label="Close" className="flex size-8 items-center justify-center rounded-[8px] hover:bg-[#f2f2f2]">
                  <X aria-hidden="true" className="size-5" />
                </Dialog.Close>
              </div>
              <div className="flex flex-col gap-5 px-4 pb-6 sm:px-6">
                <dl className="grid grid-cols-1 gap-4 rounded-[20px] border border-[#e4e4e4] p-4 text-sm min-[420px]:grid-cols-2">
                  <Detail label="Account name">{beneficiary.account_name || "—"}</Detail>
                  <Detail label="Bank">{beneficiary.bank_name}</Detail>
                  <Detail label="Account number">{beneficiary.account_number_masked}</Detail>
                  <Detail label="Category">{beneficiary.category_label}</Detail>
                  <Detail label="Name check">{beneficiary.verified ? "Verified with the bank" : "Not verified"}</Detail>
                  <Detail label="Split rule">
                    {beneficiary.linked_rule ? `${beneficiary.linked_rule.name} · ${humanize(beneficiary.linked_rule.status)}` : "No rule"}
                  </Detail>
                  <Detail label="Added">{watDate(beneficiary.created_at)}</Detail>
                </dl>
                <TransactionHistoryPanel
                  title="Transfer History"
                  filters={{ beneficiary_id: beneficiary.id }}
                  source={source}
                  searchable={false}
                  compact
                  emptyMessage="Nothing has been sent to this beneficiary yet."
                />
              </div>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-[#6b6b6b]">{label}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  )
}

// ---- Profile and verification -----------------------------------------------------------------

const CHECK_STATES: Record<string, { label: string; tone: BadgeTone }> = {
  passed: { label: "Approved", tone: "success" },
  failed: { label: "Failed", tone: "danger" },
  pending_review: { label: "In review", tone: "pending" },
  in_progress: { label: "In progress", tone: "info" },
  not_started: { label: "Not started", tone: "neutral" },
  not_required: { label: "Not required", tone: "neutral" },
}

function checkBadge(status: string | null | undefined, approved: boolean) {
  const state = approved && (!status || status === "passed") ? CHECK_STATES.passed : CHECK_STATES[status ?? "not_started"] ?? { label: humanize(status), tone: "neutral" as const }
  return <StatusBadge tone={state.tone} label={state.label} />
}

const day = (value: string | null | undefined) => (value ? new Intl.DateTimeFormat("en-CA", { timeZone: ADMIN_TIME_ZONE }).format(new Date(value)) : "—")

/** Grey card with one or more titled white boxes (Figma "Account Details" / "Other Details"). */
function Card({ groups, className }: { groups: { title: string; body: ReactNode }[]; className?: string }) {
  return (
    <div className={cn("flex flex-col rounded-[20px] border border-[#ececec] bg-[#f9f9f9] p-[7px]", className)}>
      {groups.map((group) => (
        <section key={group.title} className="flex flex-col">
          <h2 className="px-4 pt-3 pb-3.5 text-lg leading-6 text-[#000]">{group.title}</h2>
          <div className="flex flex-col gap-4 rounded-[16px] border border-[#e6e6e6] bg-[#fff] p-4">{group.body}</div>
        </section>
      ))}
    </div>
  )
}

function Field({ label, children, big = false }: { label: string; children: ReactNode; big?: boolean }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm leading-5 text-[#6b6b6b]">{label}</span>
      <span className={cn("break-words text-[#000]", big ? "text-[32px] leading-10 tracking-tight tabular-nums sm:text-[40px] sm:leading-[48px]" : "text-base leading-6")}>{children}</span>
    </div>
  )
}

export function ProfileTab({ user }: { user: AdminUserDetail }) {
  const { profile, verification, salary_account: account, schedule } = user
  const approved = verification.status === "verified"
  const idName = verification.id_type ? verification.id_type.toUpperCase() : "ID number"
  return (
    <Frame className="grid gap-4 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] lg:items-start">
      <Card
        groups={[
          {
            title: "Account Details",
            body: account ? (
              <>
                <Field label="Account Number:" big>
                  {account.account_number_masked}
                </Field>
                <Field label="Account Name:">{account.account_name || "—"}</Field>
                <Field label="Bank Name:">
                  {account.bank_name} / PaySplit {account.is_test && <span className="text-sm text-[#8a5a00]">(test)</span>}
                </Field>
                {account.status !== "active" && <Field label="Status:">{humanize(account.status)}</Field>}
              </>
            ) : (
              <p className="text-sm text-[#555653]">No salary account yet. It opens once verification is approved.</p>
            ),
          },
          {
            title: "Other Details",
            body: (
              <>
                <Field label="Salary Amount">{schedule?.monthly_salary_minor ? <MoneyText whole minor={schedule.monthly_salary_minor} /> : "Not set"}</Field>
                <Field label="Phone Number:">{profile.phone_masked ?? "—"}</Field>
                <Field label="Government ID / BVN / NIN:">{verification.id_masked ?? "—"}</Field>
                <Field label="Email:">
                  {profile.email} {!profile.email_verified && <span className="text-sm text-[#8a5a00]">(not verified)</span>}
                </Field>
                {profile.account_status !== "active" && <Field label="Account status:">{humanize(profile.account_status)}</Field>}
              </>
            ),
          },
        ]}
      />
      <Card
        groups={[
          {
            title: "KYC Verification Checklist:",
            body: (
              <>
                <div className="flex flex-col gap-1">
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-base leading-6">Biometric Selfie</span>
                    {checkBadge(verification.liveness_status, approved)}
                  </span>
                  <span className="flex flex-wrap items-center justify-between gap-2 text-sm leading-5 text-[#6b6b6b]">
                    <span>Submitted: {day(verification.submitted_at)}</span>
                    {verification.liveness_status && verification.liveness_status !== "not_started" && <span>by: Automated liveness check</span>}
                  </span>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-base leading-6">{idName}</span>
                    {checkBadge(verification.identity_status, approved)}
                  </span>
                  <span className="text-sm leading-5 text-[#6b6b6b]">Submitted: {day(verification.submitted_at)}</span>
                </div>
                <p className="text-sm leading-5 text-[#555653]">
                  Overall: <span className="text-[#171918]">{verification.kyc_status_label}</span>
                  {verification.decided_at && ` · decided ${day(verification.decided_at)}`}
                </p>
                <IfPermitted permission="users_kyc_recheck">
                  <KycRecheck userId={profile.id} />
                </IfPermitted>
              </>
            ),
          },
        ]}
      />
    </Frame>
  )
}

/** Re-asks the KYC provider; on approval the salary account is opened if it's missing. */
function KycRecheck({ userId }: { userId: string }) {
  const recheck = useRecheckUserKyc(userId)
  const [note, setNote] = useState("")

  async function run() {
    setNote("")
    try {
      const result = await recheck.mutateAsync()
      const account = result.salary_account_status ? ` Salary account: ${humanize(result.salary_account_status)}.` : ""
      setNote((result.changed ? `KYC is now ${result.kyc_status_label}.` : `No change: KYC is ${result.kyc_status_label}.`) + account)
    } catch (error) {
      setNote(errorMessage(error))
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button type="button" variant="light-outline" className="h-10 rounded-[12px] px-4" disabled={recheck.isPending} onClick={() => void run()}>
        {recheck.isPending ? "Checking…" : "Check KYC approval"}
      </Button>
      <p role="status" className="text-sm leading-5 text-[#555653]">
        {note}
      </p>
    </div>
  )
}
