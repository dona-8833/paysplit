import { api } from "@/lib/api-client"

import {
  toBeneficiary,
  toWalletDetail,
  type Bank,
  type BeneficiaryDetail,
  type BeneficiaryInput,
  type BeneficiaryPatch,
  type BeneficiarySummary,
  type MoveQuote,
  type MoveResult,
  type Page,
  type ResolveResult,
  type Transfer,
  type WalletActivity,
  type WalletDetail,
  type WalletInput,
  type WalletSummary,
} from "./types"

type Raw = Record<string, unknown>

function query(params: Record<string, string | number | boolean | null | undefined>) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) if (value !== null && value !== undefined) search.set(key, String(value))
  const text = search.toString()
  return text ? `?${text}` : ""
}

const id = encodeURIComponent

// Wallets

export async function listWallets(): Promise<WalletSummary[]> {
  const rows = await api.get<Raw[]>("/wallets")
  return rows.map((row) => ({ ...(row as unknown as WalletSummary), linked_rule: (row.linked_rule as WalletSummary["linked_rule"]) ?? null }))
}

export async function getWallet(walletId: string): Promise<WalletDetail> {
  return toWalletDetail(await api.get<Raw>(`/wallets/${id(walletId)}`))
}

export async function createWallet(body: WalletInput): Promise<WalletDetail> {
  return toWalletDetail(await api.post<Raw>("/wallets", body))
}

export async function updateWallet(walletId: string, body: Partial<WalletInput>): Promise<WalletDetail> {
  return toWalletDetail(await api.patch<Raw>(`/wallets/${id(walletId)}`, body))
}

export function deleteWallet(walletId: string, deleteRule = false) {
  return api.delete<void>(`/wallets/${id(walletId)}${query({ delete_rule: deleteRule || null })}`)
}

export function getWalletActivity(walletId: string, cursor: string | null, limit: number) {
  return api.get<Page<WalletActivity>>(`/wallets/${id(walletId)}/activity${query({ cursor, limit })}`)
}

export function getMoveQuote(walletId: string, amountMinor: number) {
  return api.get<MoveQuote>(`/wallets/${id(walletId)}/move-to-salary/quote${query({ amount_minor: amountMinor })}`)
}

/** One `idempotencyKey` per confirmation; a retry of the same confirmation sends the same key. */
export function moveToSalary(walletId: string, amountMinor: number, idempotencyKey: string) {
  return api.post<MoveResult>(
    `/wallets/${id(walletId)}/move-to-salary`,
    { amount_minor: amountMinor },
    { headers: { "Idempotency-Key": idempotencyKey } },
  )
}

// Banks and beneficiaries

export function listBanks() {
  return api.get<Bank[]>("/banks")
}

export function resolveAccount(bankCode: string, accountNumber: string, signal?: AbortSignal) {
  return api.post<ResolveResult>("/beneficiaries/resolve", { bank_code: bankCode, account_number: accountNumber }, { signal })
}

export async function listBeneficiaries(): Promise<BeneficiarySummary[]> {
  return (await api.get<Raw[]>("/beneficiaries")).map((row) => toBeneficiary<BeneficiarySummary>(row))
}

export async function getBeneficiary(beneficiaryId: string): Promise<BeneficiaryDetail> {
  return toBeneficiary<BeneficiaryDetail>(await api.get<Raw>(`/beneficiaries/${id(beneficiaryId)}`))
}

export async function createBeneficiary(body: BeneficiaryInput): Promise<BeneficiaryDetail> {
  return toBeneficiary<BeneficiaryDetail>(await api.post<Raw>("/beneficiaries", body))
}

export async function updateBeneficiary(beneficiaryId: string, body: BeneficiaryPatch): Promise<BeneficiaryDetail> {
  return toBeneficiary<BeneficiaryDetail>(await api.patch<Raw>(`/beneficiaries/${id(beneficiaryId)}`, body))
}

export function deleteBeneficiary(beneficiaryId: string, deleteRule = false) {
  return api.delete<void>(`/beneficiaries/${id(beneficiaryId)}${query({ delete_rule: deleteRule || null })}`)
}

/** The full account number. Audited and rate limited server-side; never cache the result. */
export function revealAccountNumber(beneficiaryId: string) {
  return api.get<{ account_number: string }>(`/beneficiaries/${id(beneficiaryId)}/account-number`, { cache: "no-store" })
}

export function getTransfers(beneficiaryId: string, cursor: string | null, limit: number) {
  return api.get<Page<Transfer>>(`/beneficiaries/${id(beneficiaryId)}/transfers${query({ cursor, limit })}`)
}
