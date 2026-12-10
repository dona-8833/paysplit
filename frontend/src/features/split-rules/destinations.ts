import type { BeneficiarySummary, WalletSummary } from "@/features/destinations/types"
import { formatMinorNaira } from "@/lib/format"
import type { SplitRule } from "./data"

type Destinations = { wallets: WalletSummary[]; beneficiaries: BeneficiarySummary[] }

/** Where a rule sends money, for display: name alone, and with its kind or bank. */
export function describeDestination(rule: Pick<SplitRule, "destinationType" | "destinationId">, { wallets, beneficiaries }: Destinations) {
  if (rule.destinationType === "wallet") {
    const wallet = wallets.find((entry) => entry.id === rule.destinationId)
    return wallet ? { name: wallet.name, detail: `${wallet.name} (wallet)` } : { name: "Removed wallet", detail: "Removed wallet" }
  }
  const person = beneficiaries.find((entry) => entry.id === rule.destinationId)
  return person
    ? { name: person.name, detail: `${person.name} (${person.bank_name})` }
    : { name: "Removed beneficiary", detail: "Removed beneficiary" }
}

/** Select options for the rule form, by destination type. */
export function destinationOptions({ wallets, beneficiaries }: Destinations) {
  return {
    wallet: wallets.map((wallet) => ({
      value: wallet.id,
      label: `${wallet.name} (current bal: ${formatMinorNaira(wallet.available_balance_minor)})`,
    })),
    beneficiary: beneficiaries.map((person) => ({
      value: person.id,
      label: `${person.name} · ${person.bank_name} ${person.account_number_masked.slice(-4)}`,
    })),
  }
}

/** The linked rule of a destination, if the server reports one. */
export function linkedRuleId(type: "wallet" | "beneficiary", id: string, { wallets, beneficiaries }: Destinations) {
  const list: (WalletSummary | BeneficiarySummary)[] = type === "wallet" ? wallets : beneficiaries
  return list.find((entry) => entry.id === id)?.linked_rule?.id ?? null
}
