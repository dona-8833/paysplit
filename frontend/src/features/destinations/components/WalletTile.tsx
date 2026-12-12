import { cn } from "cn"
import { Wallet } from "lucide-react"

import { walletStyle } from "../format"
import type { AccentColor } from "../types"

type WalletTileProps = {
  wallet: { category: string; accent_color?: AccentColor | null }
  /** Edge length in px. */
  size: number
  className?: string
}

/** The coloured square at the start of a wallet card, in the wallet's accent colour. */
export function WalletTile({ wallet, size, className }: WalletTileProps) {
  const { tile, icon } = walletStyle(wallet)
  if (icon) {
    return <img src={icon} alt="" width={size} height={size} style={{ width: size, height: size }} className={cn("block shrink-0", className)} />
  }
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, backgroundColor: tile, borderRadius: size * 0.15 }}
      className={cn("flex shrink-0 items-center justify-center text-[#fff]", className)}
    >
      <Wallet style={{ width: size * 0.55, height: size * 0.55 }} strokeWidth={1.75} />
    </span>
  )
}
