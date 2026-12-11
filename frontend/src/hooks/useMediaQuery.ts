import { useSyncExternalStore } from "react"

/**
 * Whether a media query matches, kept current as the window changes. Where matchMedia doesn't
 * exist (tests, old browsers) it reports `fallback`.
 */
export function useMediaQuery(query: string, fallback = true) {
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window.matchMedia !== "function") return () => undefined
      const list = window.matchMedia(query)
      list.addEventListener("change", onChange)
      return () => list.removeEventListener("change", onChange)
    },
    () => (typeof window.matchMedia === "function" ? window.matchMedia(query).matches : fallback),
    () => fallback,
  )
}

/** Tailwind's `lg` breakpoint, where the app shows desktop navigation. */
export const DESKTOP_QUERY = "(min-width: 1024px)"
