import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowDownToLine, Bell, ChevronRight, LayoutDashboard, LogOut, Menu, Search, Settings, Users, Wallet, X } from "lucide-react"
import { Dialog, DropdownMenu, Popover } from "radix-ui"
import { Link, NavLink, Outlet } from "react-router"
import { cn } from "cn"

import { EnvironmentBadge } from "@/features/admin/components/AdminUi"
import { useAdminMe } from "@/features/admin/auth/hooks"
import type { Permission } from "@/features/admin/auth/schemas"
import { useAdminToken } from "@/features/admin/lib/admin-api-client"
import { signOutAdmin } from "@/features/admin/lib/admin-session"
import { useDebouncedValue } from "@/features/admin/lib/debounce"
import { adminKeys } from "@/features/admin/lib/keys"
import { userPath } from "@/features/admin/lib/paths"
import { usePermission } from "@/features/admin/lib/permissions"
import { getOverview } from "@/features/admin/overview/api"
import { useEnvironmentLabel } from "@/features/admin/overview/hooks"
import { useUserSearch } from "@/features/admin/users/hooks"

type NavItem = { label: string; to: string; end?: boolean; icon: typeof Users; permission: Permission }

/** The tabs in the header (Figma "Admin Dashboard"). */
const TABS: NavItem[] = [
  { label: "Overview", to: "/admin", end: true, icon: LayoutDashboard, permission: "overview_read" },
  { label: "Manage Users", to: "/admin/users", icon: Users, permission: "users_read" },
  { label: "Settings", to: "/admin/settings", icon: Settings, permission: "self_manage" },
]

/** Pages the tabs don't show: in the profile menu, and in the phone menu with the tabs. */
const MORE: NavItem[] = [
  { label: "Salary payments", to: "/admin/salary-payments", icon: Wallet, permission: "salary_payments_read" },
  { label: "Pay-ins", to: "/admin/payins", icon: ArrowDownToLine, permission: "payins_read" },
  // Operations (later batch): reconciliation, webhooks, payout retries.
]

function usePermitted(items: NavItem[]) {
  const permissions = useAdminMe().data?.permissions ?? []
  return items.filter((item) => permissions.includes(item.permission))
}

/** The phone menu: every page as a list. */
function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const items = usePermitted([...TABS, ...MORE])
  return (
    <ul className="flex flex-col gap-1">
      {items.map((item) => (
        <li key={item.to}>
          <NavLink
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                "flex h-10 items-center gap-3 rounded-[10px] px-3 text-sm text-[#344054] transition-colors hover:bg-[#eef2f6]",
                isActive && "bg-[#eaf6ff] font-medium text-[#1d5f8b] hover:bg-[#eaf6ff]",
              )
            }
          >
            <item.icon aria-hidden="true" className="size-[18px]" />
            {item.label}
          </NavLink>
        </li>
      ))}
    </ul>
  )
}

