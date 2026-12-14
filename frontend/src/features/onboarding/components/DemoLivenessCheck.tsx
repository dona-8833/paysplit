import { useEffect, useRef, useState } from "react"
import { Camera, CameraOff, CheckCircle2, RotateCcw } from "lucide-react"

import { Button } from "@/components/ui/button"
import { openCamera, type CameraAccess } from "@/hooks/useCamera"
import { CAMERA_HELP } from "../camera-help"
import { methodCopy } from "../kyc-methods"

/** The prompts a real liveness check gives, shown in turn over the live selfie preview. */
const SELFIE_PROMPTS = [
  "Position your face inside the oval",
  "Blink slowly",
  "Turn your head slightly to the left",
  "Now slightly to the right",
  "Hold still…",
]
const STEP_MS = 1400

type Shot = { kind: "document" | "selfie"; title: string }

/** What a verification with this method photographs, in order: Didit's steps, for the demo. */
function shotsFor(method: string): Shot[] {
  const copy = methodCopy(method)
  const selfie: Shot = { kind: "selfie", title: "Selfie and liveness check" }
  if (!copy.isDocument) return [selfie]
  if (method === "drivers_license") {
    return [
      { kind: "document", title: `Front of your ${copy.inSentence}` },
      { kind: "document", title: `Back of your ${copy.inSentence}` },
      selfie,
    ]
  }
  return [{ kind: "document", title: method === "passport" ? "Photo page of your passport" : `Front of your ${copy.inSentence}` }, selfie]
}

