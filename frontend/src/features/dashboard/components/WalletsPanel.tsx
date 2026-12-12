import { Link } from "react-router"

import { walletStyle } from "@/features/destinations/format"
import { WalletTile } from "@/features/destinations/components/WalletTile"
import { categoryLabel } from "@/features/transactions/labels"
import { formatNairaWhole } from "@/lib/format"

import type { DashboardWallet } from "../types"

/** The user's wallets as tinted, stacked rows (Figma), each linking to its page. */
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
        <ul className="flex flex-col px-2">
          {wallets.map((wallet, index) => {
            const { tint } = walletStyle(wallet)
            return (
              <li key={wallet.id} className={index > 0 ? "-mt-[13px]" : undefined}>
                <Link
                  to={`/wallet/${encodeURIComponent(wallet.id)}`}
                  style={{ backgroundImage: `linear-gradient(180deg, ${tint} 0%, #fff 100%)` }}
                  className="relative flex items-center justify-between gap-3 rounded-[18px] px-4 pt-[17px] pb-[30px] transition-[filter] hover:brightness-[0.98]"
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <WalletTile wallet={wallet} size={40} className="rounded-[8px]" />
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-base leading-5 font-medium text-[#171918]">{wallet.name}</span>
                      <span className="text-sm leading-5 text-[#555653]">{categoryLabel(wallet.category)}</span>
                    </span>
                  </span>
                  <span className="shrink-0 text-xl leading-6 text-[#171918]">{formatNairaWhole(wallet.balance_minor)}</span>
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
