/** `serverStep`: the onboarding step (GET /me/onboarding) that marks this setup step done. */
export const SETUP_STEPS = [
  { key: "income", title: "Income", subtitle: "Salary Info", icon: "step-income", serverStep: "salary_date" },
  { key: "wallets", title: "Wallets", subtitle: "Savings Pocket", icon: "step-wallets", serverStep: null },
  { key: "recipients", title: "Recipients", subtitle: "Beneficiary", icon: "step-recipients", serverStep: null },
  { key: "rules", title: "Rules", subtitle: "Split Strategy", icon: "step-rules", serverStep: "first_rule" },
] as const

export const WALLET_CATEGORIES = [
  "Emergency",
  "Vacation",
  "Savings",
  "Rent & Housing",
  "Education",
  "Investment",
  "Bills & Utilities",
] as const

export const RECIPIENT_CATEGORIES = [
  "Emergency",
  "Food & Drinks",
  "Family Support",
  "Rent & Housing",
  "Education",
  "Bills & Utilities",
  "Savings",
] as const

export const ACCENT_COLORS = [
  { name: "Green", value: "#11b01e" },
  { name: "Blue", value: "#33a7f5" },
  { name: "Orange", value: "#ff9538" },
  { name: "Purple", value: "#8b5cf6" },
  { name: "Red", value: "#ff383c" },
] as const

export const BANKS = [
  "Access Bank",
  "First Bank of Nigeria",
  "Guaranty Trust Bank",
  "Kuda Bank",
  "Moniepoint MFB",
  "Opay",
  "Stanbic IBTC Bank",
  "United Bank for Africa",
  "Wema Bank",
  "Zenith Bank PLC",
] as const

export const PRIORITIES = Array.from({ length: 10 }, (_, index) => String(index + 1))

export type DestinationType = "wallet" | "beneficiary"
export type AllocationMethod = "fixed" | "percentage"

export type SetupData = {
  employer: string
  monthlySalary: string
  payday: number
  walletName: string
  walletCategory: string
  walletTarget: string
  noWalletTarget: boolean
  walletColor: string
  bank: string
  accountNumber: string
  accountName: string | null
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
  walletCategory: "Emergency",
  walletTarget: "",
  noWalletTarget: false,
  walletColor: "Green",
  bank: "",
  accountNumber: "",
  accountName: null,
  recipientCategory: "Emergency",
  narration: "",
  ruleName: "",
  priority: "10",
  destination: "wallet",
  destinationId: "",
  allocationMethod: "fixed",
  allocationValue: "",
}

export type SetupErrors = Partial<Record<keyof SetupData, string>>

/** Returns errors for the given step; an empty object means the step can be submitted. */
export function validateStep(step: number, data: SetupData): SetupErrors {
  const errors: SetupErrors = {}
  if (step === 0) {
    if (!data.employer.trim()) errors.employer = "Enter your employer"
    if (!Number(data.monthlySalary)) errors.monthlySalary = "Enter your monthly salary"
  }
  if (step === 1) {
    if (!data.walletName.trim()) errors.walletName = "Give your wallet a name"
    if (!data.noWalletTarget && !Number(data.walletTarget)) errors.walletTarget = "Enter a target or tick No Targeted Amount"
  }
  if (step === 2) {
    if (!data.bank) errors.bank = "Choose the recipient's bank"
    if (!/^\d{10}$/.test(data.accountNumber)) errors.accountNumber = "Account numbers have 10 digits"
  }
  if (step === 3) {
    if (!data.ruleName.trim()) errors.ruleName = "Name this rule"
    const value = Number(data.allocationValue)
    if (!value) errors.allocationValue = "Enter how much to allocate"
    else if (data.allocationMethod === "percentage" && value > 100) errors.allocationValue = "A percentage can't exceed 100"
  }
  return errors
}

/**
 * Bank account name enquiry.
 * Mock until the beneficiaries API exists: resolves any 10-digit number to a sample name.
 */
export async function resolveAccountName(bank: string, accountNumber: string): Promise<string | null> {
  if (!bank || !/^\d{10}$/.test(accountNumber)) return null
  await new Promise((resolve) => setTimeout(resolve, 400))
  return "Ali Dabbs"
}
