/** Outlined chip naming a split category, e.g. "Savings" or "Food & Drinks". */
export function CategoryTag({ children }: { children: string }) {
  return (
    <span className="inline-flex h-[26px] items-center rounded-[8px] border border-[#e4e4e4] bg-[#f9f9f9] px-3 text-sm leading-5 whitespace-nowrap text-[#171918]">
      {children}
    </span>
  )
}
