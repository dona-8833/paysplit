import type { CursorPage } from "@/hooks/useCursorPages"
import { api } from "@/lib/api-client"

import {
  toRule,
  toRulesOverview,
  type RuleDetail,
  type RuleExecution,
  type RuleFilter,
  type RuleInput,
  type RulePatch,
  type RuleSummary,
  type RulesOverview,
} from "./types"

type Raw = Record<string, unknown>

const id = encodeURIComponent

/** Rules in execution order (priority, then creation). */
export async function listRules(status: RuleFilter = "all"): Promise<RuleSummary[]> {
  const rows = await api.get<Raw[]>(`/split-rules?status=${status}`)
  return rows.map((row) => toRule<RuleSummary>(row))
}

export async function getRulesOverview(): Promise<RulesOverview> {
  return toRulesOverview(await api.get<Raw>("/split-rules/summary"))
}

export async function getRule(ruleId: string): Promise<RuleDetail> {
  return toRule<RuleDetail>(await api.get<Raw>(`/split-rules/${id(ruleId)}`))
}

export function getRuleExecutions(ruleId: string, cursor: string | null, limit: number) {
  const search = new URLSearchParams({ limit: String(limit) })
  if (cursor) search.set("cursor", cursor)
  return api.get<CursorPage<RuleExecution>>(`/split-rules/${id(ruleId)}/executions?${search}`)
}

export async function createRule(body: RuleInput): Promise<RuleDetail> {
  return toRule<RuleDetail>(await api.post<Raw>("/split-rules", body))
}

export async function updateRule(ruleId: string, body: RulePatch): Promise<RuleDetail> {
  return toRule<RuleDetail>(await api.patch<Raw>(`/split-rules/${id(ruleId)}`, body))
}

export async function activateRule(ruleId: string): Promise<RuleDetail> {
  return toRule<RuleDetail>(await api.post<Raw>(`/split-rules/${id(ruleId)}/activate`, { confirm: true }))
}

export async function pauseRule(ruleId: string): Promise<RuleDetail> {
  return toRule<RuleDetail>(await api.post<Raw>(`/split-rules/${id(ruleId)}/pause`))
}

export async function resumeRule(ruleId: string): Promise<RuleDetail> {
  return toRule<RuleDetail>(await api.post<Raw>(`/split-rules/${id(ruleId)}/resume`))
}

export function deleteRule(ruleId: string) {
  return api.delete<void>(`/split-rules/${id(ruleId)}`)
}
