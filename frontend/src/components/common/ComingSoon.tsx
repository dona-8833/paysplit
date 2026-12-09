import { PageHeader } from "@/components/layout/AppShell"

import { EmptyState } from "./EmptyState"

/** Temporary page for sections of the Figma user flow that are not built yet. */
export function ComingSoon({ title }: { title: string }) {
  return (
    <>
      <PageHeader title={title} />
      <EmptyState message={`${title} is coming soon.`} />
    </>
  )
}
