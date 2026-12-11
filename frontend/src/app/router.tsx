import { lazy, Suspense, type ComponentType } from "react"
import { createBrowserRouter, Navigate } from "react-router"

import { RequireAuth } from "@/app/guards/RequireAuth"
import { RequireKyc } from "@/app/guards/RequireKyc"
import { RequireVerifiedEmail } from "@/app/guards/RequireVerifiedEmail"
import { RootLayout } from "@/app/RootLayout"

import { AppShell } from "@/components/layout/AppShell"
import { BeneficiaryDetailPage } from "@/features/destinations/BeneficiaryDetailPage"
import { DestinationsPage } from "@/features/destinations/DestinationsPage"
import { WalletDetailPage } from "@/features/destinations/WalletDetailPage"
import { DashboardPage } from "@/features/dashboard/DashboardPage"
import { AccountClosedPage } from "@/features/settings/pages/AccountClosedPage"
import {
  CloseAccountPage,
  NotificationSettingsPage,
  ProfileSettingsPage,
  SalaryAccountSettingsPage,
  SecuritySettingsPage,
  VerificationSettingsPage,
} from "@/features/settings/pages/SectionPages"
import { SettingsIndexPage, SettingsLayout } from "@/features/settings/pages/SettingsLayout"
import { UnsubscribePage } from "@/features/settings/pages/UnsubscribePage"
import { RuleDetailPage } from "@/features/split-rules/RuleDetailPage"
import { SplitRulesPage } from "@/features/split-rules/SplitRulesPage"
import { ExecutionDetailPage } from "@/features/splits/ExecutionDetailPage"
import { SplitHistoryPage } from "@/features/splits/SplitHistoryPage"
import { ReceiptPage } from "@/features/transactions/pages/ReceiptPage"
import { TransactionDetailPage } from "@/features/transactions/pages/TransactionDetailPage"
import { TransactionsPage } from "@/features/transactions/pages/TransactionsPage"
import { LoginModal } from "@/features/auth/pages/LoginModal"
import { SignupModal } from "@/features/auth/pages/SignupModal"
import { VerifyEmailModal } from "@/features/auth/pages/VerifyEmailModal"
import { WelcomeModal } from "@/features/auth/pages/WelcomeModal"
import { LandingPage } from "@/features/landing/LandingPage"
import { KycIndexRedirect, KycLayout } from "@/features/onboarding/components/KycLayout"
import { IdentityStep } from "@/features/onboarding/pages/IdentityStep"
import { LivenessStep } from "@/features/onboarding/pages/LivenessStep"
import { OnboardingRedirect } from "@/features/onboarding/components/OnboardingRedirect"
import { KYC_RETURN_PATH, LEGACY_KYC_RETURN_PATH } from "@/features/onboarding/didit"
import { KycReturnPage } from "@/features/onboarding/pages/KycReturnPage"
import { ProfileBasicsStep } from "@/features/onboarding/pages/ProfileBasicsStep"
import { SetupWizard } from "@/features/onboarding/setup/SetupWizard"
import { SalaryAccountPage } from "@/features/salary-account/pages/SalaryAccountPage"

/**
 * Admin console code is only ever loaded through these dynamic imports (FR-29), so the customer
 * bundle doesn't ship it: each admin page, the shell and the guard are separate chunks.
 */
function lazyNamed<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) {
  const Component: ComponentType = lazy(() => load().then((module) => ({ default: module[name] as ComponentType })))
  return (
    <Suspense
      fallback={
        <p role="status" className="p-6 font-inter text-sm text-[#555653]">
          Loading…
        </p>
      }
    >
      <Component />
    </Suspense>
  )
}

const admin = {
  guard: lazyNamed(() => import("@/app/guards/RequireAdmin"), "RequireAdmin"),
  shell: lazyNamed(() => import("@/components/layout/AdminShell"), "AdminShell"),
  signIn: lazyNamed(() => import("@/features/admin/auth/pages/SignInPage"), "SignInPage"),
  verify: lazyNamed(() => import("@/features/admin/auth/pages/VerifyPage"), "VerifyPage"),
  enrol: lazyNamed(() => import("@/features/admin/auth/pages/EnrolPage"), "EnrolPage"),
  forgot: lazyNamed(() => import("@/features/admin/auth/pages/ForgotPasswordPage"), "ForgotPasswordPage"),
  reset: lazyNamed(() => import("@/features/admin/auth/pages/ResetPasswordPage"), "ResetPasswordPage"),
  invite: lazyNamed(() => import("@/features/admin/auth/pages/AcceptInvitePage"), "AcceptInvitePage"),
  overview: lazyNamed(() => import("@/features/admin/overview/pages/OverviewPage"), "OverviewPage"),
  users: lazyNamed(() => import("@/features/admin/users/pages/UsersPage"), "UsersPage"),
  user: lazyNamed(() => import("@/features/admin/users/pages/UserDetailPage"), "UserDetailPage"),
  execution: lazyNamed(() => import("@/features/admin/users/pages/ExecutionPage"), "ExecutionPage"),
  salaryPayments: lazyNamed(() => import("@/features/admin/salary-payments/pages/SalaryPaymentsPage"), "SalaryPaymentsPage"),
  salaryPayment: lazyNamed(() => import("@/features/admin/salary-payments/pages/SalaryPaymentDetailPage"), "SalaryPaymentDetailPage"),
  payins: lazyNamed(() => import("@/features/admin/payins/pages/PayinsPage"), "PayinsPage"),
  newPayin: lazyNamed(() => import("@/features/admin/payins/pages/NewPayinPage"), "NewPayinPage"),
  payin: lazyNamed(() => import("@/features/admin/payins/pages/PayinRunPage"), "PayinRunPage"),
  settings: lazyNamed(() => import("@/features/admin/settings/pages/SettingsPage"), "SettingsPage"),
}

