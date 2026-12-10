import { useRef, useState, type ReactNode } from "react"
import { CameraOff, Glasses, IdCard, ScanFace, ShieldCheck, Sun, Timer } from "lucide-react"
import { Navigate, useNavigate, useSearchParams } from "react-router"

import { useCameraCheck, type CameraAccess } from "@/hooks/useCamera"
import { isApiError, NETWORK_ERROR } from "@/lib/api-client"
import { DiditLauncher } from "../components/DiditLauncher"
import { StepCard } from "../components/KycFields"
import { KycStatusView } from "../components/KycStatusCard"
import { KYC_RETURN_PATH } from "../didit"
import { newIdempotencyKey, useKycConfig, useKycStatus, useStartKycSession } from "../hooks"
import { methodCopy } from "../kyc-methods"
import { hasOpenSession } from "../kyc-status"

/** What to do about each camera problem, in our own words, before Didit opens. */
const CAMERA_HELP: Record<Exclude<CameraAccess, "granted">, { title: string; body: string }> = {
  blocked: {
    title: "Camera access is blocked",
    body: "Your browser is set to block the camera for PaySplit. Open the site settings (the icon next to the address bar), allow the camera, then try again.",
  },
  denied: {
    title: "Camera access wasn't allowed",
    body: "The selfie video needs your camera. Choose Try again and select Allow when your browser asks.",
  },
  "no-camera": {
    title: "We couldn't find a camera",
    body: "Connect a camera or close other apps using it, then try again. You can also continue on your phone.",
  },
  unsupported: {
    title: "This browser can't use the camera",
    body: "Open PaySplit in an up-to-date Chrome, Safari, Edge or Firefox, or continue on your phone.",
  },
}

function Instruction({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3 text-base leading-6 text-ink-700">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#eaf6ff] text-blue-500" aria-hidden="true">
        {icon}
      </span>
      <span className="pt-1">{children}</span>
    </li>
  )
}

function startErrorMessage(error: unknown) {
  if (!isApiError(error)) return "We couldn't start the verification. Please try again."
  if (error.code === NETWORK_ERROR) return "We couldn't reach PaySplit. Check your connection and try again."
  return error.message
}

/**
 * FR-04: verify with Didit. Explains what Didit will ask for, checks the camera first so permission
 * problems get our own help, then opens the hosted session (POST /kyc/sessions). An open session is
 * continued: the server hands back the same session for the same method.
 */
export function LivenessStep() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const config = useKycConfig()
  const status = useKycStatus({ poll: true })
  const camera = useCameraCheck()
  const start = useStartKycSession()
  const [sessionUrl, setSessionUrl] = useState<string | null>(null)
  // One key per attempt; kept after a network failure so "Try again" can't open a second session.
  const attemptKey = useRef<string | null>(null)

  const method = params.get("method") ?? (hasOpenSession(status.data) ? status.data?.method : null) ?? null
  const offered = config.data?.methods.find((m) => m.key === method)
  const copy = methodCopy(method ?? "", offered?.label, offered?.description)
  const methodName = copy.isDocument ? "ID document" : copy.name

  if (!method) return <Navigate to="/kyc/identity" replace />

  if (status.data && (status.data.overall_status === "pending_review" || status.data.overall_status === "approved")) {
    return <KycStatusView status={status.data} />
  }

  if (sessionUrl) {
    return <DiditLauncher sessionUrl={sessionUrl} onFinished={() => navigate(KYC_RETURN_PATH)} />
  }

  const resuming = hasOpenSession(status.data)
  const busy = camera.state === "checking" || start.isPending
  const cameraProblem = camera.state !== "idle" && camera.state !== "checking" && camera.state !== "granted" ? CAMERA_HELP[camera.state] : null

  async function handleStart() {
    if (!method) return
    const access = await camera.check()
    if (access !== "granted") return
    attemptKey.current ??= newIdempotencyKey()
    try {
      const session = await start.mutateAsync({ method, idempotencyKey: attemptKey.current })
      attemptKey.current = null
      setSessionUrl(session.session_url)
    } catch (error) {
      if (!(isApiError(error) && error.code === NETWORK_ERROR)) attemptKey.current = null
    }
  }

  return (
    <div className="flex w-full flex-col gap-4">
      {resuming && status.data && <KycStatusView status={status.data} hideAction compact />}
      <StepCard
        title="Verify with Didit"
        description={
          copy.isDocument
            ? "Our verification partner, Didit, will scan your ID document and take a short selfie video. It takes about 2 minutes."
            : `Our verification partner, Didit, will check your ${methodName} and take a short selfie video. It takes about 2 minutes.`
        }
        submitLabel={busy ? "Opening verification…" : resuming ? "Continue verification" : "Start verification"}
        submitDisabled={busy}
        onSubmit={() => void handleStart()}
        footer={
          <div className="flex flex-col gap-3">
            <p className="text-sm leading-5 text-ink-600">
              By choosing {resuming ? "Continue" : "Start"} verification, you agree that Didit, our verification
              partner, processes your {methodName}, photos and a video of your face to verify your identity for
              PaySplit.
            </p>
            <div aria-live="polite" className="flex flex-col gap-3">
            {cameraProblem && (
              <div role="alert" className="flex items-start gap-3 rounded-[12px] border border-[#f3d2c1] bg-[#fdf3ee] p-4">
                <CameraOff aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-[#9a4512]" />
                <div className="flex flex-col gap-1">
                  <p className="text-sm leading-5 font-semibold text-ink-900">{cameraProblem.title}</p>
                  <p className="text-sm leading-5 text-ink-700">{cameraProblem.body}</p>
                  <p className="text-sm leading-5 text-ink-700">Then choose the button below to try again.</p>
                </div>
              </div>
            )}
            {start.isError && (
              <p role="alert" className="text-sm leading-5 text-destructive">
                {startErrorMessage(start.error)}
              </p>
            )}
            </div>
          </div>
        }
      >
        <ol aria-label="What to expect" className="flex flex-col gap-4">
          {copy.isDocument ? (
            <Instruction icon={<IdCard className="size-4" />}>
              First, take photos of your ID document: a national ID card, international passport or driver&apos;s licence.
              PaySplit doesn&apos;t store your document: we keep only the last 4 characters of the ID number to show you.
            </Instruction>
          ) : (
            <Instruction icon={<ShieldCheck className="size-4" />}>
              First, enter your {methodName} in Didit&apos;s secure form. PaySplit doesn&apos;t store the number: we keep
              only the last 4 digits to show you.
            </Instruction>
          )}
          <Instruction icon={<ScanFace className="size-4" />}>
            Then record a short selfie video. Keep your face centred in the frame.
          </Instruction>
          <Instruction icon={<Sun className="size-4" />}>Find good, even light. Avoid a bright window behind you.</Instruction>
          <Instruction icon={<Glasses className="size-4" />}>Remove glasses, hats and anything covering your face.</Instruction>
          <Instruction icon={<Timer className="size-4" />}>It takes about 2 minutes. Your browser will ask to use the camera.</Instruction>
        </ol>
      </StepCard>
    </div>
  )
}
