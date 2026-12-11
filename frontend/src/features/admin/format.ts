import { ordinal } from "@/lib/format"

import type { KycState } from "./types"

const KYC_TEXT: Record<string, { label: string; className: string }> = {
  verified: { label: "Verified", className: "text-[#3f7a4c]" },
  pending: { label: "Pending review", className: "text-[#8a5a12]" },
  rejected: { label: "Rejected", className: "text-[#a03d3d]" },
  unverified: { label: "Not verified", className: "text-[#727272]" },
}

export function kycText(status: KycState) {
  return KYC_TEXT[status] ?? { label: status.charAt(0).toUpperCase() + status.slice(1).replace(/_/g, " "), className: "text-[#727272]" }
}

export function payDayText(day: number | null) {
  return day ? ordinal(day) : "Not set"
}

/** "Nov 21, 2025" in Lagos time, for narrow table columns. Date-only values are calendar days. */
export function shortDate(value: string) {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value)
  const date = new Date(dateOnly ? `${value}T12:00:00Z` : value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: dateOnly ? "UTC" : "Africa/Lagos",
  }).format(date)
}
