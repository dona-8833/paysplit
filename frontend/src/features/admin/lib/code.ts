/** An authenticator or recovery code being typed (component state only, never stored). */
export type CodeValue = { kind: "totp"; digits: string[] } | { kind: "recovery"; text: string }

export const emptyCode = (): CodeValue => ({ kind: "totp", digits: Array(6).fill("") })

/** The code to send: {code} or {recovery_code}, or null while incomplete. */
export function codePayload(value: CodeValue): { code: string } | { recovery_code: string } | null {
  if (value.kind === "totp") {
    const code = value.digits.join("")
    return /^\d{6}$/.test(code) ? { code } : null
  }
  const text = value.text.trim().toLowerCase()
  return /^[a-z0-9]{4}-[a-z0-9]{4}$/.test(text) ? { recovery_code: text } : null
}
