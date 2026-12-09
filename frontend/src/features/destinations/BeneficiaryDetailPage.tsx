import { useMemo } from "react"
import { Navigate, useParams } from "react-router"

import { AccountDetailsCard } from "@/components/common/AccountDetailsCard"
import { StatCard } from "@/components/common/StatCard"
import { TableFooter, TablePanel } from "@/components/common/TablePanel"
import { TransactionDetails } from "@/features/transactions/components/TransactionDetails"
import { TransactionTable } from "@/features/transactions/components/TransactionTable"
import { PAGE_SIZE } from "@/features/transactions/data"
import { useRowSelection } from "@/hooks/useRowSelection"
import { useTableParams } from "@/hooks/useTableParams"
import { formatNaira } from "@/lib/format"
import { paginate } from "@/lib/pagination"
import { DestinationsFrame, DetailHeader } from "./components/DestinationsFrame"
import { LinkedRuleCard } from "./components/LinkedRuleCard"
import { transferHistory, type Beneficiary } from "./data"
import { useDestinations } from "./store"

const HISTORY_COLUMNS = "grid-cols-[40px_150px_170px_118px_130px_84px_minmax(90px,1fr)_20px] gap-x-2"

/** One beneficiary: total paid, linked rule, bank details and transfers. */
export function BeneficiaryDetailPage() {
  const { beneficiaryId } = useParams()
  const { beneficiaries } = useDestinations()
  const person = beneficiaries.find((entry) => entry.id === beneficiaryId)
  if (!person) return <Navigate to="/wallet?tab=beneficiaries" replace />
  return <BeneficiaryDetail key={person.id} person={person} />
}

function BeneficiaryDetail({ person }: { person: Beneficiary }) {
  const table = useTableParams([], "")
  const selection = useRowSelection()

  const history = useMemo(() => transferHistory(person), [person])
  const { page, pageCount, rows } = paginate(history, table.page, PAGE_SIZE)
  const selected = history.find((tx) => tx.id === table.params.get("tx")) ?? null

  return (
    <DestinationsFrame current={person.name}>
      <DetailHeader
        title={person.name}
        backTo="/wallet?tab=beneficiaries"
      />

      <div className="mt-[18px] grid items-start gap-4 xl:grid-cols-[419px_minmax(0,1fr)]">
        <aside
          aria-label={`${person.name} details`}
          className="flex flex-col rounded-[24px] border border-[#e4e4e4] bg-[#f9f9f9] p-2"
        >
          <StatCard
            title="Total Allocated"
            to="/transactions?type=beneficiary"
            value={formatNaira(person.totalAllocated)}
            footer="Cumulative salary split"
          />
          <h3 className="mt-[19px] pl-5 text-lg leading-[22px] text-[#171918]">Linked Rule</h3>
          <div className="mt-[21px]">
            <LinkedRuleCard rule={person.rule} layout="stacked" />
          </div>
          <AccountDetailsCard
            className="mt-4"
            accountNumber={person.accountNumber}
            details={[
              { label: "Account Name:", value: person.name },
              { label: "Bank Name:", value: person.bankName },
              { label: "Category", value: person.category },
              ...(person.narration ? [{ label: "Narration:", value: person.narration }] : []),
            ]}
          />
        </aside>

        <TablePanel
          title="Transfer History"
          titleId="transfer-history-title"
          footer={
            <TableFooter shown={rows.length} total={history.length} page={page} pageCount={pageCount} onPageChange={table.setPage} />
          }
        >
          <TransactionTable
            labelledBy="transfer-history-title"
            rows={rows}
            total={history.length}
            selection={selection}
            action="download"
            columns={HISTORY_COLUMNS}
            minWidth={880}
            onOpen={(tx) => table.update({ tx: tx.id }, { push: true })}
          />
        </TablePanel>
      </div>

      <TransactionDetails transaction={selected} onClose={() => table.update({ tx: null })} />
    </DestinationsFrame>
  )
}
