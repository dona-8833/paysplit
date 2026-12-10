/** How each verification method is described in the app. The server decides which ones exist. */
export type MethodCopy = {
  /** Short name in sentences: "your BVN", "your ID document". */
  name: string
  /** Label for the masked number on the status card. */
  idLabel: string
  /** One line under the option or on the identity step. */
  detail: string
  /** Didit scans a document rather than asking for a number. */
  isDocument: boolean
}

const KNOWN: Record<string, MethodCopy> = {
  document: {
    name: "ID document",
    idLabel: "ID number",
    detail: "National ID card, international passport or driver's licence",
    isDocument: true,
  },
  bvn: {
    name: "BVN",
    idLabel: "BVN",
    detail: "You'll enter your 11-digit BVN in the next step",
    isDocument: false,
  },
  nin: {
    name: "NIN",
    idLabel: "NIN",
    detail: "You'll enter your 11-digit NIN in the next step",
    isDocument: false,
  },
}

export function methodCopy(key: string | null | undefined, serverLabel?: string, serverDescription?: string): MethodCopy {
  if (key && KNOWN[key]) return KNOWN[key]
  return {
    name: serverLabel ?? "ID",
    idLabel: "ID number",
    detail: serverDescription ?? "",
    isDocument: true,
  }
}
