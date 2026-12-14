import { ADMIN_KEY } from "@/lib/query-client"

/**
 * Every admin query key starts with "admin" (the console's own cache namespace), so admin sign-out
 * can drop exactly these and customer sign-out can leave them alone.
 */
export const adminKeys = {
  all: [ADMIN_KEY] as const,
  me: [ADMIN_KEY, "me"] as const,
  activity: [ADMIN_KEY, "me", "activity"] as const,
  demoAccount: [ADMIN_KEY, "demo-account"] as const,
  overview: [ADMIN_KEY, "overview"] as const,
  users: (params: object) => [ADMIN_KEY, "users", "list", params] as const,
  user: (id: string) => [ADMIN_KEY, "users", id] as const,
  userPart: (id: string, part: string, params: object = {}) => [ADMIN_KEY, "users", id, part, params] as const,
  execution: (userId: string, executionId: string) => [ADMIN_KEY, "users", userId, "executions", "detail", executionId] as const,
  trace: (userId: string, transactionId: string) => [ADMIN_KEY, "users", userId, "trace", transactionId] as const,
  salaryPayments: (params: object) => [ADMIN_KEY, "salary-payments", "list", params] as const,
  salaryPayment: (id: string) => [ADMIN_KEY, "salary-payments", id] as const,
  payins: (params: object) => [ADMIN_KEY, "payins", "list", params] as const,
  payin: (id: string) => [ADMIN_KEY, "payins", id] as const,
  payinReview: (userId: string) => [ADMIN_KEY, "payins", "review", userId] as const,
  payinPreview: (userId: string, amountMinor: number) => [ADMIN_KEY, "payins", "preview", userId, amountMinor] as const,
}
