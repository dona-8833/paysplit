import { Link } from "react-router"

import { formatNaira } from "@/lib/format"

export type WalletStackItem = {
  id: string
  name: string
  category: string
  balance: number
  icon: string
  /** Top colour of the card's fade. */
  tint: string
  to: string
}

type WalletStackProps = {
  wallets: WalletStackItem[]
  /** Show a chevron after each amount (settings sidebar). */
  showChevron?: boolean
}

/** Wallet cards stacked so each one overlaps the next (Figma "Wallets" panel). */
export function WalletStack({ wallets, showChevron = false }: WalletStackProps) {
  return (
    <ul className="h-0 min-h-0 flex-1">
      {wallets.map((wallet) => (
        <li key={wallet.id} className="-mb-[44px] last:mb-0">
          <Link
            to={wallet.to}
            style={{ backgroundImage: `linear-gradient(180deg, ${wallet.tint}, rgb(255 255 255 / 0%))` }}
            className="flex h-[115px] items-start gap-[9px] rounded-[22px] bg-[#f9f9f9] px-[15px] pt-4 shadow-[-1px_-2px_62px_rgb(0_0_0/5%)] transition-[filter] hover:brightness-[0.98]"
          >
            <img src={wallet.icon} alt="" width={39} height={39} className="block size-[39px] shrink-0" />
            <span className="flex min-w-0 flex-1 flex-col pt-px">
              <span className="truncate text-sm leading-5 font-medium text-[#171918]">{wallet.name}</span>
              <span className="text-xs leading-4 text-[#555653]">{wallet.category}</span>
            </span>
            <span className="flex items-center gap-2 pt-[7px] text-lg leading-[22px] text-[#171918]">
              {formatNaira(wallet.balance)}
              {showChevron && (
                <img
                  src="/images/settings/chevron-right-black.svg"
                  alt=""
                  width={20}
                  height={20}
                  className="block size-5"
                />
              )}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
