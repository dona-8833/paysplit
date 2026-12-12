import { useEffect, useState, type ReactNode } from "react"
import { useParams } from "react-router"

import { ResourceNotFound } from "@/components/common/ResourceNotFound"
import { MoneyText } from "@/components/common/MoneyText"
import { StatCard } from "@/components/common/StatCard"
import { StatusBadge } from "@/components/common/StatusBadge"
import { Button } from "@/components/ui/button"
import { TransactionHistoryPanel } from "@/features/transactions/components/TransactionHistoryPanel"
import { isApiError } from "@/lib/api-client"
import { isNotFound } from "@/lib/errors"
import { maskAccount } from "@/lib/mask"
import { revealAccountNumber } from "./api"
import { DestinationsFrame, DetailHeader } from "./components/DestinationsFrame"
import { LinkedRuleCard } from "./components/LinkedRuleCard"
import { useBeneficiary } from "./hooks"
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
      <dd className="text-base leading-[22px] break-words text-[#000]">{children}</dd>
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

/** Copies the full account number, fetching it if it isn't on screen; it isn't kept anywhere. */
function CopyAccountNumber({ id, revealed }: { id: string; revealed: string | null }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle")

  async function copy() {
    try {
      const number = revealed ?? (await revealAccountNumber(id)).account_number
      await navigator.clipboard.writeText(number)
      setState("copied")
    } catch {
      setState("failed")
    }
    window.setTimeout(() => setState("idle"), 2000)
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void copy()}
        aria-label="Copy account number"
        title={state === "copied" ? "Copied" : state === "failed" ? "Couldn't copy" : "Copy"}
        className="flex rounded-[6px] p-1 transition-colors hover:bg-[#f2f2f2]"
      >
        <img src="/images/destinations/copy.svg" alt="" width={20} height={20} className="block size-5" />
      </button>
      <span role="status" className="sr-only">
        {state === "copied" ? "Account number copied" : state === "failed" ? "We couldn't copy the account number" : ""}
      </span>
    </>
  )
}

function BeneficiaryDetailView({ person }: { person: BeneficiaryDetail }) {
  const reveal = useReveal(person.id)

  return (
    <DestinationsFrame current={person.name}>
      <DetailHeader title={person.name} backTo="/wallet?tab=beneficiaries" />

      <div className="mt-[18px] grid items-start gap-4 xl:grid-cols-[419px_minmax(0,1fr)]">
        <aside aria-label={`${person.name} details`} className="flex min-w-0 flex-col rounded-[24px] border border-[#e4e4e4] bg-[#f9f9f9] p-2">
          <StatCard
            title="Total Allocated"
            to={`/transactions?beneficiary_id=${encodeURIComponent(person.id)}`}
            value={<MoneyText whole minor={person.total_transferred_minor ?? 0} />}
            footer="Cumulative salary split"
          />

          <h3 className="mt-[19px] pl-5 text-lg leading-[22px] text-[#171918]">Linked Rule</h3>
          <div className="mt-[21px]">
            <LinkedRuleCard destination={{ type: "beneficiary", id: person.id }} rule={person.linked_rule} layout="stacked" />
          </div>

          <dl className="mt-4 flex flex-col gap-[13px] rounded-[20px] border border-[#e4e4e4] bg-[#fff] px-[15px] pt-[14px] pb-[15px] font-dm-sans">
            <div className="flex flex-col gap-1">
              <div className="flex items-start justify-between gap-3">
                <dt className="text-sm leading-5 font-light text-[#8d8d8d]">Account Number:</dt>
                <span className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void reveal.toggle()}
                    disabled={reveal.pending}
                    aria-label={reveal.value ? "Hide account number" : "Show account number"}
                    className="flex rounded-[6px] p-1 transition-colors hover:bg-[#f2f2f2] disabled:opacity-50"
                  >
                    <img src="/images/destinations/eye.svg" alt="" width={20} height={20} className="block size-5" />
                  </button>
                  <CopyAccountNumber id={person.id} revealed={reveal.value} />
                </span>
              </div>
              <dd aria-live="polite" className="text-[32px] leading-[40px] tracking-[0.5px] text-[#000] tabular-nums sm:text-[36px] sm:leading-[44px]">
                {reveal.value ?? maskAccount(person.account_number_masked).replace("••", "••••••")}
              </dd>
              {reveal.error && (
                <p role="alert" className="text-sm text-destructive">
                  {reveal.error}
                </p>
              )}
            </div>
            <Detail label="Account Name:">
              <span className="flex flex-wrap items-center gap-2">
                {person.account_name ?? person.name}
                {!person.verified && <StatusBadge tone="pending" label="Not verified" />}
              </span>
            </Detail>
            <Detail label="Bank Name:">{person.bank_name}</Detail>
            <Detail label="Category">{categoryLabel(person.category, "beneficiary")}</Detail>
            {person.narration && <Detail label="Narration:">{person.narration}</Detail>}
          </dl>
        </aside>

        <TransactionHistoryPanel
          title="Transfer History"
          filters={{ beneficiary_id: person.id }}
          searchable={false}
          rowAction="receipt"
          compact
          emptyMessage={`Transfers to ${person.name} will appear here.`}
        />
      </div>
    </DestinationsFrame>
  )
}
