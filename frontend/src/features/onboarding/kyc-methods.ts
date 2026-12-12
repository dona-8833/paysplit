/** How each verification method is described in the app. The server decides which ones exist. */
export type MethodCopy = {
  /** Short name in sentences and on the region card: "BVN", "Passport". */
  name: string
  /** The name inside a sentence: "your BVN", "your passport", "your driver's licence". */
  inSentence: string
  /** Label for the masked number on the status card. */
  idLabel: string
  /** One line under the option or on the identity step. */
  detail: string
  /** What happens in Didit's window, shown under the method tabs (Didit collects the ID, not PaySplit). */
  hint: string
  /** Didit scans a document rather than asking for a number. */
  isDocument: boolean
}

const KNOWN: Record<string, MethodCopy> = {
  document: {
    name: "ID document",
    inSentence: "ID document",
    idLabel: "ID number",
    detail: "National ID card, international passport or driver's licence",
    hint: "Have your ID document with you. Didit will ask you to take photos of it.",
    isDocument: true,
  },
  passport: {
    name: "Passport",
    inSentence: "passport",
    idLabel: "Passport number",
    detail: "Scan the photo page of your passport",
    hint: "Have your passport with you. Didit will ask you to take a photo of the photo page.",
    isDocument: true,
  },
  drivers_license: {
    name: "Driver's License",
    inSentence: "driver's licence",
    idLabel: "Licence number",
    detail: "Scan the front and back of your driver's licence",
    hint: "Have your driver's licence with you. Didit will ask you to take photos of the front and back.",
    isDocument: true,
  },
  bvn: {
    name: "BVN",
    inSentence: "BVN",
    idLabel: "BVN",
    detail: "You'll enter your 11-digit BVN in the next step",
    hint: "You'll enter your 11-digit BVN in Didit's secure window. Don't know it? Dial *565*0# from the phone number linked to your bank.",
    isDocument: false,
  },
  nin: {
    name: "NIN",
    inSentence: "NIN",
    idLabel: "NIN",
    detail: "You'll enter your 11-digit NIN in the next step",
    hint: "You'll enter your 11-digit NIN in Didit's secure window. Don't know it? Dial *346# from the phone number linked to your NIN.",
    isDocument: false,
  },
}

export function methodCopy(key: string | null | undefined, serverLabel?: string, serverDescription?: string): MethodCopy {
  if (key && KNOWN[key]) return KNOWN[key]
  return {
    name: serverLabel ?? "ID",
    inSentence: serverLabel ?? "ID",
    idLabel: "ID number",
    detail: serverDescription ?? "",
    hint: serverDescription ?? "Have your ID with you. Didit will guide you through it.",
    isDocument: true,
  }
}
