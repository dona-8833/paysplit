import { useId, type ReactNode } from "react"
import { cn } from "cn"

type SettingsSectionProps = {
  title: string
  /** Anchor for links into this section, e.g. "salary-schedule". */
  anchor?: string
  className?: string
  /** Classes for the white card, e.g. its padding. */
  cardClassName?: string
  children: ReactNode
}

/** Heading over a white card, inside the grey settings panels. */
export function SettingsSection({ title, anchor, className, cardClassName, children }: SettingsSectionProps) {
  const id = useId()
  return (
    <section id={anchor} aria-labelledby={id} className={cn("flex scroll-mt-4 flex-col", className)}>
      <h2 id={id} className="px-5 pt-[19px] pb-[17px] text-lg leading-[22px] text-[#171918]">
        {title}
      </h2>
      <div className={cn("rounded-[20px] border border-[#e4e4e4] bg-[#fff] p-[14px]", cardClassName)}>{children}</div>
    </section>
  )
}

/** Grey rounded panel grouping settings sections (Figma left and right columns). */
export function SettingsPanel({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn("flex min-w-0 flex-col rounded-[24px] border border-[#e4e4e4] bg-[#f9f9f9] px-2 pb-2", className)}>
      {children}
    </div>
  )
}
