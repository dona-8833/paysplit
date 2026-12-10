import { useEffect, useRef, useSyncExternalStore } from "react"
import { ExternalLink } from "lucide-react"

import { Button } from "@/components/ui/button"

import { isSafeSessionUrl, KYC_RETURN_MESSAGE, navigation } from "../didit"

const SMALL_SCREEN = "(max-width: 639px)"

function subscribeSmallScreen(onChange: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => undefined
  const query = window.matchMedia(SMALL_SCREEN)
  query.addEventListener("change", onChange)
  return () => query.removeEventListener("change", onChange)
}

function isSmallScreen() {
  return typeof window !== "undefined" && Boolean(window.matchMedia?.(SMALL_SCREEN).matches)
}

type DiditLauncherProps = {
  sessionUrl: string
  /** The user is done in Didit: called from "I've finished" or when the iframe reaches our return page. */
  onFinished: () => void
}

/**
 * Opens a Didit hosted verification session. The one place that decides how Didit is shown:
 * embedded in an iframe on larger screens, a full-page redirect on phones (where an embedded camera
 * flow is cramped and some browsers block camera access in frames).
 *
 * Nothing the iframe says is trusted as a result. The only signal used is our own return page,
 * loaded in the frame after Didit finishes, saying "I'm here"; the result then comes from the
 * server (sync), never from the frame or URL parameters.
 */
export function DiditLauncher({ sessionUrl, onFinished }: DiditLauncherProps) {
  const small = useSyncExternalStore(subscribeSmallScreen, isSmallScreen, () => false)
  const frameRef = useRef<HTMLIFrameElement>(null)
  const finished = useRef(onFinished)
  useEffect(() => {
    finished.current = onFinished
  }, [onFinished])

  const safe = isSafeSessionUrl(sessionUrl)

  useEffect(() => {
    if (!small || !safe) return
    navigation.assign(sessionUrl)
  }, [small, safe, sessionUrl])

  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin) return
      if (!frameRef.current || event.source !== frameRef.current.contentWindow) return
      if ((event.data as { type?: unknown } | null)?.type === KYC_RETURN_MESSAGE) finished.current()
    }
    window.addEventListener("message", handleMessage)
    return () => window.removeEventListener("message", handleMessage)
  }, [])

  if (!safe) {
    return (
      <p role="alert" className="p-6 font-inter text-sm text-destructive">
        We couldn&apos;t open the verification. Please try again in a moment.
      </p>
    )
  }

  if (small) {
    return (
      <div role="status" className="flex flex-col items-start gap-3 p-6 font-inter text-sm text-ink-700">
        Opening the secure verification page…
        <a href={sessionUrl} className="text-blue-500 underline">
          Continue to verification
        </a>
      </div>
    )
  }

  return (
    <div className="flex w-full flex-col gap-3">
      <iframe
        ref={frameRef}
        src={sessionUrl}
        title="Identity verification with Didit"
        allow="camera; microphone; fullscreen; autoplay; encrypted-media"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        className="h-[min(760px,80dvh)] w-full rounded-[20px] border border-[#e4e4e4] bg-[#fff]"
      />
      <div className="flex flex-wrap items-center justify-between gap-3 px-1 font-inter text-sm">
        <a
          href={sessionUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-blue-500 hover:underline"
        >
          Having trouble? Open in a new tab
          <ExternalLink aria-hidden="true" className="size-3.5" />
          <span className="sr-only">(opens in a new tab)</span>
        </a>
        <Button type="button" variant="light-outline" onClick={() => finished.current()}>
          I&apos;ve finished
        </Button>
      </div>
    </div>
  )
}
