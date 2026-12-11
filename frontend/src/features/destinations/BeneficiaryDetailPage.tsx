import { useEffect, useState, type ReactNode } from "react"
import { Link, useNavigate, useParams } from "react-router"

import { ResourceNotFound } from "@/components/common/ResourceNotFound"
import { CategoryTag } from "@/components/common/CategoryTag"
import { MaskedField } from "@/components/common/MaskedField"
import { MoneyText } from "@/components/common/MoneyText"
import { StatusBadge } from "@/components/common/StatusBadge"
import { Button } from "@/components/ui/button"
import { receiptPath, transactionPath } from "@/features/splits/format"
import { isApiError } from "@/lib/api-client"
import { isNotFound } from "@/lib/errors"
import { formatDate } from "@/lib/format"
import { revealAccountNumber } from "./api"
import { BeneficiaryFormModal } from "./components/BeneficiaryFormModal"
import { DestinationsFrame, DetailHeader } from "./components/DestinationsFrame"
import { HistoryTable } from "./components/HistoryTable"
import { LinkedRuleCard } from "./components/LinkedRuleCard"
import { RemoveBeneficiaryModal } from "./components/RemoveBeneficiaryModal"
import { useBeneficiary, useTransfers } from "./hooks"
import { categoryLabel, type BeneficiaryDetail } from "./types"

/** How long a revealed account number stays on screen. */
export const REVEAL_MS = 30_000

/** One beneficiary: bank details, linked rule and transfers. */
export function BeneficiaryDetailPage() {
  const { beneficiaryId } = useParams()
  const beneficiary = useBeneficiary(beneficiaryId)

  if (beneficiary.isPending) {
    return (
      <DestinationsFrame current="Beneficiary">
        <p role="status" className="p-8 text-center text-sm text-ink-600">
          Loading beneficiary…
        </p>
      </DestinationsFrame>
    )
  }
  if (beneficiary.isError) {
    if (isNotFound(beneficiary.error)) {
      return (
        <DestinationsFrame current="Beneficiary">
          <ResourceNotFound backTo="/wallet?tab=beneficiaries" backLabel="Back to beneficiaries" className="m-4" />
        </DestinationsFrame>
      )
    }
    return (
      <DestinationsFrame current="Beneficiary">
        <div role="alert" className="flex flex-col items-center gap-3 p-8 text-sm text-ink-700">
          We couldn&apos;t load this beneficiary.
          <Button type="button" variant="light-outline" onClick={() => void beneficiary.refetch()}>
            Try again
          </Button>
        </div>
      </DestinationsFrame>
    )
  }
  return <BeneficiaryDetailView key={beneficiary.data.id} person={beneficiary.data} />
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-[3px]">
      <dt className="text-sm leading-5 font-light text-[#8d8d8d]">{label}</dt>
      <dd className="text-base leading-[22px] text-[#000]">{children}</dd>
    </div>
  )
}

/**
 * The full account number on request. Kept only in this component's state (never in the query
 * cache or a store) and hidden again after 30 seconds.
 */
function useReveal(id: string) {
  const [value, setValue] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!value) return
    const timer = window.setTimeout(() => setValue(null), REVEAL_MS)
    return () => window.clearTimeout(timer)
  }, [value])

  async function toggle() {
    if (value) return setValue(null)
    setPending(true)
    setError(null)
    try {
      setValue((await revealAccountNumber(id)).account_number)
    } catch (caught) {
      setError(
        isApiError(caught) && caught.status === 429
          ? "You've revealed account numbers too often. Try again later."
          : "We couldn't show the account number. Try again.",
      )
    } finally {
      setPending(false)
    }
  }

  return { value, pending, error, toggle }
}

