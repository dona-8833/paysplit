import { useEffect, useState } from "react"
import { Link } from "react-router"

import { Button } from "@/components/ui/button"

import { AdminPageHeader, LoadMore } from "../../components/AdminUi"
import { FilterBar, FilterInput, FilterSelect } from "../../components/Filters"
import { IfPermitted, RequirePermission } from "../../components/IfPermitted"
import { NoRunsYet } from "../../components/NoRunsYet"
import { RunsTable } from "../../components/RunsTable"
import { UserPicker } from "../../components/UserPicker"
import { useDebouncedValue } from "../../lib/debounce"
import { newPayinPath } from "../../lib/paths"
import { useUrlFilters } from "../../lib/url-filters"
import { rangeProblem } from "../../salary-payments/schemas"
import { usePayins } from "../hooks"
import { OVERALL_STATUSES } from "../schemas"

const KEYS = ["status", "user_id", "user_name", "admin_id", "from", "to", "q"] as const

export function PayinsPage() {
  return (
    <RequirePermission permission="payins_read">
      <Payins />
    </RequirePermission>
  )
}

/** /admin/payins (FR-32): every admin test run, newest first. */
function Payins() {
  const { values, set, clear } = useUrlFilters(KEYS)
  const [text, setText] = useState(values.q ?? "")
  const q = useDebouncedValue(text.trim(), 300)
  const problem = rangeProblem(values.from, values.to)
  const filters = { status: values.status, user_id: values.user_id, admin_id: values.admin_id, from: values.from, to: values.to, q: values.q }
  const runs = usePayins(filters)
  const rows = runs.data?.pages.flatMap((page) => page.items)
  const filtered = Object.values(filters).some(Boolean)

  useEffect(() => {
    if ((values.q ?? "") !== q) set({ q: q.length >= 2 ? q : null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  return (
    <div className="flex w-full max-w-[1280px] flex-col">
      <AdminPageHeader
        title="Pay-ins"
        actions={
          <IfPermitted permission="payins_create" lockedLabel="Start a pay-in">
            <Button asChild variant="brand" className="h-10 rounded-[12px] px-4">
              <Link to={newPayinPath()}>Start a pay-in</Link>
            </Button>
          </IfPermitted>
        }
      />
      <section aria-label="Pay-in runs" className="rounded-[20px] border border-[#e4e4e4] bg-[#fff]">
        <FilterBar
          onClear={() => {
            setText("")
            clear()
          }}
        >
          <FilterSelect label="Status" value={values.status} onChange={(value) => set({ status: value })} options={OVERALL_STATUSES} />
          <UserPicker
            label="User"
            selected={values.user_id ? { id: values.user_id, name: values.user_name ?? "Selected user" } : null}
            onSelect={(user) => set({ user_id: user.id, user_name: user.full_name })}
            onClear={() => set({ user_id: null, user_name: null })}
          />
          <FilterInput label="From (WAT)" type="date" value={values.from ?? ""} onChange={(event) => set({ from: event.target.value || null })} />
          <FilterInput label="To (WAT)" type="date" value={values.to ?? ""} onChange={(event) => set({ to: event.target.value || null })} />
          <FilterInput label="Reference" type="search" value={text} onChange={(event) => setText(event.target.value)} />
        </FilterBar>
        {problem ? (
          <p role="alert" className="p-4 text-sm text-[#a03d3d]">
            {problem}
          </p>
        ) : (
          <>
            <RunsTable
              caption="Pay-in runs"
              rows={rows}
              isPending={runs.isPending}
              isError={runs.isError}
              error={runs.error}
              onRetry={() => void runs.refetch()}
              empty={filtered ? <p className="text-sm text-[#555653]">No runs match these filters</p> : <NoRunsYet />}
            />
            <div className="pb-4">
              <LoadMore hasNext={Boolean(runs.hasNextPage)} loading={runs.isFetchingNextPage} onClick={() => void runs.fetchNextPage()} />
            </div>
          </>
        )}
      </section>
    </div>
  )
}