/** The header tabs, underlined in blue when on that page. */
function Tabs() {
  const items = usePermitted(TABS)
  return (
    <nav aria-label="Admin" className="hidden h-full md:block">
      <ul className="flex h-full items-stretch gap-1">
        {items.map((item) => (
          <li key={item.to} className="flex">
            <NavLink
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  "relative flex items-center px-3 text-[15px] leading-5 whitespace-nowrap text-[#171918] outline-none hover:text-blue-600 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-inset",
                  isActive && "font-semibold after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:rounded-t-[2px] after:bg-blue-500",
                )
              }
            >
              {item.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}

const headerButton =
  "relative flex size-10 shrink-0 items-center justify-center rounded-[12px] border border-[#e4e4e4] bg-[#fff] text-[#171918] outline-none hover:bg-[#f7f8fa] focus-visible:ring-2 focus-visible:ring-blue-500"

/** Search button: find a customer by name or email and open them. */
function UserSearch() {
  const allowed = usePermission("users_read")
  const [open, setOpen] = useState(false)
  const [text, setText] = useState("")
  const q = useDebouncedValue(text.trim())
  const results = useUserSearch(open ? q : "")
  if (!allowed) return null
  const rows = results.data?.items ?? []
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setText("")
      }}
    >
      <Dialog.Trigger className={headerButton} aria-label="Search users">
        <Search aria-hidden="true" className="size-5" />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[rgb(0_0_0/30%)]" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed top-20 left-1/2 z-50 flex w-[calc(100vw-32px)] max-w-[520px] -translate-x-1/2 flex-col overflow-hidden rounded-[16px] outline-none bg-[#fff] font-inter text-[#171918] shadow-ui-xl"
        >
          <Dialog.Title className="sr-only">Search users</Dialog.Title>
          <label className="flex h-14 items-center gap-3 border-b border-[#ececec] px-4">
            <Search aria-hidden="true" className="size-5 shrink-0 text-[#8a8a8a]" />
            <span className="sr-only">Name or email</span>
            <input
              autoFocus
              type="search"
              value={text}
              maxLength={100}
              onChange={(event) => setText(event.target.value)}
              placeholder="Search users by name or email"
              className="w-full min-w-0 bg-transparent text-base outline-none placeholder:text-[#8a8a8a] [&::-webkit-search-cancel-button]:hidden"
            />
          </label>
          <div className="max-h-[360px] overflow-y-auto p-2 text-sm">
            {q.length < 2 ? (
              <p className="px-2 py-3 text-[#555653]">Type at least 2 characters.</p>
            ) : results.isPending ? (
              <p role="status" className="px-2 py-3 text-[#555653]">
                Searching…
              </p>
            ) : results.isError ? (
              <p role="alert" className="px-2 py-3 text-[#a03d3d]">
                Search didn't work. Try again.
              </p>
            ) : rows.length === 0 ? (
              <p className="px-2 py-3 text-[#555653]">No users match “{q}”.</p>
            ) : (
              <ul aria-label="Matching users">
                {rows.map((user) => (
                  <li key={user.id}>
                    <Link
                      to={userPath(user.id)}
                      onClick={() => setOpen(false)}
                      className="flex flex-col rounded-[10px] px-3 py-2 outline-none hover:bg-[#f2f4f7] focus-visible:bg-[#f2f4f7]"
                    >
                      <span className="text-[#171918]">{user.full_name}</span>
                      <span className="text-xs text-[#8a8a8a]">{user.email}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** Bell: what is waiting on an admin (ID reviews, unpaid pay-in runs), from the overview counts. */
function Alerts() {
  const allowed = usePermission("overview_read")
  const token = useAdminToken()
  const overview = useQuery({ queryKey: adminKeys.overview, queryFn: getOverview, enabled: allowed && Boolean(token) })
  if (!allowed) return null
  const reviews = overview.data?.users.by_kyc_status.pending_review ?? 0
  const runs = overview.data?.payins.open_runs ?? 0
  const items = [
    reviews > 0 && { to: "/admin/users?kyc_status=pending_review", text: `${reviews} ${reviews === 1 ? "user is" : "users are"} waiting for ID review` },
    runs > 0 && { to: "/admin/payins?status=awaiting_payment", text: `${runs} pay-in ${runs === 1 ? "run is" : "runs are"} waiting for payment` },
  ].filter(Boolean) as { to: string; text: string }[]
  return (
    <Popover.Root>
      <Popover.Trigger className={headerButton} aria-label={items.length ? `Alerts, ${items.length} need attention` : "Alerts"}>
        <Bell aria-hidden="true" className="size-5" />
        {items.length > 0 && <span aria-hidden="true" className="absolute top-2 right-2.5 size-2 rounded-full bg-[#e5484d] ring-2 ring-[#fff]" />}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          className="z-50 w-[min(320px,calc(100vw-32px))] rounded-[16px] outline-none border border-[#e4e4e4] bg-[#fff] p-2 font-inter text-sm text-[#171918] shadow-ui-xl"
        >
          <p className="px-2 pt-1 pb-2 font-medium">Needs attention</p>
          {items.length === 0 ? (
            <p className="px-2 pb-2 text-[#555653]">Nothing is waiting on you.</p>
          ) : (
            <ul>
              {items.map((item) => (
                <li key={item.to}>
                  <Popover.Close asChild>
                    <Link to={item.to} className="flex items-center justify-between gap-2 rounded-[10px] px-2 py-2.5 hover:bg-[#f2f4f7]">
                      {item.text}
                      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-[#8a8a8a]" />
                    </Link>
                  </Popover.Close>
                </li>
              ))}
            </ul>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

function AccountMenu() {
  const me = useAdminMe().data
  const more = usePermitted(MORE)
  const queryClient = useQueryClient()
  if (!me) return null
  const name = `${me.first_name} ${me.last_name}`.trim()
  const item = "flex h-9 items-center gap-2 rounded-[8px] px-3 outline-none data-[highlighted]:bg-[#f2f4f7]"
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className="flex h-10 shrink-0 items-center gap-2 rounded-[12px] border border-[#e4e4e4] bg-[#fff] px-1.5 text-left text-[15px] text-[#171918] outline-none hover:bg-[#f7f8fa] focus-visible:ring-2 focus-visible:ring-blue-500 sm:pr-3">
        <span aria-hidden="true" className="flex size-7 items-center justify-center rounded-full bg-[#eaf6ff] text-[11px] font-semibold text-[#1d5f8b]">
          {(me.first_name[0] ?? "") + (me.last_name[0] ?? "")}
        </span>
        <span aria-hidden="true" className="hidden max-w-[120px] truncate sm:block">
          {me.first_name}
        </span>
        <span className="sr-only">
          {name}, {me.role_label}
        </span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={6} className="z-50 min-w-[220px] rounded-[12px] border border-[#e4e4e4] bg-[#fff] p-1 font-inter text-sm text-[#171918] shadow-ui-xl">
          <DropdownMenu.Label className="flex flex-col px-3 py-2">
            <span className="font-medium">{name}</span>
            <span className="text-xs text-[#555653]">{me.role_label}</span>
            <span className="truncate text-xs text-[#555653]">{me.email}</span>
          </DropdownMenu.Label>
          <DropdownMenu.Separator className="my-1 h-px bg-[#ececec]" />
          {more.map((page) => (
            <DropdownMenu.Item key={page.to} asChild>
              <Link to={page.to} className={item}>
                <page.icon aria-hidden="true" className="size-4" /> {page.label}
              </Link>
            </DropdownMenu.Item>
          ))}
          <DropdownMenu.Item asChild>
            <Link to="/admin/settings" className={item}>
              <Settings aria-hidden="true" className="size-4" /> Settings
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="my-1 h-px bg-[#ececec]" />
          <DropdownMenu.Item
            onSelect={() => void signOutAdmin(queryClient, "signed_out")}
            className="flex h-9 cursor-pointer items-center gap-2 rounded-[8px] px-3 text-[#a03d3d] outline-none data-[highlighted]:bg-[#fdf2f2]"
          >
            <LogOut aria-hidden="true" className="size-4" /> Sign out
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

/**
 * The admin console layout (FR-29, Figma "Admin Dashboard"): a white header with the brand, the
 * page tabs, search, alerts and the admin's menu; the environment badge; a phone menu below md;
 * a skip link.
 */
export function AdminShell() {
  const environment = useEnvironmentLabel()
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <div className="flex min-h-screen flex-col bg-[#fafcff] font-inter text-[#171918] [color-scheme:light]">
      <a
        href="#admin-main"
        className="sr-only z-[90] rounded-[8px] bg-[#fff] px-3 py-2 text-sm font-medium text-blue-600 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-40 h-16 shrink-0 border-b border-[#e4e4e4] bg-[#fff]">
        <div className="mx-auto grid h-full max-w-[1440px] grid-cols-[1fr_auto] items-center gap-3 px-4 md:grid-cols-[1fr_auto_1fr] md:px-9">
          <div className="flex min-w-0 items-center gap-2">
            <Dialog.Root open={menuOpen} onOpenChange={setMenuOpen}>
              <Dialog.Trigger className="-ml-2 flex size-10 items-center justify-center rounded-[10px] hover:bg-[#f2f4f7] md:hidden" aria-label="Open navigation">
                <Menu aria-hidden="true" className="size-5" />
              </Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-50 bg-[rgb(0_0_0/40%)] md:hidden" />
                <Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-50 flex w-[280px] flex-col gap-4 bg-[#fff] p-4 font-inter text-[#171918] shadow-ui-xl md:hidden">
                  <div className="flex items-center justify-between">
                    <Dialog.Title className="text-base font-semibold">PaySplit Admin</Dialog.Title>
                    <Dialog.Close aria-label="Close navigation" className="flex size-9 items-center justify-center rounded-[8px] hover:bg-[#f2f4f7]">
                      <X aria-hidden="true" className="size-5" />
                    </Dialog.Close>
                  </div>
                  <nav aria-label="Admin">
                    <NavLinks onNavigate={() => setMenuOpen(false)} />
                  </nav>
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>
            <Link to="/admin" className="flex shrink-0 items-center gap-[9px]" aria-label="Paysplit admin home">
              <img src="/images/app/paysplit-icon-30.svg" alt="" width={30} height={30} className="block size-[26px]" />
              <span aria-hidden="true" className="text-base leading-6 font-medium">
                Paysplit
              </span>
            </Link>
            {environment && <EnvironmentBadge label={environment} className="ml-1 max-lg:hidden" />}
          </div>
          <Tabs />
          <div className="flex items-center justify-end gap-2 sm:gap-3">
            <UserSearch />
            <Alerts />
            <AccountMenu />
          </div>
        </div>
      </header>
      {environment && (
        <div className="flex justify-center border-b border-[#f5c46b] bg-[#fff8eb] py-1 lg:hidden">
          <EnvironmentBadge label={environment} className="border-0" />
        </div>
      )}
      <main id="admin-main" tabIndex={-1} className="mx-auto flex w-full max-w-[1440px] min-w-0 flex-1 flex-col gap-4 px-4 py-6 outline-none md:px-9">
        <Outlet />
      </main>
    </div>
  )
}
