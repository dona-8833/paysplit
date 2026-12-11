import { createBrowserRouter } from "react-router"

import { RequireAuth } from "@/app/guards/RequireAuth"
import { RequireKyc } from "@/app/guards/RequireKyc"
import { RequireVerifiedEmail } from "@/app/guards/RequireVerifiedEmail"
import { RootLayout } from "@/app/RootLayout"

import { AdminShell } from "@/components/layout/AdminShell"
import { AppShell } from "@/components/layout/AppShell"
import { RequireAdmin } from "@/features/admin/guards"
import { AdminLoginPage } from "@/features/admin/pages/AdminLoginPage"
import { AdminOverviewPage } from "@/features/admin/pages/AdminOverviewPage"
import { AdminSettingsPage } from "@/features/admin/pages/AdminSettingsPage"
import { AdminUserDetailPage } from "@/features/admin/pages/AdminUserDetailPage"
import { AdminUsersPage } from "@/features/admin/pages/AdminUsersPage"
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
      // Admin console: its own sign-in and shell; every page needs an admin role (GET /admin/me).
      { path: "/admin/login", element: <AdminLoginPage /> },
      {
        element: <RequireAdmin />,
        children: [
          {
            path: "/admin",
            element: <AdminShell />,
            children: [
              { index: true, element: <AdminOverviewPage /> },
              { path: "users", element: <AdminUsersPage /> },
              { path: "users/:userId", element: <AdminUserDetailPage /> },
              { path: "settings", element: <AdminSettingsPage /> },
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
