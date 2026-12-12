import { useEffect, useRef, useState } from "react"
import { Link, Navigate, useNavigate } from "react-router"

import { Button } from "@/components/ui/button"
import { IdentityApprovedModal } from "../components/IdentityApprovedModal"
import { KycStatusView } from "../components/KycStatusCard"
import { isWaitingStatus, useKycStatus, useSyncKycSession } from "../hooks"
import { currentVerification, forgetVerification } from "../verification-store"

function Checking() {
  return (
    <div role="status" className="flex flex-col items-start gap-3 rounded-[20px] bg-[#fff] p-6 font-inter">
      <span aria-hidden="true" className="size-6 animate-spin rounded-full border-2 border-blue-500 border-t-transparent" />
      <p className="text-base leading-6 text-ink-900">Checking your verification…</p>
    </div>
  )
}

/**
 * Where Didit sends people back (and where the embedded flow ends). Nothing in the URL is read: the
 * page asks the server to sync the verification this tab started, then shows the server's status
 * and keeps polling while it is pending. Once the server says approved, "Identity Approved" opens.
 */
export function KycReturnPage() {
  const sync = useSyncKycSession()
  const status = useKycStatus({ poll: true })
  const navigate = useNavigate()
  const started = useRef(false)
  const verificationId = currentVerification()
  // Whether this visit is the return from a verification this tab started (not a later revisit).
  const [returning] = useState(() => verificationId !== null)

  function runSync() {
    if (!verificationId) return void status.refetch()
    sync.mutate(verificationId, {
      onSuccess: (result) => {
        if (result.overall_status === "approved" || result.overall_status === "rejected") forgetVerification()
      },
    })
  }

  useEffect(() => {
    if (started.current) return
    started.current = true
    runSync()
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (sync.isPending || (!status.data && status.isPending)) return <Checking />

  if (!status.data) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 p-6 font-inter">
        <p className="text-sm text-ink-700">We couldn&apos;t check your verification. Please try again.</p>
        <Button type="button" variant="brand" onClick={runSync}>
          Try again
        </Button>
      </div>
    )
  }

  const current = status.data
  // Approved: only the "Identity Approved" modal; the status card and its tag aren't shown again,
  // and closing the modal leaves KYC for the dashboard.
  if (current.overall_status === "approved") {
    if (!returning) return <Navigate to="/dashboard" replace />
    return (
      <IdentityApprovedModal
        open
        onClose={() => navigate("/dashboard", { replace: true })}
        method={current.method}
        continueTo="/setup"
      />
    )
  }
  return (
    <div className="flex w-full flex-col gap-4">
      {sync.isError && (
        <p role="alert" className="px-1 font-inter text-sm leading-5 text-destructive">
          We couldn&apos;t get the latest result yet; this is the last status we have.
        </p>
      )}
      <KycStatusView status={current} />
      <div className="flex flex-wrap items-center gap-3 px-1">
        {isWaitingStatus(current.overall_status) && verificationId && (
          <Button type="button" variant="light-outline" onClick={runSync}>
            Check again
          </Button>
        )}
        <Button asChild variant="light-outline">
          <Link to="/dashboard">Back to dashboard</Link>
        </Button>
      </div>
    </div>
  )
}
