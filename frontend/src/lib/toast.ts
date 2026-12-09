import { createStore } from "./store"

export type ToastTone = "info" | "error"

export type ToastItem = {
  id: number
  message: string
  title?: string
  tone: ToastTone
  /** Optional in-app link, e.g. "How to unlock" -> the onboarding step. */
  action?: { label: string; to: string }
}

const store = createStore<ToastItem[]>([])
let nextId = 1

/** Shows a toast; repeating the same message replaces the earlier one instead of stacking. */
export function toast(item: Omit<ToastItem, "id" | "tone"> & { tone?: ToastTone }) {
  const entry: ToastItem = { tone: "info", ...item, id: nextId++ }
  store.set((current) => [...current.filter((existing) => existing.message !== entry.message), entry].slice(-3))
  return entry.id
}

export function dismissToast(id: number) {
  store.set((current) => current.filter((item) => item.id !== id))
}

export const useToasts = store.use
export const resetToasts = () => store.reset()
export const getToasts = () => store.get()
