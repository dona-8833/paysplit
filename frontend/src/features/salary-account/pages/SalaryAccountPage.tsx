import { PageHeader } from "@/components/layout/AppShell"
import { PaySalaryCard } from "@/features/demo/PaySalaryCard"
import { SalaryScheduleSection } from "../components/SalarySchedule"
import { SalaryAccountView } from "../components/SalaryAccountView"

/** FR-07 salary account and FR-08 expected salary date. Reachable once request_salary_account is allowed. */
export function SalaryAccountPage() {
  return (
    <div className="flex w-full max-w-[1440px] flex-col">
      <PageHeader title="Salary Account" breadcrumbs={[{ label: "Dashboard", to: "/dashboard" }, { label: "Salary Account" }]} />
      <div className="grid items-start gap-4 px-4 md:px-9 xl:grid-cols-[minmax(0,1fr)_420px]">
        <section
          aria-label="Salary account details"
          className="flex flex-col gap-6 rounded-[32px] border border-[#e4e4e4] bg-[#fff] p-6"
        >
          <SalaryAccountView />
          <PaySalaryCard />
        </section>
        <section aria-label="Salary schedule" className="rounded-[32px] border border-[#e4e4e4] bg-[#fff] p-6">
          <SalaryScheduleSection />
        </section>
      </div>
    </div>
  )
}
