import { useState, type BaseSyntheticEvent } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm } from "react-hook-form"
import { useNavigate } from "react-router"

import { AmountInput } from "@/components/common/AmountInput"
import { Modal, ModalActions, TextureHeader } from "@/components/ui/modal"
import { SelectField } from "@/components/ui/select-field"
import { TextField } from "@/components/ui/text-field"
import { isApiError } from "@/lib/api-client"
import { koboToInput, parseNairaToKobo } from "@/lib/money"
import { ruleLink, wantsRule } from "../format"
import { useCreateWallet, useUpdateWallet } from "../hooks"
import { walletSchema, type WalletFormValues } from "../schemas"
import { WALLET_CATEGORIES, type WalletDetail, type WalletInput, type WalletSummary } from "../types"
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
    description: wallet?.description ?? "",
  }
}

/** "Create New Wallet" (and Edit Wallet): name, category, optional target and description. */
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

  async function onSubmit(values: WalletFormValues, event?: BaseSyntheticEvent) {
    const createRule = wantsRule(event)
    setFormError(null)
    const target = values.target.trim() ? parseNairaToKobo(values.target) : null
    const body: WalletInput = {
      name: values.name.trim(),
      category: values.category,
      description: values.description.trim() || null,
      target_amount_minor: target?.ok ? target.minor : null,
    }
    if (!wallet && body.target_amount_minor === null) delete body.target_amount_minor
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
      const map: Record<string, keyof WalletFormValues> = { name: "name", category: "category", target_amount_minor: "target", description: "description" }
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
            <TextField label="Wallet Name *" placeholder="e.g. Children school fees" maxLength={40} error={errors.name?.message} {...form.register("name")} />
            <Controller
              control={form.control}
              name="category"
              render={({ field }) => (
                <SelectField
                  label="Category *"
                  placeholder="Choose a category"
                  options={WALLET_CATEGORIES}
                  error={errors.category?.message}
                  {...field}
                />
              )}
            />
          </div>
          <Controller
            control={form.control}
            name="target"
            render={({ field }) => (
              <AmountInput
                label="Target Amount (₦, optional)"
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                name={field.name}
                error={errors.target?.message}
              />
            )}
          />
          {wallet?.target_amount_minor ? (
            <p className="-mt-3 text-sm leading-5 text-ink-600">Clear the target to remove it.</p>
          ) : null}
          <TextField
            label="Description (optional)"
            placeholder="What is this wallet for?"
            maxLength={200}
            error={errors.description?.message}
            {...form.register("description")}
          />
          <FormError error={formError} />
        </div>
        <ModalActions divider="medium" className="flex-col sm:flex-row">
          <FormActions
            noun="Wallet"
            editing={Boolean(wallet)}
            pending={mutation.isPending}
            onCancel={onClose}
          />
        </ModalActions>
      </form>
    </Modal>
  )
}
