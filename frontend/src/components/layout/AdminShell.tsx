import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { ArrowDownToLine, LayoutDashboard, LogOut, Menu, Settings, Users, Wallet, X } from "lucide-react"
import { Dialog, DropdownMenu } from "radix-ui"
import { Link, NavLink, Outlet } from "react-router"
import { cn } from "cn"

import { EnvironmentBadge } from "@/features/admin/components/AdminUi"
import { useAdminMe } from "@/features/admin/auth/hooks"
import type { Permission } from "@/features/admin/auth/schemas"
import { signOutAdmin } from "@/features/admin/lib/admin-session"
import { useEnvironmentLabel } from "@/features/admin/overview/hooks"

type NavItem = { label: string; to: string; end?: boolean; icon: typeof Users; permission: Permission }

const NAV: NavItem[] = [
  { label: "Overview", to: "/admin", end: true, icon: LayoutDashboard, permission: "overview_read" },
  { label: "Users", to: "/admin/users", icon: Users, permission: "users_read" },
  { label: "Salary payments", to: "/admin/salary-payments", icon: Wallet, permission: "salary_payments_read" },
  { label: "Pay-ins", to: "/admin/payins", icon: ArrowDownToLine, permission: "payins_read" },
  { label: "Settings", to: "/admin/settings", icon: Settings, permission: "self_manage" },
  // Operations (later batch): reconciliation, webhooks, payout retries.
  // { label: "Operations", to: "/admin/operations", icon: Wrench, permission: "operations_read" },
]

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const permissions = useAdminMe().data?.permissions ?? []
  return (
    <ul className="flex flex-col gap-1">
      {NAV.filter((item) => permissions.includes(item.permission)).map((item) => (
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

function AccountMenu() {
  const me = useAdminMe().data
  const queryClient = useQueryClient()
  if (!me) return null
  const name = `${me.first_name} ${me.last_name}`.trim()
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className="flex h-10 items-center gap-2 rounded-[12px] px-2 text-left text-sm text-[#fff] outline-none hover:bg-[rgb(255_255_255/10%)] focus-visible:ring-2 focus-visible:ring-[#fff]/60">
        <span aria-hidden="true" className="flex size-8 items-center justify-center rounded-full bg-[#eaf6ff] text-xs font-semibold text-[#1d5f8b]">
          {(me.first_name[0] ?? "") + (me.last_name[0] ?? "")}
        </span>
        <span className="hidden flex-col leading-4 sm:flex">
          <span className="font-medium">{name}</span>
          <span className="text-xs text-[#b9c7d3]">{me.role_label}</span>
        </span>
        <span className="sr-only sm:hidden">
          {name}, {me.role_label}
        </span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={6} className="z-50 min-w-[200px] rounded-[12px] border border-[#e4e4e4] bg-[#fff] p-1 font-inter text-sm shadow-ui-xl">
          <DropdownMenu.Label className="px-3 py-2 text-xs text-[#555653]">{me.email}</DropdownMenu.Label>
          <DropdownMenu.Item asChild>
            <Link to="/admin/settings" className="flex h-9 items-center gap-2 rounded-[8px] px-3 outline-none data-[highlighted]:bg-[#f2f4f7]">
              <Settings aria-hidden="true" className="size-4" /> Settings
            </Link>
          </DropdownMenu.Item>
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
 * The admin console layout (FR-29): a dark header with "PaySplit Admin", the environment badge and
 * the admin's name and role; left navigation that becomes a sheet below md; a skip link.
 */
export function AdminShell() {
  const me = useAdminMe().data
  const environment = useEnvironmentLabel()
  const [menuOpen, setMenuOpen] = useState(false)
  const codesLeft = me?.recovery_codes_remaining

  return (
    <div className="flex min-h-screen flex-col bg-[#f4f6f8] font-inter text-[#171918] [color-scheme:light]">
      <a
        href="#admin-main"
        className="sr-only z-[90] rounded-[8px] bg-[#fff] px-3 py-2 text-sm font-medium text-blue-600 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-40 flex h-16 shrink-0 items-center justify-between gap-3 bg-[#102d40] px-4 text-[#fff] md:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Dialog.Root open={menuOpen} onOpenChange={setMenuOpen}>
            <Dialog.Trigger className="flex size-10 items-center justify-center rounded-[10px] hover:bg-[rgb(255_255_255/10%)] md:hidden" aria-label="Open navigation">
              <Menu aria-hidden="true" className="size-5" />
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-50 bg-[rgb(0_0_0/40%)] md:hidden" />
              <Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-50 flex w-[280px] flex-col gap-4 bg-[#fff] p-4 font-inter shadow-ui-xl md:hidden">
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
          <Link to="/admin" className="flex shrink-0 items-center gap-2">
            <img src="/images/app/paysplit-icon-30.svg" alt="" width={28} height={28} className="block size-7" />
            <span className="text-base font-semibold whitespace-nowrap">PaySplit Admin</span>
          </Link>
          {environment && <EnvironmentBadge label={environment} className="max-sm:hidden" />}
        </div>
        <AccountMenu />
      </header>
      {environment && (
        <div className="flex justify-center border-b border-[#f5c46b] bg-[#fff8eb] py-1 sm:hidden">
          <EnvironmentBadge label={environment} className="border-0" />
        </div>
      )}
      <div className="flex w-full flex-1">
        <nav aria-label="Admin" className="sticky top-16 hidden h-[calc(100vh-4rem)] w-[232px] shrink-0 border-r border-[#e4e4e4] bg-[#fff] p-3 md:block">
          <NavLinks />
        </nav>
        <main id="admin-main" tabIndex={-1} className="flex min-w-0 flex-1 flex-col gap-4 p-4 outline-none md:p-8">
          {codesLeft !== undefined && codesLeft <= 2 && (
            <div role="status" className="rounded-[12px] border border-[#f5c46b] bg-[#fff8eb] px-4 py-3 text-sm leading-5 text-[#7a4b00]">
              You have {codesLeft} recovery {codesLeft === 1 ? "code" : "codes"} left.{" "}
              <Link to="/admin/settings#two-step" className="font-medium underline">
                Create new ones in Settings.
              </Link>
            </div>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  )
}
