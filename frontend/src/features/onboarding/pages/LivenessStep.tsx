import { useEffect, useRef, useState } from "react"
import { CameraOff } from "lucide-react"
import { Link, Navigate, useNavigate, useSearchParams } from "react-router"

import { Button } from "@/components/ui/button"
import { useMe } from "@/features/auth/hooks"
import { useCameraCheck } from "@/hooks/useCamera"
import { isApiError, NETWORK_ERROR } from "@/lib/api-client"
import { CAMERA_HELP } from "../camera-help"
import { DemoLivenessCheck } from "../components/DemoLivenessCheck"
import { DiditLauncher } from "../components/DiditLauncher"
import { KycStatusView } from "../components/KycStatusCard"
import { KYC_RETURN_PATH } from "../didit"
import { newIdempotencyKey, useKycStatus, useStartKycSession } from "../hooks"
import { hasOpenSession } from "../kyc-status"

function startErrorMessage(error: unknown) {
  if (!isApiError(error)) return "We couldn't start the verification. Please try again."
  if (error.code === NETWORK_ERROR) return "We couldn't reach PaySplit. Check your connection and try again."
  return error.message
}

function Opening({ message = "Opening the secure verification window…" }: { message?: string }) {
  return (
    <div
      role="status"
      className="flex min-h-[420px] flex-col items-center justify-center gap-3 rounded-[20px] border border-[#e4e4e4] bg-[#fff] p-6 font-inter"
    >
      <span aria-hidden="true" className="size-8 animate-spin rounded-full border-2 border-blue-500 border-t-transparent" />
      <p className="text-base leading-6 text-ink-900">{message}</p>
    </div>
  )
}

/**
 * FR-04: the Didit window itself. Arriving here from "Select Verification Region" checks the camera
 * (so permission problems get our own help) and opens the hosted session (POST /kyc/sessions)
 * straight away in an iframe; Didit captures the ID, selfie and liveness. An open session is
 * continued: the server hands back the same session for the same method.
 */
export function LivenessStep() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const status = useKycStatus({ poll: true })
  const camera = useCameraCheck()
  const start = useStartKycSession()
  const me = useMe()
  const isDemo = Boolean(me.data?.is_demo)
  const [sessionUrl, setSessionUrl] = useState<string | null>(null)
  // One key per attempt; kept after a network failure so "Try again" can't open a second session.
  const attemptKey = useRef<string | null>(null)
  const opened = useRef(false)
  const [demoPassed, setDemoPassed] = useState(false)

  const method = params.get("method") ?? (hasOpenSession(status.data) ? status.data?.method : null) ?? null
  const settled = status.data?.overall_status === "pending_review" || status.data?.overall_status === "approved"

  async function open() {
    if (!method) return
    // The demo account has had its simulated liveness check (DemoLivenessCheck) instead of Didit.
    if (!isDemo) {
      const access = await camera.check()
      if (access !== "granted") return
    }
    attemptKey.current ??= newIdempotencyKey()
    try {
      const session = await start.mutateAsync({ method, idempotencyKey: attemptKey.current })
      attemptKey.current = null
      // No session link: decided already (the demo account). The return page shows the result.
      if (!session.session_url) navigate(KYC_RETURN_PATH)
      else setSessionUrl(session.session_url)
    } catch (error) {
      if (!(isApiError(error) && error.code === NETWORK_ERROR)) attemptKey.current = null
    }
  }

  // Open Didit once on arrival, after the status has loaded (an approved or in-review
  // verification is shown instead).
  useEffect(() => {
    // Waits for the user too, so the demo account is known before the camera is asked for.
    if (opened.current || !method || !status.data || me.isLoading || settled) return
    opened.current = true
    // The demo account opens its camera in DemoLivenessCheck first; the session starts once it passes.
    if (!isDemo) void open()
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [method, status.data, me.isLoading, settled])

  if (!method) return <Navigate to="/kyc/identity" replace />
  if (status.data && settled) return <KycStatusView status={status.data} />
  if (isDemo && !demoPassed && !me.isLoading) {
    return (
      <DemoLivenessCheck
        method={method}
        onPassed={() => {
          setDemoPassed(true)
          void open()
        }}
      />
    )
  }
  if (sessionUrl) return <DiditLauncher sessionUrl={sessionUrl} onFinished={() => navigate(KYC_RETURN_PATH)} />

  const cameraProblem =
    camera.state !== "idle" && camera.state !== "checking" && camera.state !== "granted" ? CAMERA_HELP[camera.state] : null
  if (!cameraProblem && !start.isError) return <Opening message={isDemo ? "Submitting your verification…" : undefined} />

  return (
    <div className="flex w-full flex-col items-start gap-4 rounded-[20px] border border-[#e4e4e4] bg-[#fff] p-6 font-inter md:p-[70px]">
      {cameraProblem ? (
        <div role="alert" className="flex w-full items-start gap-3 rounded-[12px] border border-[#f3d2c1] bg-[#fdf3ee] p-4">
          <CameraOff aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-[#9a4512]" />
          <div className="flex flex-col gap-1">
            <p className="text-sm leading-5 font-semibold text-ink-900">{cameraProblem.title}</p>
            <p className="text-sm leading-5 text-ink-700">{cameraProblem.body}</p>
          </div>
        </div>
      ) : (
        <p role="alert" className="text-sm leading-5 text-destructive">
          {startErrorMessage(start.error)}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="brand" disabled={start.isPending} onClick={() => void open()}>
          Try again
        </Button>
        <Button asChild variant="light-outline">
          <Link to="/kyc/identity">Change ID type</Link>
        </Button>
      </div>
    </div>
  )
}
