/** "28th" for day 28. */
export function ordinal(day: number) {
  const tens = day % 100
  if (tens >= 11 && tens <= 13) return `${day}th`
  return `${day}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[day % 10] ?? "th"}`
}

const regions = new Intl.DisplayNames(["en"], { type: "region" })

/** "Nigeria" for "NG". */
export function countryName(code: string | null | undefined) {
  if (!code) return "—"
  try {
    return regions.of(code.toUpperCase()) ?? code
  } catch {
    return code
  }
}
