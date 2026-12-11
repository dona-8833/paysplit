import { useEffect, useId, useRef, useState, type ReactNode } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm, useWatch } from "react-hook-form"
import { useNavigate } from "react-router"

import { AmountInput } from "@/components/common/AmountInput"
import { LockedAction } from "@/components/common/LockedAction"
import { Button } from "@/components/ui/button"
import { ChoiceCards } from "@/components/ui/choice-cards"
import { Modal, ModalActions, TextureHeader } from "@/components/ui/modal"
import { SegmentedControl } from "@/components/ui/segmented-control"
import { SelectField } from "@/components/ui/select-field"
import { TextField } from "@/components/ui/text-field"
import { FormError } from "@/features/destinations/components/FormError"
import { useBeneficiaries, useWallets } from "@/features/destinations/hooks"
import { categoryLabel, type LinkedRule } from "@/features/destinations/types"
import { isApiError } from "@/lib/api-client"
import { formatMinorNaira } from "@/lib/format"
import { formatBp } from "@/lib/percent"
import { toast } from "@/lib/toast"

import { METHOD_LABELS, requestedMinor } from "../format"
import { useActivateRule, useCreateRule, useRulesSummary, useSplitRule, useUpdateRule } from "../hooks"
import { emptyRuleValues, FIELD_MAP, ruleSchema, ruleToValues, valuesToInput, type RuleFormValues } from "../schemas"
import { PRIORITIES, type DestinationType, type Notice, type RuleDetail, type RuleMethod } from "../types"

export type RulePreselect = { type: DestinationType; id: string }

type RuleFormModalProps = {
  open: boolean
  onClose: () => void
  /** The rule to edit; omit to create one. */
  ruleId?: string | null
  /** A destination chosen elsewhere (wallet or beneficiary page); it can't be changed here. */
  preselect?: RulePreselect
  /** Opens another rule for editing, e.g. the one that already uses the chosen destination. */
  onReconfigure?: (ruleId: string) => void
}

const PERCENT_HELP = "Percentage of your full salary, before other rules run."
const PRIORITY_HELP = "1 runs first. Equal priorities run in the order they were created."
const DRAFT_NOTE = "A draft doesn't move any money."
const CONFIRM_LABEL = "I want PaySplit to move my salary by this rule"

/** "Create Split Rule" and "Edit Split Rule" (FR-14 to FR-16): rule details, then a review. */
export function RuleFormModal({ open, ...props }: RuleFormModalProps) {
  return open ? <RuleFormLoader {...props} /> : null
}

function RuleFormLoader(props: Omit<RuleFormModalProps, "open">) {
  const rule = useSplitRule(props.ruleId)
  if (!props.ruleId) return <RuleForm {...props} rule={null} />
  if (rule.data) return <RuleForm {...props} rule={rule.data} />
  return (
    <Modal width={680} onClose={props.onClose} title="Edit Split Rule">
      <div className="flex w-full flex-col items-start gap-3 p-6">
        {rule.isError ? (
          <FormError error={rule.error}>
            <Button type="button" variant="light-outline" onClick={() => rule.refetch()}>
              Try again
            </Button>
          </FormError>
        ) : (
          <p role="status" className="text-sm leading-5 text-ink-600">
            Loading rule…
          </p>
        )}
      </div>
    </Modal>
  )
}

type Step = "details" | "review"

type DestinationOption = {
  id: string
  name: string
  category: string
  detail: string
  linkedRule: LinkedRule | null
}

function useDestinationOptions(): Record<DestinationType, DestinationOption[]> {
  const wallets = useWallets().data ?? []
  const beneficiaries = useBeneficiaries().data ?? []
  return {
    wallet: wallets
      .filter((wallet) => !wallet.archived_at)
      .map((wallet) => ({
        id: wallet.id,
        name: wallet.name,
        category: categoryLabel(wallet.category, "wallet"),
        detail: `current bal: ${formatMinorNaira(wallet.available_balance_minor)}`,
        linkedRule: wallet.linked_rule,
      })),
    beneficiary: beneficiaries.map((person) => ({
      id: person.id,
      name: person.name,
      category: categoryLabel(person.category, "beneficiary"),
      detail: `${person.bank_name} ${person.account_number_masked}`,
      linkedRule: person.linked_rule,
    })),
  }
}

