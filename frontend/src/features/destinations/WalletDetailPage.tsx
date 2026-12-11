import { useState } from "react"
import { Link, useNavigate, useParams } from "react-router"

import { ResourceNotFound } from "@/components/common/ResourceNotFound"
import { CategoryTag } from "@/components/common/CategoryTag"
import { LockedAction } from "@/components/common/LockedAction"
import { MoneyText } from "@/components/common/MoneyText"
import { StatCard } from "@/components/common/StatCard"
import { Button } from "@/components/ui/button"
import { ProgressBar } from "@/components/ui/progress-bar"
import { transactionPath } from "@/features/splits/format"
import { StatementModal } from "@/features/transactions/components/StatementModal"
import { isNotFound } from "@/lib/errors"
import { formatMinorNaira } from "@/lib/format"
import { DestinationsFrame, DetailHeader } from "./components/DestinationsFrame"
import { HistoryTable } from "./components/HistoryTable"
import { LinkedRuleCard } from "./components/LinkedRuleCard"
import { MoveFundsModal } from "./components/MoveFundsModal"
import { RemoveDestinationDialog } from "./components/RemoveDestinationDialog"
import { WalletFormModal } from "./components/WalletFormModal"
import { barPercent } from "./format"
import { useDeleteWallet, useWallet, useWalletActivity } from "./hooks"
import { categoryLabel, type WalletDetail } from "./types"

/** One wallet: balances, target, linked split rule and activity. */
export function WalletDetailPage() {
  const { walletId } = useParams()
  const wallet = useWallet(walletId)

  if (wallet.isPending) {
    return (
      <DestinationsFrame current="Wallet">
        <p role="status" className="p-8 text-center text-sm text-ink-600">
          Loading wallet…
        </p>
      </DestinationsFrame>
    )
  }
  if (wallet.isError) {
    if (isNotFound(wallet.error)) {
      return (
        <DestinationsFrame current="Wallet">
          <ResourceNotFound backTo="/wallet" backLabel="Back to wallets" className="m-4" />
        </DestinationsFrame>
      )
    }
    return (
      <DestinationsFrame current="Wallet">
        <div role="alert" className="flex flex-col items-center gap-3 p-8 text-sm text-ink-700">
          We couldn&apos;t load this wallet.
          <Button type="button" variant="light-outline" onClick={() => void wallet.refetch()}>
            Try again
          </Button>
        </div>
      </DestinationsFrame>
    )
  }
  return <WalletDetailView key={wallet.data.id} wallet={wallet.data} />
}

function MoveButton({ wallet, onMove }: { wallet: WalletDetail; onMove: () => void }) {
  const allowance = wallet.can_move_to_salary
  // Not offered at all where the feature is off.
  if (!allowance.allowed && allowance.reason_code === "FEATURE_UNAVAILABLE") return null
  const button = (
    <button
      type="button"
      onClick={onMove}
      className="flex h-[37px] items-center gap-2 rounded-[12px] bg-blue-500 px-[14px] text-sm leading-5 text-[#fff] transition-colors hover:bg-blue-600"
    >
      <img src="/images/destinations/move.svg" alt="" width={16} height={16} className="block size-4" />
      Move to Salary Account
    </button>
  )
  return (
    <LockedAction action="move_wallet_to_salary" display="compact">
      {button}
    </LockedAction>
  )
}

