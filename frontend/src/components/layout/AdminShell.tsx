import { cn } from "cn"
import { Link, NavLink, Outlet } from "react-router"

import { AdminAvatar } from "@/features/admin/components/AdminBits"
import { useAdminMe } from "@/features/admin/hooks"

const NAV_ITEMS = [
  { label: "Overview", to: "/admin", end: true },
  { label: "Manage Users", to: "/admin/users", end: false },
  { label: "Settings", to: "/admin/settings", end: false },
]

const iconButton = "flex size-10 shrink-0 items-center justify-center rounded-[12px] border border-[#e4e4e4] hover:bg-[#f5f5f5]"

function AdminTopBar() {
  const me = useAdminMe().data

  return (
    <header className="sticky top-0 z-30 flex h-[63px] w-full shrink-0 items-center justify-between gap-3 overflow-x-auto border-b border-[#e4e4e4] bg-[#fff] px-4 font-inter md:px-9">
      <Link to="/admin" className="flex shrink-0 items-center gap-[9px] lg:w-[216px]">
        <img src="/images/app/paysplit-icon-30.svg" alt="" width={30} height={30} className="block size-[30px]" />
        <span className="text-base font-medium whitespace-nowrap text-[#171918] max-sm:sr-only">Paysplit</span>
        <span className="sr-only">Admin</span>
      </Link>

      <nav aria-label="Admin" className="flex h-[62px] shrink-0 items-stretch justify-center border-b border-[#e2e3de] max-sm:[&>a]:px-2">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              cn(
                "flex items-center border-b-4 border-transparent px-3 pt-1 text-sm whitespace-nowrap text-[#171918] transition-colors hover:text-blue-500",
                isActive && "border-blue-500 font-semibold hover:text-[#171918]",
              )
            }
          >
            {item.label}
          </NavLink>
        ))}
      </nav>

      <div className="flex shrink-0 items-center justify-end gap-2 sm:gap-3 lg:w-[216px]">
        <Link to="/admin/users" aria-label="Search users" className={cn(iconButton, "max-sm:hidden")}>
          <img src="/images/app/search.svg" alt="" width={20} height={20} className="block size-5" />
        </Link>
        <button type="button" aria-label="Notifications" className={cn(iconButton, "max-sm:hidden")}>
          <img src="/images/app/notification.svg" alt="" width={24} height={24} className="block size-5" />
        </button>
        <Link
          to="/admin/settings"
          aria-label={me ? `Settings for ${me.first_name}` : "Settings"}
          className="flex h-10 items-center gap-2 rounded-[12px] border border-[#e4e4e4] px-2 text-sm text-[#171918] hover:bg-[#f5f5f5] min-[400px]:px-3"
        >
          <AdminAvatar name={me ? `${me.first_name} ${me.last_name}` : ""} size={23} />
          {me && <span className="hidden min-[400px]:inline">{me.first_name}</span>}
        </Link>
      </div>
    </header>
  )
}

/** Admin console layout (Figma "Admin"): top navigation, light surface, routed page content. */
export function AdminShell() {
  return (
    <div className="flex min-h-screen flex-col bg-[#fbfdff] font-inter text-[#171918] [color-scheme:light]">
      <AdminTopBar />
      <main className="flex w-full flex-1 flex-col items-center pb-10">
        <Outlet />
      </main>
    </div>
  )
}
