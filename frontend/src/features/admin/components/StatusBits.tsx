import { StatusBadge } from "@/components/common/StatusBadge"

import { runStatusTone } from "../payins/schemas"
import { Spinner } from "./AdminUi"

/** A pay-in run's overall status: the server's words, the shared tone rules, a spinner while moving. */
export function RunStatusBadge({ status, label }: { status: string; label: string }) {
  const { tone, spinning } = runStatusTone(status)
  return <StatusBadge tone={tone} label={label} icon={spinning ? <Spinner /> : undefined} />
}

/** A salary payment's split state; a skip reason is shown as text beside it, never only as colour. */
export function SplitStateBadge({ state, label }: { state: string; label: string }) {
  const tone = state === "split" ? "success" : state === "waiting" ? "info" : state === "not_split" ? "pending" : "neutral"
  return <StatusBadge tone={tone} label={label} />
}

export function PaymentStatusBadge({ status, label }: { status: string; label: string }) {
  const tone = status === "confirmed" ? "success" : status === "reversed" ? "neutral" : "info"
  return <StatusBadge tone={tone} label={label} />
}
