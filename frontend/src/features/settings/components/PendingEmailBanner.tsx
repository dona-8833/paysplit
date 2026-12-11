import { MailWarning } from "lucide-react"

import { Button } from "@/components/ui/button"
import { describeError } from "@/features/auth/errors"
import { formatDateTime } from "@/lib/format"
import { toast } from "@/lib/toast"

import { useCancelEmailChange } from "../hooks"
import type { PendingEmailChange } from "../types"

type PendingEmailBannerProps = {
  change: PendingEmailChange
  onEnterCode: () => void
}

/** A requested email change still waiting for its code, with ways to finish or cancel it. */
export function PendingEmailBanner({ change, onEnterCode }: PendingEmailBannerProps) {
  const cancel = useCancelEmailChange()
  return (
    <div role="status" className="flex flex-col gap-3 rounded-[16px] border border-[#f5d9a8] bg-[#fff8ec] p-4 font-inter sm:flex-row sm:items-center">
      <MailWarning aria-hidden="true" className="size-5 shrink-0 text-[#8a5a12]" />
      <p className="flex-1 text-sm leading-5 text-ink-900">
        Email change to <strong className="font-semibold">{change.new_email_masked}</strong> is waiting for its code. The code
        expires {formatDateTime(change.expires_at, { withZone: true })}.
      </p>
      <div className="flex shrink-0 gap-2">
        <Button type="button" variant="brand" size="sm" onClick={onEnterCode}>
          Enter code
        </Button>
        <Button
          type="button"
          variant="light-outline"
          size="sm"
          disabled={cancel.isPending}
          onClick={() =>
            cancel.mutate(undefined, {
              onSuccess: () => toast({ message: "Email change cancelled." }),
              onError: (error) => toast({ tone: "error", message: describeError(error) }),
            })
          }
        >
          {cancel.isPending ? "Cancelling…" : "Cancel"}
        </Button>
      </div>
    </div>
  )
}
