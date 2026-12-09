/** Light rays behind the success badge, as [asset, rotation in degrees] (Figma "Badge 2"). */
const RAYS: Array<[string, number]> = [
  ["/images/auth/ray-1.svg", 0],
  ["/images/auth/ray-2.svg", 52.61],
  ["/images/auth/ray-3.svg", 105.22],
  ["/images/auth/ray-4.svg", 157.84],
  ["/images/auth/ray-5.svg", -149.55],
  ["/images/auth/ray-6.svg", -96.94],
  ["/images/auth/ray-7.svg", -44.33],
]

type SuccessBadgeProps = {
  /** Height of the clipping area the rays fan out in. */
  height: number
  /** Vertical offset of the badge centre from the middle of that area, per design. */
  offsetY?: number
}

/**
 * Check-mark badge with light rays (Figma "Badge 2"). Decorative: the rays spill past their box, so they sit
 * behind sibling content and ignore the pointer. The parent must clip overflow and be a stacking context.
 */
export function SuccessBadge({ height, offsetY = 0 }: SuccessBadgeProps) {
  return (
    <div className="pointer-events-none relative -z-10 w-full" style={{ height }} aria-hidden="true">
      <div
        className="absolute left-1/2 size-[861px] -translate-x-1/2 -translate-y-1/2"
        style={{ top: `calc(50% + ${offsetY}px)` }}
      >
        {RAYS.map(([src, rotation]) => (
          <div
            key={src}
            className="absolute top-1/2 left-1/2 size-[609px]"
            style={{ transform: `translate(-50%, -50%) rotate(${rotation}deg)` }}
          >
            <div className="absolute inset-[35.52%_0_35.49%_59.23%]">
              <img src={src} alt="" className="block size-full max-w-none" />
            </div>
          </div>
        ))}
        <div className="absolute top-1/2 left-1/2 size-[143.186px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-gradient-to-b from-[#000] to-blue-500">
          <div className="absolute top-[calc(50%+0.25px)] left-[calc(50%+0.17px)] h-[39.68px] w-[59.52px] -translate-x-1/2 -translate-y-1/2">
            <div className="absolute inset-[-25.8%_-17.2%]">
              <img src="/images/auth/check-stroke.svg" alt="" className="block size-full max-w-none" />
            </div>
          </div>
        </div>
      </div>
  </div>
)
}
