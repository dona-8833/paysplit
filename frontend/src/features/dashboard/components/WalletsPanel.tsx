import { Link } from "react-router"

import { CategoryTag } from "@/components/common/CategoryTag"
import { MoneyText } from "@/components/common/MoneyText"
import { ProgressBar } from "@/components/ui/progress-bar"
import { barPercent } from "@/features/destinations/format"
import { categoryLabel } from "@/features/transactions/labels"

import type { DashboardWallet } from "../types"

/** The user's wallets with balance and goal progress, each linking to its page. */
export function WalletsPanel({ wallets }: { wallets: DashboardWallet[] }) {
  return (
    <section aria-labelledby="wallets-title" className="flex min-h-[255px] flex-col overflow-hidden rounded-[24px] border border-[#e4e4e4] bg-[#f9f9f9] font-inter">
      <div className="flex h-[57px] shrink-0 items-center justify-between pr-[25px] pl-[27px]">
        <h2 id="wallets-title" className="text-lg leading-[22px] text-[#171918]">
          Wallets
        </h2>
        <Link to="/wallet" aria-label="View all wallets" className="rounded-[6px] hover:bg-[#efefef]">
          <img src="/images/dashboard/chevron-right.svg" alt="" width={20} height={20} className="block size-5" />
        </Link>
      </div>

      {wallets.length > 0 ? (
        <ul className="flex flex-col gap-2 px-[7px] pb-[7px]">
          {wallets.map((wallet) => {
            const percent = barPercent(wallet.progress_percent)
            return (
              <li key={wallet.id}>
                <Link to={`/wallet/${encodeURIComponent(wallet.id)}`} className="flex flex-col gap-2 rounded-[18px] border border-[#e4e4e4] bg-[#fff] p-4 hover:border-blue-500">
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium text-[#171918]">{wallet.name}</span>
                    <CategoryTag>{categoryLabel(wallet.category)}</CategoryTag>
                  </span>
                  <MoneyText minor={wallet.balance_minor} className="text-lg font-semibold text-[#171918]" />
                  {wallet.target_amount_minor !== null && percent !== null && (
                    <>
                      <ProgressBar value={percent} label={`${wallet.name}: ${percent}% of target`} className="h-3" />
                      <span className="text-xs text-[#555653]">
                        {percent}% of <MoneyText minor={wallet.target_amount_minor} />
                      </span>
                    </>
                  )}
                </Link>
              </li>
            )
          })}
        </ul>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-[2px] px-6 pb-8 text-center text-[#000]">
          <p className="text-lg leading-[22px]">No wallet yet</p>
          <p className="max-w-[230px] text-sm leading-[18px]">You have no wallet to display yet. Create a wallet</p>
          <Link to="/wallet" className="mt-[9px] flex h-7 items-center rounded-[6px] bg-blue-500 px-[10px] text-sm leading-5 text-[#fff] hover:bg-blue-600">
            Create Wallet
          </Link>
        </div>
      )}
    </section>
  )
}
