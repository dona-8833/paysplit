import { useId, useState } from "react"
import { ChevronDown } from "lucide-react"
import { Link, useNavigate } from "react-router"
import { cn } from "cn"

import { MaskedField } from "@/components/common/MaskedField"
import { MoneyText } from "@/components/common/MoneyText"
import { StatusBadge } from "@/components/common/StatusBadge"
import { ProgressBar } from "@/components/ui/progress-bar"
import { allocationValueText, ruleValueText } from "@/features/split-rules/format"
import { executionPresentation } from "@/features/splits/format"
import { triggerLabel } from "@/features/transactions/labels"
import { formatPayCycle } from "@/lib/format"

import { Button } from "@/components/ui/button"
import { errorMessage } from "@/lib/errors"

import { DetailList, LoadMore, MutedTag, Panel, QueryBoundary, TestTag } from "../../components/AdminUi"
import { IfPermitted } from "../../components/IfPermitted"
import { DataTable, type Column } from "../../components/DataTable"
import { FilterSelect } from "../../components/Filters"
import { SalaryPaymentsTable } from "../../salary-payments/components/SalaryPaymentsTable"
import { humanize, watDate, watDateTime } from "../../lib/format"
import { executionPath } from "../../lib/paths"
import {
  useRecheckUserKyc,
  useRuleExecutions,
  useUserBeneficiaries,
  useUserExecutions,
  useUserRules,
  useUserSalaryPayments,
  useUserWallets,
} from "../hooks"
import type { AdminBeneficiary, AdminExecutionSummary, AdminRule, AdminUserDetail, AdminWallet, LinkedRule } from "../schemas"

function linkedRuleText(rule: LinkedRule | null) {
  if (!rule) return <span className="text-[#667085]">No rule</span>
  return (
    <span className="flex flex-col">
      <span>{rule.name}</span>
      <span className="text-xs text-[#555653]">
        {allocationValueText(rule.method, rule.value)} · priority {rule.priority} · {humanize(rule.status)}
      </span>
    </span>
  )
}

// ---- Profile and verification ----------------------------------------------------------------

export function ProfileTab({ user }: { user: AdminUserDetail }) {
  const { profile, verification, salary_account: account, balances, schedule } = user
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Panel id="profile-panel" title="Profile">
        <DetailList
          items={[
            ["First name", profile.first_name],
            ["Last name", profile.last_name],
            ["Email", <>{profile.email} {profile.email_verified ? "" : <MutedTag>Email not verified</MutedTag>}</>],
            ["Phone", profile.phone_masked ?? "—"],
            ["Country", profile.country_code],
            ["Joined", watDateTime(profile.created_at)],
            ["Account status", humanize(profile.account_status)],
            ...(profile.closure ? ([["Closure", humanize(profile.closure.status ?? "requested")]] as [string, string][]) : []),
          ]}
        />
      </Panel>
      <Panel id="verification-panel" title="Verification">
        <DetailList
          items={[
            ["KYC status", verification.kyc_status_label],
            ["ID type", humanize(verification.id_type)],
            ["ID number", verification.id_masked ? <MaskedField label="ID" value={verification.id_masked} /> : "—"],
            ["Decided", watDate(verification.decided_at)],
            ["Liveness", humanize(verification.liveness_status)],
          ]}
        />
        <IfPermitted permission="users_kyc_recheck">
          <KycRecheck userId={profile.id} />
        </IfPermitted>
      </Panel>
      <Panel id="salary-account-panel" title="Salary account">
        {account ? (
          <DetailList
            items={[
              ["Account name", account.account_name],
              ["Account number", <MaskedField label="Account" value={account.account_number_masked} />],
              ["Bank", <span className="flex items-center gap-2">{account.bank_name} {account.is_test && <TestTag />}</span>],
              ["Status", humanize(account.status)],
              ["Provisioned", watDate(account.provisioned_at)],
              ...(account.failure_code ? ([["Failure", account.failure_code]] as [string, string][]) : []),
              ["Expected salary day", schedule?.label ?? (schedule?.expected_day ? `Day ${schedule.expected_day} of the month` : "Not set")],
            ]}
          />
        ) : (
          <p className="text-sm text-[#555653]">No salary account yet.</p>
        )}
      </Panel>
      <Panel id="balances-panel" title="Balances">
        <DetailList
          items={[
            ["In salary account", balances.salary_account_minor === null ? "—" : <MoneyText minor={balances.salary_account_minor} />],
            ["Not yet split", <MoneyText minor={balances.unallocated_salary_minor} />],
            ["In wallets", <MoneyText minor={balances.wallets_total_minor} />],
            ["On its way to beneficiaries", <MoneyText minor={balances.pending_outgoing_minor} />],
          ]}
        />
      </Panel>
    </div>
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
      setNote(
        (result.changed ? `KYC is now ${result.kyc_status_label}.` : `No change: KYC is ${result.kyc_status_label}.`) + account,
      )
    } catch (error) {
      setNote(errorMessage(error))
    }
  }

  return (
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <Button type="button" variant="light-outline" className="h-10 rounded-[12px] px-4" disabled={recheck.isPending} onClick={() => void run()}>
        {recheck.isPending ? "Checking…" : "Check KYC approval"}
      </Button>
      <p role="status" className="text-sm leading-5 text-[#555653]">
        {note}
      </p>
    </div>
  )
}

