import { createBrowserRouter, Navigate } from "react-router"

import { AppShell } from "@/components/layout/AppShell"
import { BeneficiaryDetailPage } from "@/features/destinations/BeneficiaryDetailPage"
import { DestinationsPage } from "@/features/destinations/DestinationsPage"
import { WalletDetailPage } from "@/features/destinations/WalletDetailPage"
import { DashboardPage } from "@/features/dashboard/DashboardPage"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { SplitRulesPage } from "@/features/split-rules/SplitRulesPage"
import { TransactionsPage } from "@/features/transactions/TransactionsPage"
import { LoginModal } from "@/features/auth/pages/LoginModal"
import { SignupModal } from "@/features/auth/pages/SignupModal"
import { VerifyEmailModal } from "@/features/auth/pages/VerifyEmailModal"
import { WelcomeModal } from "@/features/auth/pages/WelcomeModal"
import { LandingPage } from "@/features/landing/LandingPage"
import { KycLayout } from "@/features/onboarding/components/KycLayout"
import { IdentityStep } from "@/features/onboarding/pages/IdentityStep"
import { LivenessStep } from "@/features/onboarding/pages/LivenessStep"
import { ProfileBasicsStep } from "@/features/onboarding/pages/ProfileBasicsStep"
import { VerifyIdStep } from "@/features/onboarding/pages/VerifyIdStep"
import { SetupWizard } from "@/features/onboarding/setup/SetupWizard"

export const router = createBrowserRouter([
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
        path: "/kyc",
        element: <KycLayout />,
        children: [
          { index: true, element: <Navigate to="profile" replace /> },
          { path: "profile", element: <ProfileBasicsStep /> },
          { path: "identity", element: <IdentityStep /> },
          { path: "identity/verify", element: <VerifyIdStep /> },
          { path: "liveness", element: <LivenessStep /> },
        ],
      },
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
      { path: "/wallet", element: <DestinationsPage /> },
      { path: "/wallet/:walletId", element: <WalletDetailPage /> },
      { path: "/wallet/beneficiaries/:beneficiaryId", element: <BeneficiaryDetailPage /> },
      { path: "/split-rules", element: <SplitRulesPage /> },
      { path: "/settings", element: <SettingsPage /> },
    ],
  },
])
