import { useEffect, useState } from "react"
import { Link, useNavigate } from "react-router"

import { AccountStatusBadge, AdminPageHeader, LoadMore, VerificationBadge } from "../../components/AdminUi"
import { DataTable, type Column } from "../../components/DataTable"
import { FilterBar, FilterInput, FilterSelect } from "../../components/Filters"
import { RequirePermission } from "../../components/IfPermitted"
import { PayinAction } from "../../components/PayinAction"
import { useDebouncedValue } from "../../lib/debounce"
import { humanize, watDate } from "../../lib/format"
import { userPath } from "../../lib/paths"
import { useUrlFilters } from "../../lib/url-filters"
import { useUsers } from "../hooks"
import { ACCOUNT_STATUSES, KYC_STATUSES, SALARY_ACCOUNT_STATUSES, USER_SORTS, type AdminUserRow } from "../schemas"

const KEYS = ["q", "verification", "kyc_status", "salary_account_status", "payin_eligible", "account_status", "sort"] as const

export function UsersPage() {
  return (
    <RequirePermission permission="users_read">
      <Users />
    </RequirePermission>
  )
}

/** /admin/users (FR-30): search, filters in the URL, Load more, and a pay-in column. */
function Users() {
  const navigate = useNavigate()
  const { values, set, clear } = useUrlFilters(KEYS)
  const [text, setText] = useState(values.q ?? "")
  const debounced = useDebouncedValue(text, 300)
  const q = debounced.trim().length >= 2 ? debounced.trim() : undefined
  const filters = { ...values, q }
  const users = useUsers(filters)
  const rows = users.data?.pages.flatMap((page) => page.items)
  const total = users.data?.pages[0]?.total_estimate

  // The settled search goes into the URL with the other filters.
  useEffect(() => {
    if ((values.q ?? undefined) !== q) set({ q: q ?? null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  const columns: Column<AdminUserRow>[] = [
    {
      key: "name",
      header: "Name",
      cell: (user) => (
        <Link to={userPath(user.id)} className="font-medium text-[#171918] hover:text-blue-600 hover:underline">
          {user.full_name}
        </Link>
      ),
    },
    { key: "email", header: "Email", cell: (user) => <span className="break-all">{user.email}</span> },
    { key: "verification", header: "Verification", cell: (user) => <VerificationBadge verification={user.verification} kycLabel={user.kyc_status_label} /> },
    { key: "salary", header: "Salary account", cell: (user) => humanize(user.salary_account_status ?? "none") },
    { key: "account", header: "Account", cell: (user) => <AccountStatusBadge status={user.account_status} /> },
    { key: "joined", header: "Joined", cell: (user) => <span className="whitespace-nowrap">{watDate(user.created_at)}</span> },
    { key: "payin", header: "Pay-in", cell: (user) => <PayinAction userId={user.id} name={user.full_name} payin={user.payin} /> },
  ]

  return (
    <div className="flex w-full max-w-[1280px] flex-col">
      <AdminPageHeader title="Users" description={total !== undefined ? `About ${total.toLocaleString("en-NG")} users` : undefined} />
      <section aria-label="Users list" className="rounded-[20px] border border-[#e4e4e4] bg-[#fff]">
        <FilterBar onClear={() => {
          setText("")
          clear()
        }}>
          <FilterInput
            label="Search"
            type="search"
            className="min-w-[260px] flex-1"
            value={text}
            onChange={(event) => setText(event.target.value)}
            hint="Name, email, reference or last 4 digits of the salary account"
          />
          <FilterSelect
            label="Verification"
            value={values.verification}
            onChange={(value) => set({ verification: value })}
            options={[
              { value: "verified", label: "Verified" },
              { value: "unverified", label: "Unverified" },
            ]}
          />
          <FilterSelect label="KYC status" value={values.kyc_status} onChange={(value) => set({ kyc_status: value })} options={KYC_STATUSES} />
          <FilterSelect
            label="Salary account"
            value={values.salary_account_status}
            onChange={(value) => set({ salary_account_status: value })}
            options={SALARY_ACCOUNT_STATUSES}
          />
          <FilterSelect
            label="Pay-in eligible"
            allLabel="Any"
            value={values.payin_eligible}
            onChange={(value) => set({ payin_eligible: value })}
            options={[
              { value: "true", label: "Eligible" },
              { value: "false", label: "Not eligible" },
            ]}
          />
          <FilterSelect label="Account status" value={values.account_status} onChange={(value) => set({ account_status: value })} options={ACCOUNT_STATUSES} />
          <FilterSelect label="Sort" allLabel={null} value={values.sort} onChange={(value) => set({ sort: value === "-created_at" ? null : value })} options={USER_SORTS} />
        </FilterBar>
        <DataTable
          caption="Users"
          columns={columns}
          rows={rows}
          rowKey={(user) => user.id}
          onRowClick={(user) => navigate(userPath(user.id))}
          mobileCard={(user) => (
            <div className="flex flex-col gap-2 text-sm">
              <Link to={userPath(user.id)} className="font-medium text-[#171918] hover:underline">
                {user.full_name}
              </Link>
              <span className="break-all text-[#555653]">{user.email}</span>
              <span className="flex flex-wrap gap-2">
                <VerificationBadge verification={user.verification} kycLabel={user.kyc_status_label} />
                <AccountStatusBadge status={user.account_status} />
              </span>
              <span className="text-xs text-[#555653]">
                Salary account: {humanize(user.salary_account_status ?? "none")} · Joined {watDate(user.created_at)}
              </span>
              <PayinAction userId={user.id} name={user.full_name} payin={user.payin} />
            </div>
          )}
          isPending={users.isPending}
          isError={users.isError}
          error={users.error}
          onRetry={() => void users.refetch()}
          empty={<p className="text-sm text-[#555653]">No users match these filters</p>}
          minWidth={1080}
        />
        <div className="pb-4">
          <LoadMore hasNext={Boolean(users.hasNextPage)} loading={users.isFetchingNextPage} onClick={() => void users.fetchNextPage()} />
        </div>
      </section>
    </div>
  )
}
