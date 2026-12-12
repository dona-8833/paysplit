import { cn } from "cn"
import { Link } from "react-router"

import { CategoryTag } from "@/components/common/CategoryTag"
import { StatusBadge } from "@/components/common/StatusBadge"
import { TableEmpty } from "@/components/common/TablePanel"
import { TableCheckbox } from "@/components/ui/table-checkbox"
import type { useRowSelection } from "@/hooks/useRowSelection"
import { maskAccount } from "@/lib/mask"
import { categoryLabel, type BeneficiarySummary } from "../types"

const COLUMNS = "grid grid-cols-[42px_250px_231px_205px_203px_minmax(100px,1fr)_90px] items-center pr-[11px] pl-[14px]"

type BeneficiaryTableProps = {
  labelledBy: string
  rows: BeneficiarySummary[]
  total: number
  selection: ReturnType<typeof useRowSelection>
  onEdit: (beneficiary: BeneficiarySummary) => void
  onRemove: (beneficiary: BeneficiarySummary) => void
}

const actionClass = "flex size-6 items-center justify-center rounded-[6px] transition-colors hover:bg-[#f2f2f2]"

/** Saved recipients with their bank, masked account number, category and split rule. */
export function BeneficiaryTable({ labelledBy, rows, total, selection, onEdit, onRemove }: BeneficiaryTableProps) {
  const ids = rows.map((row) => row.id)
  return (
    <>
      <div role="table" aria-labelledby={labelledBy} aria-rowcount={total + 1} className="relative overflow-x-auto">
        <div className="min-w-[1120px]">
          <div role="row" className={cn(COLUMNS, "h-[45px] text-xs leading-[15px] text-[#555653]")}>
            <span role="columnheader">
              <TableCheckbox
                aria-label="Select all beneficiaries on this page"
                checked={selection.allChecked(ids)}
                disabled={rows.length === 0}
                onChange={() => selection.toggleAll(ids)}
              />
            </span>
            <span role="columnheader">Recipient / Entity</span>
            <span role="columnheader">Bank Name</span>
            <span role="columnheader">Account Number</span>
            <span role="columnheader">Category</span>
            <span role="columnheader">Split rule</span>
            <span role="columnheader" className="text-right">
              Action
            </span>
          </div>

          {rows.map((person) => (
            <div
              role="row"
              key={person.id}
              className={cn(COLUMNS, "h-[50px] border-t border-[#e4e4e4] text-sm leading-5 text-[#171918]")}
            >
              <span role="cell">
                <TableCheckbox
                  aria-label={`Select ${person.name}`}
                  checked={selection.checked.has(person.id)}
                  onChange={() => selection.toggle(person.id)}
                />
              </span>
              <span role="cell" className="flex min-w-0 items-center gap-2">
                <span className="truncate">{person.name}</span>
                {!person.verified && <StatusBadge tone="pending" label="Not verified" className="shrink-0" />}
              </span>
              <span role="cell" className="truncate">
                {person.bank_name}
              </span>
              <span role="cell" className="tracking-[0.3px]">
                {maskAccount(person.account_number_masked)}
              </span>
              <span role="cell">
                <CategoryTag>{categoryLabel(person.category, "beneficiary")}</CategoryTag>
              </span>
              <span role="cell" className="truncate pr-2">
                {person.linked_rule ? person.linked_rule.name : <span className="text-[#727272]">No rule</span>}
              </span>
              <span role="cell" className="flex items-center justify-end gap-[6px]">
                <Link to={`/wallet/beneficiaries/${person.id}`} aria-label={`View ${person.name}`} className={actionClass}>
                  <img src="/images/destinations/eye.svg" alt="" width={16} height={16} className="block size-4" />
                </Link>
                <button type="button" aria-label={`Edit ${person.name}`} onClick={() => onEdit(person)} className={actionClass}>
                  <img src="/images/destinations/edit-row.svg" alt="" width={16} height={16} className="block size-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${person.name}`}
                  onClick={() => onRemove(person)}
                  className={cn(actionClass, "hover:bg-[#fbeeec]")}
                >
                  <img src="/images/destinations/trash.svg" alt="" width={16} height={16} className="block size-4" />
                </button>
              </span>
            </div>
          ))}
        </div>
      </div>
      {rows.length === 0 && <TableEmpty title="No beneficiaries found" message="Try another search or filter, or add a beneficiary." />}
    </>
  )
}
