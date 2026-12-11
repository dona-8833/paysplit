import { StatusBadge } from "@/components/common/StatusBadge"
import { Button } from "@/components/ui/button"
import { SUPPORT_EMAIL } from "@/config/constants"
import { SectionError, SectionSkeleton } from "@/features/dashboard/components/SectionState"
import { formatDateTime } from "@/lib/format"

import { useSecurityActivity } from "../hooks"
import type { SecurityActivityPage, SecurityOutcome } from "../types"
import { SettingsSection } from "./SettingsSection"

const SUPPORT_HREF = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Security activity")}`

/** Successful events carry no tag; only what was stopped or went wrong stands out. */
const OUTCOME_TAGS: Partial<Record<SecurityOutcome, { tone: "danger" | "attention"; label: string }>> = {
  denied: { tone: "danger", label: "Blocked" },
  failed: { tone: "attention", label: "Failed" },
}

/** Settings › Security: "Recent security activity" from GET /me/security-activity. Times in WAT. */
export function SecurityActivity() {
  const activity = useSecurityActivity()

  return (
    <SettingsSection title="Recent security activity" cardClassName="flex flex-col gap-1 py-3">
      <p className="px-5 pb-2 font-inter text-sm leading-5 text-[#727272]">
        If you don&apos;t recognise something here, change your password and{" "}
        <a href={SUPPORT_HREF} className="text-blue-500 hover:underline">
          contact support
        </a>
        .
      </p>
      {activity.isPending ? (
        <SectionSkeleton label="Loading security activity" lines={3} className="px-5 py-3" />
      ) : activity.isError ? (
        <SectionError what="your security activity" onRetry={() => void activity.refetch()} className="px-5 py-3" />
      ) : (
        <ActivityList pages={activity.data.pages} />
      )}
      {activity.hasNextPage && (
        <Button
          type="button"
          variant="light-outline"
          className="mx-5 mt-2 self-start"
          disabled={activity.isFetchingNextPage}
          onClick={() => void activity.fetchNextPage()}
        >
          {activity.isFetchingNextPage ? "Loading…" : "Load more"}
        </Button>
      )}
    </SettingsSection>
  )
}

function ActivityList({ pages }: { pages: SecurityActivityPage[] }) {
  const items = pages.flatMap((page) => page.items)
  if (items.length === 0) {
    return <p className="px-5 py-3 font-inter text-sm leading-5 text-[#727272]">No security activity yet.</p>
  }
  return (
    <ul aria-label="Recent security activity" className="flex flex-col font-inter">
      {items.map((item) => {
        const tag = OUTCOME_TAGS[item.outcome]
        const where = [item.device, item.ip_masked].filter(Boolean).join(" · ")
        return (
          <li key={item.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-[#f3f3f3] px-5 py-3 last:border-b-0">
            <div className="flex min-w-0 flex-col">
              <span className="text-sm leading-5 text-[#171918]">{item.label}</span>
              <span className="text-xs leading-4 text-[#727272]">
                <time dateTime={item.at}>{formatDateTime(item.at, { timeZone: "Africa/Lagos", withZone: true })}</time>
                {where && <> · {where}</>}
              </span>
            </div>
            {tag && <StatusBadge tone={tag.tone} label={tag.label} />}
          </li>
        )
      })}
    </ul>
  )
}
