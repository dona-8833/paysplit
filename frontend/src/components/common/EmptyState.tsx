import type { ReactNode } from "react"
import { cn } from "cn"

type EmptyStateProps = {
  message: string
  /** Optional second line explaining what fills this in. */
  description?: ReactNode
  /** Optional action, e.g. a link to the step that unlocks this. */
  children?: ReactNode
  className?: string
}

/** Plain "nothing here yet" panel, used instead of placeholder figures. */
export function EmptyState({ message, description, children, className }: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-start gap-1 font-inter", className)}>
      <p className="text-base leading-6 font-medium text-[#171918]">{message}</p>
      {description && <p className="text-sm leading-5 text-[#555653]">{description}</p>}
      {children}
    </div>
  )
}
