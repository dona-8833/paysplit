import { useCallback, useEffect, useState } from "react"

/**
 * Whole-second countdown. `start(seconds)` (re)starts it; `remaining` reaches 0 when done.
 * Pass `initialSeconds` to start counting as soon as the component mounts.
 */
export function useCountdown(initialSeconds = 0) {
  const [endsAt, setEndsAt] = useState(() => (initialSeconds > 0 ? Date.now() + initialSeconds * 1000 : 0))
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (endsAt <= now) return
    // Wake at the next whole-second boundary so the displayed number changes on time.
    const untilNextSecond = (endsAt - now) % 1000 || 1000
    const timer = window.setTimeout(() => setNow(Date.now()), untilNextSecond)
    return () => window.clearTimeout(timer)
  }, [endsAt, now])

  const start = useCallback((seconds: number) => {
    const current = Date.now()
    setNow(current)
    setEndsAt(current + Math.max(0, seconds) * 1000)
  }, [])

  return { remaining: Math.max(0, Math.ceil((endsAt - now) / 1000)), start }
}
