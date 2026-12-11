import type { ReactNode } from "react"

import type { Permission } from "../auth/schemas"
import { usePermission } from "../lib/permissions"
import { NoAccess, RoleLockedButton } from "./AdminUi"

/**
 * Shows `children` when the admin's role has `permission`. Otherwise shows `lockedLabel` as a
 * disabled button with "Your role can't do this.", or nothing. The backend still enforces it.
 */
export function IfPermitted({ permission, lockedLabel, children }: { permission: Permission; lockedLabel?: string; children: ReactNode }) {
  const allowed = usePermission(permission)
  if (allowed) return <>{children}</>
  return lockedLabel ? <RoleLockedButton label={lockedLabel} /> : null
}

/** A page that needs a permission: the page, or the in-shell "no access" state. */
export function RequirePermission({ permission, children }: { permission: Permission; children: ReactNode }) {
  return usePermission(permission) ? <>{children}</> : <NoAccess />
}
