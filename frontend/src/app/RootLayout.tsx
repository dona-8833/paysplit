import { Outlet } from "react-router"

import { Toaster } from "@/components/ui/toaster"

/** Top of the route tree: every page, plus toasts (which need the router for their links). */
export function RootLayout() {
  return (
    <>
      <Outlet />
      <Toaster />
    </>
  )
}