function Notices({ notices }: { notices: Notice[] }) {
  if (notices.length === 0) return null
  return (
    <ul className="flex w-full flex-col gap-1 rounded-[12px] bg-[#fff6e5] px-4 py-3 text-sm leading-5 text-[#8a5a12]">
      {notices.map((notice) => (
        <li key={notice.code + notice.message}>{notice.message}</li>
      ))}
    </ul>
  )
}

function ReviewRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-t border-[#eef0f2] py-3 first:border-t-0">
      <dt className="text-sm leading-5 text-ink-600">{label}</dt>
      <dd className="text-right text-sm leading-5 text-ink-900">{children}</dd>
    </div>
  )
}

function expectedAmountText(method: RuleMethod, valueMinorOrBp: number, lastSalaryMinor: number | null) {
  if (method === "fixed") return `${formatMinorNaira(valueMinorOrBp)} each split`
  if (lastSalaryMinor === null) return "Depends on your salary; we'll know after your first salary arrives."
  const amount = requestedMinor({ method, fixed_amount_minor: null, percentage_bp: valueMinorOrBp }, lastSalaryMinor)
  return `About ${formatMinorNaira(amount)} from a ${formatMinorNaira(lastSalaryMinor)} salary`
}

function RuleForm({ onClose, rule, preselect, onReconfigure }: Omit<RuleFormModalProps, "open" | "ruleId"> & { rule: RuleDetail | null }) {
  const navigate = useNavigate()
  const options = useDestinationOptions()
  const summary = useRulesSummary().data
  const create = useCreateRule()
  const update = useUpdateRule()
  const activate = useActivateRule()
  const [step, setStep] = useState<Step>("details")
  const [confirmed, setConfirmed] = useState(false)
  const [confirmError, setConfirmError] = useState<string>()
  const [formError, setFormError] = useState<unknown>(null)
  /** The rule another save conflicted with (409 DESTINATION_HAS_RULE). */
  const [conflictId, setConflictId] = useState<string | null>(null)
  /** Set once a new rule is saved, so a failed activation doesn't create it twice. */
  const [savedRule, setSavedRule] = useState<RuleDetail | null>(rule)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const firstRender = useRef(true)
  const confirmRef = useRef<HTMLInputElement>(null)
  const ids = { percentHelp: useId(), priorityHelp: useId(), draftNote: useId(), confirmError: useId() }

  const form = useForm<RuleFormValues>({
    resolver: zodResolver(ruleSchema),
    defaultValues: rule ? ruleToValues(rule) : emptyRuleValues(preselect),
  })
  const { errors } = form.formState
  const values = useWatch({ control: form.control }) as RuleFormValues
  const currentId = savedRule?.id ?? null
  const status = savedRule?.status ?? "draft"
  const pending = create.isPending || update.isPending || activate.isPending

  const choices = options[values.destinationType]
  const chosen = choices.find((option) => option.id === values.destinationId)
  const taken = chosen?.linkedRule && chosen.linkedRule.id !== currentId ? chosen.linkedRule : null
  const lockedDestination = Boolean(preselect) && !rule
  const notices = [...(summary?.warnings ?? []), ...(rule?.warnings ?? [])]

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    headingRef.current?.focus()
  }, [step])

  function reconfigure(ruleId: string) {
    onClose()
    if (onReconfigure) onReconfigure(ruleId)
    else navigate(`/split-rules?edit=${encodeURIComponent(ruleId)}`)
  }

  function toReview() {
    setFormError(null)
    if (taken) {
      form.setError("destinationId", { message: `This destination already has a rule: ${taken.name}` }, { shouldFocus: true })
      return
    }
    void form.handleSubmit(() => setStep("review"))()
  }

  function handleError(error: unknown) {
    if (!isApiError(error)) {
      setFormError(error)
      return
    }
    if (error.code === "DESTINATION_HAS_RULE") {
      const existing = typeof error.details?.rule_id === "string" ? error.details.rule_id : null
      setConflictId(existing)
      setStep("details")
      form.setError("destinationId", { message: "This destination already has a split rule." })
      return
    }
    if (error.code === "DESTINATION_NOT_FOUND") {
      setStep("details")
      form.setError("destinationId", { message: "That destination was removed. Choose another." })
      return
    }
    const mapped = Object.entries(error.fields ?? {}).filter(([key]) => FIELD_MAP[key])
    if (error.status === 422 && mapped.length > 0) {
      setStep("details")
      for (const [key, message] of mapped) form.setError(FIELD_MAP[key], { message })
      return
    }
    setFormError(error)
  }

  /** Creates the rule (a draft) or saves the changes; returns the saved rule. */
  async function persist() {
    const body = valuesToInput(form.getValues())
    const saved = currentId ? await update.mutateAsync({ id: currentId, body }) : await create.mutateAsync(body)
    setSavedRule(saved)
    return saved
  }

  async function saveDraft() {
    setFormError(null)
    try {
      await persist()
      toast({ message: "Saved as a draft. No money moves until you activate it." })
      onClose()
    } catch (error) {
      handleError(error)
    }
  }

  async function saveChanges() {
    setFormError(null)
    try {
      const saved = await persist()
      toast({ message: saved.status === "active" ? "Changes saved. They apply from your next split." : "Changes saved." })
      onClose()
    } catch (error) {
      handleError(error)
    }
  }

  async function activateRule() {
    setFormError(null)
    if (!confirmed) {
      setConfirmError("Tick the box to confirm you want this rule to move your salary.")
      confirmRef.current?.focus()
      return
    }
    let saved: RuleDetail
    try {
      saved = await persist()
    } catch (error) {
      handleError(error)
      return
    }
    try {
      await activate.mutateAsync(saved.id)
      toast({ message: "Rule activated. It runs from your next split." })
      onClose()
    } catch (error) {
      // The rule exists now: further presses update it instead of creating another.
      setFormError(error)
    }
  }

  const editingLive = rule !== null && rule.status !== "draft"
  const title = rule ? "Edit Split Rule" : "Create Split Rule"
  const parsedValue = step === "review" ? valuesToInput(values).value : 0
  const conflict = conflictId ?? taken?.id ?? null

  return (
    <Modal width={680} onClose={onClose}>
      <TextureHeader title={title} description="Choose where part of your salary goes each payday." showClose />
      <ol aria-label="Steps" className="flex w-full gap-2 px-6 text-xs leading-4 text-ink-600">
        {(["details", "review"] as const).map((key, index) => (
          <li
            key={key}
            aria-current={step === key ? "step" : undefined}
            className={step === key ? "font-semibold text-blue-500" : undefined}
          >
            {index + 1}. {key === "details" ? "Rule details" : "Review"}
            {index === 0 && <span aria-hidden="true"> ›</span>}
          </li>
        ))}
      </ol>

      {step === "details" ? (
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            toReview()
          }}
          className="flex w-full flex-col"
        >
          <div className="flex w-full flex-col gap-5 px-6 pt-5">
            <h3 ref={headingRef} tabIndex={-1} className="sr-only">
              Step 1 of 2: Rule details
            </h3>
            {editingLive && rule?.status === "active" && (
              <p className="rounded-[12px] bg-[#eaf3fc] px-4 py-3 text-sm leading-5 text-[#1d5f8b]">
                Changes apply from your next split.
              </p>
            )}
            <TextField label="Rule name *" placeholder="e.g. Mum's monthly allowance" maxLength={60} error={errors.name?.message} {...form.register("name")} />

            {lockedDestination ? (
              <div className="flex flex-col gap-1.5">
                <p className="text-sm leading-5 font-medium text-ink-700">Destination</p>
                <p className="rounded-[12px] border border-ink-300 bg-[#f9f9f9] px-[14px] py-4 text-base leading-6 text-ink-900">
                  {chosen ? `${chosen.name} (${values.destinationType === "wallet" ? "wallet" : chosen.detail})` : "Loading destination…"}
                </p>
                {errors.destinationId && <p className="text-sm leading-5 text-destructive">{errors.destinationId.message}</p>}
              </div>
            ) : (
              <>
                <Controller
                  control={form.control}
                  name="destinationType"
                  render={({ field }) => (
                    <ChoiceCards<DestinationType>
                      name="destination-type"
                      label="Destination type *"
                      showLabel
                      value={field.value}
                      onChange={(next) => {
                        field.onChange(next)
                        form.setValue("destinationId", "")
                        setConflictId(null)
                      }}
                      options={[
                        { value: "wallet", title: "Wallet", detail: "Keep it in a PaySplit wallet." },
                        { value: "beneficiary", title: "Beneficiary", detail: "Send it to a bank account." },
                      ]}
                    />
                  )}
                />
                <Controller
                  control={form.control}
                  name="destinationId"
                  render={({ field }) => (
                    <SelectField
                      label={values.destinationType === "wallet" ? "Wallet *" : "Beneficiary *"}
                      placeholder={choices.length ? `Select a ${values.destinationType}` : `No ${values.destinationType}s yet`}
                      options={choices.map((option) => ({
                        value: option.id,
                        label:
                          option.linkedRule && option.linkedRule.id !== currentId
                            ? `${option.name} · Has a rule: ${option.linkedRule.name}`
                            : `${option.name} (${option.detail})`,
                      }))}
                      error={errors.destinationId?.message}
                      {...field}
                      onChange={(event) => {
                        field.onChange(event.target.value)
                        setConflictId(null)
                      }}
                    />
                  )}
                />
              </>
            )}
            {conflict && (
              <div role="alert" className="-mt-2 flex flex-wrap items-center gap-3 text-sm leading-5 text-ink-700">
                Each destination has one rule. Change that rule instead.
                <Button type="button" variant="light-outline" onClick={() => reconfigure(conflict)}>
                  Reconfigure that rule
                </Button>
              </div>
            )}

            <Controller
              control={form.control}
              name="method"
              render={({ field }) => (
                <SegmentedControl<RuleMethod>
                  label="Allocation method *"
                  value={field.value}
                  options={[
                    { value: "fixed", label: "Fixed amount (₦)" },
                    { value: "percentage", label: "Percentage (%)" },
                  ]}
                  onChange={(next) => {
                    field.onChange(next)
                    form.setValue("value", "")
                    form.clearErrors("value")
                  }}
                />
              )}
            />
            <Controller
              control={form.control}
              name="value"
              render={({ field }) =>
                values.method === "fixed" ? (
                  <AmountInput label="Amount (₦) *" value={field.value} onChange={field.onChange} onBlur={field.onBlur} name={field.name} error={errors.value?.message} />
                ) : (
                  <div className="flex flex-col gap-1.5">
                    <TextField
                      label="Percentage of salary (%) *"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="e.g. 12.5"
                      trailing="%"
                      aria-describedby={ids.percentHelp}
                      value={field.value}
                      onBlur={field.onBlur}
                      name={field.name}
                      onChange={(event) => {
                        const [head, ...rest] = event.target.value.replace(/[^\d.]/g, "").split(".")
                        field.onChange(rest.length ? `${head}.${rest.join("")}` : head)
                      }}
                      error={errors.value?.message}
                    />
                    <p id={ids.percentHelp} className="text-sm leading-5 text-ink-600">
                      {PERCENT_HELP}
                    </p>
                  </div>
                )
              }
            />
            <div className="flex flex-col gap-1.5">
              <SelectField
                label="Priority *"
                options={PRIORITIES}
                aria-describedby={ids.priorityHelp}
                error={errors.priority?.message}
                {...form.register("priority")}
              />
              <p id={ids.priorityHelp} className="text-sm leading-5 text-ink-600">
                {PRIORITY_HELP}
              </p>
            </div>
            <Notices notices={notices} />
            <FormError error={formError} />
          </div>
          <ModalActions divider="medium" className="flex-col sm:flex-row">
            <Button type="button" variant="light-outline" size="xl" className="sm:flex-1" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="brand" size="xl" className="sm:flex-1">
              Review rule
            </Button>
          </ModalActions>
        </form>
      ) : (
        <div className="flex w-full flex-col">
          <div className="flex w-full flex-col gap-4 px-6 pt-5">
            <h3 ref={headingRef} tabIndex={-1} className="font-dm-sans text-lg leading-7 font-medium text-ink-900 outline-none">
              Step 2 of 2: Review your rule
            </h3>
            <dl className="flex flex-col rounded-[14px] border border-[#eef0f2] px-4">
              <ReviewRow label="Rule name">{values.name.trim()}</ReviewRow>
              <ReviewRow label="Destination">
                {chosen?.name ?? "—"}
                {chosen && <span className="block text-xs leading-4 text-ink-600">{chosen.category}</span>}
              </ReviewRow>
              <ReviewRow label="Method">{METHOD_LABELS[values.method]}</ReviewRow>
              <ReviewRow label="Value">{values.method === "fixed" ? formatMinorNaira(parsedValue) : formatBp(parsedValue)}</ReviewRow>
              <ReviewRow label="Priority">{values.priority}</ReviewRow>
              <ReviewRow label="Expected amount">
                {expectedAmountText(values.method, parsedValue, summary?.last_salary_minor ?? null)}
              </ReviewRow>
            </dl>
            {editingLive && rule?.status === "active" && (
              <p className="text-sm leading-5 text-ink-600">Changes apply from your next split.</p>
            )}
            {status === "draft" && (
              <div className="flex flex-col gap-1">
                <label className="flex items-start gap-3 text-sm leading-5 text-ink-900">
                  <input
                    ref={confirmRef}
                    type="checkbox"
                    checked={confirmed}
                    aria-invalid={confirmError ? true : undefined}
                    aria-describedby={confirmError ? ids.confirmError : undefined}
                    onChange={(event) => {
                      setConfirmed(event.target.checked)
                      setConfirmError(undefined)
                    }}
                    className="mt-0.5 size-4 accent-blue-500"
                  />
                  {CONFIRM_LABEL}
                </label>
                {confirmError && (
                  <p id={ids.confirmError} className="text-sm leading-5 text-destructive">
                    {confirmError}
                  </p>
                )}
              </div>
            )}
            <FormError error={formError} />
            {formError && savedRule && savedRule.status === "draft" && !rule ? (
              <p className="text-sm leading-5 text-ink-600">Your rule was saved as a draft. No money moves until it&apos;s activated.</p>
            ) : null}
          </div>
          <ModalActions divider="medium" className="gap-3">
            {status === "draft" ? (
              <>
                <div className="flex w-full flex-col-reverse gap-3 sm:flex-row sm:items-start">
                  <div className="flex flex-col gap-1 sm:flex-1">
                    <Button type="button" variant="light-outline" size="xl" disabled={pending} aria-describedby={ids.draftNote} onClick={saveDraft}>
                      Save as draft
                    </Button>
                    <p id={ids.draftNote} className="text-center text-xs leading-4 text-ink-600">
                      {DRAFT_NOTE}
                    </p>
                  </div>
                  <LockedAction action="activate_split_rule" className="sm:flex-1">
                    <Button type="button" variant="brand" size="xl" className="w-full" disabled={pending} onClick={activateRule}>
                      {activate.isPending ? "Activating…" : "Activate rule"}
                    </Button>
                  </LockedAction>
                </div>
              </>
            ) : (
              <Button type="button" variant="brand" size="xl" className="w-full" disabled={pending} onClick={saveChanges}>
                {pending ? "Saving…" : "Save changes"}
              </Button>
            )}
            <div className="flex w-full flex-col gap-3 sm:flex-row">
              <Button type="button" variant="light-outline" size="xl" className="sm:flex-1" disabled={pending} onClick={() => setStep("details")}>
                Back to edit
              </Button>
              <Button type="button" variant="ghost" size="xl" className="sm:flex-1" onClick={onClose}>
                Cancel
              </Button>
            </div>
          </ModalActions>
        </div>
      )}
    </Modal>
  )
}
