import { Link } from "react-router"
import { cn } from "cn"

import { buttonVariants } from "@/components/ui/button-variants"
import { useAccessToken } from "@/features/auth/hooks"

/** Any address the app doesn't have (the router's catch-all route). */
export function NotFoundPage() {
  const signedIn = Boolean(useAccessToken())
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-[#f5f6fa] px-6 py-12 text-center font-inter text-[#171918]">
      <img src="/images/app/paysplit-icon-30.svg" alt="PaySplit" width={30} height={30} className="mb-8 size-[30px]" />
      <p className="text-sm font-medium tracking-wide text-blue-500">404</p>
      <h1 className="mt-2 text-[32px] leading-[40px] font-semibold">Page not found</h1>
      <p className="mt-3 max-w-[420px] text-base leading-6 text-[#555653]">
        The page you&apos;re looking for doesn&apos;t exist or has moved. Check the address, or head back.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Link to={signedIn ? "/dashboard" : "/"} className={cn(buttonVariants({ size: "lg" }), "h-11 px-5 text-base")}>
          {signedIn ? "Go to dashboard" : "Go to home page"}
        </Link>
        <button type="button" onClick={() => window.history.back()} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-11 px-5 text-base")}>
          Go back
        </button>
      </div>
    </main>
  )
}