function BeneficiaryDetailView({ person }: { person: BeneficiaryDetail }) {
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [removing, setRemoving] = useState(false)
  const reveal = useReveal(person.id)
  const transfers = useTransfers(person.id)

  return (
    <DestinationsFrame current={person.name}>
      <DetailHeader
        title={person.name}
        backTo="/wallet?tab=beneficiaries"
        actions={
          <>
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="flex h-[37px] items-center gap-2 rounded-[10px] px-1 text-sm leading-5 text-[#121212] transition-colors hover:bg-[#f2f2f2]"
            >
              <img src="/images/destinations/edit.svg" alt="" width={16} height={16} className="block size-4" />
              Edit
            </button>
            <button
              type="button"
              onClick={() => setRemoving(true)}
              className="flex h-[37px] items-center gap-2 rounded-[10px] px-1 text-sm leading-5 text-[#a03d3d] transition-colors hover:bg-[#fbeeec]"
            >
              <img src="/images/destinations/trash.svg" alt="" width={16} height={16} className="block size-4" />
              Remove
            </button>
          </>
        }
      />

      <div className="mt-[18px] grid items-start gap-4 xl:grid-cols-[419px_minmax(0,1fr)]">
        <aside
          aria-label={`${person.name} details`}
          className="flex flex-col rounded-[24px] border border-[#e4e4e4] bg-[#f9f9f9] p-2"
        >
          <dl className="flex flex-col gap-[13px] rounded-[20px] border border-[#e4e4e4] bg-[#fff] px-[15px] pt-[14px] pb-[15px] font-dm-sans">
            <Detail label="Account Number">
              <MaskedField
                label="Account number"
                value={person.account_number_masked}
                revealedValue={reveal.value}
                revealPending={reveal.pending}
                onToggleReveal={() => void reveal.toggle()}
              />
              {reveal.error && (
                <span role="alert" className="mt-1 block text-sm text-destructive">
                  {reveal.error}
                </span>
              )}
            </Detail>
            <Detail label="Account Name">
              <span className="flex flex-wrap items-center gap-2">
                {person.account_name ?? "Not confirmed"}
                {person.verified ? (
                  <StatusBadge tone="success" label="Verified" />
                ) : (
                  <StatusBadge tone="pending" label="Not verified" />
                )}
              </span>
            </Detail>
            <Detail label="Bank Name">{person.bank_name}</Detail>
            <Detail label="Category">
              <CategoryTag>{categoryLabel(person.category, "beneficiary")}</CategoryTag>
            </Detail>
            {person.narration && <Detail label="Narration">{person.narration}</Detail>}
            {person.created_at && <Detail label="Date Added">{formatDate(person.created_at)}</Detail>}
          </dl>
          <h3 className="mt-[19px] pl-5 text-lg leading-[22px] text-[#171918]">Linked Rule</h3>
          <div className="mt-[21px]">
            <LinkedRuleCard destination={{ type: "beneficiary", id: person.id }} rule={person.linked_rule} layout="stacked" />
          </div>
        </aside>

        <HistoryTable
          title="Recent Transfers"
          rows={(transfers.data?.items ?? []).map((item) => ({
            id: item.id,
            reference: item.reference,
            description: `Transfer to ${person.name}`,
            status: item.display_status ?? item.status,
            isUncertain: item.is_uncertain,
            createdAt: item.created_at,
            amount: <MoneyText minor={item.amount_minor} />,
            action: (
              <span className="flex gap-3">
                <Link to={transactionPath(item.id)} className="text-blue-500 hover:underline">
                  Details
                </Link>
                {item.receipt_available && (
                  <Link to={receiptPath(item.id)} className="text-blue-500 hover:underline">
                    Receipt
                  </Link>
                )}
              </span>
            ),
          }))}
          isLoading={transfers.isPending}
          isError={transfers.isError}
          onRetry={() => void transfers.refetch()}
          emptyMessage="No transfers yet."
          page={transfers.page}
          hasPrevious={transfers.hasPrevious}
          hasNext={transfers.hasNext}
          onPrevious={transfers.previous}
          onNext={transfers.next}
        />
      </div>

      <BeneficiaryFormModal open={editing} beneficiary={person} onClose={() => setEditing(false)} />
      {removing && (
        <RemoveBeneficiaryModal
          beneficiary={person}
          onClose={() => setRemoving(false)}
          onRemoved={() => navigate("/wallet?tab=beneficiaries", { replace: true })}
        />
      )}
    </DestinationsFrame>
  )
}
