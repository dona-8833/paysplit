import { lazy, Suspense, type ComponentType } from "react"
import { createBrowserRouter, Navigate } from "react-router"

import { RequireAuth } from "@/app/guards/RequireAuth"
import { RequireKyc } from "@/app/guards/RequireKyc"
import { RequireVerifiedEmail } from "@/app/guards/RequireVerifiedEmail"
import { pages } from "@/app/pages"
import { RootLayout } from "@/app/RootLayout"

import { AppShell } from "@/components/layout/AppShell"
import { ForgotPasswordModal } from "@/features/auth/pages/ForgotPasswordModal"
import { LoginModal } from "@/features/auth/pages/LoginModal"
import { ResetPasswordModal } from "@/features/auth/pages/ResetPasswordModal"
import { SignupModal } from "@/features/auth/pages/SignupModal"
import { VerifyEmailModal } from "@/features/auth/pages/VerifyEmailModal"
import { WelcomeModal } from "@/features/auth/pages/WelcomeModal"
import { LandingPage } from "@/features/landing/LandingPage"
import { NotFoundPage } from "@/features/system/NotFoundPage"
import { OnboardingRedirect } from "@/features/onboarding/components/OnboardingRedirect"
import { KYC_RETURN_PATH, LEGACY_KYC_RETURN_PATH } from "@/features/onboarding/didit"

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
          { path: "forgot-password", element: <ForgotPasswordModal /> },
          { path: "reset-password", element: <ResetPasswordModal /> },
          { path: "signup", element: <SignupModal /> },
          { path: "verify-email", element: <VerifyEmailModal /> },
          { path: "welcome", element: <WelcomeModal /> },
        ],
      },
      // Public: opened from an email (never posts by itself) and after an account closes.
      { path: "/notifications/unsubscribe", element: pages.unsubscribe },
      { path: "/account-closed", element: pages.accountClosed },
      // Admin console (FR-29 to FR-33): its own sign-in, session and shell, all lazy-loaded.
      { path: "/admin/login", element: <Navigate to="/admin/sign-in" replace /> },
      { path: "/admin/sign-in", element: admin.signIn },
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
                element: pages.kycLayout,
                children: [
                  { index: true, element: pages.kycIndex },
                  { path: "profile", element: pages.profileStep },
                  { path: "identity", element: pages.identityStep },
                  { path: "liveness", element: pages.livenessStep },
                ],
              },
              {
                // Didit sends people back here; the page syncs with the server and shows the status.
                path: KYC_RETURN_PATH,
                element: pages.kycLayout,
                children: [{ index: true, element: pages.kycReturn }],
              },
              {
                path: LEGACY_KYC_RETURN_PATH,
                element: pages.kycLayout,
                children: [{ index: true, element: pages.kycReturn }],
              },
              // /onboarding resumes at the server's next step.
              { path: "/onboarding", element: <OnboardingRedirect /> },
              { path: "/onboarding/kyc", element: <OnboardingRedirect kyc /> },
              {
                // The setup wizard opens over the dashboard it configures.
                path: "/setup",
                element: (
                  <>
                    {pages.dashboard}
                    {pages.setupWizard}
                  </>
                ),
              },
              { path: "/dashboard", element: pages.dashboard },
              { path: "/transactions", element: pages.transactions },
              { path: "/transactions/:transactionId", element: pages.transactionDetail },
              { path: "/transactions/:transactionId/receipt", element: pages.receipt },
              { path: "/wallet", element: pages.destinations },
              { path: "/wallet/:walletId", element: pages.walletDetail },
              { path: "/wallet/beneficiaries/:beneficiaryId", element: pages.beneficiaryDetail },
              { path: "/split-rules", element: pages.splitRules },
              { path: "/split-rules/:ruleId", element: pages.ruleDetail },
              { path: "/splits", element: pages.splitHistory },
              { path: "/splits/executions/:executionId", element: pages.executionDetail },
              {
                path: "/settings",
                element: pages.settingsLayout,
                children: [
                  { index: true, element: pages.settingsIndex },
                  { path: "profile", element: pages.profileSettings },
                  { path: "verification", element: pages.verificationSettings },
                  { path: "salary-account", element: pages.salaryAccountSettings },
                  { path: "notifications", element: pages.notificationSettings },
                  { path: "security", element: pages.securitySettings },
                  { path: "close-account", element: pages.closeAccount },
                ],
              },
              {
                path: "/salary-account",
                element: (
                  // Open once the user may request an account, so they can request it here.
                  <RequireKyc action="request_salary_account">
                    {pages.salaryAccount}
                  </RequireKyc>
                ),
              },
            ],
          },
        ],
      },
      // Any other address.
      { path: "*", element: <NotFoundPage /> },
    ],
  },
])
