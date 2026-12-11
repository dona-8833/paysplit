import { api } from "@/lib/api-client"

export type PayoutsState = "ok" | "delayed"

/** GET /system/status. The message is written for users and never names the provider. */
export type SystemStatus = { payouts: { state: PayoutsState; message: string | null; since: string | null } }

type Raw = Record<string, unknown>

export async function getSystemStatus(): Promise<SystemStatus> {
  const raw = await api.get<Raw>("/system/status")
  const payouts = (raw.payouts && typeof raw.payouts === "object" ? raw.payouts : {}) as Raw
  return {
    payouts: {
      // Anything but an explicit "delayed" is treated as fine: the banner is for real delays only.
      state: payouts.state === "delayed" ? "delayed" : "ok",
      message: typeof payouts.message === "string" ? payouts.message : null,
      since: typeof payouts.since === "string" ? payouts.since : null,
    },
  }
}
