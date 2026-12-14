import type { Direction } from "./types"

/** Whether an amount is money coming in (credit) or going out (debit). */
export type Side = "credit" | "debit"

/**
 * Whose money the list is about: the customer's salary account (every list by default), or one
 * wallet (its own history), where a split into the wallet is a credit and a move back a debit.
 */
export type Perspective = "salary" | "wallet"

/**
 * Credit or debit, the one rule for every amount on screen. Money in is a credit and money out a
 * debit; moves between the customer's own accounts count from the salary account's side (a split
 * into a wallet leaves it, a move back to salary arrives in it), or the wallet's side on its page.
 */
export function sideOf(type: string, direction: Direction, perspective: Perspective = "salary"): Side {
  if (type === "wallet_allocation") return perspective === "wallet" ? "credit" : "debit"
  if (type === "wallet_to_salary") return perspective === "wallet" ? "debit" : "credit"
  return direction === "in" ? "credit" : "debit"
}

/** "+" for credits, "-" for debits. */
export const SIDE_SIGN: Record<Side, string> = { credit: "+", debit: "-" }

/** Credits green, debits red. */
export const SIDE_COLOUR: Record<Side, string> = { credit: "text-[#0f9d3a]", debit: "text-[#e5484d]" }

/** Failed and reversed amounts never moved: struck through and muted instead of coloured. */
export function isVoided(status: string, isUncertain?: boolean) {
  return !isUncertain && (status === "failed" || status === "reversed")
}
