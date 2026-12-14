import { useCallback, useState } from "react"

/**
 * Result of asking for the camera:
 * - granted: a stream opened (and was stopped straight away).
 * - blocked: the browser remembers a "no" for this site; only the user can change it in site settings.
 * - denied: the user just dismissed or refused the prompt; asking again may work.
 * - no-camera: no camera found, or another app is using it.
 * - unsupported: no camera API (old browser, or not served over HTTPS).
 */
export type CameraAccess = "granted" | "blocked" | "denied" | "no-camera" | "unsupported"

export type CameraCheckState = CameraAccess | "idle" | "checking"

async function permissionState(): Promise<PermissionState | null> {
  try {
    const status = await navigator.permissions?.query({ name: "camera" as PermissionName })
    return status?.state ?? null
  } catch {
    // Firefox and older Safari don't know the "camera" permission name.
    return null
  }
}

/** Opens the front camera and hands back the stream (the caller stops it), or why it couldn't. */
export async function openCamera(): Promise<{ stream: MediaStream } | { access: Exclude<CameraAccess, "granted"> }> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) return { access: "unsupported" }
  const before = await permissionState()
  if (before === "denied") return { access: "blocked" }
  try {
    return { stream: await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false }) }
  } catch (error) {
    const name = error instanceof DOMException ? error.name : ""
    if (name === "NotAllowedError" || name === "SecurityError") {
      // Some browsers refuse without prompting when the site is blocked.
      return { access: (await permissionState()) === "denied" && before !== "prompt" ? "blocked" : "denied" }
    }
    return { access: "no-camera" }
  }
}

/** Asks for the front camera and immediately releases it, to find permission problems early. */
export async function checkCameraAccess(): Promise<CameraAccess> {
  const result = await openCamera()
  if ("access" in result) return result.access
  result.stream.getTracks().forEach((track) => track.stop())
  return "granted"
}

/** Camera pre-check for flows that hand the camera to someone else (the Didit verification). */
export function useCameraCheck() {
  const [state, setState] = useState<CameraCheckState>("idle")

  const check = useCallback(async () => {
    setState("checking")
    const result = await checkCameraAccess()
    setState(result)
    return result
  }, [])

  return { state, check }
}
