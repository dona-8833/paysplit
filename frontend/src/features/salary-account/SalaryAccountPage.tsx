import { PageHeader } from "@/components/layout/AppShell"
import { SalaryAccountDetails } from "./SalaryAccountDetails"

/** Salary account details. Only reachable through RequireKyc (view_salary_account). */
export function SalaryAccountPage() {
  return (
    <>
      <PageHeader title="Salary Account" breadcrumbs={[{ label: "Dashboard", to: "/dashboard" }, { label: "Salary Account" }]} />
      <section
        aria-label="Salary account details"
        className="w-[calc(100%-2rem)] max-w-[1400px] rounded-[32px] border border-[#e4e4e4] bg-[#fff] p-6 md:w-[calc(100%-40px)]"
      >
        <SalaryAccountDetails />
      </section>
    </>
  )
}
