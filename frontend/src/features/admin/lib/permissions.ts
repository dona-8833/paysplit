import type { Permission } from "../auth/schemas"
import { useAdminMe } from "../auth/hooks"

/**
 * What the signed-in admin's role may do, from AdminMe.permissions. This only shapes the UI (hide or
 * disable what the role can't do); the backend enforces every permission itself.
 */
export function usePermission(permission: Permission) {
  return useAdminMe().data?.permissions.includes(permission) ?? false
}

/** Shown beside a disabled action the role can't use. */
export const ROLE_CANT = "Your role can't do this."

/** The permission each console page needs. */
export const PAGE_PERMISSIONS = {
  overview: "overview_read",
  users: "users_read",
  salaryPayments: "salary_payments_read",
  payins: "payins_read",
  newPayin: "payins_create",
  settings: "self_manage",
} as const satisfies Record<string, Permission>
