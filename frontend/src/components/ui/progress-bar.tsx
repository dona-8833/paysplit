import { cn } from "cn"

import { stripes } from "@/lib/stripes"

type ProgressBarProps = {
  /** 0 to 100. */
  value: number
  label: string
  className?: string
}

/**
 * Goal progress: dark striped fill on a light track, with a glassy knob at the fill's end
 * (Figma "Progress bar" on wallet cards).
 */
export function ProgressBar({ value, label, className }: ProgressBarProps) {
  const percent = Math.min(100, Math.max(0, value))
  // Keep the 40px knob inside the track at both ends.
  const position = `clamp(20px, ${percent}%, calc(100% - 20px))`
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(percent)}
      className={cn("relative h-[26px] w-full rounded-full bg-[rgb(236_236_236/67%)]", className)}
    >
      <div
        className="absolute inset-y-0 left-0 rounded-l-full"
        style={{ width: position, backgroundImage: stripes("#121212", "#272727") }}
      />
      <span
        aria-hidden="true"
        className="absolute top-1/2 size-10 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#121212] bg-[rgb(255_255_255/20%)] shadow-[0_0_1px_rgb(0_0_0/25%)] backdrop-blur-[3px]"
        style={{ left: position }}
      />
    </div>
  )
}
