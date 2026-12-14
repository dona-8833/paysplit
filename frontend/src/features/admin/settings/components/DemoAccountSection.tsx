import { useState, type ReactNode } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { ConfirmDialog } from "@/components/common/ConfirmDialog"
import { Button } from "@/components/ui/button"
import { FormAlert } from "@/features/auth/components/FormAlert"
import { SettingsSection } from "@/features/settings/components/SettingsSection"
import { errorMessage } from "@/lib/errors"

import { adminApi } from "../../lib/admin-api-client"
import { watDateTime } from "../../lib/format"
import { adminKeys } from "../../lib/keys"

export type DemoAccount = {
  enabled: boolean
  email: string
  account: {
    created_at: string
    email_verified: boolean
    kyc_status: string
    salary_account_status: string | null
  } | null
}

const getDemoAccount = () => adminApi.get<DemoAccount>("/admin/demo-account")
const resetDemoAccount = () => adminApi.post<DemoAccount>("/admin/demo-account/reset")

const KYC_LABELS: Record<string, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  pending_review: "In review",
  approved: "Approved",
  rejected: "Rejected",
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 text-sm leading-5">
      <dt className="text-[#727272]">{label}</dt>
      <dd className="text-right text-[#000]">{children}</dd>
    </div>
  )
}

/**
 * The demo account (DEMO_ACCOUNT_ENABLED) on admin Settings: where it is in onboarding, and
 * "Reset demo account", which starts it over from the email code with no profile, ID check,
 * salary account, wallets or rules. Its old records stay in the console, closed.
 */
export function DemoAccountSection() {
  const queryClient = useQueryClient()
  const [confirming, setConfirming] = useState(false)
  const [done, setDone] = useState(false)
  const demo = useQuery({ queryKey: adminKeys.demoAccount, queryFn: getDemoAccount })
  const reset = useMutation({
    mutationFn: resetDemoAccount,
    onSuccess: (data) => {
      queryClient.setQueryData(adminKeys.demoAccount, data)
      void queryClient.invalidateQueries({ queryKey: adminKeys.activity })
      void queryClient.invalidateQueries({ queryKey: [...adminKeys.all, "users"] })
      setDone(true)
    },
  })

  const data = demo.data
  const account = data?.account ?? null
  return (
    <SettingsSection title="Demo account" cardClassName="flex flex-col gap-4 pt-[18px] pb-[18px] font-inter sm:px-[18px]">
      {demo.isPending ? (
        <p role="status" className="text-sm text-[#727272]">
          Loading the demo account…
        </p>
      ) : !data ? (
        <FormAlert message={errorMessage(demo.error)} />
      ) : !data.enabled ? (
        <p className="text-sm leading-5 text-[#727272]">
          The demo account is turned off on this server. Set DEMO_ACCOUNT_ENABLED=true on the backend to use it.
        </p>
      ) : (
        <>
          <p className="text-sm leading-5 text-[#727272]">
            Sign in as {data.email} with the demo password; the email code is 000000. Resetting starts it over from
            sign-up, and signs it out everywhere.
          </p>
          <dl className="flex flex-col gap-2">
            {account ? (
              <>
                <Row label="Created">{watDateTime(account.created_at)}</Row>
                <Row label="Email">{account.email_verified ? "Verified" : "Not verified yet"}</Row>
                <Row label="Identity">{KYC_LABELS[account.kyc_status] ?? account.kyc_status}</Row>
                <Row label="Salary account">
                  {account.salary_account_status === "active" ? "Open" : account.salary_account_status ? account.salary_account_status : "Not opened"}
                </Row>
              </>
            ) : (
              <Row label="Status">Fresh: created at the next sign-in</Row>
            )}
          </dl>
          <FormAlert message={reset.isError ? errorMessage(reset.error) : null} />
          {done && !reset.isPending && (
            <p role="status" className="text-sm text-[#3f7a4c]">
              Demo account reset. The next sign-in starts from the beginning.
            </p>
          )}
          <Button
            type="button"
            variant="light-outline"
            className="h-10 self-start rounded-[12px] border-[#e5484d] px-6 text-[#e5484d]"
            disabled={reset.isPending}
            onClick={() => {
              setDone(false)
              setConfirming(true)
            }}
          >
            {reset.isPending ? "Resetting…" : "Reset demo account"}
          </Button>
          <ConfirmDialog
            open={confirming}
            title="Reset the demo account?"
            description={`${data.email} goes back to the start: email code, profile, ID check and salary account. Its wallets, rules and transactions are closed off, and anyone signed in as the demo is signed out.`}
            confirmLabel="Reset demo account"
            onConfirm={() => {
              setConfirming(false)
              reset.mutate()
            }}
            onClose={() => setConfirming(false)}
          />
        </>
      )}
    </SettingsSection>
  )
}