// ---- Salary payments --------------------------------------------------------------------------

export function SalaryPaymentsTab({ userId }: { userId: string }) {
  const payments = useUserSalaryPayments(userId)
  return (
    <section aria-label="Salary payments" className="rounded-[20px] border border-[#e4e4e4] bg-[#fff]">
      <SalaryPaymentsTable
        rows={payments.data?.pages.flatMap((page) => page.items)}
        isPending={payments.isPending}
        isError={payments.isError}
        error={payments.error}
        onRetry={() => void payments.refetch()}
        showUser={false}
        empty="No salary payments yet"
      />
      <div className="pb-4">
        <LoadMore hasNext={Boolean(payments.hasNextPage)} loading={payments.isFetchingNextPage} onClick={() => void payments.fetchNextPage()} />
      </div>
    </section>
  )
}

// ---- Wallets ----------------------------------------------------------------------------------

export function WalletsTab({ userId }: { userId: string }) {
  const wallets = useUserWallets(userId)
  const columns: Column<AdminWallet>[] = [
    {
      key: "name",
      header: "Wallet",
      cell: (wallet) => (
        <span className="flex flex-wrap items-center gap-2">
          {wallet.name}
          {wallet.archived_at && <MutedTag>Archived</MutedTag>}
        </span>
      ),
    },
    { key: "category", header: "Category", cell: (wallet) => wallet.category_label },
    {
      key: "balance",
      header: "Balance",
      align: "right",
      cell: (wallet) => (
        <span className="flex flex-col items-end">
          <MoneyText minor={wallet.balance_minor} />
          {wallet.pending_minor > 0 && (
            <span className="text-xs text-[#555653]">
              <MoneyText minor={wallet.pending_minor} /> pending
            </span>
          )}
        </span>
      ),
    },
    {
      key: "target",
      header: "Target",
      cell: (wallet) =>
        wallet.target_amount_minor === null ? (
          <span className="text-[#667085]">No target</span>
        ) : (
          <span className="flex min-w-[140px] flex-col gap-1">
            <MoneyText minor={wallet.target_amount_minor} />
            {wallet.progress_percent !== null && (
              <>
                <ProgressBar value={wallet.progress_percent} label={`${wallet.name} progress`} />
                <span className="text-xs text-[#555653]">{wallet.progress_percent}% of target</span>
              </>
            )}
          </span>
        ),
    },
    { key: "rule", header: "Linked rule", cell: (wallet) => linkedRuleText(wallet.linked_rule) },
  ]
  return (
    <section aria-label="Wallets" className="rounded-[20px] border border-[#e4e4e4] bg-[#fff]">
      <DataTable
        caption="Wallets"
        columns={columns}
        rows={wallets.data}
        rowKey={(wallet) => wallet.id}
        isPending={wallets.isPending}
        isError={wallets.isError}
        error={wallets.error}
        onRetry={() => void wallets.refetch()}
        empty={<p className="text-sm text-[#555653]">No wallets</p>}
      />
    </section>
  )
}

