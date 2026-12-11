import { Outlet } from "react-router"

import { Toaster } from "@/components/ui/toaster"
import { StepUpProvider } from "@/features/auth/step-up/StepUpProvider"

/**
 * Top of the route tree: every page, plus toasts (which need the router for their links) and the
 * "Confirm it's you" step-up prompt any protected request can raise.
 */
export function RootLayout() {
  return (
    <StepUpProvider>
      <Outlet />
      <Toaster />
    </StepUpProvider>
  )
}
