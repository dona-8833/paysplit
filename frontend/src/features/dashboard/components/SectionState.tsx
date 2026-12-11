import { cn } from "cn"

/** Grey placeholder blocks while a dashboard section loads. */
export function SectionSkeleton({ label, lines = 3, className }: { label: string; lines?: number; className?: string }) {
  return (
    <div role="status" aria-label={label} className={cn("flex flex-col gap-3 p-5", className)}>
      {Array.from({ length: lines }, (_, index) => (
        <div key={index} className={cn("h-5 animate-pulse rounded-[6px] bg-[#efefef]", index === 0 ? "w-2/5" : "w-full")} />
      ))}
    </div>
  )
}

/** A section that couldn't load: what failed and a retry, without taking the rest of the page down. */
export function SectionError({ what, onRetry, className }: { what: string; onRetry: () => void; className?: string }) {
  return (
    <div role="alert" className={cn("flex flex-col items-start gap-2 p-5 font-inter", className)}>
      <p className="text-sm leading-5 text-[#171918]">We couldn&apos;t load {what}.</p>
      <button type="button" onClick={onRetry} className="text-sm font-medium text-blue-500 hover:underline">
        Try again
      </button>
    </div>
  )
}
