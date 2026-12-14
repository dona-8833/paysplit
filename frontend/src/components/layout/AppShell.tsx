import { useEffect, useMemo, useState, type ReactNode } from "react"
import { cn } from "cn"
import { Link, NavLink, Outlet, useLocation } from "react-router"
import { ArrowLeftRight, LayoutDashboard, Settings, Split, Wallet, type LucideIcon } from "lucide-react"

import { prefetchPages } from "@/app/pages"
import { useFirstName } from "@/features/auth/hooks"
import { NotificationBell } from "@/features/inbox/components/NotificationBell"
import { UnreadBanner } from "@/features/inbox/components/UnreadBanner"
import { NotificationsPanelContext } from "@/features/inbox/hooks"
import { ClosureBanner } from "@/features/settings/components/ClosureBanner"
import { SystemStatusBanner } from "@/features/system/SystemStatusBanner"
import { TestAccountBanner } from "@/features/demo/TestAccountBanner"
import { Avatar } from "@/components/common/Avatar"
import { ProfileMenu } from "./ProfileMenu"

type NavItem = {
  label: string
  to: string
  /** Extra path prefixes that belong to this section (e.g. onboarding lives under Dashboard). */
  alsoActiveFor?: string[]
  /** Icon shown in the mobile bottom tab bar. */
  icon: LucideIcon
  /** Only in the bottom tab bar: on desktop it's reached from the profile menu. */
  mobileOnly?: boolean
}

const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", to: "/dashboard", alsoActiveFor: ["/kyc", "/setup"], icon: LayoutDashboard },
  { label: "Transactions", to: "/transactions", icon: ArrowLeftRight },
  { label: "Destination", to: "/wallet", icon: Wallet },
  { label: "Split Rules", to: "/split-rules", alsoActiveFor: ["/splits"], icon: Split },
  { label: "Settings", to: "/settings", icon: Settings, mobileOnly: true },
]

/** True when the current path belongs to a nav item's extra sections (e.g. onboarding under Dashboard). */
function useSectionActive() {
  const { pathname } = useLocation()
  return (item: NavItem) => (item.alsoActiveFor ?? []).some((prefix) => pathname.startsWith(prefix))
}

/** Mobile / tablet tab bar pinned to the bottom of the screen; the top bar keeps brand and actions. */
function BottomNav() {
  const sectionActive = useSectionActive()

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-[#e4e4e4] bg-[#fff] pb-[env(safe-area-inset-bottom)] font-inter lg:hidden"
    >
      <ul className="mx-auto grid h-16 max-w-[640px] grid-cols-5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon
          return (
            <li key={item.to} className="flex">
              <NavLink
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    "relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 px-0.5 text-center text-[11px] leading-[14px] whitespace-nowrap text-[#727a90] max-[359px]:text-[10px] max-[359px]:tracking-[-0.2px] transition-colors hover:text-blue-500",
                    (isActive || sectionActive(item)) &&
                      "font-semibold text-blue-500 before:absolute before:top-0 before:h-[3px] before:w-10 before:rounded-b-full before:bg-blue-500",
                  )
                }
              >
                <Icon aria-hidden="true" className="size-[22px]" strokeWidth={1.75} />
                {item.label}
              </NavLink>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

function TopBar() {
  const sectionActive = useSectionActive()
  const [profileOpen, setProfileOpen] = useState(false)
  const firstName = useFirstName()

  return (
    <header className="sticky top-0 z-30 flex h-[63px] w-full shrink-0 items-center justify-between gap-3 overflow-x-auto border-b border-[#e4e4e4] bg-[#fff] px-4 font-inter md:px-9">
      <Link to="/dashboard" className="flex w-auto shrink-0 items-center gap-[9px] lg:w-[216px]">
        <img src="/images/app/paysplit-icon-30.svg" alt="" width={30} height={30} className="block size-[30px]" />
        <span className="text-base font-medium whitespace-nowrap text-[#171918]">Paysplit</span>
      </Link>

      <nav aria-label="Primary" className="hidden h-[62px] shrink-0 items-stretch justify-center border-b border-[#e2e3de] lg:flex">
        {NAV_ITEMS.filter((item) => !item.mobileOnly).map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              cn(
                "flex items-center border-b-4 border-transparent px-3 pt-1 text-sm whitespace-nowrap text-[#171918] transition-colors hover:text-blue-500",
                (isActive || sectionActive(item)) && "border-blue-500 font-semibold hover:text-[#171918]",
              )
            }
          >
            {item.label}
          </NavLink>
        ))}
      </nav>

      <div className="flex shrink-0 items-center justify-end gap-2 sm:gap-3 lg:w-[216px]">
        <button
          type="button"
          aria-label="Search"
          className="flex size-10 items-center justify-center rounded-[12px] border border-[#e4e4e4] hover:bg-[#f5f5f5]"
        >
          <img src="/images/app/search.svg" alt="" width={20} height={20} className="block size-5" />
        </button>
        <NotificationBell />
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={profileOpen}
          aria-label={firstName ? `Profile menu for ${firstName}` : "Profile menu"}
          onClick={() => setProfileOpen(true)}
          className="flex h-10 items-center gap-2 rounded-[12px] border border-[#e4e4e4] px-2 text-sm text-[#171918] hover:bg-[#f5f5f5] min-[400px]:px-3"
        >
          <Avatar size={23} />
          {firstName && <span className="hidden min-[400px]:inline">{firstName}</span>}
        </button>
        <ProfileMenu open={profileOpen} onClose={() => setProfileOpen(false)} />
      </div>
    </header>
  )
}