function WalletDetailView({ wallet }: { wallet: WalletDetail }) {
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [moving, setMoving] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [statementOpen, setStatementOpen] = useState(false)
  const remove = useDeleteWallet(wallet.id)
  const activity = useWalletActivity(wallet.id)
  const hasTarget = wallet.target_amount_minor !== null
  const progress = wallet.progress_percent ?? 0
  const reached = hasTarget && progress >= 100
  const blockedReason = !wallet.can_move_to_salary.allowed && wallet.can_move_to_salary.reason_code !== "FEATURE_UNAVAILABLE"
    ? wallet.can_move_to_salary.message
    : null

  return (
    <DestinationsFrame current={wallet.name}>
      <DetailHeader
        title={wallet.name}
        backTo="/wallet"
        actions={
          <>
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="flex h-[37px] items-center gap-2 rounded-[10px] px-1 text-sm leading-5 text-[#121212] transition-colors hover:bg-[#f2f2f2]"
            >
              <img src="/images/destinations/edit.svg" alt="" width={16} height={16} className="block size-4" />
              Edit Wallet
            </button>
            <button
              type="button"
              onClick={() => setRemoving(true)}
              className="flex h-[37px] items-center gap-2 rounded-[10px] px-1 text-sm leading-5 text-[#a03d3d] transition-colors hover:bg-[#fbeeec]"
            >
              <img src="/images/destinations/trash.svg" alt="" width={16} height={16} className="block size-4" />
              Remove
            </button>
            <MoveButton wallet={wallet} onMove={() => setMoving(true)} />
          </>
        }
      />

      <div className="mt-3 flex flex-col gap-2 px-4">
        <div className="flex flex-wrap items-center gap-2">
          <CategoryTag>{categoryLabel(wallet.category)}</CategoryTag>
        </div>
        {wallet.description && <p className="text-sm leading-5 text-ink-700">{wallet.description}</p>}
        {blockedReason && <p className="text-sm leading-5 text-ink-600">{blockedReason}</p>}
      </div>

      <div className="mt-[18px] grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Available Balance"
          value={<MoneyText minor={wallet.available_balance_minor} />}
          footer={
            wallet.pending_minor > 0 ? (
              <span>
                Pending: <MoneyText minor={wallet.pending_minor} />
              </span>
            ) : (
              "Available in wallet"
            )
          }
        />
        <StatCard title="Total Allocated" value={<MoneyText minor={wallet.total_allocated_minor} />} footer="Cumulative salary split" />
        <StatCard
          title="Total Moved back"
          value={<MoneyText minor={wallet.total_moved_to_salary_minor} />}
          footer="Moved to your salary account"
        />
        <StatCard title="Goal Progress Target">
          {hasTarget ? (
            <>
              <div className="mt-[47px] flex items-center justify-between text-xs leading-[15px]">
                <span className="text-[#696969]">Target: {formatMinorNaira(wallet.target_amount_minor ?? 0)}</span>
                <span className="font-bold text-[#000]">
                  {reached ? `Target reached · ${Math.round(progress)}%` : `${Math.round(progress)}%`}
                </span>
              </div>
              <ProgressBar value={barPercent(progress) ?? 0} label={`${wallet.name} goal progress`} className="mt-[7px]" />
              <p className="mt-2 text-xs leading-4 text-[#696969]">Targets don&apos;t lock your money.</p>
            </>
          ) : (
            <p className="mt-[37px] text-sm leading-5 text-[#555653]">This wallet has no target amount.</p>
          )}
        </StatCard>
      </div>

      <h3 className="mt-6 pl-5 text-lg leading-[22px] text-[#171918]">Linked Rule</h3>
      <div className="mt-5">
        <LinkedRuleCard destination={{ type: "wallet", id: wallet.id }} rule={wallet.linked_rule} />
      </div>

      <HistoryTable
        title="Wallet Activity"
        className="mt-4"
        rows={(activity.data?.items ?? []).map((item) => ({
          id: item.id,
          reference: item.reference,
          description: item.description ?? (item.direction === "in" ? "Split from salary" : "Moved to salary account"),
          status: item.display_status ?? item.status,
          isUncertain: item.is_uncertain,
          createdAt: item.created_at,
          amount: (
            <span className={item.direction === "in" ? "text-[#3f7a4c]" : undefined}>
              {item.direction === "in" ? "+" : "-"}
              <MoneyText minor={item.amount_minor} />
            </span>
          ),
          action: item.transaction_id ? (
            <Link to={transactionPath(item.transaction_id)} className="text-blue-500 hover:underline">
              Details
            </Link>
          ) : null,
        }))}
        isLoading={activity.isPending}
        isError={activity.isError}
        onRetry={() => void activity.refetch()}
        emptyMessage="No activity yet. Splits into this wallet will appear here."
        page={activity.page}
        hasPrevious={activity.hasPrevious}
        hasNext={activity.hasNext}
        onPrevious={activity.previous}
        onNext={activity.next}
        footer={
          <span className="flex flex-wrap items-center gap-4">
            <Link to={`/transactions?wallet_id=${encodeURIComponent(wallet.id)}`} className="font-medium text-blue-500 hover:underline">
              View all transactions
            </Link>
            <button type="button" onClick={() => setStatementOpen(true)} className="font-medium text-blue-500 hover:underline">
              Download statement
            </button>
          </span>
        }
      />

      <StatementModal open={statementOpen} onClose={() => setStatementOpen(false)} account={`wallet:${wallet.id}`} />
      <WalletFormModal open={editing} wallet={wallet} onClose={() => setEditing(false)} />
      <MoveFundsModal open={moving} wallet={wallet} onClose={() => setMoving(false)} />
      <RemoveDestinationDialog
        open={removing}
        kind="wallet"
        name={wallet.name}
        remove={(deleteRule) => remove.mutateAsync(deleteRule)}
        pending={remove.isPending}
        onClose={() => setRemoving(false)}
        onRemoved={() => navigate("/wallet", { replace: true })}
        onMoveBalance={() => setMoving(true)}
      />
    </DestinationsFrame>
  )
}
