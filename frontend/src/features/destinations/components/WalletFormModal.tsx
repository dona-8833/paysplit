import { useId, useState, type BaseSyntheticEvent } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm, useWatch } from "react-hook-form"
import { useNavigate } from "react-router"

import { AmountInput } from "@/components/common/AmountInput"
import { Modal, ModalActions, TextureHeader } from "@/components/ui/modal"
import { SelectField } from "@/components/ui/select-field"
import { TableCheckbox } from "@/components/ui/table-checkbox"
import { TextField } from "@/components/ui/text-field"
import { isApiError } from "@/lib/api-client"
import { koboToInput, parseNairaToKobo } from "@/lib/money"
import { ACCENTS, ruleLink, walletAccent, wantsRule } from "../format"
import { useCreateWallet, useUpdateWallet } from "../hooks"
import { walletSchema, type WalletFormValues } from "../schemas"
import { ACCENT_COLORS, WALLET_CATEGORIES, type AccentColor, type WalletDetail, type WalletInput, type WalletSummary } from "../types"
import { FormActions } from "./FormActions"
import { FormError } from "./FormError"

type WalletFormModalProps = {
  open: boolean
  onClose: () => void
  /** The wallet to edit; omit to create one. */
  wallet?: WalletDetail
  /** Called with the saved wallet. */
  onSaved?: (wallet: WalletSummary) => void
}

function initialValues(wallet?: WalletDetail): WalletFormValues {
  return {
    name: wallet?.name ?? "",
    category: wallet?.category ?? "",
    target: wallet?.target_amount_minor ? koboToInput(wallet.target_amount_minor) : "",
    noTarget: Boolean(wallet) && !wallet?.target_amount_minor,
    description: wallet?.description ?? "",
    accent: wallet ? walletAccent(wallet) : "green",
  }
}

/** The colour dot inside the Accent Color dropdown. */
function Swatch({ accent }: { accent: AccentColor }) {
  return <span aria-hidden="true" className="block size-[30px] shrink-0 rounded-full" style={{ backgroundColor: ACCENTS[accent].tile }} />
}

/** "Create New Wallet" (and Edit Wallet): name, category, target (or none), accent colour and an
 * optional description. */
export function WalletFormModal({ open, ...props }: WalletFormModalProps) {
  return open ? <WalletForm {...props} /> : null
}

