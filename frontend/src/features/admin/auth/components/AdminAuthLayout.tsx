import type { ReactNode } from "react"

import { useAdminPageMeta } from "../../lib/page-meta"

/** The AuthLayout variant for the admin console: a dark "PaySplit Admin" band over one card. */
export function AdminAuthLayout({ page, title, description, children }: { page: string; title: string; description?: ReactNode; children: ReactNode }) {
  useAdminPageMeta(page)
  return (
    <div className="flex min-h-screen flex-col items-center bg-[#f4f6f8] font-inter text-[#171918] [color-scheme:light]">
      <header className="flex h-16 w-full items-center justify-center gap-2 bg-[#102d40] text-[#fff]">
        <img src="/images/app/paysplit-icon-30.svg" alt="" width={28} height={28} className="block size-7" />
        <span className="text-base font-semibold">PaySplit Admin</span>
      </header>
      <main className="mt-10 mb-10 flex w-[calc(100%-2rem)] max-w-[460px] flex-col gap-5 rounded-[24px] border border-[#e4e4e4] bg-[#fff] p-6 shadow-ui-xs sm:p-8">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl leading-8 font-semibold">{title}</h1>
          {description && <div className="text-sm leading-5 text-[#555653]">{description}</div>}
        </div>
        {children}
      </main>
    </div>
  )
}
