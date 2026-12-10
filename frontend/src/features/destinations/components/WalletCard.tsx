import { Link } from "react-router"

import { CategoryTag } from "@/components/common/CategoryTag"
import { MoneyText } from "@/components/common/MoneyText"
import { ProgressBar } from "@/components/ui/progress-bar"
import { formatMinorNaira } from "@/lib/format"
import { barPercent, formatCreatedDate, walletStyle } from "../format"
import { categoryLabel, type WalletSummary } from "../types"

/** Wallet summary: balance, category, goal progress (only with a target) and a link to its details. */
export function WalletCard({ wallet }: { wallet: WalletSummary }) {
  const { tint, icon } = walletStyle(wallet.category)
  const hasTarget = wallet.target_amount_minor !== null
  const percent = barPercent(wallet.progress_percent ?? 0)

  return (
    <article
      aria-label={wallet.name}
      style={{ backgroundImage: `linear-gradient(180deg, ${tint} 0%, rgb(255 255 255 / 0%) 100%)` }}
      className="@container flex min-h-[290px] min-w-0 flex-col rounded-[22px] px-5 pt-[30px] pb-[37px] sm:px-[30px]"
    >
      {/* The amount moves under the name when the card is too narrow for both. */}
      <div className="flex flex-wrap items-center gap-x-[9px] gap-y-3">
        <img src={icon} alt="" width={53} height={53} className="block size-[53px] shrink-0" />
        <div className="flex min-w-0 flex-1 flex-col items-start gap-[3px]">
          <h3 className="max-w-full truncate text-base leading-5 text-[#000]">{wallet.name}</h3>
          <CategoryTag>{categoryLabel(wallet.category)}</CategoryTag>
        </div>
        <MoneyText
          minor={wallet.available_balance_minor}
          className="w-full text-[28px] leading-[34px] text-[#171918] @[400px]:w-auto @[400px]:shrink-0"
        />
      </div>

      {hasTarget ? (
        <>
          <div className="mt-[34px] flex items-center justify-between text-xs leading-[15px]">
            <span className="text-[#696969]">Target: {formatMinorNaira(wallet.target_amount_minor ?? 0)}</span>
            <span className="font-bold text-[#000]">{Math.round(wallet.progress_percent ?? 0)}%</span>
          </div>
          <ProgressBar value={percent ?? 0} label={`${wallet.name} goal progress`} className="mt-2" />
        </>
      ) : (
        <p className="mt-[34px] flex h-[49px] items-center text-xs leading-[15px] text-[#696969]">No target amount</p>
      )}

      <div className="mt-10 border-t border-dashed border-[#e7e7f4]" />
      <div className="mt-[27px] flex items-center justify-between gap-3">
        <p className="text-sm leading-5 text-[#727272]">
          {wallet.created_at && (
            <>
              Created: <span className="ml-1.5">{formatCreatedDate(wallet.created_at)}</span>
            </>
          )}
        </p>
        <Link
          to={`/wallet/${wallet.id}`}
          aria-label={`View ${wallet.name}`}
          className="flex items-center gap-1 rounded-[6px] text-xs leading-[15px] text-[#121212] hover:underline"
        >
          View wallet
          <img src="/images/destinations/arrow-right-sm.svg" alt="" width={16} height={16} className="block size-4" />
        </Link>
      </div>
    </article>
  )
}
