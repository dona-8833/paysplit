import { createStore, upsert } from "@/lib/store"
import { INITIAL_RULES, type SplitRule } from "./data"

/** Split rules (stands in for the rules API). */
const store = createStore(INITIAL_RULES)

export const useSplitRules = store.use

export function saveRule(rule: SplitRule) {
  store.set((rules) => upsert(rules, rule))
}

export function toggleRulePaused(id: string) {
  store.set((rules) =>
    rules.map((rule) => (rule.id === id ? { ...rule, status: rule.status === "active" ? "paused" : "active" } : rule)),
  )
}

export function deleteRule(id: string) {
  store.set((rules) => rules.filter((rule) => rule.id !== id))
}

export const resetRules = () => store.reset()
