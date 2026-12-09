import { createStore, upsert } from "@/lib/store"
import { INITIAL_BENEFICIARIES, INITIAL_WALLETS, type Beneficiary, type Wallet } from "./data"

export { slugify } from "@/lib/store"

/** Wallets and beneficiaries shared by the list and detail pages (stands in for the destinations API). */
const store = createStore({ wallets: INITIAL_WALLETS, beneficiaries: INITIAL_BENEFICIARIES })

export const useDestinations = store.use

export function saveWallet(wallet: Wallet) {
  store.set((state) => ({ ...state, wallets: upsert(state.wallets, wallet) }))
}

/** Moves money from a wallet back to the salary account. */
export function moveToSalary(walletId: string, amount: number) {
  store.set((state) => ({
    ...state,
    wallets: state.wallets.map((wallet) =>
      wallet.id === walletId ? { ...wallet, totalMovedBack: wallet.totalMovedBack + amount } : wallet,
    ),
  }))
}

export function saveBeneficiary(person: Beneficiary) {
  store.set((state) => ({ ...state, beneficiaries: upsert(state.beneficiaries, person) }))
}

export function removeBeneficiary(id: string) {
  store.set((state) => ({ ...state, beneficiaries: state.beneficiaries.filter((entry) => entry.id !== id) }))
}

/** Restores the sample data (tests). */
export const resetDestinations = () => store.reset()
