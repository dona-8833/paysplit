import type { ReactNode } from "react"

import { useAdminPageMeta } from "../../lib/page-meta"

/**
 * Admin sign-in, password reset and invite pages (Figma admin "Welcome back!"): the brand in a top
 * bar, the form centred on a white page, and a footer line.
 */
export function AdminAuthLayout({ page, title, description, children }: { page: string; title: string; description?: ReactNode; children: ReactNode }) {
  useAdminPageMeta(page)
  return (
    <div className="flex min-h-screen flex-col bg-[#fafafa] font-inter text-[#171918] [color-scheme:light] sm:p-4">
      <div className="flex min-h-screen flex-1 flex-col bg-[#fff] sm:min-h-[calc(100vh-32px)]">
        <header className="flex h-[59px] shrink-0 items-center gap-[9px] border-b border-[#e4e4e4] px-5 sm:px-7">
          <img src="/images/app/paysplit-icon-30.svg" alt="" width={30} height={30} className="block size-[22px]" />
          <span className="text-base leading-6 font-medium">Paysplit</span>
        </header>
        <main className="flex flex-1 items-center justify-center px-4 py-12">
          <div className="flex w-full max-w-[406px] flex-col gap-6">
            <div className="flex flex-col items-center gap-1 text-center">
              <h1 className="text-2xl leading-8 font-medium text-[#000]">{title}</h1>
              {description && <div className="text-base leading-6 text-[#475467]">{description}</div>}
            </div>
            {children}
          </div>
        </main>
        <footer className="flex h-[59px] shrink-0 items-center border-t border-[#e4e4e4] px-5 text-sm leading-5 text-[#171918] sm:px-7">
          Paysplit {new Date().getFullYear()}
        </footer>
      </div>
    </div>
  )
}
