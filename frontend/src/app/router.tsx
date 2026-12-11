import { createBrowserRouter } from "react-router"

import { RequireAuth } from "@/app/guards/RequireAuth"
import { RequireKyc } from "@/app/guards/RequireKyc"
import { RequireVerifiedEmail } from "@/app/guards/RequireVerifiedEmail"
import { RootLayout } from "@/app/RootLayout"

import { AppShell } from "@/components/layout/AppShell"
import { BeneficiaryDetailPage } from "@/features/destinations/BeneficiaryDetailPage"
import { DestinationsPage } from "@/features/destinations/DestinationsPage"
import { WalletDetailPage } from "@/features/destinations/WalletDetailPage"
import { DashboardPage } from "@/features/dashboard/DashboardPage"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { RuleDetailPage } from "@/features/split-rules/RuleDetailPage"
import { SplitRulesPage } from "@/features/split-rules/SplitRulesPage"
import { ExecutionDetailPage } from "@/features/splits/ExecutionDetailPage"
import { SplitHistoryPage } from "@/features/splits/SplitHistoryPage"
import { ComingSoon } from "@/components/common/ComingSoon"
import { TransactionsPage } from "@/features/transactions/TransactionsPage"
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
              // FR-22/23 placeholders, so links from split details already resolve.
              { path: "/transactions/:transactionId", element: <ComingSoon title="Transaction details" /> },
              { path: "/transactions/:transactionId/receipt", element: <ComingSoon title="Receipt" /> },
              { path: "/wallet", element: <DestinationsPage /> },
              { path: "/wallet/:walletId", element: <WalletDetailPage /> },
              { path: "/wallet/beneficiaries/:beneficiaryId", element: <BeneficiaryDetailPage /> },
              { path: "/split-rules", element: <SplitRulesPage /> },
              { path: "/split-rules/:ruleId", element: <RuleDetailPage /> },
              { path: "/splits", element: <SplitHistoryPage /> },
              { path: "/splits/executions/:executionId", element: <ExecutionDetailPage /> },
              { path: "/settings", element: <SettingsPage /> },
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
