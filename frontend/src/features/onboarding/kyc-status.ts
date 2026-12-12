import type { LucideIcon } from "lucide-react"
import { Circle, CircleCheck, CircleDashed, CircleX, Clock, RotateCcw, TriangleAlert } from "lucide-react"

import { SUPPORT_EMAIL } from "@/config/constants"
import type { BadgeTone } from "@/components/common/StatusBadge"

import type { KycMethodKey, KycStatusOut } from "./kyc-types"
import type { KycStatus } from "./types"

/**
 * Badge for each verification status. Each has its own label and icon; "Pending review" uses the
 * amber "pending" tone and a clock so it never reads as success.
 */
export const KYC_STATUS_BADGES: Record<KycStatus, { label: string; tone: BadgeTone; icon: LucideIcon }> = {
  not_started: { label: "Not started", tone: "neutral", icon: Circle },
  in_progress: { label: "In progress", tone: "info", icon: CircleDashed },
  pending_review: { label: "Pending review", tone: "pending", icon: Clock },
  action_required: { label: "Action required", tone: "attention", icon: TriangleAlert },
  approved: { label: "Approved", tone: "success", icon: CircleCheck },
  rejected: { label: "Rejected", tone: "danger", icon: CircleX },
  reverification_required: { label: "Re-verification required", tone: "attention", icon: RotateCcw },
}

/** Used when the server sends no message for the next action. */
const FALLBACK_MESSAGES: Record<KycStatus, string> = {
  not_started: "Verify your identity to unlock splitting and your salary account.",
  in_progress: "Your verification is open. Continue where you left off.",
  pending_review: "We're reviewing your verification. This usually takes a few minutes; we'll let you know.",
  action_required: "We need a little more from you to finish your verification.",
  approved: "Your identity is verified.",
  rejected: "Your verification wasn't approved.",
  reverification_required: "Please verify your identity again to keep using PaySplit.",
}

export function kycStatusMessage(status: KycStatusOut) {
  return status.next_action?.message || status.reason || FALLBACK_MESSAGES[status.overall_status] || ""
}

/** The verify-with-Didit screen for a method; it reopens an open session for that method. */
export function livenessPath(method: KycMethodKey | null | undefined) {
  return method ? `/kyc/liveness?method=${encodeURIComponent(method)}` : "/kyc/identity"
}

export type KycStatusAction =
  | { kind: "link"; label: string; to: string }
  | { kind: "external"; label: string; href: string }

/**
 * The button for the server's next action. Waiting for review has none (unless only support can
 * settle it), and neither does an approved verification whatever code it carries.
 */
export function kycStatusAction(status: KycStatusOut): KycStatusAction | null {
  if (status.overall_status === "approved") return null
  // A review only support can settle (e.g. the ID is verified on another account) still offers support.
  if (status.next_action?.code === "CONTACT_SUPPORT") return { kind: "external", label: "Contact support", href: `mailto:${SUPPORT_EMAIL}` }
  if (status.overall_status === "pending_review") return null
  switch (status.next_action?.code) {
    case "START_VERIFICATION":
      return { kind: "link", label: "Start verification", to: "/kyc" }
    case "CONTINUE_VERIFICATION":
    case "RESUME_VERIFICATION":
      return { kind: "link", label: "Continue verification", to: livenessPath(status.method) }
    case "START_NEW_VERIFICATION":
      return { kind: "link", label: "Start a new verification", to: "/kyc/identity" }
    case "CONTACT_SUPPORT":
      return { kind: "external", label: "Contact support", href: `mailto:${SUPPORT_EMAIL}` }
    default:
      return null
  }
}

/** Whether an open session exists that "Continue verification" should reopen instead of starting over. */
export function hasOpenSession(status: KycStatusOut | undefined) {
  const code = status?.next_action?.code
  return (
    status?.overall_status === "in_progress" ||
    ((code === "CONTINUE_VERIFICATION" || code === "RESUME_VERIFICATION") && status?.overall_status !== "approved")
  )
}
