import { useState } from "react"
import { cn } from "cn"
import { Link, Outlet, useLocation } from "react-router"

import { PageHeader } from "@/components/layout/AppShell"
import { INITIAL_KYC_DATA, KYC_STAGES, KYC_STEPS, type KycContext, type KycData } from "../kyc"

function KycStepper({ currentStage }: { currentStage: number }) {
  return (
    <aside className="flex w-full shrink-0 flex-col gap-[50px] rounded-[20px] bg-gradient-to-b from-[#eaf6ff] to-[rgb(234_246_255/0)] p-[10px] pb-8 lg:w-[492px]">
      <div className="flex h-40 w-full items-center justify-center rounded-[20px]">
        <img
          src="/images/kyc/id-document.png"
          alt=""
          width={144}
          height={144}
          className="block size-36 object-cover mix-blend-luminosity"
        />
      </div>
      <ol aria-label="KYC progress" className="flex w-full flex-col items-center gap-6 px-10">
        {KYC_STAGES.map((label, index) => {
          const state = index < currentStage ? "done" : index === currentStage ? "current" : "upcoming"
          const icon =
            state === "done"
              ? "/images/app/tick-circle-done.svg"
              : state === "current"
                ? "/images/app/tick-circle-bold.svg"
                : "/images/app/tick-circle.svg"
          return (
            <li
              key={label}
              aria-current={state === "current" ? "step" : undefined}
              className={cn(
                "flex w-full flex-col items-center justify-center gap-2 overflow-clip",
                state === "upcoming" && (index === currentStage + 1 ? "opacity-50" : "opacity-40"),
              )}
            >
              <img src={icon} alt="" width={27.3} height={27.3} className="block size-[27.3px]" />
              <span
                className={cn(
                  "truncate text-xl",
                  state === "current" && "font-medium text-blue-500",
                  state === "done" && "font-medium text-[rgb(0_0_0/43%)]",
                  state === "upcoming" && "text-[#000]",
                )}
              >
                {label}
                {state === "done" && <span className="sr-only"> (completed)</span>}
              </span>
            </li>
          )
        })}
      </ol>
      <p className="mx-auto max-w-[379px] text-center text-base text-[#171918]">
        We’ll use this number for verification and messages about your account.
      </p>
    </aside>
  )
}

function StepNav({ previous, next }: { previous?: string; next: string }) {
  const linkBase = "flex items-center gap-1.5 text-base leading-none"
  return (
    <div className="flex w-full items-center justify-between px-5 pt-3">
      {previous ? (
        <Link to={previous} className={cn(linkBase, "text-[#121212] hover:opacity-70")}>
          <img src="/images/app/arrow-left.svg" alt="" width={18} height={18} className="block size-[18px]" />
          Previous
        </Link>
      ) : (
        <span aria-disabled="true" className={cn(linkBase, "text-[#121212] opacity-50")}>
          <img src="/images/app/arrow-left.svg" alt="" width={18} height={18} className="block size-[18px]" />
          Previous
        </span>
      )}
      <Link to={next} className={cn(linkBase, "text-blue-500 hover:underline")}>
        Skip step
        <img src="/images/app/arrow-right.svg" alt="" width={18} height={18} className="block size-[18px]" />
      </Link>
    </div>
  )
}

/** "Complete KYC" page: progress stepper on the left, the routed step on the right. */
export function KycLayout() {
  const { pathname } = useLocation()
  const [data, setData] = useState<KycData>(INITIAL_KYC_DATA)
  const stepPath = pathname.replace(/^\/kyc\/?/, "")
  const index = Math.max(0, KYC_STEPS.findIndex((step) => step.path === stepPath))
  const step = KYC_STEPS[index]
  // International IDs are reviewed from the uploaded document, so they skip the BVN code step.
  const previousStep =
    step.path === "liveness" && data.region === "international" ? "identity" : KYC_STEPS[index - 1]?.path
  const nextStep =
    step.path === "identity" && data.region === "international" ? "liveness" : KYC_STEPS[index + 1]?.path

  const context: KycContext = {
    data,
    update: (patch) => setData((current) => ({ ...current, ...patch })),
  }

  return (
    <>
      <PageHeader
        title="Complete KYC"
        breadcrumbs={[{ label: "Dashboard", to: "/dashboard" }, { label: "Onboarding" }]}
      />
      <div className="w-[calc(100%-2rem)] max-w-[1400px] rounded-[32px] border border-[#e4e4e4] bg-[#fff] px-4 pt-4 pb-5 md:w-[calc(100%-40px)]">
        <div className="flex w-full flex-col gap-4 overflow-clip rounded-[20px] lg:flex-row">
          <KycStepper currentStage={step.stage} />
          <section className="flex min-w-0 flex-1 flex-col gap-4 overflow-clip rounded-[24px] border border-[#e4e4e4] bg-[#f9f9f9] p-2">
            <StepNav
              previous={previousStep ? `/kyc/${previousStep}` : undefined}
              next={nextStep ? `/kyc/${nextStep}` : "/setup"}
            />
            <Outlet context={context} />
          </section>
        </div>
      </div>
    </>
  )
}
