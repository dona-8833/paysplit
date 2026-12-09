import { useEffect, useState } from "react"

export type CameraStatus = "starting" | "live" | "unavailable"

/** Front camera stream for selfie capture; stops the tracks on unmount. */
export function useCamera() {
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [status, setStatus] = useState<CameraStatus>(() =>
    typeof navigator !== "undefined" && "mediaDevices" in navigator ? "starting" : "unavailable",
  )

  useEffect(() => {
    if (!("mediaDevices" in navigator)) return
    let active: MediaStream | null = null
    let cancelled = false

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "user" }, audio: false })
      .then((media) => {
        if (cancelled) {
          media.getTracks().forEach((track) => track.stop())
          return
        }
        active = media
        setStream(media)
        setStatus("live")
      })
      .catch(() => {
        if (!cancelled) setStatus("unavailable")
      })

    return () => {
      cancelled = true
      active?.getTracks().forEach((track) => track.stop())
    }
  }, [])

  return { stream, status }
}
