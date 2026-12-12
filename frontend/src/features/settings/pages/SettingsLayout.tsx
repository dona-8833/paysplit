import { useEffect } from "react"
import { ChevronLeft } from "lucide-react"
import { Link, Navigate, Outlet, useLocation } from "react-router"
import { cn } from "cn"

import { PageHeader } from "@/components/layout/AppShell"
import { DESKTOP_QUERY, useMediaQuery } from "@/hooks/useMediaQuery"

import { ProfileCard } from "../components/ProfileCard"
import { SettingsNav } from "../components/SettingsNav"
import { SETTINGS_SECTIONS, settingsPath } from "../sections"

const TITLE = "Profile & Setting"

/** /settings/*: profile card and section nav on the left (desktop), the open section on the right. */
export function SettingsLayout() {
  const { pathname, hash } = useLocation()
  const section = SETTINGS_SECTIONS.find((entry) => pathname.startsWith(settingsPath(entry.key)))
  // The profile page lays out its own two columns (Figma "Profile & Setting").
  const profilePage = section?.key === "profile"

  // In-app links such as /settings/salary-account#salary-schedule open at that part of the section.
  useEffect(() => {
    if (!hash) return
    document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView?.({ block: "start" })
  }, [pathname, hash])

  return (
    <div className="flex w-full max-w-[1440px] flex-col">
      <PageHeader
        title={TITLE}
        breadcrumbs={[
          { label: "Dashboard", to: "/dashboard" },
          ...(profilePage
            ? [{ label: TITLE }]
            : [section ? { label: "Settings", to: "/settings" } : { label: "Settings" }, ...(section ? [{ label: section.label }] : [])]),
        ]}
      />
      <div className="px-2 md:px-5">
        <div
          className={cn(
            "grid grid-cols-[minmax(0,1fr)] items-start gap-4 rounded-[32px] border border-[#e4e4e4] bg-[#fff] p-2 md:p-[15px]",
            !profilePage && "lg:grid-cols-[340px_minmax(0,1fr)]",
          )}
        >
          {!profilePage && <aside className="hidden min-w-0 flex-col gap-[9px] lg:flex">
            <ProfileCard />
            <SettingsNav />
          </aside>}
          <div className="flex min-w-0 flex-col gap-2">
            {section && (
              <Link
                to="/settings"
                className="flex w-fit items-center gap-1 rounded-[8px] px-2 py-1 font-inter text-sm leading-5 font-medium text-blue-500 hover:underline lg:hidden"
              >
                <ChevronLeft aria-hidden="true" className="size-4" />
                All settings
              </Link>
            )}
            <Outlet />
          </div>
        </div>
      </div>
    </div>
  )
}

/** /settings: the profile section on desktop; on phones, the list of sections to open. */
export function SettingsIndexPage() {
  const desktop = useMediaQuery(DESKTOP_QUERY)
  const { hash } = useLocation()
  // Old links like /settings#salary-schedule still land on the right section.
  if (hash === "#salary-schedule") return <Navigate to={`${settingsPath("salary-account")}#salary-schedule`} replace />
  if (desktop) return <Navigate to={settingsPath("profile")} replace />
  return (
    <div className="flex flex-col gap-[9px]">
      <ProfileCard />
      <SettingsNav variant="list" />
    </div>
  )
}
