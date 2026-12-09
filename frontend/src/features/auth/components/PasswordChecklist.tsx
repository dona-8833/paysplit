import { Check, Circle } from "lucide-react"
import { cn } from "cn"

type PasswordChecklistProps = {
  id: string
  rules: { id: string; label: string; met: boolean }[]
}

/** Live list of password requirements (FR-01: requirements must be displayed). */
export function PasswordChecklist({ id, rules }: PasswordChecklistProps) {
  return (
    <ul id={id} aria-label="Password requirements" className="flex flex-col gap-1 font-inter text-sm leading-5">
      {rules.map((rule) => (
        <li
          key={rule.id}
          className={cn("flex items-center gap-2", rule.met ? "text-[#079455]" : "text-ink-600")}
        >
          {rule.met ? (
            <Check aria-hidden="true" className="size-4 shrink-0" strokeWidth={2.5} />
          ) : (
            <Circle aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.5} />
          )}
          <span>
            {rule.label}
            <span className="sr-only">{rule.met ? " (met)" : " (not met)"}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}
