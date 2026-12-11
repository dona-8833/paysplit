import { useState, type ReactNode } from "react"
import { Link, useNavigate, useParams } from "react-router"

import { ConfirmDialog } from "@/components/common/ConfirmDialog"
import { EmptyState } from "@/components/common/EmptyState"
import { LockedAction } from "@/components/common/LockedAction"
import { MoneyText } from "@/components/common/MoneyText"
import { StatusBadge } from "@/components/common/StatusBadge"
import { PageHeader } from "@/components/layout/AppShell"
import { Button } from "@/components/ui/button"
import { FormError } from "@/features/destinations/components/FormError"
import { useTimeZone } from "@/features/onboarding/hooks"
import { allocationBadge, executionPath } from "@/features/splits/format"
import { isActionRestricted, isApiError } from "@/lib/api-client"
import { formatDate } from "@/lib/format"
import { toast } from "@/lib/toast"

import { RuleFormModal } from "./components/RuleFormModal"
import { destinationCategory, destinationText, METHOD_LABELS, notRunningText, ruleBadge, ruleValueText } from "./format"
import { useDeleteRule, usePauseRule, useResumeRule, useRuleExecutions, useSplitRule } from "./hooks"

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-xs leading-[15px] text-[#555653]">{label}</dt>
      <dd className="text-sm leading-5 text-[#171918]">{children}</dd>
    </div>
  )
}

