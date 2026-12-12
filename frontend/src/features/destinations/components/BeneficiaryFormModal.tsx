import { useEffect, useId, useState, type FormEvent } from "react"
import { Link, useNavigate } from "react-router"

import { Modal, ModalActions, TextureHeader } from "@/components/ui/modal"
import { SelectField } from "@/components/ui/select-field"
import { TextField } from "@/components/ui/text-field"
import { isApiError } from "@/lib/api-client"
import { toast } from "@/lib/toast"
import { maskAccount } from "@/lib/mask"
import { resolveAccount } from "../api"
import { ruleLink, wantsRule } from "../format"
import { useBanks, useCreateBeneficiary, useUpdateBeneficiary } from "../hooks"
import { beneficiarySchema, type BeneficiaryFormValues } from "../schemas"
import { BENEFICIARY_CATEGORIES, type BeneficiaryDetail, type BeneficiaryPatch } from "../types"
import { FormActions } from "./FormActions"
import { FormError } from "./FormError"

type BeneficiaryFormModalProps = {
  open: boolean
  onClose: () => void
  /** The beneficiary to edit; omit to add one. */
  beneficiary?: BeneficiaryDetail
  onSaved?: (beneficiary: BeneficiaryDetail) => void
}

type Lookup =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "found"; name: string; token: string }
  | { status: "unsupported" }
  | { status: "not_found"; message: string }
  | { status: "unavailable" }

const LOOKUP_DELAY_MS = 400
const RULE_AFFECTED = "Future split transfers will go to the new account."

type Errors = Partial<Record<keyof BeneficiaryFormValues | "confirm", string>>

/** "Add Recipient/Beneficiary": bank, account number with name lookup, name, category and narration. */
export function BeneficiaryFormModal({ open, ...props }: BeneficiaryFormModalProps) {
  return open ? <BeneficiaryForm {...props} /> : null
}

function lookupErrorMessage(code: string) {
  if (code === "BANK_UNSUPPORTED") return "We can't send money to this bank yet. Choose another bank."
  return "We couldn't find this account. Check the number and the bank."
}

