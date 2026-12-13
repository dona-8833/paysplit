import { useId, useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { Users, WalletMinimal } from "lucide-react"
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
import { useCapability } from "@/features/onboarding/hooks"
import { isApiError } from "@/lib/api-client"
import { formatMinorNaira, formatNairaWhole } from "@/lib/format"
import { toast } from "@/lib/toast"

import { requestedMinor } from "../format"
import { useActivateRule, useCreateRule, useRulesSummary, useSplitRule, useUpdateRule } from "../hooks"
import { emptyRuleValues, FIELD_MAP, ruleSchema, ruleToValues, valueToMinorOrBp, valuesToInput, type RuleFormValues } from "../schemas"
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

const PRIORITY_HELP = "1 runs first. Equal priorities run in the order they were created."
const DESCRIPTION = "Configure automatic distribution of incoming funds according to your rules."

/** "Create Split Rule" and "Edit Split Rule" (FR-14 to FR-16). Activating a rule goes through a review
 * step first: nothing is saved until "Confirm and Activate". */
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

/** "About ₦106,250 from your ₦850,000 monthly salary", for percentage rules. An estimate: a split takes
 * the percentage of the salary that actually arrives. */
function percentHelp(value: string, salaryMinor: number | null) {
  const bp = Math.round(Number(value) * 100)
  if (salaryMinor === null) return "A share of your monthly salary."
  if (!value || !Number.isFinite(bp) || bp <= 0) return `A share of your ${formatNairaWhole(salaryMinor)} monthly salary.`
  const amount = requestedMinor({ method: "percentage", fixed_amount_minor: null, percentage_bp: bp }, salaryMinor)
  return `About ${formatNairaWhole(amount)} from your ${formatNairaWhole(salaryMinor)} monthly salary. Splits use the salary that arrives.`
}

const DESTINATION_ICON = "size-5 text-[#121212]"

type ReviewProps = {
  values: RuleFormValues
  destination: string
  salaryMinor: number | null
}

/** What the rule will do, checked before it's activated and starts moving money. */
function RuleReview({ values, destination, salaryMinor }: ReviewProps) {
  const amount =
    values.method === "fixed"
      ? formatMinorNaira(valueToMinorOrBp("fixed", values.value))
      : `${values.value.trim().replace(/%$/, "")}% of each salary`
  const rows: [string, string, string?][] = [
    ["Rule name", values.name.trim()],
    ["Destination", destination],
    ["Amount", amount],
    ["Priority", values.priority, PRIORITY_HELP],
  ]
  return (
    <section aria-labelledby="rule-review-title" className="flex flex-col gap-3">
      <h3 id="rule-review-title" className="font-dm-sans text-lg leading-7 font-medium text-ink-900">
        Review your rule
      </h3>
      <dl className="flex flex-col rounded-[14px] border border-[#eef0f2] px-4">
        {/* Label above its value on phones; side by side from sm up. */}
        {rows.map(([label, value, hint]) => (
          <div
            key={label}
            className="flex flex-col gap-1 border-t border-[#eef0f2] py-3 first:border-t-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4"
          >
            <dt className="shrink-0 text-sm leading-5 text-ink-600">{label}</dt>
            <dd className="min-w-0 text-sm leading-5 [overflow-wrap:anywhere] text-ink-900 sm:text-right">
              <span className="font-medium">{value}</span>
              {hint && <span className="block text-xs leading-4 text-ink-600">{hint}</span>}
            </dd>
          </div>
        ))}
      </dl>
      {values.method === "percentage" && <p className="text-sm leading-5 text-ink-600">{percentHelp(values.value, salaryMinor)}</p>}
      <p className="rounded-[12px] bg-[#eaf3fc] px-4 py-3 text-sm leading-5 text-[#1d5f8b]">
        Once active, this rule moves money each time your salary arrives, and when you use Run Now. If there isn&apos;t
        enough left for it, it&apos;s skipped for that split.
      </p>
    </section>
  )
}

function RuleForm({ onClose, rule, preselect, onReconfigure }: Omit<RuleFormModalProps, "open" | "ruleId"> & { rule: RuleDetail | null }) {
  const navigate = useNavigate()
  const options = useDestinationOptions()
  const summary = useRulesSummary().data
  const canActivate = useCapability("activate_split_rule")
  const create = useCreateRule()
  const update = useUpdateRule()
  const activate = useActivateRule()
  const [formError, setFormError] = useState<unknown>(null)
  /** The rule another save conflicted with (409 DESTINATION_HAS_RULE). */
  const [conflictId, setConflictId] = useState<string | null>(null)
  /** Set once a new rule is saved, so a failed activation doesn't create it twice. */
  const [savedRule, setSavedRule] = useState<RuleDetail | null>(rule)
  /** Showing the review step before activation. */
  const [reviewing, setReviewing] = useState(false)
  const ids = { percentHelp: useId(), priorityHelp: useId() }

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
  const salaryMinor = summary?.monthly_salary_minor ?? summary?.last_salary_minor ?? null
  const kind = values.destinationType === "wallet" ? "Wallet" : "Beneficiary"
  // Without the activate capability (e.g. before KYC) a new rule can still be kept as a draft.
  const draftOnly = status === "draft" && !canActivate.allowed && !canActivate.isLoading

  function reconfigure(ruleId: string) {
    onClose()
    if (onReconfigure) onReconfigure(ruleId)
    else navigate(`/split-rules?edit=${encodeURIComponent(ruleId)}`)
  }

  function handleError(error: unknown) {
    if (!isApiError(error)) {
      setFormError(error)
      return
    }
    if (error.code === "DESTINATION_HAS_RULE") {
      const existing = typeof error.details?.rule_id === "string" ? error.details.rule_id : null
      setConflictId(existing)
      form.setError("destinationId", { message: "This destination already has a split rule." })
      return
    }
    if (error.code === "DESTINATION_NOT_FOUND") {
      form.setError("destinationId", { message: "That destination was removed. Choose another." })
      return
    }
    const mapped = Object.entries(error.fields ?? {}).filter(([key]) => FIELD_MAP[key])
    if (error.status === 422 && mapped.length > 0) {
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

  /** Validates, then runs `action`; a destination that already has a rule stops it first. */
  function submit(action: () => Promise<void>) {
    setFormError(null)
    if (taken) {
      form.setError("destinationId", { message: `This destination already has a rule: ${taken.name}` }, { shouldFocus: true })
      return
    }
    void form.handleSubmit(action)()
  }

  async function saveDraft() {
    try {
      await persist()
      toast({ message: "Saved as a draft. No money moves until you activate it." })
      onClose()
    } catch (error) {
      handleError(error)
    }
  }

  async function saveChanges() {
    try {
      const saved = await persist()
      toast({ message: saved.status === "active" ? "Changes saved. They apply from your next split." : "Changes saved." })
      onClose()
    } catch (error) {
      handleError(error)
    }
  }

  /** "Activate Split Rule" opens the review; nothing is saved yet. */
  async function review() {
    setReviewing(true)
  }

  /** "Confirm and Activate" on the review: save, then activate. */
  async function activateRule() {
    setFormError(null)
    let saved: RuleDetail
    try {
      saved = await persist()
    } catch (error) {
      // Back to the fields, so a field error shows next to its field.
      setReviewing(false)
      handleError(error)
      return
    }
    try {
      await activate.mutateAsync(saved.id)
      toast({ message: "Rule activated. It runs when your salary arrives, or when you use Run Now." })
      onClose()
    } catch (error) {
      // The rule exists now as a draft: further presses update it instead of creating another.
      setFormError(error)
    }
  }

  const title = rule ? "Edit Split Rule" : "Create Split Rule"
  const conflict = conflictId ?? taken?.id ?? null

  return (
    <Modal width={680} onClose={onClose}>
      <TextureHeader title={title} description={DESCRIPTION} showClose />
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          if (reviewing) void activateRule()
          else submit(status === "draft" ? (draftOnly ? saveDraft : review) : saveChanges)
        }}
        className="flex w-full flex-col"
      >
        {reviewing && (
          <div className="flex w-full flex-col gap-5 px-6 pt-5">
            <RuleReview
              values={values}
              destination={chosen ? `${chosen.name} (${values.destinationType === "wallet" ? "wallet" : chosen.detail})` : ""}
              salaryMinor={salaryMinor}
            />
            <FormError error={formError} />
            {formError && savedRule && savedRule.status === "draft" && !rule ? (
              <p className="text-sm leading-5 text-ink-600">Your rule was saved as a draft. No money moves until it&apos;s activated.</p>
            ) : null}
          </div>
        )}
        {/* Hidden, not removed, during the review: the fields keep their values and errors. */}
        <div className={`flex w-full flex-col gap-5 px-6 pt-5${reviewing ? " hidden" : ""}`}>
          {rule?.status === "active" && (
            <p className="rounded-[12px] bg-[#eaf3fc] px-4 py-3 text-sm leading-5 text-[#1d5f8b]">Changes apply from your next split.</p>
          )}
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField label="Rule Name *" placeholder="e.g Payment for gbese" maxLength={60} error={errors.name?.message} {...form.register("name")} />
            <div className="flex flex-col gap-1.5">
              <SelectField
                label="Priority"
                options={PRIORITIES}
                aria-describedby={ids.priorityHelp}
                error={errors.priority?.message}
                {...form.register("priority")}
              />
              <p id={ids.priorityHelp} className="sr-only">
                {PRIORITY_HELP}
              </p>
            </div>
          </div>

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
                    label="Destination Type *"
                    showLabel
                    value={field.value}
                    onChange={(next) => {
                      field.onChange(next)
                      form.setValue("destinationId", "")
                      setConflictId(null)
                    }}
                    options={[
                      { value: "wallet", title: "Move to Wallet", detail: "Internal budget, savings account", icon: <WalletMinimal aria-hidden="true" className={DESTINATION_ICON} /> },
                      { value: "beneficiary", title: "Send to Beneficiary", detail: "External bank payout", icon: <Users aria-hidden="true" className="size-5 text-[#727272]" /> },
                    ]}
                  />
                )}
              />
              <Controller
                control={form.control}
                name="destinationId"
                render={({ field }) => (
                  <SelectField
                    label={`Select ${kind} *`}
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

          <div className="flex flex-col gap-2">
            <Controller
              control={form.control}
              name="method"
              render={({ field }) => (
                <SegmentedControl<RuleMethod>
                  label="Allocation Method & Value *"
                  value={field.value}
                  options={[
                    { value: "fixed", label: "Fix Amount (₦)" },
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
                  <AmountInput
                    label="Amount (₦)"
                    hideLabel
                    placeholder="e.g ₦30,000"
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    name={field.name}
                    error={errors.value?.message}
                  />
                ) : (
                  <div className="flex flex-col gap-1.5">
                    <TextField
                      label="Percentage of salary (%)"
                      hideLabel
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="e.g 12.5"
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
                      {percentHelp(values.value, salaryMinor)}
                    </p>
                  </div>
                )
              }
            />
          </div>
          <Notices notices={notices} />
          <FormError error={formError} />
          {formError && savedRule && savedRule.status === "draft" && !rule ? (
            <p className="text-sm leading-5 text-ink-600">Your rule was saved as a draft. No money moves until it&apos;s activated.</p>
          ) : null}
        </div>
        <ModalActions divider="medium" className="flex-col gap-3">
          {reviewing ? (
            <>
              <Button type="submit" variant="brand" size="xl" className="w-full" disabled={pending}>
                {pending ? "Activating…" : "Confirm and Activate"}
              </Button>
              <Button
                type="button"
                variant="light-outline"
                size="xl"
                className="w-full"
                disabled={pending}
                onClick={() => {
                  setFormError(null)
                  setReviewing(false)
                }}
              >
                Back
              </Button>
            </>
          ) : status !== "draft" ? (
            <Button type="submit" variant="brand" size="xl" className="w-full" disabled={pending}>
              {pending ? "Saving…" : "Save Changes"}
            </Button>
          ) : (
            <>
              <LockedAction action="activate_split_rule" className="w-full">
                <Button type="submit" variant="brand" size="xl" className="w-full" disabled={pending}>
                  {activate.isPending ? "Activating…" : "Activate Split Rule"}
                </Button>
              </LockedAction>
              {draftOnly && (
                <Button type="button" variant="light-outline" size="xl" className="w-full" disabled={pending} onClick={() => submit(saveDraft)}>
                  Save as draft
                </Button>
              )}
            </>
          )}
        </ModalActions>
      </form>
    </Modal>
  )
}
