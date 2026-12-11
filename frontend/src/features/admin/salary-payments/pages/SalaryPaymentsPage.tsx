import { useEffect, useState } from "react"

import { AdminPageHeader, LoadMore } from "../../components/AdminUi"
import { FilterBar, FilterInput, FilterSelect } from "../../components/Filters"
import { RequirePermission } from "../../components/IfPermitted"
import { UserPicker } from "../../components/UserPicker"
import { useDebouncedValue } from "../../lib/debounce"
import { useUrlFilters } from "../../lib/url-filters"
import { SalaryPaymentsTable } from "../components/SalaryPaymentsTable"
import { useSalaryPayments } from "../hooks"
import { ORIGINS, PAYMENT_STATUSES, rangeProblem, SPLIT_STATES } from "../schemas"

const KEYS = ["user_id", "user_name", "q", "from", "to", "status", "split_state", "origin"] as const

export function SalaryPaymentsPage() {
  return (
    <RequirePermission permission="salary_payments_read">
      <SalaryPayments />
    </RequirePermission>
  )
}

/** /admin/salary-payments (FR-31). Filters live in the URL; dates are Lagos calendar days. */
function SalaryPayments() {
  const { values, set, clear } = useUrlFilters(KEYS)
  const [text, setText] = useState(values.q ?? "")
  const q = useDebouncedValue(text.trim(), 300)
  const problem = rangeProblem(values.from, values.to)
  const filters = {
    user_id: values.user_id,
    q: values.q,
    from: values.from,
    to: values.to,
    status: values.status,
    split_state: values.split_state,
    origin: values.origin,
  }
  const payments = useSalaryPayments(filters, !problem)

  useEffect(() => {
    if ((values.q ?? "") !== q) set({ q: q.length >= 2 ? q : null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  return (
    <div className="flex w-full max-w-[1280px] flex-col">
      <AdminPageHeader title="Salary payments" />
      <section aria-label="Salary payments list" className="rounded-[20px] border border-[#e4e4e4] bg-[#fff]">
        <FilterBar
          onClear={() => {
            setText("")
            clear()
          }}
        >
          <UserPicker
            label="User"
            selected={values.user_id ? { id: values.user_id, name: values.user_name ?? "Selected user" } : null}
            onSelect={(user) => set({ user_id: user.id, user_name: user.full_name })}
            onClear={() => set({ user_id: null, user_name: null })}
          />
          <FilterInput label="From (WAT)" type="date" value={values.from ?? ""} onChange={(event) => set({ from: event.target.value || null })} />
          <FilterInput label="To (WAT)" type="date" value={values.to ?? ""} onChange={(event) => set({ to: event.target.value || null })} />
          <FilterSelect label="Status" value={values.status} onChange={(value) => set({ status: value })} options={PAYMENT_STATUSES} />
          <FilterSelect label="Split" value={values.split_state} onChange={(value) => set({ split_state: value })} options={SPLIT_STATES} />
          <FilterSelect label="Origin" value={values.origin} onChange={(value) => set({ origin: value })} options={ORIGINS} />
          <FilterInput label="Reference" type="search" placeholder="Reference or provider reference" value={text} onChange={(event) => setText(event.target.value)} />
        </FilterBar>
        {problem ? (
          <p role="alert" className="p-4 text-sm text-[#a03d3d]">
            {problem}
          </p>
        ) : (
          <>
            <SalaryPaymentsTable
              rows={payments.data?.pages.flatMap((page) => page.items)}
              isPending={payments.isPending}
              isError={payments.isError}
              error={payments.error}
              onRetry={() => void payments.refetch()}
              empty="No salary payments yet"
            />
            <div className="pb-4">
              <LoadMore hasNext={Boolean(payments.hasNextPage)} loading={payments.isFetchingNextPage} onClick={() => void payments.fetchNextPage()} />
            </div>
          </>
        )}
      </section>
    </div>
  )
}
