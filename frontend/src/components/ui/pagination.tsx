import { cn } from "cn"

import { useMediaQuery } from "@/hooks/useMediaQuery"
import { compactPageItems, pageItems } from "@/lib/pagination"

type PaginationProps = {
  page: number
  pageCount: number
  onPageChange: (page: number) => void
  className?: string
}

/** Numbered page buttons with previous / next arrows (Figma table footer). */
export function Pagination({ page, pageCount, onPageChange, className }: PaginationProps) {
  // Seven page buttons and two arrows don't fit phones under 380px; there it shows first, current and last.
  const narrow = useMediaQuery("(max-width: 379px)", false)
  if (pageCount <= 1) return null

  return (
    <nav aria-label="Pagination" className={cn("flex items-center gap-1 min-[380px]:gap-3", className)}>
      <button
        type="button"
        aria-label="Previous page"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
        className="flex size-8 items-center justify-center rounded-full bg-[#f9f9f9] transition-colors enabled:hover:bg-[#ececec] disabled:cursor-not-allowed"
      >
        <img src="/images/transactions/page-prev.svg" alt="" width={16} height={16} className="block size-4" />
      </button>
      <ol className="flex items-center gap-0">
        {(narrow ? compactPageItems : pageItems)(page, pageCount).map((item) =>
          typeof item === "number" ? (
            <li key={item}>
              <button
                type="button"
                aria-label={`Page ${item}`}
                aria-current={item === page ? "page" : undefined}
                onClick={() => onPageChange(item)}
                className={cn(
                  "flex size-[33px] items-center justify-center rounded-full text-xs leading-[15px] font-medium transition-colors",
                  item === page ? "bg-[#000] text-[#fff]" : "text-[#000] hover:bg-[#f2f2f2]",
                )}
              >
                {item}
              </button>
            </li>
          ) : (
            <li key={item} aria-hidden="true" className="flex size-[33px] items-center justify-center text-xs text-[#000]">
              …
            </li>
          ),
        )}
      </ol>
      <button
        type="button"
        aria-label="Next page"
        disabled={page >= pageCount}
        onClick={() => onPageChange(page + 1)}
        className="flex size-8 items-center justify-center rounded-full border border-[#f2f2f2] bg-[#f2f2f2] transition-colors enabled:hover:bg-[#e4e4e4] disabled:cursor-not-allowed disabled:opacity-40"
      >
        <img src="/images/transactions/page-next.svg" alt="" width={16} height={16} className="block size-4" />
      </button>
    </nav>
  )
}
