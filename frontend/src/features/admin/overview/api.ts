import { adminApi } from "../lib/admin-api-client"
import type { AdminOverview } from "./schemas"

export async function getOverview(): Promise<AdminOverview> {
  const raw = await adminApi.get<AdminOverview>("/admin/overview")
  return { ...raw, recent_payin_runs: Array.isArray(raw.recent_payin_runs) ? raw.recent_payin_runs : [] }
}