// ---- Beneficiaries ----------------------------------------------------------------------------

export function BeneficiariesTab({ userId }: { userId: string }) {
  const beneficiaries = useUserBeneficiaries(userId)
  const columns: Column<AdminBeneficiary>[] = [
    {
      key: "name",
      header: "Beneficiary",
      cell: (item) => (
        <span className="flex flex-wrap items-center gap-2">
          {item.name}
          {item.archived_at && <MutedTag>Archived</MutedTag>}
        </span>
      ),
    },
    { key: "category", header: "Category", cell: (item) => item.category_label },
    { key: "bank", header: "Bank", cell: (item) => item.bank_name },
    { key: "account_name", header: "Account name", cell: (item) => item.account_name },
    { key: "account", header: "Account number", cell: (item) => <MaskedField label="Account" value={item.account_number_masked} /> },
    { key: "verified", header: "Verified", cell: (item) => <StatusBadge tone={item.verified ? "success" : "neutral"} label={item.verified ? "Verified" : "Not verified"} /> },
    { key: "rule", header: "Linked rule", cell: (item) => linkedRuleText(item.linked_rule) },
  ]
  return (
    <section aria-label="Beneficiaries" className="rounded-[20px] border border-[#e4e4e4] bg-[#fff]">
      <DataTable
        caption="Beneficiaries"
        columns={columns}
        rows={beneficiaries.data}
        rowKey={(item) => item.id}
        isPending={beneficiaries.isPending}
        isError={beneficiaries.isError}
        error={beneficiaries.error}
        onRetry={() => void beneficiaries.refetch()}
        empty={<p className="text-sm text-[#555653]">No beneficiaries</p>}
        minWidth={960}
      />
    </section>
  )
}

// ---- Split rules ------------------------------------------------------------------------------

const RULE_FILTERS = [
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
  { value: "draft", label: "Draft" },
  { value: "deleted", label: "Deleted" },
]

function ruleStatusBadge(rule: AdminRule) {
  if (rule.status === "deleted" || rule.deleted_at) return <MutedTag>Deleted</MutedTag>
  if (rule.status === "active" && !rule.readiness.can_execute) return <StatusBadge tone="pending" label="Active, not running" />
  return <StatusBadge tone={rule.status === "active" ? "success" : "neutral"} label={humanize(rule.status)} />
}

export function RulesTab({ userId }: { userId: string }) {
  const [status, setStatus] = useState("all")
  const rules = useUserRules(userId, status)
  return (
    <section aria-label="Split rules" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <FilterSelect label="Status" value={status} onChange={setStatus} options={RULE_FILTERS} />
      </div>
      <QueryBoundary query={rules} what="split rules">
        {() =>
          rules.data!.length === 0 ? (
            <p className="rounded-[20px] border border-[#e4e4e4] bg-[#fff] p-6 text-center text-sm text-[#555653]">No split rules</p>
          ) : (
            <ol aria-label="Rules in execution order" className="flex flex-col gap-2">
              {[...rules.data!]
                .sort((a, b) => a.priority - b.priority)
                .map((rule) => (
                  <RuleItem key={rule.id} userId={userId} rule={rule} />
                ))}
            </ol>
          )
        }
      </QueryBoundary>
    </section>
  )
}

