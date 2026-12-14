import type { CameraAccess } from "@/hooks/useCamera"

/** What to do about each camera problem, in our own words, before the camera is used. */
export const CAMERA_HELP: Record<Exclude<CameraAccess, "granted">, { title: string; body: string }> = {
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
