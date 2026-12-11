import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"

import { beneficiariesKey, useSignedIn, walletsKey } from "@/features/destinations/hooks"
import { invalidateOnboarding } from "@/features/onboarding/hooks"
import { useCursorPages } from "@/hooks/useCursorPages"
import { invalidateMoneyViews } from "@/features/transactions/keys"

import {
  activateRule,
  createRule,
  deleteRule,
  getRule,
  getRuleExecutions,
  getRulesOverview,
  listRules,
  pauseRule,
  resumeRule,
  updateRule,
} from "./api"
import type { RuleDetail, RuleFilter, RuleInput, RulePatch } from "./types"

export const rulesKey = ["split-rules"] as const
export const rulesListKey = (filter: RuleFilter) => ["split-rules", filter] as const
export const rulesSummaryKey = ["split-rules", "summary"] as const
export const ruleKey = (id: string) => ["split-rules", id] as const
export const ruleExecutionsKey = (id: string) => ["split-rules", id, "executions"] as const
/** Run Now availability depends on the active rules. */
const splitsOverviewKey = ["splits", "overview"] as const

export const RULE_HISTORY_PAGE_SIZE = 10

export function useSplitRules(filter: RuleFilter = "all") {
  return useQuery({ queryKey: rulesListKey(filter), queryFn: () => listRules(filter), enabled: useSignedIn() })
}

export function useRulesSummary() {
  return useQuery({ queryKey: rulesSummaryKey, queryFn: getRulesOverview, enabled: useSignedIn() })
}

export function useSplitRule(id: string | null | undefined) {
  return useQuery({ queryKey: ruleKey(id ?? ""), queryFn: () => getRule(id!), enabled: useSignedIn() && Boolean(id) })
}

export function useRuleExecutions(id: string) {
  return useCursorPages(ruleExecutionsKey(id), (cursor) => getRuleExecutions(id, cursor, RULE_HISTORY_PAGE_SIZE), useSignedIn())
}

/**
 * After any rule change: the rule lists and summary, the destinations (their linked_rule), Run Now
 * and onboarding (the first_rule step).
 */
export function invalidateRules(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: rulesKey }),
    queryClient.invalidateQueries({ queryKey: walletsKey }),
    queryClient.invalidateQueries({ queryKey: beneficiariesKey }),
    queryClient.invalidateQueries({ queryKey: splitsOverviewKey }),
    invalidateMoneyViews(queryClient),
    invalidateOnboarding(queryClient),
  ])
}

function useRuleMutation<V>(mutationFn: (variables: V) => Promise<RuleDetail>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: (rule) => {
      queryClient.setQueryData(ruleKey(rule.id), rule)
      return invalidateRules(queryClient)
    },
  })
}

/** POST /split-rules: the new rule is a draft. */
export function useCreateRule() {
  return useRuleMutation((body: RuleInput) => createRule(body))
}

export function useUpdateRule() {
  return useRuleMutation(({ id, body }: { id: string; body: RulePatch }) => updateRule(id, body))
}

export function useActivateRule() {
  return useRuleMutation((id: string) => activateRule(id))
}

export function usePauseRule() {
  return useRuleMutation((id: string) => pauseRule(id))
}

export function useResumeRule() {
  return useRuleMutation((id: string) => resumeRule(id))
}

export function useDeleteRule() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteRule(id),
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: ruleKey(id), exact: true })
      return invalidateRules(queryClient)
    },
  })
}
