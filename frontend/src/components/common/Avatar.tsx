import { UserRound } from "lucide-react"
import { cn } from "cn"

import { useAvatar } from "@/features/profile-photo/hooks"

type AvatarProps = {
  /** Diameter in px. */
  size: number
  className?: string
}

/** The signed-in user's photo; a neutral placeholder until they add one (new accounts). */
export function Avatar({ size, className }: AvatarProps) {
  const { url } = useAvatar()
  if (url) {
    return (
      <img
        src={url}
        alt=""
        width={size}
        height={size}
        style={{ width: size, height: size }}
        className={cn("block shrink-0 rounded-full object-cover", className)}
      />
    )
  }
  return (
    <span
      aria-hidden="true"
      data-testid="avatar-placeholder"
      style={{ width: size, height: size }}
      className={cn("flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#e8edf3] text-[#9aa4b2]", className)}
    >
      <UserRound style={{ width: size * 0.6, height: size * 0.6 }} strokeWidth={1.6} className="translate-y-[8%]" />
    </span>
  )
}
