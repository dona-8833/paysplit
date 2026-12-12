// The link-token helpers are shared with the customer reset page.
export { forgetHashToken, takeHashToken } from "@/lib/hash-token"

/** Only same-console paths are followed after sign-in, never another site. */
export function safeAdminReturn(from: unknown) {
  return typeof from === "string" && from.startsWith("/admin") && !from.startsWith("//") && !from.startsWith("/admin/sign-in")
    ? from
    : "/admin"
}
