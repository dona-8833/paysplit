import type { ComponentProps } from "react"
import { cn } from "cn"
import { Switch as SwitchPrimitive } from "radix-ui"

/** On/off toggle: brand-blue track when on (Figma notification toggles). */
export function Switch({ className, ...props }: ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        "inline-flex h-[23px] w-[41px] shrink-0 cursor-pointer items-center rounded-full p-[2px] transition-colors",
        "bg-[#f2f2f2] data-[state=checked]:bg-blue-500",
        "focus-visible:ring-3 focus-visible:ring-blue-500/30 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="block size-[19px] rounded-full bg-[#fff] shadow-[0_1px_2px_rgb(16_24_40/10%)] ring-1 ring-[rgb(0_0_0/4%)] transition-transform data-[state=checked]:translate-x-[18px]" />
    </SwitchPrimitive.Root>
  )
}
