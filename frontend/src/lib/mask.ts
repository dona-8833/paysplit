/** The one display format for masked account numbers and ids (FR-26): "••1234". */

const MASK_CHARS = /[*•●·xX\s-]/g

/**
 * "••" and the last four visible characters, whatever the input: a full value ("0123451234"), the
 * old API format ("******1234") or the new one ("••1234"). Never shows more than four characters.
 */
export function maskAccount(value: string | null | undefined) {
  if (!value) return ""
  const visible = value.replace(MASK_CHARS, "")
  return `••${visible.slice(-4)}`
}
