import { api } from "@/lib/api-client"

import { toSalaryAccount, toSchedule, type SalaryAccount, type SalarySchedule } from "./types"

type Raw = Record<string, unknown>

export async function getSalaryAccount(): Promise<SalaryAccount> {
  return toSalaryAccount(await api.get<Raw>("/salary-account"))
}

/** POST /salary-account. One `idempotencyKey` per attempt; a network retry sends the same one. */
export async function requestSalaryAccount(fields: Record<string, string>, idempotencyKey: string) {
  return toSalaryAccount(
    await api.post<Raw>("/salary-account", { fields }, { headers: { "Idempotency-Key": idempotencyKey } }),
  )
}

export async function retrySalaryAccount() {
  return toSalaryAccount(await api.post<Raw>("/salary-account/retry", {}))
}

export async function getSalarySchedule(): Promise<SalarySchedule> {
  return toSchedule(await api.get<Raw>("/me/salary-schedule"))
}

export async function updateSalarySchedule(expectedSalaryDay: number) {
  return toSchedule(await api.put<Raw>("/me/salary-schedule", { expected_salary_day: expectedSalaryDay }))
}
