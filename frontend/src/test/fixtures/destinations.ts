import type { BeneficiaryDetail, BeneficiarySummary, MoveQuote, WalletDetail, WalletSummary } from "@/features/destinations/types"

export function makeWallet(overrides: Partial<WalletSummary> = {}): WalletSummary {
  return {
    id: "w1",
    name: "Dec Trip Fund",
    category: "travel",
    target_amount_minor: 150_000_000,
    available_balance_minor: 45_000_000,
    progress_percent: 30,
    linked_rule: null,
    archived_at: null,
    created_at: "2026-12-01T09:00:00Z",
    ...overrides,
  }
}

export function makeWalletDetail(overrides: Partial<WalletDetail> = {}): WalletDetail {
  return {
    ...makeWallet(),
    description: "Lagos to Accra in December",
    currency: "NGN",
    pending_minor: 0,
    total_allocated_minor: 145_000_000,
    total_moved_to_salary_minor: 100_000_000,
    can_move_to_salary: { allowed: true, reason_code: null, message: null },
    created_at: "2026-12-01T09:00:00Z",
    ...overrides,
  }
}

export function makeBeneficiary(overrides: Partial<BeneficiarySummary> = {}): BeneficiarySummary {
  return {
    id: "b1",
    name: "Mum",
    category: "family",
    bank_name: "Zenith Bank PLC",
    account_number_masked: "******4857",
    account_name: "FUNKE ADEBAYO",
    verified: true,
    linked_rule: null,
    ...overrides,
  }
}

export function makeBeneficiaryDetail(overrides: Partial<BeneficiaryDetail> = {}): BeneficiaryDetail {
  return {
    ...makeBeneficiary(),
    bank_code: "057",
    narration: "Upkeep",
    created_at: "2026-11-20T10:00:00Z",
    archived_at: null,
    ...overrides,
  }
}

export function makeQuote(amountMinor: number): MoveQuote {
  return {
    source: { wallet_id: "w1", name: "Dec Trip Fund" },
    destination: { account_name: "Ada Obi", account_number_masked: "******6789", bank_name: "PaySplit Bank" },
    amount_minor: amountMinor,
    fee_minor: 0,
    total_debit_minor: amountMinor,
    available_balance_minor: 45_000_000,
    allowed: true,
    reason_code: null,
  }
}

export const BANKS = [
  { code: "057", name: "Zenith Bank PLC" },
  { code: "044", name: "Access Bank" },
]
