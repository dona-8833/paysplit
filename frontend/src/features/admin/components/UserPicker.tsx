import { useId, useState } from "react"
import { cn } from "cn"

import { useDebouncedValue } from "../lib/debounce"
import { useUserSearch } from "../users/hooks"
import type { AdminUserRow } from "../users/schemas"

type UserPickerProps = {
  label: string
  /** Pay-ins: users who can't receive one are listed, disabled, with their reason. */
  eligibleOnly?: boolean
  onSelect: (user: AdminUserRow) => void
  selected?: { id: string; name: string } | null
  onClear?: () => void
}

/** Search-as-you-type over GET /admin/users?q (300 ms, 2+ characters). */
export function UserPicker({ label, eligibleOnly = false, onSelect, selected, onClear }: UserPickerProps) {
  const id = useId()
  const [text, setText] = useState("")
  const q = useDebouncedValue(text, 300)
  const search = useUserSearch(q)
  const results = search.data?.items ?? []

  if (selected) {
    return (
      <div className="flex flex-col gap-1">
        <span className="text-xs font-medium text-[#555653]">{label}</span>
        <span className="flex h-10 items-center gap-2 rounded-[10px] border border-[#d0d5dd] bg-[#f9fafb] px-3 text-sm">
          {selected.name}
          {onClear && (
            <button type="button" onClick={onClear} className="text-blue-500 hover:underline" aria-label={`Clear ${label.toLowerCase()}`}>
              Clear
            </button>
          )}
        </span>
      </div>
    )
  }

  return (
    <div className="relative flex min-w-[240px] flex-col gap-1">
      <label htmlFor={id} className="text-xs font-medium text-[#555653]">
        {label}
      </label>
      <input
        id={id}
        type="search"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="Name or email"
        autoComplete="off"
        aria-describedby={`${id}-hint`}
        className="h-10 rounded-[10px] border border-[#d0d5dd] bg-[#fff] px-3 text-sm outline-none focus:border-blue-500 focus:ring-3 focus:ring-blue-500/20"
      />
      <p id={`${id}-hint`} className="sr-only">
        Type at least 2 characters to search.
      </p>
      {q.trim().length >= 2 && (
        <div className="z-20 mt-1 w-full rounded-[12px] border border-[#e4e4e4] bg-[#fff] p-1 shadow-ui-xl md:absolute md:top-full">
          {search.isPending ? (
            <p role="status" className="p-2 text-sm text-[#555653]">
              Searching…
            </p>
          ) : search.isError ? (
            <p role="alert" className="p-2 text-sm text-[#a03d3d]">
              We couldn&apos;t search users. Try again.
            </p>
          ) : results.length === 0 ? (
            <p role="status" className="p-2 text-sm text-[#555653]">
              No users match &ldquo;{q.trim()}&rdquo;.
            </p>
          ) : (
            <ul aria-label={`${label} results`} className="flex max-h-72 flex-col overflow-y-auto">
              {results.map((user) => {
                const blocked = eligibleOnly && !user.payin.eligible
                return (
                  <li key={user.id}>
                    <button
                      type="button"
                      disabled={blocked}
                      onClick={() => {
                        setText("")
                        onSelect(user)
                      }}
                      className={cn(
                        "flex w-full flex-col items-start rounded-[8px] px-3 py-2 text-left text-sm",
                        blocked ? "cursor-not-allowed opacity-70" : "hover:bg-[#f2f4f7]",
                      )}
                    >
                      <span className="font-medium text-[#171918]">{user.full_name}</span>
                      <span className="text-xs text-[#555653]">{user.email}</span>
                      {blocked && <span className="text-xs text-[#8a5a12]">Not eligible: {user.payin.reason ?? "can't receive a pay-in"}</span>}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
