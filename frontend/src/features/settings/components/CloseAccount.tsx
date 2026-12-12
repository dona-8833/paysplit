import { useId, useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useQueryClient } from "@tanstack/react-query"
import { AlertTriangle, Clock } from "lucide-react"
import { useForm, useWatch } from "react-hook-form"
import { Link, useNavigate } from "react-router"

import { MoneyText } from "@/components/common/MoneyText"
import { Button } from "@/components/ui/button"
import { SelectField } from "@/components/ui/select-field"
import { TextField } from "@/components/ui/text-field"
import { FormAlert } from "@/features/auth/components/FormAlert"
import { describeError } from "@/features/auth/errors"
import { clearLocalSession } from "@/features/auth/hooks"
import { isStepUpCancelled } from "@/features/auth/step-up/step-up"
import { SectionError, SectionSkeleton } from "@/features/dashboard/components/SectionState"
import { useCapability } from "@/features/onboarding/hooks"
import { routeFor } from "@/features/transactions/links"
import { FormError } from "@/features/destinations/components/FormError"
import { isApiError } from "@/lib/api-client"
import { formatDateTime, formatMinorNaira } from "@/lib/format"
import { isUnconfirmed, useIdempotencyKey, useSingleFlight } from "@/lib/idempotency"
import { toast } from "@/lib/toast"

import { useCancelClosure, useClosure, useRequestClosure } from "../hooks"
import { CLOSURE_CONFIRM_TEXT, CLOSURE_REASON_TEXT_MAX, closureSchema, type ClosureValues } from "../schemas"
import { CLOSURE_REASONS, type Closure, type ClosureBody, type ClosureReason } from "../types"
import { SettingsPanel, SettingsSection } from "./SettingsSection"

/** Where the public "Your account is closed" page lives. */
const ACCOUNT_CLOSED_PATH = "/account-closed"

/** /settings/close-account (FR-25). */
export function CloseAccount() {
  const closure = useClosure()
  return (
    <SettingsPanel>
      {closure.isPending ? (
        <SettingsSection title="Close account">
          <SectionSkeleton label="Loading account closure" lines={4} className="p-0" />
        </SettingsSection>
      ) : closure.isError ? (
        <SettingsSection title="Close account">
          <SectionError what="your account closure details" onRetry={() => void closure.refetch()} className="p-0" />
        </SettingsSection>
      ) : closure.data.state === "closing" ? (
        <PendingClosure closure={closure.data} />
      ) : closure.data.state === "closed" ? (
        <SettingsSection title="Close account" cardClassName="px-5 py-[18px]">
          <p className="font-inter text-sm leading-5 text-ink-700">This account is closed.</p>
        </SettingsSection>
      ) : (
        <>
          <ClosureOverview closure={closure.data} />
          <ClosureForm closure={closure.data} />
        </>
      )}
    </SettingsPanel>
  )
}

function Balances({ closure }: { closure: Closure }) {
  const { balances } = closure
  return (
    <dl className="flex flex-col divide-y divide-[#efefef] rounded-[16px] border border-[#e4e4e4]">
      <div className="flex items-center justify-between gap-4 px-4 py-3">
        <dt className="text-sm leading-5 text-ink-600">Salary account</dt>
        <dd>
          <MoneyText minor={balances.salary_account_minor} className="text-sm leading-5 font-medium text-ink-900" />
        </dd>
      </div>
      {balances.wallets.map((wallet) => (
        <div key={wallet.id} className="flex items-center justify-between gap-4 px-4 py-3">
          <dt className="text-sm leading-5 text-ink-600">{wallet.name}</dt>
          <dd>
            <MoneyText minor={wallet.balance_minor} className="text-sm leading-5 font-medium text-ink-900" />
          </dd>
        </div>
      ))}
    </dl>
  )
}

