import { SALARY_SCHEDULE_PATH } from "@/features/settings/sections"
import { executionPath, receiptPath, transactionPath } from "@/features/splits/format"

/**
 * The one place a server "link" ({kind, id}) becomes an app route: dashboard attention items,
 * transaction sources and destinations, split references. Unknown kinds have no link.
 */
export function routeFor(kind: string | null | undefined, id?: string | null): string | null {
  const ref = id ? encodeURIComponent(id) : null
  switch (kind) {
    case "salary_account":
      return "/salary-account"
    case "salary_schedule":
    case "settings":
      return SALARY_SCHEDULE_PATH
    case "split_rules":
      return "/split-rules"
    case "split_rule":
    case "rule":
      return ref ? `/split-rules/${ref}` : "/split-rules"
    case "splits":
      return "/splits"
    case "execution":
    case "split_execution":
      return id ? executionPath(id) : "/splits"
    case "run_now":
      return "/dashboard#run-now"
    case "transactions":
      return "/transactions"
    case "failed_transfers":
      return "/transactions?type=beneficiary_transfer&status=failed"
    case "transaction":
      return id ? transactionPath(id) : "/transactions"
    case "receipt":
      return id ? receiptPath(id) : null
    case "wallet":
      return ref ? `/wallet/${ref}` : "/wallet"
    case "wallets":
      return "/wallet"
    case "beneficiary":
      return ref ? `/wallet/beneficiaries/${ref}` : "/wallet"
    case "kyc":
      return "/kyc"
    default:
      return null
  }
}
