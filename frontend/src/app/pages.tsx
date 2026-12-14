import { lazy, Suspense, type ComponentType } from "react"

/**
 * The signed-in customer pages, each loaded as its own chunk. The landing page and sign-in/sign-up
 * screens ship without them, so the first visit downloads only what it shows. Once someone is
 * signed in, `prefetchPages` fetches the rest while the browser is idle, so moving between pages
 * doesn't wait on the network.
 */

const loaders: Array<() => Promise<unknown>> = []

function page<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) {
  loaders.push(load)
  const Component: ComponentType = lazy(() => load().then((module) => ({ default: module[name] as ComponentType })))
  return (
    <Suspense fallback={<div role="status" aria-label="Loading" className="min-h-[50vh]" />}>
      <Component />
    </Suspense>
  )
}

let prefetched = false

/** Starts loading every signed-in page in the background, once. */
export function prefetchPages() {
  if (prefetched || typeof window === "undefined") return
  prefetched = true
  const start = () => {
    for (const load of loaders) void load().catch(() => undefined)
  }
  if ("requestIdleCallback" in window) window.requestIdleCallback(start, { timeout: 3000 })
  else setTimeout(start, 1500)
}

const dashboard = () => import("@/features/dashboard/DashboardPage")
const settingsSections = () => import("@/features/settings/pages/SectionPages")
const settingsLayout = () => import("@/features/settings/pages/SettingsLayout")
const kycLayout = () => import("@/features/onboarding/components/KycLayout")

export const pages = {
  dashboard: page(dashboard, "DashboardPage"),
  setupWizard: page(() => import("@/features/onboarding/setup/SetupWizard"), "SetupWizard"),
  transactions: page(() => import("@/features/transactions/pages/TransactionsPage"), "TransactionsPage"),
  transactionDetail: page(() => import("@/features/transactions/pages/TransactionDetailPage"), "TransactionDetailPage"),
  receipt: page(() => import("@/features/transactions/pages/ReceiptPage"), "ReceiptPage"),
  destinations: page(() => import("@/features/destinations/DestinationsPage"), "DestinationsPage"),
  walletDetail: page(() => import("@/features/destinations/WalletDetailPage"), "WalletDetailPage"),
  beneficiaryDetail: page(() => import("@/features/destinations/BeneficiaryDetailPage"), "BeneficiaryDetailPage"),
  splitRules: page(() => import("@/features/split-rules/SplitRulesPage"), "SplitRulesPage"),
  ruleDetail: page(() => import("@/features/split-rules/RuleDetailPage"), "RuleDetailPage"),
  splitHistory: page(() => import("@/features/splits/SplitHistoryPage"), "SplitHistoryPage"),
  executionDetail: page(() => import("@/features/splits/ExecutionDetailPage"), "ExecutionDetailPage"),
  salaryAccount: page(() => import("@/features/salary-account/pages/SalaryAccountPage"), "SalaryAccountPage"),
  settingsLayout: page(settingsLayout, "SettingsLayout"),
  settingsIndex: page(settingsLayout, "SettingsIndexPage"),
  profileSettings: page(settingsSections, "ProfileSettingsPage"),
  verificationSettings: page(settingsSections, "VerificationSettingsPage"),
  salaryAccountSettings: page(settingsSections, "SalaryAccountSettingsPage"),
  notificationSettings: page(settingsSections, "NotificationSettingsPage"),
  securitySettings: page(settingsSections, "SecuritySettingsPage"),
  closeAccount: page(settingsSections, "CloseAccountPage"),
  kycLayout: page(kycLayout, "KycLayout"),
  kycIndex: page(kycLayout, "KycIndexRedirect"),
  profileStep: page(() => import("@/features/onboarding/pages/ProfileBasicsStep"), "ProfileBasicsStep"),
  identityStep: page(() => import("@/features/onboarding/pages/IdentityStep"), "IdentityStep"),
  livenessStep: page(() => import("@/features/onboarding/pages/LivenessStep"), "LivenessStep"),
  kycReturn: page(() => import("@/features/onboarding/pages/KycReturnPage"), "KycReturnPage"),
  accountClosed: page(() => import("@/features/settings/pages/AccountClosedPage"), "AccountClosedPage"),
  unsubscribe: page(() => import("@/features/settings/pages/UnsubscribePage"), "UnsubscribePage"),
}
