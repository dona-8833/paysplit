import type { ReactNode } from "react"
import { Link } from "react-router"
import { cn } from "cn"

import { useAdminPageMeta } from "../../lib/page-meta"

type Crumb = { label: string; to?: string }

/** Figma admin page head: the title ("Users" unless given) and the breadcrumb under it. */
export function UsersHeader({ crumbs, metaTitle, title = "Users" }: { crumbs: Crumb[]; metaTitle: string; title?: string }) {
  useAdminPageMeta(metaTitle)
  return (
    <div className="flex flex-col gap-2 pb-8 sm:pb-10">
      <h1 className="text-2xl leading-8 font-normal text-[#000]">{title}</h1>
      <nav aria-label="Breadcrumb">
        <ol className="flex flex-wrap items-center gap-2 text-sm leading-5 text-[#555653]">
          {crumbs.map((crumb, index) => (
            <li key={`${crumb.label}-${index}`} className="flex min-w-0 items-center gap-2">
              {index > 0 && <span aria-hidden="true" className="text-[#b5b5b5]">/</span>}
              {crumb.to ? (
                <Link to={crumb.to} className="text-blue-500 hover:underline">
                  {crumb.label}
                </Link>
              ) : (
                <span aria-current="page" className="truncate">
                  {crumb.label}
                </span>
              )}
            </li>
          ))}
        </ol>
      </nav>
    </div>
  )
}

/** The white rounded frame the design puts around each tab's tables and cards. */
export function Frame({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("rounded-[24px] sm:border sm:border-[#ececec] sm:bg-[#fff] sm:p-[15px]", className)}>{children}</div>
  )
}
