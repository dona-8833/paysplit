import { useEffect, useRef, useState } from "react"
import { CameraOff, CheckCircle2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { openCamera, type CameraAccess } from "@/hooks/useCamera"
import { CAMERA_HELP } from "../camera-help"

/** The prompts a real liveness check would give, shown in turn over the live preview. */
const DEMO_PROMPTS = [
  "Position your face inside the oval",
  "Blink slowly",
  "Turn your head slightly to the left",
  "Now slightly to the right",
  "Hold still…",
]
const DEMO_STEP_MS = 1400

type Phase = "starting" | "scanning" | "passed" | "problem"

/**
 * The demo account's stand-in for Didit: a live front-camera preview with guided prompts, so a
 * demo looks like a real liveness check. Nothing is recorded, analysed or uploaded; the stream
 * is stopped as soon as the prompts finish (or the page is left), then `onPassed` starts the
 * already-approved demo verification.
 */
export function DemoLivenessCheck({ onPassed }: { onPassed: () => void }) {
  const [attempt, setAttempt] = useState(0)
  const [phase, setPhase] = useState<Phase>("starting")
  const [problem, setProblem] = useState<Exclude<CameraAccess, "granted"> | null>(null)
  const [step, setStep] = useState(0)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const passedRef = useRef(onPassed)
  useEffect(() => {
    passedRef.current = onPassed
  })

  // Open the camera (again, on "Try again"); always release it on the way out.
  useEffect(() => {
    let cancelled = false
    let opened: MediaStream | null = null
    void openCamera().then((result) => {
      if ("access" in result) {
        if (!cancelled) {
          setProblem(result.access)
          setPhase("problem")
        }
        return
      }
      opened = result.stream
      if (cancelled) {
        opened.getTracks().forEach((track) => track.stop())
        return
      }
      setStream(opened)
      setStep(0)
      setPhase("scanning")
    })
    return () => {
      cancelled = true
      opened?.getTracks().forEach((track) => track.stop())
    }
  }, [attempt])

  useEffect(() => {
    const video = videoRef.current
    if (!video || !stream) return
    video.srcObject = stream
    return () => {
      video.srcObject = null
    }
  }, [stream])

  // Walk through the prompts, then stop the camera and report a pass.
  useEffect(() => {
    if (phase !== "scanning") return
    const timer = window.setTimeout(() => {
      if (step < DEMO_PROMPTS.length - 1) {
        setStep(step + 1)
        return
      }
      stream?.getTracks().forEach((track) => track.stop())
      setStream(null)
      setPhase("passed")
    }, DEMO_STEP_MS)
    return () => window.clearTimeout(timer)
  }, [phase, step, stream])

  // Let the green tick show for a moment before moving on.
  useEffect(() => {
    if (phase !== "passed") return
    const timer = window.setTimeout(() => passedRef.current(), DEMO_STEP_MS / 2)
    return () => window.clearTimeout(timer)
  }, [phase])

  function retry() {
    setProblem(null)
    setPhase("starting")
    setAttempt((n) => n + 1)
  }

  if (phase === "problem" && problem) {
    const help = CAMERA_HELP[problem]
    return (
      <div className="flex w-full flex-col items-start gap-4 rounded-[20px] border border-[#e4e4e4] bg-[#fff] p-6 font-inter md:p-[70px]">
        <div role="alert" className="flex w-full items-start gap-3 rounded-[12px] border border-[#f3d2c1] bg-[#fdf3ee] p-4">
          <CameraOff aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-[#9a4512]" />
          <div className="flex flex-col gap-1">
            <p className="text-sm leading-5 font-semibold text-ink-900">{help.title}</p>
            <p className="text-sm leading-5 text-ink-700">{help.body}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="brand" onClick={retry}>
            Try again
          </Button>
          <Button type="button" variant="light-outline" onClick={() => passedRef.current()}>
            Continue without camera (demo)
          </Button>
        </div>
      </div>
    )
  }

  const progress = phase === "passed" ? 100 : phase === "scanning" ? Math.round((step / DEMO_PROMPTS.length) * 100) : 0
  const prompt =
    phase === "starting" ? "Allow camera access to start the liveness check" : phase === "passed" ? "Liveness check complete" : DEMO_PROMPTS[step]

  return (
    <div className="flex w-full flex-col items-center gap-5 rounded-[20px] border border-[#e4e4e4] bg-[#fff] p-6 font-inter md:p-10">
      <div className="flex flex-col items-center gap-1 text-center">
        <h2 className="text-lg leading-7 font-semibold text-ink-900">Liveness check</h2>
        <p className="text-sm leading-5 text-ink-700">Demo account: the video stays on this device and isn't recorded.</p>
      </div>

      <div className="relative aspect-[3/4] w-full max-w-[320px] overflow-hidden rounded-[20px] bg-[#111]">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          aria-label="Camera preview"
          className="size-full -scale-x-100 object-cover"
        />
        {/* Oval face guide; everything outside it is dimmed. */}
        <div
          aria-hidden="true"
          className={`absolute top-1/2 left-1/2 h-[62%] w-[66%] -translate-x-1/2 -translate-y-1/2 rounded-[50%] border-[3px] shadow-[0_0_0_9999px_rgba(0,0,0,0.45)] transition-colors ${
            phase === "passed" ? "border-[#0f9d3a]" : phase === "scanning" ? "border-white" : "border-white/50"
          }`}
        />
        {phase === "passed" ? (
          <CheckCircle2 aria-hidden="true" className="absolute top-1/2 left-1/2 size-14 -translate-x-1/2 -translate-y-1/2 text-[#0f9d3a]" />
        ) : null}
      </div>

      <p role="status" aria-live="polite" className="min-h-6 text-center text-base leading-6 font-medium text-ink-900">
        {prompt}
      </p>
      <div
        role="progressbar"
        aria-label="Liveness check progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress}
        className="h-1.5 w-full max-w-[320px] overflow-hidden rounded-full bg-[#eef0f3]"
      >
        <div className="h-full rounded-full bg-blue-500 transition-[width] duration-500" style={{ width: `${progress}%` }} />
      </div>
    </div>
  )
}