/** Every signed-in page: a token (RequireAuth), then a verified email (RequireVerifiedEmail). */
const signedIn = (
  <RequireAuth>
    <RequireVerifiedEmail />
  </RequireAuth>
)

export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    children: [
      {
        path: "/",
        element: <LandingPage />,
        children: [
          { path: "login", element: <LoginModal /> },
          { path: "signup", element: <SignupModal /> },
          { path: "verify-email", element: <VerifyEmailModal /> },
          { path: "welcome", element: <WelcomeModal /> },
        ],
      },
      // Public: opened from an email (never posts by itself) and after an account closes.
      { path: "/notifications/unsubscribe", element: <UnsubscribePage /> },
      { path: "/account-closed", element: <AccountClosedPage /> },
      // Admin console (FR-29 to FR-33): its own sign-in, session and shell, all lazy-loaded.
      { path: "/admin/login", element: <Navigate to="/admin/sign-in" replace /> },
      { path: "/admin/sign-in", element: admin.signIn },
      { path: "/admin/sign-in/verify", element: admin.verify },
      { path: "/admin/sign-in/enrol", element: admin.enrol },
      { path: "/admin/forgot-password", element: admin.forgot },
      { path: "/admin/reset-password", element: admin.reset },
      { path: "/admin/accept-invite", element: admin.invite },
      {
        element: admin.guard,
        children: [
          {
            path: "/admin",
            element: admin.shell,
            children: [
              { index: true, element: admin.overview },
              { path: "users", element: admin.users },
              { path: "users/:userId", element: admin.user },
              { path: "users/:userId/executions/:executionId", element: admin.execution },
              { path: "salary-payments", element: admin.salaryPayments },
              { path: "salary-payments/:paymentId", element: admin.salaryPayment },
              { path: "payins", element: admin.payins },
              { path: "payins/new", element: admin.newPayin },
              { path: "payins/:runId", element: admin.payin },
              { path: "settings", element: admin.settings },
            ],
          },
        ],
      },
      {
        element: <AppShell />,
        children: [
          {
            // FR-02: verified users reach the whole app while onboarding is incomplete. What they can't
            // do yet is explained by LockedAction (single controls) or RequireKyc (whole pages).
            element: signedIn,
            children: [
              {
                path: "/kyc",
                element: <KycLayout />,
                children: [
                  { index: true, element: <KycIndexRedirect /> },
                  { path: "profile", element: <ProfileBasicsStep /> },
                  { path: "identity", element: <IdentityStep /> },
                  { path: "liveness", element: <LivenessStep /> },
                ],
              },
              {
                // Didit sends people back here; the page syncs with the server and shows the status.
                path: KYC_RETURN_PATH,
                element: <KycLayout />,
                children: [{ index: true, element: <KycReturnPage /> }],
              },
              {
                path: LEGACY_KYC_RETURN_PATH,
                element: <KycLayout />,
                children: [{ index: true, element: <KycReturnPage /> }],
              },
              // /onboarding resumes at the server's next step.
              { path: "/onboarding", element: <OnboardingRedirect /> },
              { path: "/onboarding/kyc", element: <OnboardingRedirect kyc /> },
              {
                // The setup wizard opens over the dashboard it configures.
                path: "/setup",
                element: (
                  <>
                    <DashboardPage />
                    <SetupWizard />
                  </>
                ),
              },
              { path: "/dashboard", element: <DashboardPage /> },
              { path: "/transactions", element: <TransactionsPage /> },
              { path: "/transactions/:transactionId", element: <TransactionDetailPage /> },
              { path: "/transactions/:transactionId/receipt", element: <ReceiptPage /> },
              { path: "/wallet", element: <DestinationsPage /> },
              { path: "/wallet/:walletId", element: <WalletDetailPage /> },
              { path: "/wallet/beneficiaries/:beneficiaryId", element: <BeneficiaryDetailPage /> },
              { path: "/split-rules", element: <SplitRulesPage /> },
              { path: "/split-rules/:ruleId", element: <RuleDetailPage /> },
              { path: "/splits", element: <SplitHistoryPage /> },
              { path: "/splits/executions/:executionId", element: <ExecutionDetailPage /> },
              {
                path: "/settings",
                element: <SettingsLayout />,
                children: [
                  { index: true, element: <SettingsIndexPage /> },
                  { path: "profile", element: <ProfileSettingsPage /> },
                  { path: "verification", element: <VerificationSettingsPage /> },
                  { path: "salary-account", element: <SalaryAccountSettingsPage /> },
                  { path: "notifications", element: <NotificationSettingsPage /> },
                  { path: "security", element: <SecuritySettingsPage /> },
                  { path: "close-account", element: <CloseAccountPage /> },
                ],
              },
              {
                path: "/salary-account",
                element: (
                  // Open once the user may request an account, so they can request it here.
                  <RequireKyc action="request_salary_account">
                    <SalaryAccountPage />
                  </RequireKyc>
                ),
              },
            ],
          },
        ],
      },
    ],
  },
])
