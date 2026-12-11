import type { ReceiptData, TransactionDetail, TransactionListItem } from "@/features/transactions/types"

export function makeTransaction(overrides: Partial<TransactionListItem> = {}): TransactionListItem {
  return {
    id: "t1",
    reference: "PS-TXN-000000000001",
    type: "salary_credit",
    type_label: "Salary received",
    direction: "in",
    description: "Salary from Acme Ltd",
    category: null,
    source_label: "Acme Ltd",
    destination_label: "Salary account",
    amount_minor: 850_000_00,
    fee_minor: 0,
    currency: "NGN",
    status: "successful",
    display_status: "successful",
    status_label: "Successful",
    is_uncertain: false,
    created_at: "2026-12-01T09:00:00Z",
    completed_at: "2026-12-01T09:00:05Z",
    receipt_available: true,
    is_test: false,
    ...overrides,
  }
}

export function makeTransactionDetail(overrides: Partial<TransactionDetail> = {}): TransactionDetail {
  return {
    ...makeTransaction(),
    total_minor: 850_000_00,
    source: { kind: "external", id: null, label: "Acme Ltd", masked_account: "******7890" },
    destination: {
      kind: "salary_account",
      id: null,
      label: "Salary account",
      masked_account: "******6789",
      category: null,
      bank_name: "PaySplit Bank",
      archived: false,
    },
    split: null,
    salary_payment: { id: "sp1", sender_name: "ACME LTD", narration: "DEC SALARY", confirmed_at: "2026-12-01T09:00:05Z" },
    provider_reference: "NIP-123456",
    related_transaction: null,
    status_detail: { label: "Successful", message: "Your salary arrived.", next_step: null },
    timeline: [
      { at: "2026-12-01T09:00:00Z", label: "Payment received" },
      { at: "2026-12-01T09:00:05Z", label: "Confirmed" },
    ],
    ...overrides,
  }
}

export function makeReceipt(overrides: Partial<ReceiptData> = {}): ReceiptData {
  return {
    receipt_number: "RCP-0001",
    title: "Transfer receipt",
    reference: "PS-TXN-000000000002",
    type_label: "Beneficiary transfer",
    amount_minor: 25_000_00,
    fee_minor: 0,
    total_minor: 25_000_00,
    currency: "NGN",
    status_label: "Successful",
    date_time: "2026-12-01T09:00:00Z",
    source: { label: "Salary account", masked_account: "******6789" },
    destination: { label: "Mum", masked_account: "******4321", bank_name: "GTBank" },
    provider_reference: "NIP-998877",
    split_reference: "PS-SPL-1",
    rule_name: "Mum's allowance",
    issuer: { name: "PaySplit", support_email: "support@paysplit.example" },
    generated_at: "2026-12-01T10:00:00Z",
    is_test: true,
    ...overrides,
  }
}