/** What closing does, what's kept, the money still here and anything stopping it. */
function ClosureOverview({ closure }: { closure: Closure }) {
  const moveCapability = useCapability("move_wallet_to_salary")
  const total = closure.balances.salary_account_minor + closure.balances.wallets_total_minor
  const walletsWithMoney = closure.balances.wallets.filter((wallet) => wallet.balance_minor > 0)

  return (
    <SettingsSection title="Before you close your account" cardClassName="flex flex-col gap-4 px-5 py-[18px] font-inter">
      {closure.consequences.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-base leading-6 font-medium text-ink-900">What happens when you close it</h3>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm leading-5 text-ink-700">
            {closure.consequences.map((consequence) => (
              <li key={consequence}>{consequence}</li>
            ))}
          </ul>
        </div>
      )}
      {closure.retention_note && <p className="text-sm leading-5 text-ink-600">{closure.retention_note}</p>}

      <div className="flex flex-col gap-2">
        <h3 className="text-base leading-6 font-medium text-ink-900">Money in PaySplit</h3>
        <Balances closure={closure} />
      </div>

      {closure.blockers.length > 0 && (
        <div role="note" className="flex flex-col gap-2 rounded-[16px] border border-[#f3c5c5] bg-[#fdf3f3] p-4">
          <p className="flex items-center gap-2 text-sm leading-5 font-medium text-[#a03d3d]">
            <AlertTriangle aria-hidden="true" className="size-4" />
            You can&apos;t close your account yet
          </p>
          <ul className="flex flex-col gap-1.5 text-sm leading-5 text-ink-700">
            {closure.blockers.map((blocker) => {
              const to = routeFor(blocker.link?.kind, blocker.link?.id)
              return (
                <li key={blocker.code} className="flex flex-wrap gap-x-2">
                  <span>{blocker.message}</span>
                  {to && (
                    <Link to={to} className="font-medium text-blue-500 underline">
                      Go there
                    </Link>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {closure.requires_support && (
        <div className="flex flex-col gap-2 rounded-[16px] border border-[#f5d9a8] bg-[#fff8ec] p-4 text-sm leading-5 text-ink-700">
          <p>
            You still have {formatMinorNaira(total)} in PaySplit. We&apos;ll close your account after our support team pays this out to
            you. Until then, no money can move out of your account, and salary that arrives is kept safe.
          </p>
          {moveCapability.allowed && walletsWithMoney.length > 0 && (
            <ul className="flex flex-col gap-1">
              {walletsWithMoney.map((wallet) => (
                <li key={wallet.id}>
                  <Link to={`/wallet/${encodeURIComponent(wallet.id)}`} className="font-medium text-blue-500 underline">
                    Move {wallet.name} money to your salary account
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </SettingsSection>
  )
}

const EMPTY: ClosureValues = { reason_code: "" as ClosureReason, reason_text: "", confirm_text: "" }

/** Reason, then type CLOSE, then "Confirm it's you", then the request. */
function ClosureForm({ closure }: { closure: Closure }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const request = useRequestClosure()
  const closureState = useClosure()
  const confirmHelpId = useId()
  const form = useForm<ClosureValues>({ resolver: zodResolver(closureSchema), defaultValues: EMPTY })
  const { errors } = form.formState
  const [reason, reasonText, confirmText] = useWatch({ control: form.control, name: ["reason_code", "reason_text", "confirm_text"] })

  const blocked = closure.blockers.length > 0 || (!closure.can_close_now && !closure.requires_support)
  /** One key per closure attempt; a change of reason is a new attempt. */
  const key = useIdempotencyKey([reason, reason === "other" ? reasonText : null])
  const singleFlight = useSingleFlight()
  /** The last attempt's outcome is unknown (network, 5xx): offer Retry with the same key. */
  const [unconfirmed, setUnconfirmed] = useState<unknown>(null)

  const submit = form.handleSubmit((values) =>
    singleFlight(async () => {
      const body: ClosureBody = {
        reason_code: values.reason_code as ClosureReason,
        confirm_text: CLOSURE_CONFIRM_TEXT,
        ...(values.reason_code === "other" ? { reason_text: values.reason_text } : {}),
      }
      setUnconfirmed(null)
      try {
        const result = await request.mutateAsync({ body, idempotencyKey: key.current() })
        key.settle()
        if (result.state === "closed") {
          // Leave the signed-in pages first, then forget the session and everything cached.
          navigate(ACCOUNT_CLOSED_PATH, { replace: true })
          clearLocalSession(queryClient)
          return
        }
        toast({ message: "Account closure requested." })
      } catch (error) {
        if (isStepUpCancelled(error)) return
        key.settle(error)
        if (isUnconfirmed(error)) {
          setUnconfirmed(error)
          return
        }
        if (isApiError(error) && (error.code === "CLOSURE_BLOCKED" || error.code === "CLOSURE_ALREADY_REQUESTED")) {
          void closureState.refetch()
        }
        form.setError("root", { message: describeError(error) })
      }
    }),
  )

  return (
    <form noValidate onSubmit={(event) => void submit(event)} aria-label="Close account" className="flex flex-col">
      <SettingsSection title="Close account" cardClassName="flex flex-col gap-4 px-5 py-[18px] font-inter">
        <fieldset disabled={blocked} className="flex min-w-0 flex-col gap-4 disabled:opacity-60">
          <SelectField
            label="Why are you closing your account?"
            placeholder="Choose a reason"
            options={CLOSURE_REASONS.map((entry) => ({ value: entry.value, label: entry.label }))}
            error={errors.reason_code?.message}
            {...form.register("reason_code")}
          />
          {reason === "other" && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="closure-reason-text" className="text-sm leading-5 font-medium text-ink-700">
                Tell us more
              </label>
              <textarea
                id="closure-reason-text"
                rows={3}
                maxLength={CLOSURE_REASON_TEXT_MAX}
                aria-invalid={errors.reason_text ? true : undefined}
                aria-describedby="closure-reason-count"
                className="rounded-[12px] border border-ink-300 p-3 text-base leading-6 text-ink-900 shadow-ui-xs outline-none focus:border-blue-500 focus:ring-3 focus:ring-blue-500/20"
                {...form.register("reason_text")}
              />
              <p id="closure-reason-count" className="text-xs leading-4 text-ink-600">
                {reasonText.length}/{CLOSURE_REASON_TEXT_MAX} characters
              </p>
              {errors.reason_text?.message && <p className="text-sm leading-5 text-destructive">{errors.reason_text.message}</p>}
            </div>
          )}
          <TextField
            label={`Type ${CLOSURE_CONFIRM_TEXT} to confirm`}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-describedby={confirmHelpId}
            {...form.register("confirm_text")}
          />
          <p id={confirmHelpId} className="text-sm leading-5 text-ink-600">
            {closure.requires_support
              ? "We'll send your request to our support team. Money can't move out of your account until it's done."
              : "Your account closes straight away and you'll be signed out. This can't be undone."}{" "}
            We&apos;ll ask for your password before sending it.
          </p>
        </fieldset>
        <FormAlert message={errors.root?.message ?? null} />
        <FormError error={unconfirmed} onRetryUnconfirmed={() => void submit()} retryPending={request.isPending} />
        <Button
          type="submit"
          size="xl"
          className="self-start bg-[#d92d20] px-6 text-[#fff] hover:bg-[#b42318]"
          disabled={blocked || !reason || confirmText !== CLOSURE_CONFIRM_TEXT || request.isPending}
        >
          {request.isPending ? "Sending…" : closure.requires_support ? "Request account closure" : "Close my account"}
        </Button>
      </SettingsSection>
    </form>
  )
}

function PendingClosure({ closure }: { closure: Closure }) {
  const cancel = useCancelClosure()
  const requestedAt = closure.request?.requested_at
  return (
    <SettingsSection title="Close account" cardClassName="flex flex-col gap-4 px-5 py-[18px] font-inter">
      <div className="flex items-start gap-3">
        <Clock aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-[#8a5a12]" />
        <div className="flex flex-col gap-1">
          <p className="text-base leading-6 font-medium text-ink-900">Account closure requested</p>
          {requestedAt && (
            <p className="text-sm leading-5 text-ink-600">Requested {formatDateTime(requestedAt, { withZone: true })}.</p>
          )}
          <p className="text-sm leading-5 text-ink-700">
            Our support team will pay out what&apos;s left and then close your account. Until then, money can&apos;t move out, and
            salary that arrives is kept safe.
          </p>
        </div>
      </div>
      <Balances closure={closure} />
      <Button
        type="button"
        variant="light-outline"
        className="self-start"
        disabled={cancel.isPending}
        onClick={() =>
          cancel.mutate(undefined, {
            onSuccess: () => toast({ message: "Closure request cancelled. Your account is open as normal." }),
            onError: (error) => {
              if (!isStepUpCancelled(error)) toast({ tone: "error", message: describeError(error) })
            },
          })
        }
      >
        {cancel.isPending ? "Cancelling…" : "Cancel closure request"}
      </Button>
    </SettingsSection>
  )
}
