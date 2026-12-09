import { Link } from "react-router"

import { WalletStack } from "@/components/common/WalletStack"
import type { WalletSummary } from "../data"

const CATEGORY_STYLES: Record<WalletSummary["category"], { icon: string; tint: string }> = {
  Vacation: { icon: "/images/dashboard/wallet-vacation.svg", tint: "#eaffed" },
  Emergency: { icon: "/images/dashboard/wallet-emergency.svg", tint: "#ffede8" },
  Investment: { icon: "/images/dashboard/wallet-investment.svg", tint: "#f0e5ff" },
}

type WalletsPanelProps = { wallets: WalletSummary[] }

export function WalletsPanel({ wallets }: WalletsPanelProps) {
  return (
    <section
      aria-labelledby="wallets-title"
      className="flex min-h-[255px] flex-col overflow-hidden rounded-[24px] border border-[#e4e4e4] bg-[#f9f9f9]"
    >
      <div className="flex h-[57px] shrink-0 items-center justify-between pr-[25px] pl-[27px]">
        <h2 id="wallets-title" className="text-lg leading-[22px] text-[#171918]">
          Wallets
        </h2>
        <Link to="/wallet" aria-label="View all wallets" className="rounded-[6px] hover:bg-[#efefef]">
          <img src="/images/dashboard/chevron-right.svg" alt="" width={20} height={20} className="block size-5" />
        </Link>
      </div>

      {wallets.length > 0 ? (
        <div className="flex h-0 min-h-0 flex-1 flex-col px-[7px]">
          <WalletStack
            wallets={wallets.map((wallet) => ({ ...wallet, ...CATEGORY_STYLES[wallet.category], to: "/wallet" }))}
          />
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-[2px] px-6 pb-8 text-center text-[#000]">
          <p className="text-lg leading-[22px]">No wallet yet</p>
          <p className="max-w-[230px] text-sm leading-[18px]">You have no wallet to display yet. Create a wallet</p>
          <Link
            to="/wallet"
            className="mt-[9px] flex h-7 items-center rounded-[6px] bg-blue-500 px-[10px] text-sm leading-5 text-[#fff] hover:bg-blue-600"
          >
            Create Wallet
          </Link>
        </div>
      )}
    </section>
  )
}
