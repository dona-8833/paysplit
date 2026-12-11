import { Link, useSearchParams } from "react-router"

import { Button } from "@/components/ui/button"
import { AuthLayout } from "@/components/layout/AuthLayout"
import { FormAlert } from "@/features/auth/components/FormAlert"
import { describeError } from "@/features/auth/errors"
import { isApiError } from "@/lib/api-client"

import { useConfirmUnsubscribe, useUnsubscribePreview } from "../hooks"
import { settingsPath } from "../sections"

const INVALID_LINK = "This link isn't valid. Sign in to manage your notifications."

function isInvalidLink(error: unknown) {
  return isApiError(error) && (error.code === "UNSUBSCRIBE_LINK_INVALID" || error.status === 400 || error.status === 404)
}

function InvalidLink() {
  return (
    <>
      <h1 className="text-xl leading-7 font-medium text-ink-900">Link not valid</h1>
      <p className="text-sm leading-5 text-ink-600">{INVALID_LINK}</p>
      <Button asChild variant="brand" className="self-start">
        <Link to="/login" state={{ from: settingsPath("notifications") }}>
          Sign in
        </Link>
      </Button>
    </>
  )
}

/**
 * /notifications/unsubscribe?token=… (public). Reading the link changes nothing: mail scanners open
 * links, so only the button turns the emails off.
 */
export function UnsubscribePage() {
  const [params] = useSearchParams()
  const token = params.get("token")
  const preview = useUnsubscribePreview(token)
  const confirm = useConfirmUnsubscribe()

  let content
  if (!token) content = <InvalidLink />
  else if (preview.isPending) {
    content = (
      <div role="status" aria-label="Checking your link" className="flex flex-col gap-3">
        <span className="h-6 w-56 animate-pulse rounded bg-[#efefef]" />
        <span className="h-4 w-full animate-pulse rounded bg-[#efefef]" />
      </div>
    )
  } else if (preview.isError) {
    content = isInvalidLink(preview.error) ? (
      <InvalidLink />
    ) : (
      <>
        <FormAlert message={describeError(preview.error)} />
        <Button type="button" variant="light-outline" className="self-start" onClick={() => void preview.refetch()}>
          Try again
        </Button>
      </>
    )
  } else if (confirm.isSuccess) {
    content = (
      <>
        <h1 className="text-xl leading-7 font-medium text-ink-900">You&apos;re unsubscribed</h1>
        <p role="status" className="text-sm leading-5 text-ink-700">
          You won&apos;t get {confirm.data.type_label} emails any more. You can turn them back on in{" "}
          <Link to={settingsPath("notifications")} className="font-medium text-blue-500 underline">
            Settings
          </Link>
          .
        </p>
      </>
    )
  } else if (confirm.isError && isInvalidLink(confirm.error)) {
    content = <InvalidLink />
  } else {
    const label = preview.data.type_label
    content = (
      <>
        <h1 className="text-xl leading-7 font-medium text-ink-900">Stop {label} emails?</h1>
        <p className="text-sm leading-5 text-ink-600">
          {preview.data.enabled
            ? "You can turn them back on any time in Settings. Emails about your account's security and service still arrive."
            : `${label} emails are already off.`}
        </p>
        <FormAlert message={confirm.isError ? describeError(confirm.error) : null} />
        {preview.data.enabled && (
          <Button
            type="button"
            variant="brand"
            className="self-start"
            disabled={confirm.isPending}
            onClick={() => confirm.mutate(token)}
          >
            {confirm.isPending ? "Turning off…" : `Stop ${label} emails`}
          </Button>
        )}
      </>
    )
  }

  return <AuthLayout>{content}</AuthLayout>
}