/** The current video frame as a JPEG data URL (mirrored like the preview for selfies); null if no frame. */
function capture(video: HTMLVideoElement | null, mirror: boolean): string | null {
  if (!video || !video.videoWidth || !video.videoHeight) return null
  const canvas = document.createElement("canvas")
  canvas.width = video.videoWidth
  canvas.height = video.videoHeight
  const context = canvas.getContext("2d")
  if (!context) return null
  if (mirror) {
    context.translate(canvas.width, 0)
    context.scale(-1, 1)
  }
  context.drawImage(video, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL("image/jpeg", 0.85)
}

type Stage = "starting" | "aim" | "review" | "problem" | "done"

/**
 * The demo account's stand-in for Didit's window: the camera opens, ID photos and a selfie are taken
 * (with liveness prompts), and each photo can be retaken before it's used, like the real check.
 * Photos stay in this page's memory only: nothing is uploaded or stored, and the camera is released
 * when the photos are done or the page is left. Then `onPassed` starts the demo verification, which
 * the server approves.
 */
export function DemoLivenessCheck({ method, onPassed }: { method: string; onPassed: () => void }) {
  const [shots] = useState(() => shotsFor(method))
  const [attempt, setAttempt] = useState(0)
  const [stage, setStage] = useState<Stage>("starting")
  const [problem, setProblem] = useState<Exclude<CameraAccess, "granted"> | null>(null)
  const [index, setIndex] = useState(0)
  const [prompt, setPrompt] = useState(0)
  const [photo, setPhoto] = useState<string | null>(null)
  const [flash, setFlash] = useState(false)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const passedRef = useRef(onPassed)
  useEffect(() => {
    passedRef.current = onPassed
  })
  // Reported once, whether by the timer, "I've finished" or "Continue without camera".
  const reported = useRef(false)
  const finish = () => {
    if (reported.current) return
    reported.current = true
    passedRef.current()
  }

  const shot = shots[index]
  const selfie = shot.kind === "selfie"

  // Open the camera (again, on "Try again"); always release it on the way out.
  useEffect(() => {
    let cancelled = false
    let opened: MediaStream | null = null
    void openCamera().then((result) => {
      if ("access" in result) {
        if (!cancelled) {
          setProblem(result.access)
          setStage("problem")
        }
        return
      }
      opened = result.stream
      if (cancelled) {
        opened.getTracks().forEach((track) => track.stop())
        return
      }
      setStream(opened)
      setPrompt(0)
      setStage("aim")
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

  useEffect(() => {
    if (!flash) return
    const timer = window.setTimeout(() => setFlash(false), 180)
    return () => window.clearTimeout(timer)
  }, [flash])

  function takePhoto() {
    setPhoto(capture(videoRef.current, selfie))
    setFlash(true)
    setStage("review")
  }

  // Selfie: walk through the liveness prompts, then take the photo.
  useEffect(() => {
    if (stage !== "aim" || !selfie) return
    const timer = window.setTimeout(() => {
      if (prompt < SELFIE_PROMPTS.length - 1) setPrompt(prompt + 1)
      else takePhoto()
    }, STEP_MS)
    return () => window.clearTimeout(timer)
    // takePhoto reads the video ref only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, selfie, prompt])

  function retake() {
    setPhoto(null)
    setPrompt(0)
    setStage("aim")
  }

  function accept() {
    setPhoto(null)
    if (index < shots.length - 1) {
      setIndex(index + 1)
      setPrompt(0)
      setStage("aim")
      return
    }
    stream?.getTracks().forEach((track) => track.stop())
    setStream(null)
    setStage("done")
  }

  // Let the green tick show for a moment before moving on.
  useEffect(() => {
    if (stage !== "done") return
    const timer = window.setTimeout(finish, STEP_MS / 2)
    return () => window.clearTimeout(timer)
  }, [stage])

  if (stage === "problem" && problem) {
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
          <Button
            type="button"
            variant="brand"
            onClick={() => {
              setProblem(null)
              setStage("starting")
              setAttempt((n) => n + 1)
            }}
          >
            Try again
          </Button>
          <Button type="button" variant="light-outline" onClick={finish}>
            Continue without camera (demo)
          </Button>
        </div>
      </div>
    )
  }

  const status =
    stage === "starting"
      ? "Allow camera access to start"
      : stage === "done"
        ? "Verification photos complete"
        : stage === "review"
          ? "Check your photo"
          : selfie
            ? SELFIE_PROMPTS[prompt]
            : "Place it inside the frame, in good light, then take the photo"
  const progress = Math.round(((index + (stage === "review" || stage === "done" ? 1 : 0)) / shots.length) * 100)

  // The same frame and footer as Didit's window (DiditLauncher), so the step looks like the real one.
  return (
    <div className="flex w-full flex-col gap-3">
      <div
        role="group"
        aria-label="Identity verification"
        className="flex h-[min(760px,80dvh)] w-full flex-col items-center justify-center gap-5 overflow-y-auto rounded-[20px] border border-[#e4e4e4] bg-[#fff] p-6 font-inter md:p-10"
      >
        <div className="flex flex-col items-center gap-1 text-center">
          <p className="text-xs leading-4 font-medium text-[#727272]">
            Step {index + 1} of {shots.length}
          </p>
          <h2 className="text-lg leading-7 font-semibold text-ink-900">{stage === "done" ? "All done" : shot.title}</h2>
        </div>

        <div
          className={`relative w-full overflow-hidden rounded-[20px] bg-[#111] ${selfie ? "aspect-[3/4] max-w-[320px]" : "aspect-[4/3] max-w-[360px]"}`}
        >
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            aria-label="Camera preview"
            className={`size-full object-cover ${selfie ? "-scale-x-100" : ""}`}
          />
          {stage === "review" &&
            (photo ? (
              <img src={photo} alt="Your photo" className="absolute inset-0 size-full object-cover" />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center bg-[#222] text-sm text-white">Photo taken</div>
            ))}
          {stage === "aim" &&
            (selfie ? (
              // Oval face guide; everything outside it is dimmed.
              <div
                aria-hidden="true"
                className="absolute top-1/2 left-1/2 h-[62%] w-[66%] -translate-x-1/2 -translate-y-1/2 rounded-[50%] border-[3px] border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]"
              />
            ) : (
              // ID card frame.
              <div
                aria-hidden="true"
                className="absolute top-1/2 left-1/2 aspect-[1.586] w-[82%] -translate-x-1/2 -translate-y-1/2 rounded-[14px] border-[3px] border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]"
              />
            ))}
          {stage === "done" && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#111]/80">
              <CheckCircle2 aria-hidden="true" className="size-14 text-[#0f9d3a]" />
            </div>
          )}
          {flash && <div aria-hidden="true" className="absolute inset-0 bg-white" />}
        </div>

        <p role="status" aria-live="polite" className="min-h-6 text-center text-base leading-6 font-medium text-ink-900">
          {status}
        </p>

        {stage === "aim" && !selfie && (
          <Button type="button" variant="brand" onClick={takePhoto}>
            <Camera aria-hidden="true" className="size-4" />
            Take photo
          </Button>
        )}
        {stage === "review" && (
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button type="button" variant="light-outline" onClick={retake}>
              <RotateCcw aria-hidden="true" className="size-4" />
              Retake
            </Button>
            <Button type="button" variant="brand" onClick={accept}>
              {index < shots.length - 1 ? "Use photo" : "Use photo and submit"}
            </Button>
          </div>
        )}

        <div
          role="progressbar"
          aria-label="Verification progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          className="h-1.5 w-full max-w-[320px] overflow-hidden rounded-full bg-[#eef0f3]"
        >
          <div className="h-full rounded-full bg-blue-500 transition-[width] duration-500" style={{ width: `${progress}%` }} />
        </div>
        <p className="max-w-[360px] text-center text-xs leading-4 text-[#727272]">
          Photos stay on this device and aren&apos;t uploaded or stored.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3 px-1 font-inter text-sm">
        <Button type="button" variant="light-outline" disabled={stage !== "done"} onClick={finish}>
          I&apos;ve finished
        </Button>
      </div>
    </div>
  )
}
