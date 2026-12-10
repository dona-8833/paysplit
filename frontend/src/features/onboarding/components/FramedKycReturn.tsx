import { useEffect } from "react"

import { KYC_RETURN_MESSAGE } from "../didit"

/**
 * Rendered instead of the app when Didit loads our return page inside the verification iframe:
 * tells the parent page (same origin only) that the user is back, and nothing else. The parent then
 * asks the server for the result.
 */
export function FramedKycReturn() {
  useEffect(() => {
    window.parent.postMessage({ type: KYC_RETURN_MESSAGE }, window.location.origin)
  }, [])
  return (
    <p role="status" style={{ font: "16px system-ui, sans-serif", padding: 24, textAlign: "center" }}>
      Done. Checking your verification…
    </p>
  )
}
