import { cn } from "cn"
import { ChevronRight } from "lucide-react"
import { NavLink } from "react-router"

import { SETTINGS_SECTIONS, settingsPath } from "../sections"

type SettingsNavProps = {
  /** "sidebar": the desktop left nav. "list": the mobile settings page, with a line about each section. */
  variant?: "sidebar" | "list"
  className?: string
}

/** Links to each settings section; the current one is marked for screen readers too (aria-current). */
export function SettingsNav({ variant = "sidebar", className }: SettingsNavProps) {
  const list = variant === "list"
  return (
    <nav aria-label="Settings" className={cn("rounded-[24px] border border-[#e4e4e4] bg-[#f9f9f9] p-2", className)}>
      <ul className="flex flex-col gap-1">
        {SETTINGS_SECTIONS.map(({ key, label, description, icon: Icon }) => (
          <li key={key}>
            <NavLink
              to={settingsPath(key)}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 rounded-[16px] px-4 font-inter text-[#171918] transition-colors outline-none",
                  "hover:bg-[#fff] focus-visible:ring-3 focus-visible:ring-blue-500/40",
                  list ? "min-h-[68px] py-3" : "min-h-12 py-2",
                  isActive && !list && "bg-[#fff] font-semibold text-blue-500 shadow-ui-xs",
                  key === "close-account" && !isActive && "text-[#b42318]",
                )
              }
            >
              <Icon aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.75} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-base leading-6">{label}</span>
                {list && <span className="text-sm leading-5 font-normal text-[#727272]">{description}</span>}
              </span>
              <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-[#a0a0a0]" />
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}