/** One split rule: its configuration, whether it can run, and every time it ran (FR-17). */
export function RuleDetailPage() {
  const { ruleId = "" } = useParams()
  const navigate = useNavigate()
  const rule = useSplitRule(ruleId)
  const executions = useRuleExecutions(ruleId)
  const pause = usePauseRule()
  const resume = useResumeRule()
  const remove = useDeleteRule()
  const timeZone = useTimeZone()
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)

  async function run(action: () => Promise<unknown>, after?: () => void) {
    try {
      await action()
      after?.()
    } catch (error) {
      if (!isActionRestricted(error)) toast({ tone: "error", message: isApiError(error) ? error.message : "Something went wrong." })
    }
  }

  const crumbs = [
    { label: "Dashboard", to: "/dashboard" },
    { label: "Split Rules", to: "/split-rules" },
    { label: rule.data?.name ?? "Rule" },
  ]

  if (!rule.data) {
    return (
      <div className="flex w-full max-w-[1440px] flex-col">
        <PageHeader title="Split rule" breadcrumbs={crumbs} />
        <div className="px-4 md:px-9">
          {rule.isError ? (
            isApiError(rule.error) && rule.error.status === 404 ? (
              <EmptyState message="This rule doesn't exist" description="It may have been deleted. Past splits stay in your split history.">
                <Link to="/split-rules" className="mt-2 text-sm text-blue-500 hover:underline">
                  Back to split rules
                </Link>
              </EmptyState>
            ) : (
              <FormError error={rule.error}>
                <Button type="button" variant="light-outline" className="self-start" onClick={() => rule.refetch()}>
                  Try again
                </Button>
              </FormError>
            )
          ) : (
            <p role="status" className="text-sm text-ink-600">
              Loading rule…
            </p>
          )}
        </div>
      </div>
    )
  }

  const data = rule.data
  const badge = ruleBadge(data)
  const notRunning = notRunningText(data)
  const busy = pause.isPending || resume.isPending || remove.isPending

  return (
    <div className="flex w-full max-w-[1440px] flex-col">
      <PageHeader
        title={data.name}
        breadcrumbs={crumbs}
        actions={
          <div className="flex flex-wrap items-start gap-3">
            {data.status === "active" && (
              <Button type="button" variant="light-outline" size="lg" disabled={busy} onClick={() => run(() => pause.mutateAsync(data.id))}>
                Pause
              </Button>
            )}
            {data.status === "paused" && (
              <LockedAction action="activate_split_rule">
                <Button type="button" variant="light-outline" size="lg" disabled={busy} onClick={() => run(() => resume.mutateAsync(data.id))}>
                  Resume
                </Button>
              </LockedAction>
            )}
            <Button type="button" variant="brand" size="lg" onClick={() => setEditing(true)}>
              {data.status === "draft" ? "Review and activate" : "Edit rule"}
            </Button>
            <Button type="button" variant="light-outline" size="lg" disabled={busy} onClick={() => setDeleting(true)}>
              Delete
            </Button>
          </div>
        }
      />

      <div className="flex flex-col gap-5 px-4 md:px-9">
        <section aria-label="Rule configuration" className="flex flex-col gap-4 rounded-[20px] border border-[#e4e4e4] bg-[#fff] p-5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={badge.tone} label={badge.label} />
            {notRunning && <StatusBadge tone="pending" label={notRunning} />}
          </div>
          {!data.readiness.can_execute && data.readiness.reasons.length > 1 && (
            <ul className="list-disc pl-5 text-sm leading-5 text-ink-600">
              {data.readiness.reasons.map((reason) => (
                <li key={reason.code}>{reason.message}</li>
              ))}
            </ul>
          )}
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Destination">
              {destinationText(data.destination)}{" "}
              {data.destination.archived && <StatusBadge tone="neutral" label="Archived" />}
              <span className="block text-xs text-ink-600">{destinationCategory(data.destination)}</span>
            </Field>
            <Field label="Method">{METHOD_LABELS[data.method]}</Field>
            <Field label="Value">{ruleValueText(data)}</Field>
            <Field label="Priority">{data.priority} (1 runs first)</Field>
            <Field label="Created">{formatDate(data.created_at, { timeZone })}</Field>
            {data.activated_at && <Field label="Activated">{formatDate(data.activated_at, { timeZone })}</Field>}
            {data.paused_at && data.status === "paused" && <Field label="Paused">{formatDate(data.paused_at, { timeZone })}</Field>}
            <Field label="Last changed">{formatDate(data.updated_at, { timeZone })}</Field>
          </dl>
          {data.warnings.length > 0 && (
            <ul className="flex flex-col gap-1 rounded-[12px] bg-[#fff6e5] px-4 py-3 text-sm leading-5 text-[#8a5a12]">
              {data.warnings.map((warning) => (
                <li key={warning.code + warning.message}>{warning.message}</li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="rule-history-title" className="flex flex-col rounded-[20px] border border-[#e4e4e4] bg-[#fff]">
          <h2 id="rule-history-title" className="px-4 pt-4 pb-3 text-lg leading-[22px] text-[#171918]">
            Times this rule ran
          </h2>
          {executions.isPending ? (
            <p role="status" className="px-4 pb-4 text-sm text-ink-600">
              Loading…
            </p>
          ) : executions.isError ? (
            <div role="alert" className="flex flex-wrap items-center gap-3 px-4 pb-4 text-sm text-ink-700">
              We couldn&apos;t load this history.
              <Button type="button" variant="light-outline" onClick={() => executions.refetch()}>
                Try again
              </Button>
            </div>
          ) : (executions.data?.items.length ?? 0) === 0 ? (
            <p className="px-4 pb-4 text-sm text-ink-600">This rule hasn&apos;t run yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm leading-5 text-[#171918]">
                <thead className="text-xs leading-[15px] text-[#555653]">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-normal">Date</th>
                    <th scope="col" className="px-4 py-3 font-normal">Split</th>
                    <th scope="col" className="px-4 py-3 text-right font-normal">Requested</th>
                    <th scope="col" className="px-4 py-3 text-right font-normal">Moved</th>
                    <th scope="col" className="px-4 py-3 font-normal">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {executions.data?.items.map((item) => {
                    const itemBadge = allocationBadge(item.status)
                    return (
                      <tr key={item.execution_id} className="border-t border-[#e4e4e4]">
                        <td className="px-4 py-3">{formatDate(item.executed_at, { timeZone })}</td>
                        <td className="px-4 py-3">
                          <Link to={executionPath(item.execution_id)} className="text-blue-500 hover:underline">
                            {item.execution_reference}
                          </Link>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <MoneyText minor={item.requested_minor} />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <MoneyText minor={item.actual_minor} />
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge tone={itemBadge.tone} label={itemBadge.label} />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          {(executions.hasPrevious || executions.hasNext) && (
            <div className="flex items-center justify-between gap-3 border-t border-[#e4e4e4] px-4 py-3 text-sm">
              <span className="text-ink-600">Page {executions.page}</span>
              <div className="flex gap-2">
                <Button type="button" variant="light-outline" disabled={!executions.hasPrevious} onClick={executions.previous}>
                  Previous
                </Button>
                <Button type="button" variant="light-outline" disabled={!executions.hasNext} onClick={executions.next}>
                  Next
                </Button>
              </div>
            </div>
          )}
        </section>
      </div>

      <RuleFormModal
        open={editing}
        ruleId={data.id}
        onClose={() => setEditing(false)}
        onReconfigure={(id) => navigate(`/split-rules/${encodeURIComponent(id)}`)}
      />
      <ConfirmDialog
        open={deleting}
        title={`Delete ${data.name}?`}
        description="This rule stops moving money from your next split. Past splits and transactions are kept."
        confirmLabel="Delete"
        onConfirm={() => run(() => remove.mutateAsync(data.id), () => navigate("/split-rules"))}
        onClose={() => setDeleting(false)}
      />
    </div>
  )
}
