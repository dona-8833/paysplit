import type { Beneficiary, Wallet } from "@/features/destinations/data"
import { walletBalance } from "@/features/destinations/data"
import { formatNaira } from "@/lib/format"
import type { SplitRule } from "./data"

type Destinations = { wallets: Wallet[]; beneficiaries: Beneficiary[] }

/** Where a rule sends money, for display: name alone, and with its kind or bank. */
export function describeDestination(rule: Pick<SplitRule, "destinationType" | "destinationId">, { wallets, beneficiaries }: Destinations) {
  if (rule.destinationType === "wallet") {
    const wallet = wallets.find((entry) => entry.id === rule.destinationId)
    return wallet ? { name: wallet.name, detail: `${wallet.name} (wallet)` } : { name: "Removed wallet", detail: "Removed wallet" }
  }
  const person = beneficiaries.find((entry) => entry.id === rule.destinationId)
  return person
    ? { name: person.name, detail: `${person.name} (${person.bankName})` }
    : { name: "Removed beneficiary", detail: "Removed beneficiary" }
}

/** Select options for the rule form, by destination type. */
export function destinationOptions({ wallets, beneficiaries }: Destinations) {
  return {
    wallet: wallets.map((wallet) => ({
      value: wallet.id,
      label: `${wallet.name} (current bal: ${formatNaira(walletBalance(wallet))}.00)`,
    })),
    beneficiary: beneficiaries.map((person) => ({
      value: person.id,
      label: `${person.name} · ${person.bankName} ${person.accountNumber.slice(-4)}`,
    })),
  }
}
