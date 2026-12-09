import { useSyncExternalStore } from "react"

/**
 * Minimal shared state for mock data that several pages read and change.
 * Stands in for server state until the API exists; resets on reload.
 */
export function createStore<T>(initial: T) {
  let state = initial
  const listeners = new Set<() => void>()
  const snapshot = () => state
  const subscribe = (listener: () => void) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }

  return {
    get: snapshot,
    set(next: T | ((current: T) => T)) {
      state = typeof next === "function" ? (next as (current: T) => T)(state) : next
      for (const listener of listeners) listener()
    },
    reset() {
      this.set(initial)
    },
    use: () => useSyncExternalStore(subscribe, snapshot, snapshot),
  }
}

/** Replaces the entry with the same id, or appends it. */
export function upsert<T extends { id: string }>(list: T[], entry: T) {
  return list.some((item) => item.id === entry.id) ? list.map((item) => (item.id === entry.id ? entry : item)) : [...list, entry]
}

/** Lower-case, dash-separated id from a name, unique among `taken`. */
export function slugify(name: string, taken: string[]) {
  const base = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "item"
  let id = base
  for (let suffix = 2; taken.includes(id); suffix++) id = `${base}-${suffix}`
  return id
}
