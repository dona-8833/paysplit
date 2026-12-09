const nairaFormatter = new Intl.NumberFormat("en-NG", { maximumFractionDigits: 2 })

/** 850000 -> "₦850,000" */
export function formatNaira(amount: number) {
  return `₦${nairaFormatter.format(amount)}`
}

/** Keeps the digits of a typed amount: "₦1,500,000" -> "1500000". */
export function parseAmountInput(value: string) {
  return value.replace(/\D/g, "").replace(/^0+(?=\d)/, "")
}

/** Display form of a digits-only amount while typing: "1500000" -> "₦1,500,000", "" -> "". */
export function formatAmountInput(digits: string) {
  return digits ? formatNaira(Number(digits)) : ""
}

/** 1 -> "1st", 22 -> "22nd", 28 -> "28th" */
export function ordinal(day: number) {
  const suffix = day % 100 >= 11 && day % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[day % 10] ?? "th"
  return `${day}${suffix}`
}

/** "Good Morning" / "Good Afternoon" / "Good Evening" for the given time. */
export function greeting(date: Date) {
  const hour = date.getHours()
  if (hour < 12) return "Good Morning"
  if (hour < 17) return "Good Afternoon"
  return "Good Evening"
}

/** Date as shown in the dashboard hero: { weekday: "Saturday", rest: "December 25th, 2025" }. */
export function longDateParts(date: Date) {
  return {
    weekday: date.toLocaleDateString("en-US", { weekday: "long" }),
    rest: `${date.toLocaleDateString("en-US", { month: "long" })} ${ordinal(date.getDate())}, ${date.getFullYear()}`,
  }
}
