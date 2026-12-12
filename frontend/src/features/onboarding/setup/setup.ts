/** `serverStep`: the onboarding step (GET /me/onboarding) that marks this setup step done. */
export const SETUP_STEPS = [
  { key: "income", title: "Income", subtitle: "Salary Info", icon: "step-income", serverStep: "salary_date" },
  { key: "wallets", title: "Wallets", subtitle: "Savings Pocket", icon: "step-wallets", serverStep: null },
  { key: "recipients", title: "Recipients", subtitle: "Beneficiary", icon: "step-recipients", serverStep: null },
  { key: "rules", title: "Rules", subtitle: "Split Strategy", icon: "step-rules", serverStep: "first_rule" },
] as const

/** Wallet categories as the design names them; values are the server's (WALLET_CATEGORIES in wallets/schemas.py). */
export const WALLET_CATEGORIES = [
  { value: "emergency", label: "Emergency" },
  { value: "travel", label: "Vacation" },
  { value: "savings", label: "Savings" },
  { value: "rent", label: "Rent & Housing" },
  { value: "education", label: "Education" },
  { value: "investment", label: "Investment" },
  { value: "bills", label: "Bills & Utilities" },
  { value: "other", label: "Other" },
] as const

/** Recipient categories; values are the server's beneficiary categories. */
export const RECIPIENT_CATEGORIES = [
  { value: "family", label: "Family Support" },
  { value: "personal", label: "Personal" },
  { value: "rent", label: "Rent & Housing" },
  { value: "utilities", label: "Utilities" },
  { value: "education", label: "Education" },
  { value: "bills", label: "Bills" },
  { value: "other", label: "Other" },
] as const

export const ACCENT_COLORS = [
  { name: "Green", value: "#11b01e" },
  { name: "Blue", value: "#33a7f5" },
  { name: "Orange", value: "#ff9538" },
  { name: "Purple", value: "#8b5cf6" },
  { name: "Red", value: "#ff383c" },
] as const

export const PRIORITIES = Array.from({ length: 10 }, (_, index) => String(index + 1))

export type DestinationType = "wallet" | "beneficiary"
export type AllocationMethod = "fixed" | "percentage"

/** Account name enquiry for the recipient step. */
export type LookupStatus = "idle" | "checking" | "found" | "unsupported" | "not_found" | "unavailable"

export type SetupData = {
  employer: string
  monthlySalary: string
  payday: number
  walletName: string
  walletCategory: string
  walletTarget: string
  noWalletTarget: boolean
  walletColor: string
  /** Bank code from GET /banks. */
  bank: string
  bankName: string
  accountNumber: string
  accountName: string | null
  /** Proves the name enquiry to POST /beneficiaries; never shown. */
  lookupToken: string | null
  lookupStatus: LookupStatus
  lookupMessage: string
  /** Typed only when the bank can't confirm the account name. */
  recipientName: string
  recipientCategory: string
  narration: string
  ruleName: string
  priority: string
  destination: DestinationType
  /** Chosen wallet or beneficiary id, when picking from existing destinations. */
  destinationId: string
  allocationMethod: AllocationMethod
  allocationValue: string
}

export const INITIAL_SETUP_DATA: SetupData = {
  employer: "",
  monthlySalary: "",
  payday: 28,
  walletName: "",
  walletCategory: "emergency",
  walletTarget: "",
  noWalletTarget: false,
  walletColor: "Green",
  bank: "",
  bankName: "",
  accountNumber: "",
  accountName: null,
  lookupToken: null,
  lookupStatus: "idle",
  lookupMessage: "",
  recipientName: "",
  recipientCategory: "family",
  narration: "",
  ruleName: "",
  priority: "10",
  destination: "wallet",
  destinationId: "",
  allocationMethod: "fixed",
  allocationValue: "",
}

/** `form`: a save that failed for a reason no single field explains. */
export type SetupErrors = Partial<Record<keyof SetupData | "form", string>>

/** Returns errors for the given step; an empty object means the step can be submitted. */
export function validateStep(step: number, data: SetupData): SetupErrors {
  const errors: SetupErrors = {}
  if (step === 0) {
    if (!data.employer.trim()) errors.employer = "Enter your employer"
    else if (data.employer.trim().length > 100) errors.employer = "Keep the name under 100 characters"
    if (!Number(data.monthlySalary)) errors.monthlySalary = "Enter your monthly salary"
  }
  if (step === 1) {
    if (!data.walletName.trim()) errors.walletName = "Give your wallet a name"
    else if (data.walletName.trim().length > 40) errors.walletName = "Keep the name under 40 characters"
    if (!data.noWalletTarget && !Number(data.walletTarget)) errors.walletTarget = "Enter a target or tick No Targeted Amount"
  }
  if (step === 2) {
    if (!data.bank) errors.bank = "Choose the recipient's bank"
    if (!/^\d{10}$/.test(data.accountNumber)) errors.accountNumber = "Account numbers have 10 digits"
    else if (data.lookupStatus === "checking") errors.accountNumber = "Wait for the account name check"
    else if (data.lookupStatus === "not_found") errors.accountNumber = data.lookupMessage
    else if (data.lookupStatus === "unavailable") errors.accountNumber = "We couldn't check this account. Try again."
    else if (data.lookupStatus === "unsupported" && !data.recipientName.trim()) errors.recipientName = "Enter the account holder's name"
    if (data.narration.length > 50) errors.narration = "Keep the narration under 50 characters"
  }
  if (step === 3) {
    if (!data.ruleName.trim()) errors.ruleName = "Name this rule"
    else if (data.ruleName.trim().length > 60) errors.ruleName = "Keep the name under 60 characters"
    const value = Number(data.allocationValue)
    if (!value) errors.allocationValue = "Enter how much to allocate"
    else if (data.allocationMethod === "percentage" && value > 100) errors.allocationValue = "A percentage can't exceed 100"
  }
  return errors
}
