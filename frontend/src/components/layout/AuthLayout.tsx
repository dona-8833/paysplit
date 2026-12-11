import type { ReactNode } from "react"
import { Link } from "react-router"

type AuthLayoutProps = {
  children: ReactNode
}

/** Minimal public page: the brand, then one centred card (unsubscribe, account closed). */
export function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <div className="flex min-h-screen flex-col items-center bg-[#fbfdff] px-4 py-10 font-inter text-[#171918] [color-scheme:light]">
      <Link to="/" className="mb-8 flex items-center gap-[9px]">
        <img src="/images/app/paysplit-icon-30.svg" alt="" width={30} height={30} className="block size-[30px]" />
        <span className="text-base font-medium">Paysplit</span>
      </Link>
      <main className="flex w-full max-w-[480px] flex-col gap-4 rounded-[24px] border border-[#e4e4e4] bg-[#fff] p-6 shadow-ui-xs">
        {children}
      </main>
    </div>
  )
}