function WalletForm({ onClose, wallet, onSaved }: Omit<WalletFormModalProps, "open">) {
  const navigate = useNavigate()
  const create = useCreateWallet()
  const update = useUpdateWallet(wallet?.id ?? "")
  const mutation = wallet ? update : create
  const [formError, setFormError] = useState<unknown>(null)
  const form = useForm<WalletFormValues>({ resolver: zodResolver(walletSchema), defaultValues: initialValues(wallet) })
  const { errors } = form.formState
  const noTarget = useWatch({ control: form.control, name: "noTarget" })
  const accent = useWatch({ control: form.control, name: "accent" })
  const descriptionId = useId()
  const targetHintId = useId()

  async function onSubmit(values: WalletFormValues, event?: BaseSyntheticEvent) {
    const createRule = wantsRule(event)
    setFormError(null)
    const target = !values.noTarget && values.target.trim() ? parseNairaToKobo(values.target) : null
    const body: WalletInput = {
      name: values.name.trim(),
      category: values.category,
      target_amount_minor: target?.ok ? target.minor : null,
    }
    if (!wallet && body.target_amount_minor === null) delete body.target_amount_minor
    // Sent only when there is one (new wallet) or it changed (edit); blank clears it.
    const description = values.description.trim()
    if (wallet ? description !== (wallet.description ?? "") : description) body.description = description || null
    // A wallet still on its category's colour keeps following its category until a colour is picked.
    if (!wallet || wallet.accent_color || values.accent !== walletAccent(wallet)) body.accent_color = values.accent
    try {
      const saved = wallet ? await update.mutateAsync(body) : await create.mutateAsync(body)
      onSaved?.(saved)
      onClose()
      if (!wallet && createRule) navigate(ruleLink("wallet", saved.id, saved.linked_rule))
    } catch (error) {
      if (isApiError(error) && error.code === "WALLET_NAME_TAKEN") {
        form.setError("name", { message: "You already have a wallet with this name" }, { shouldFocus: true })
        return
      }
      const fields = isApiError(error) ? error.fields : null
      const map: Record<string, keyof WalletFormValues> = {
        name: "name",
        category: "category",
        target_amount_minor: "target",
        description: "description",
        accent_color: "accent",
      }
      const mapped = Object.entries(fields ?? {}).filter(([key]) => map[key])
      for (const [key, message] of mapped) form.setError(map[key], { message })
      if (mapped.length === 0) setFormError(error)
    }
  }

  return (
    <Modal width={680} onClose={onClose}>
      <TextureHeader title={wallet ? "Edit Wallet" : "Create New Wallet"} showClose />
      <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="flex w-full flex-col">
        <div className="flex w-full flex-col gap-5 px-6 pt-[22px]">
          <div className="flex w-full flex-col items-start gap-5 sm:flex-row">
            <TextField label="Wallet Name *" placeholder="e.g Children school fees" maxLength={40} error={errors.name?.message} {...form.register("name")} />
            <Controller
              control={form.control}
              name="category"
              render={({ field }) => (
                <SelectField
                  label="Select Category"
                  placeholder="Choose a category"
                  options={WALLET_CATEGORIES}
                  error={errors.category?.message}
                  {...field}
                />
              )}
            />
          </div>
          <div className="flex w-full flex-col items-start gap-5 sm:flex-row">
            <div className="flex w-full min-w-0 flex-col gap-2">
              <Controller
                control={form.control}
                name="target"
                render={({ field }) => (
                  <AmountInput
                    label="Budget Target Amount (₦)"
                    placeholder="e.g ₦1,500,000"
                    value={noTarget ? "" : field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    name={field.name}
                    disabled={noTarget}
                    error={noTarget ? undefined : errors.target?.message}
                    aria-describedby={targetHintId}
                  />
                )}
              />
              <label className="flex w-fit cursor-pointer items-center gap-2 text-sm leading-5 text-[#171918]">
                <TableCheckbox
                  className="size-4 rounded-[4px] border-[#d0d5dd] disabled:opacity-50"
                  {...form.register("noTarget", { onChange: () => form.clearErrors("target") })}
                />
                No Targeted Amount
              </label>
              <p id={targetHintId} className="text-xs leading-4 text-[#555653]">
                A goal to track your progress. It doesn&apos;t lock money: you can still move it at any time.
              </p>
            </div>
            <Controller
              control={form.control}
              name="accent"
              render={({ field }) => (
                <SelectField label="Accent Color" options={ACCENT_COLORS} leading={<Swatch accent={accent} />} error={errors.accent?.message} {...field} />
              )}
            />
          </div>
          <div className="flex w-full min-w-0 flex-col gap-1.5 font-inter">
            <label htmlFor={descriptionId} className="text-sm leading-5 font-medium text-ink-700">
              Description (optional)
            </label>
            <textarea
              id={descriptionId}
              rows={3}
              maxLength={200}
              placeholder="e.g What this wallet is for"
              aria-invalid={errors.description ? true : undefined}
              aria-describedby={errors.description ? `${descriptionId}-error` : undefined}
              className="w-full resize-y rounded-[12px] border border-ink-300 bg-[#fff] px-[14px] py-3 text-base leading-6 text-ink-900 shadow-ui-xs outline-none placeholder:text-ink-500 focus:border-blue-500 focus:ring-3 focus:ring-blue-500/20 aria-invalid:border-destructive"
              {...form.register("description")}
            />
            {errors.description?.message && (
              <p id={`${descriptionId}-error`} className="text-sm leading-5 text-destructive">
                {errors.description.message}
              </p>
            )}
          </div>
          <FormError error={formError} />
        </div>
        <ModalActions divider="medium" className="flex-col sm:flex-row">
          <FormActions editing={Boolean(wallet)} pending={mutation.isPending} onCancel={onClose} />
        </ModalActions>
      </form>
    </Modal>
  )
}