type Crumb = { label: string; to?: string }

type PageHeaderProps = {
  title: string
  breadcrumbs?: Crumb[]
  actions?: ReactNode
  /** A line under the breadcrumbs, e.g. the next expected split. */
  description?: ReactNode
}

/** Page title with breadcrumbs (Figma "Overview" / "Welcome and actions"). */
export function PageHeader({ title, breadcrumbs = [], actions, description }: PageHeaderProps) {
  return (
    <div className="flex w-full flex-wrap items-center justify-between gap-4 px-4 py-5 md:px-9">
      <div className="flex flex-col gap-2">
        <h1 className="font-arimo text-2xl leading-8 tracking-[0.12px] text-[#000]">{title}</h1>
        {breadcrumbs.length > 0 && (
          <nav aria-label="Breadcrumb">
            <ol className="flex items-center gap-2 font-inter text-sm leading-5 tracking-[0.07px] whitespace-nowrap">
              {breadcrumbs.map(({ label, to }, index) => (
                <li key={label} className="flex items-center gap-2">
                  {index > 0 && (
                    <span aria-hidden="true" className="font-medium text-[#bec2cc]">
                      /
                    </span>
                  )}
                  {to ? (
                    <Link to={to} className="font-medium text-blue-500 hover:underline">
                      {label}
                    </Link>
                  ) : (
                    <span aria-current="page" className="text-[#727a90]">
                      {label}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </nav>
        )}
        {description}
      </div>
      {actions}
    </div>
  )
}

/** Signed-in application layout: light surface, sticky top navigation, routed page content. */
export function AppShell() {
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  // Signed in: load the other pages in the background so moving between them is instant.
  useEffect(() => prefetchPages(), [])
  const notificationsPanel = useMemo(
    () => ({ open: notificationsOpen, setOpen: setNotificationsOpen }),
    [notificationsOpen],
  )
  return (
    <NotificationsPanelContext.Provider value={notificationsPanel}>
      <div className="flex min-h-screen flex-col bg-[#fbfdff] font-inter text-[#171918] [color-scheme:light]">
        <TopBar />
        <TestAccountBanner />
        <ClosureBanner />
        <SystemStatusBanner />
        <UnreadBanner />
        <main className="flex w-full flex-1 flex-col items-center pb-[calc(104px+env(safe-area-inset-bottom))] lg:pb-10">
          <Outlet />
        </main>
        <BottomNav />
      </div>
    </NotificationsPanelContext.Provider>
  )
}
