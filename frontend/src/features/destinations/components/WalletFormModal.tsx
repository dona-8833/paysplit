import type { FormEvent } from "react"

import { Modal, ModalActions, TextureHeader } from "@/components/ui/modal"
import { INITIAL_SETUP_DATA, validateStep, type SetupData } from "@/features/onboarding/setup/setup"
import { useSetupForm } from "@/features/onboarding/setup/useSetupForm"
import { WalletFields } from "@/features/onboarding/setup/SetupSteps"
import type { Wallet } from "../data"
import { saveWallet, slugify, useDestinations } from "../store"
import { FormActions } from "./FormActions"

const WALLET_STEP = 1

type WalletFormModalProps = {
  open: boolean
  onClose: () => void
  /** The wallet to edit; omit to create one. */
  wallet?: Wallet
  /** Called with the saved wallet; `createRule` when the user chose to set up its split rule next. */
  onSaved?: (wallet: Wallet, createRule: boolean) => void
}

function initialData(wallet?: Wallet): SetupData {
  if (!wallet) return INITIAL_SETUP_DATA
  return {
    ...INITIAL_SETUP_DATA,
    walletName: wallet.name,
    walletCategory: wallet.category,
    walletTarget: wallet.target ? String(wallet.target) : "",
    noWalletTarget: wallet.target === null,
    walletColor: wallet.accent,
  }
}

/** "Create New Wallet" (and Edit Wallet): name, category, target and accent colour. */
export function WalletFormModal({ open, onClose, wallet, onSaved }: WalletFormModalProps) {
  return open ? <WalletForm onClose={onClose} wallet={wallet} onSaved={onSaved} /> : null
}

function WalletForm({ onClose, wallet, onSaved }: Omit<WalletFormModalProps, "open">) {
  const { wallets } = useDestinations()
  const { data, errors, setErrors, update } = useSetupForm(() => initialData(wallet))

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const found = validateStep(WALLET_STEP, data)
    setErrors(found)
    if (Object.keys(found).length > 0) return
    const createRule = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "rule"
    const saved: Wallet = {
      id: wallet?.id ?? slugify(data.walletName, wallets.map((entry) => entry.id)),
      totalAllocated: 0,
      totalMovedBack: 0,
      createdAt: new Date().toISOString().slice(0, 10),
      rule: null,
      ...wallet,
      name: data.walletName.trim(),
      category: data.walletCategory,
      accent: data.walletColor,
      target: data.noWalletTarget ? null : Number(data.walletTarget),
    }
    saveWallet(saved)
    onSaved?.(saved, createRule)
    onClose()
  }

  return (
    <Modal width={680} onClose={onClose}>
      <TextureHeader title={wallet ? "Edit Wallet" : "Create New Wallet"} showClose />
      <form noValidate onSubmit={handleSubmit} className="flex w-full flex-col">
        <div className="flex w-full flex-col gap-5 px-6 pt-[22px]">
          <WalletFields data={data} update={update} errors={errors} showHeading={false} />
        </div>
        <ModalActions divider="medium" className="flex-col sm:flex-row">
          <FormActions editing={Boolean(wallet)} onCancel={onClose} />
        </ModalActions>
      </form>
    </Modal>
  )
}