function RuleItem({ userId, rule }: { userId: string; rule: AdminRule }) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const history = useRuleExecutions(userId, rule.id, open)
  const reason = rule.readiness.can_execute ? null : rule.readiness.reasons[0]?.message
  return (
    <li className="rounded-[16px] border border-[#e4e4e4] bg-[#fff]">
      <div className="flex flex-wrap items-start justify-between gap-3 p-4">
        <div className="flex min-w-0 flex-col gap-1 text-sm">
          <span className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[#f0f1f3] px-2 text-xs leading-5 tabular-nums">#{rule.priority}</span>
            <span className="font-medium">{rule.name}</span>
            {ruleStatusBadge(rule)}
          </span>
          <span className="text-[#555653]">
            {ruleValueText(rule)} to {rule.destination.name} ({humanize(rule.destination.category)}
            {rule.destination.masked_account ? ` · ${rule.destination.masked_account}` : ""})
            {rule.destination.archived && (
              <>
                {" "}
                <MutedTag>Archived</MutedTag>
              </>
            )}
          </span>
          {reason && <span className="text-[#8a5a12]">Not running yet: {reason}</span>}
          <span className="text-xs text-[#667085]">
            {rule.last_execution
              ? `Last ran ${watDateTime(rule.last_execution.executed_at)} · ${executionPresentation(rule.last_execution.status).label}`
              : "Hasn't run yet"}
          </span>
        </div>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((value) => !value)}
          className="flex items-center gap-1 text-sm font-medium text-blue-600 hover:underline"
        >
          Execution history
          <ChevronDown aria-hidden="true" className={cn("size-4 transition-transform", open && "rotate-180")} />
        </button>
      </div>
      <div id={panelId} hidden={!open} className="border-t border-[#e4e4e4] p-4">
        {open && (
          <QueryBoundary query={history} what="this rule's history" lines={3}>
            {() =>
              history.data!.length === 0 ? (
                <p className="text-sm text-[#555653]">This rule hasn&apos;t run yet.</p>
              ) : (
                <ul className="flex flex-col gap-2 text-sm">
                  {history.data!.map((execution) => (
                    <li key={execution.id} className="flex flex-wrap items-center gap-2">
                      <Link to={executionPath(userId, execution.id)} className="font-mono text-xs text-blue-600 hover:underline">
                        {execution.reference}
                      </Link>
                      <span>{watDateTime(execution.executed_at)}</span>
                      <StatusBadge {...executionPresentation(execution.status)} />
                    </li>
                  ))}
                </ul>
              )
            }
          </QueryBoundary>
        )}
      </div>
    </li>
  )
}

// ---- Splits -----------------------------------------------------------------------------------

export function SplitsTab({ userId }: { userId: string }) {
  const navigate = useNavigate()
  const executions = useUserExecutions(userId)
  const columns: Column<AdminExecutionSummary>[] = [
    {
      key: "date",
      header: "Date (WAT)",
      cell: (execution) => (
        <Link to={executionPath(userId, execution.id)} className="whitespace-nowrap text-blue-600 hover:underline">
          {watDateTime(execution.executed_at)}
        </Link>
      ),
    },
    {
      key: "trigger",
      header: "Started",
      cell: (execution) => (
        <span className="flex flex-col">
          {triggerLabel(execution.trigger)}
          {execution.pay_cycle && <span className="text-xs text-[#555653]">{formatPayCycle(execution.pay_cycle)}</span>}
        </span>
      ),
    },
    { key: "salary", header: "Salary", align: "right", cell: (execution) => <MoneyText minor={execution.salary_amount_minor} /> },
    { key: "wallets", header: "To wallets", align: "right", cell: (execution) => <MoneyText minor={execution.allocated_wallets_minor} /> },
    { key: "beneficiaries", header: "To beneficiaries", align: "right", cell: (execution) => <MoneyText minor={execution.transferred_beneficiaries_minor} /> },
    { key: "remaining", header: "Remaining", align: "right", cell: (execution) => <MoneyText minor={execution.remaining_minor} /> },
    { key: "status", header: "Status", cell: (execution) => <StatusBadge {...executionPresentation(execution.status)} /> },
  ]
  return (
    <section aria-label="Splits" className="rounded-[20px] border border-[#e4e4e4] bg-[#fff]">
      <DataTable
        caption="Split history"
        columns={columns}
        rows={executions.data?.pages.flatMap((page) => page.items)}
        rowKey={(execution) => execution.id}
        onRowClick={(execution) => navigate(executionPath(userId, execution.id))}
        isPending={executions.isPending}
        isError={executions.isError}
        error={executions.error}
        onRetry={() => void executions.refetch()}
        empty={<p className="text-sm text-[#555653]">No splits yet</p>}
        minWidth={960}
      />
      <div className="pb-4">
        <LoadMore hasNext={Boolean(executions.hasNextPage)} loading={executions.isFetchingNextPage} onClick={() => void executions.fetchNextPage()} />
      </div>
    </section>
  )
}
