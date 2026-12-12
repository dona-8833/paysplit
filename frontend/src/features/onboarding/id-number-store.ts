/**
 * The BVN or NIN typed on "Select Verification Region", held in memory only until the Didit session
 * is created with it (POST /kyc/sessions sends it to Didit as the expected number). Never written to
 * storage, the URL, router state or the query cache, and cleared once used.
 */
let pending: { method: string; number: string } | null = null

export function holdIdNumber(method: string, number: string) {
  pending = { method, number }
}

/** The number held for `method`, if any. */
export function heldIdNumber(method: string) {
  return pending?.method === method ? pending.number : undefined
}

export function forgetIdNumber() {
  pending = null
}