function BeneficiaryForm({ onClose, beneficiary, onSaved }: Omit<BeneficiaryFormModalProps, "open">) {
  const navigate = useNavigate()
  const banks = useBanks()
  const create = useCreateBeneficiary()
  const update = useUpdateBeneficiary(beneficiary?.id ?? "")
  const pending = create.isPending || update.isPending
  const listId = useId()
  const lookupId = useId()

  const [values, setValues] = useState<BeneficiaryFormValues>({
    name: beneficiary?.name ?? "",
    category: beneficiary?.category ?? "",
    bankCode: beneficiary?.bank_code ?? "",
    accountNumber: "",
    narration: beneficiary?.narration ?? "",
  })
  const [bankText, setBankText] = useState(beneficiary?.bank_name ?? "")
  const [errors, setErrors] = useState<Errors>({})
  const [formError, setFormError] = useState<unknown>(null)
  const [existingId, setExistingId] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  /** The latest lookup answer, tagged with the bank, number and attempt it was for. */
  const [answer, setAnswer] = useState<{ key: string; lookup: Lookup } | null>(null)
  /** Which lookup the user confirmed; a new lookup needs a new confirmation. */
  const [confirmedKey, setConfirmedKey] = useState<string | null>(null)

  /** Creating, or editing with a new bank or number: the account must be checked again. */
  const accountChanged = !beneficiary || values.bankCode !== beneficiary.bank_code || values.accountNumber !== ""
  const canLookUp = Boolean(values.bankCode) && /^\d{10}$/.test(values.accountNumber)
  const lookupKey = canLookUp ? `${values.bankCode}:${values.accountNumber}:${attempt}` : null
  const lookup: Lookup = !lookupKey
    ? { status: "idle" }
    : answer?.key === lookupKey
      ? answer.lookup
      : { status: "checking" }
  const confirmed = lookupKey !== null && confirmedKey === lookupKey

  // Name enquiry: debounced, and a newer request cancels the one in flight.
  useEffect(() => {
    if (!lookupKey) return
    const [bankCode, accountNumber] = lookupKey.split(":")
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      try {
        const result = await resolveAccount(bankCode, accountNumber, controller.signal)
        if (controller.signal.aborted) return
        // A "wait for the check" error is out of date once the check is back.
        setErrors((current) => ({ ...current, accountNumber: undefined }))
        setAnswer({
          key: lookupKey,
          lookup:
            result.account_name === null
              ? { status: "unsupported" }
              : { status: "found", name: result.account_name, token: result.lookup_token },
        })
      } catch (error) {
        if (controller.signal.aborted) return
        setErrors((current) => ({ ...current, accountNumber: undefined }))
        if (isApiError(error) && (error.code === "ACCOUNT_NOT_FOUND" || error.code === "BANK_UNSUPPORTED")) {
          setAnswer({ key: lookupKey, lookup: { status: "not_found", message: lookupErrorMessage(error.code) } })
        } else {
          setAnswer({ key: lookupKey, lookup: { status: "unavailable" } })
        }
      }
    }, LOOKUP_DELAY_MS)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [lookupKey])

  function set<K extends keyof BeneficiaryFormValues>(key: K, value: BeneficiaryFormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
  }

  function chooseBank(text: string) {
    setBankText(text)
    const match = banks.data?.find((bank) => bank.name.toLowerCase() === text.trim().toLowerCase())
    set("bankCode", match?.code ?? "")
  }

  function validate(): Errors {
    const parsed = beneficiarySchema.safeParse(values)
    const found: Errors = {}
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof BeneficiaryFormValues
        found[key] ??= issue.message
      }
    }
    if (accountChanged && !found.accountNumber && !values.accountNumber) found.accountNumber = "Enter the 10-digit account number"
    if (accountChanged && !found.accountNumber && !found.bankCode) {
      if (lookup.status === "not_found") found.accountNumber = lookup.message
      else if (lookup.status === "checking" || lookup.status === "idle") found.accountNumber = "Wait for the account name check"
      else if (lookup.status === "unavailable") found.accountNumber = "Check the account name again before saving"
      else if (lookup.status === "found" && !confirmed) found.confirm = "Confirm this is the right account"
    }
    return found
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const createRule = wantsRule(event)
    setFormError(null)
    setExistingId(null)
    const found = validate()
    setErrors(found)
    if (Object.values(found).some(Boolean)) return
    const token = lookup.status === "found" ? lookup.token : null
    const narration = values.narration.trim() || null

    try {
      let saved: BeneficiaryDetail
      if (beneficiary) {
        const patch: BeneficiaryPatch = {}
        if (values.name.trim() !== beneficiary.name) patch.name = values.name.trim()
        if (values.category !== beneficiary.category) patch.category = values.category
        if (narration !== (beneficiary.narration ?? null)) patch.narration = narration
        if (accountChanged) {
          patch.bank_code = values.bankCode
          patch.account_number = values.accountNumber
          if (token) patch.lookup_token = token
        }
        saved = await update.mutateAsync(patch)
        if (saved.details?.rule_affected) toast({ message: RULE_AFFECTED })
      } else {
        saved = await create.mutateAsync({
          name: values.name.trim(),
          category: values.category,
          bank_code: values.bankCode,
          account_number: values.accountNumber,
          narration,
          ...(token ? { lookup_token: token } : {}),
        })
      }
      onSaved?.(saved)
      onClose()
      if (!beneficiary && createRule) navigate(ruleLink("beneficiary", saved.id, saved.linked_rule))
    } catch (error) {
      if (!isApiError(error)) return setFormError(error)
      if (error.code === "BENEFICIARY_EXISTS") {
        const id = error.details?.existing_id
        setExistingId(typeof id === "string" ? id : null)
        setFormError(error)
      } else if (error.code.startsWith("LOOKUP_")) {
        setErrors({ accountNumber: "The account name check has expired. Confirm the name again." })
        setAttempt((value) => value + 1)
      } else if (error.code === "ACCOUNT_NOT_FOUND" || error.code === "BANK_UNSUPPORTED") {
        setErrors({ accountNumber: lookupErrorMessage(error.code) })
      } else if (error.fields) {
        const map: Record<string, keyof BeneficiaryFormValues> = {
          name: "name",
          category: "category",
          bank_code: "bankCode",
          account_number: "accountNumber",
          narration: "narration",
        }
        const next: Errors = {}
        for (const [key, message] of Object.entries(error.fields)) if (map[key]) next[map[key]] = message
        setErrors(next)
        if (Object.keys(next).length === 0) setFormError(error)
      } else {
        setFormError(error)
      }
    }
  }

  const showRuleWarning = Boolean(beneficiary?.linked_rule) && accountChanged

  return (
    <Modal width={680} onClose={onClose}>
      {/* The zero-width space lets narrow screens break the line after the slash. */}
      <TextureHeader title={beneficiary ? "Edit Recipient/\u200BBeneficiary" : "Add Recipient/\u200BBeneficiary"} showClose />
      <form noValidate onSubmit={(event) => void handleSubmit(event)} className="flex w-full flex-col">
        <div className="flex w-full flex-col gap-5 px-6 pt-[22px]">
          <div className="flex w-full flex-col items-start gap-5 sm:flex-row">
            <div className="flex w-full min-w-0 flex-col">
              <TextField
                label="Bank *"
                placeholder={banks.isPending ? "Loading banks…" : "Search for a bank"}
                list={listId}
                autoComplete="off"
                value={bankText}
                onChange={(event) => chooseBank(event.target.value)}
                error={errors.bankCode ?? (banks.isError ? "We couldn't load the bank list. Close and try again." : undefined)}
              />
              <datalist id={listId}>
                {banks.data?.map((bank) => <option key={bank.code} value={bank.name} />)}
              </datalist>
            </div>
            <TextField
              label={beneficiary ? "Account Number" : "Account Number *"}
              inputMode="numeric"
              autoComplete="off"
              maxLength={10}
              placeholder={beneficiary ? `Leave blank to keep ${maskAccount(beneficiary.account_number_masked)}` : "10 digits"}
              value={values.accountNumber}
              aria-describedby={lookupId}
              onChange={(event) => set("accountNumber", event.target.value.replace(/\D/g, "").slice(0, 10))}
              error={errors.accountNumber ?? (lookup.status === "not_found" ? lookup.message : undefined)}
            />
          </div>

          <div id={lookupId} aria-live="polite" className="-mt-2 flex flex-col gap-2 text-sm leading-5">
            {lookup.status === "checking" && <p className="text-ink-600">Checking the account name…</p>}
            {lookup.status === "found" && (
              <>
                <p className="text-ink-900">
                  Account name: <span className="font-semibold">{lookup.name}</span>
                </p>
                <label className="flex items-center gap-2 text-ink-700">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(event) => {
                      setConfirmedKey(event.target.checked ? lookupKey : null)
                      setErrors((current) => ({ ...current, confirm: undefined }))
                    }}
                    className="size-4 accent-blue-500"
                  />
                  This is the account I want to pay
                </label>
                {errors.confirm && <p className="text-destructive">{errors.confirm}</p>}
              </>
            )}
            {lookup.status === "unsupported" && (
              <p className="text-ink-700">We can&apos;t confirm this name automatically. You can still save it as not verified.</p>
            )}
            {lookup.status === "unavailable" && (
              <p className="flex flex-wrap items-center gap-2 text-ink-700">
                We couldn&apos;t check the account name just now.
                <button type="button" className="font-medium text-blue-500 underline" onClick={() => setAttempt((value) => value + 1)}>
                  Check again
                </button>
              </p>
            )}
          </div>

          <div className="flex w-full flex-col items-start gap-5 sm:flex-row">
            <TextField
              label="Beneficiary Name *"
              placeholder="e.g. Mum"
              maxLength={60}
              value={values.name}
              onChange={(event) => set("name", event.target.value)}
              error={errors.name}
            />
            <SelectField
              label="Category *"
              placeholder="Choose a category"
              options={BENEFICIARY_CATEGORIES}
              value={values.category}
              onChange={(event) => set("category", event.target.value)}
              error={errors.category}
            />
          </div>
          <TextField
            label="Narration (optional)"
            placeholder="e.g. Monthly upkeep"
            maxLength={50}
            value={values.narration}
            onChange={(event) => set("narration", event.target.value)}
            error={errors.narration}
          />
          {showRuleWarning && (
            <p role="note" className="rounded-[12px] bg-[#fff6e5] px-3 py-2 text-sm leading-5 text-[#8a5a12]">
              {RULE_AFFECTED}
            </p>
          )}
          <FormError error={formError}>
            {existingId && (
              <Link to={`/wallet/beneficiaries/${existingId}`} onClick={onClose} className="font-medium text-blue-500 underline">
                Open existing beneficiary
              </Link>
            )}
          </FormError>
        </div>
        <ModalActions divider="medium" className="flex-col sm:flex-row">
          <FormActions
            noun="Beneficiary"
            editing={Boolean(beneficiary)}
            pending={pending}
            onCancel={onClose}
          />
        </ModalActions>
      </form>
    </Modal>
  )
}
