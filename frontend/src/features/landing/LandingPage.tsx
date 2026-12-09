import { Link, Outlet } from "react-router"

import { cn } from "@/lib/utils"

/** About, Blog and Contact have no screens in the design yet. */
const NAV_ITEMS = ["About PaySplit", "Blog", "Contact"]

const STORE_BADGES = [
  {
    store: "App Store",
    icon: "/images/landing/apple.svg",
    iconSize: 28,
    className: "w-[177px] pl-[22px]",
  },
  {
    store: "Google play",
    icon: "/images/landing/google-play.svg",
    iconSize: 24,
    className: "w-[172px] pl-[21px]",
  },
]

function ArrowIcon() {
  return <img src="/images/landing/arrow-right-white.svg" alt="" width={16} height={16} />
}

function SiteHeader() {
  return (
    <header className="relative z-10 flex h-[60px] px-4 sm:px-[50px] items-center justify-between gap-4">
      <Link
        to="/"
        className="flex shrink-0 items-center gap-[9px] text-[16px] leading-6 font-medium text-[#fff]"
      >
        <img src="/images/app/paysplit-icon-30.svg" alt="" width={30} height={30} />
        Paysplit
      </Link>

      <nav
        aria-label="Main navigation"
        className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-10 text-[16px] leading-6 text-[#faf9f6] lg:flex"
      >
        {NAV_ITEMS.map((item) => (
          <span
            key={item}
            aria-disabled="true"
            title="Coming soon"
            className="cursor-default whitespace-nowrap"
          >
            {item}
          </span>
        ))}
      </nav>

      <div className="flex items-center gap-4 sm:gap-[30px]">
        <Link
          to="/login"
          className="flex items-center gap-2 text-[14px] leading-5 text-[#fff] hover:text-[#addcfb]"
        >
          Login
          <ArrowIcon />
        </Link>
        <Link
          to="/signup"
          className="flex h-[60px] items-center gap-[10px] rounded-xl bg-[#33a7f5] px-4 text-[14px] leading-5 whitespace-nowrap text-[#fff] transition-colors hover:bg-[#2986c4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#33a7f5]"
        >
          Get Started
          <ArrowIcon />
        </Link>
      </div>
    </header>
  )
}

function StoreBadges() {
  return (
    <ul aria-label="PaySplit mobile apps" className="flex flex-wrap gap-[9px] font-poppins">
      {STORE_BADGES.map((badge) => (
        <li
          key={badge.store}
          className={cn(
            "flex h-[57px] items-center gap-[6px] rounded-2xl bg-[#121212]",
            badge.className,
          )}
        >
          <img src={badge.icon} alt="" width={badge.iconSize} height={badge.iconSize} />
          <span className="flex flex-col">
            <span className="text-[11px] leading-[14px] text-[#b3b3b3]">Download on the</span>
            <span className="text-[16px] leading-[22px] font-medium text-[#fff]">
              {badge.store}
            </span>
          </span>
        </li>
      ))}
    </ul>
  )
}

/**
 * Laptop on a lit ledge (the design's hero artwork). The box covers the design's
 * x 250–1440, y 260–903 region; every layer is placed in container units so the
 * whole scene scales as one.
 */
function HeroArtwork({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("pointer-events-none @container aspect-[1190/643]", className)}
    >
      <img
        src="/images/landing/laptop.webp"
        alt=""
        className="absolute top-[0.941cqw] left-[1.706cqw] w-[84.82cqw] max-w-none"
      />
      <img
        src="/images/landing/dashboard-screen.webp"
        alt=""
        className="absolute top-[1.924cqw] left-[30.61cqw] w-[54.71cqw] max-w-none"
      />
      <img
        src="/images/landing/ledge.webp"
        alt=""
        className="absolute top-[43.06cqw] left-[-14.29cqw] w-[134.2cqw] max-w-none"
      />
      <img
        src="/images/landing/shadow.webp"
        alt=""
        className="absolute top-[12.18cqw] left-[14.78cqw] w-[85.22cqw] max-w-none"
      />
    </div>
  )
}

export function LandingPage() {
  return (
    <>
      <main className="relative isolate min-h-svh overflow-hidden bg-[linear-gradient(90deg,#000_3%,#121212_100%)] font-inter text-[#fff]">
        {/* Blue glows: one under the laptop, one rising from the bottom-left corner. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(446px_957px_at_calc(50%+245px)_calc(100%+108px),rgba(51,167,245,0.23),rgba(51,167,245,0)),radial-gradient(533px_993px_at_calc(50%-533px)_calc(100%+135px),rgba(51,167,245,0.31),rgba(51,167,245,0))]"
        />

        <div className="relative mx-auto flex min-h-svh w-full max-w-[1440px] flex-col pt-[21px] @container lg:aspect-[1440/903] lg:min-h-0">
          <SiteHeader />

          <section className="relative z-10 mt-16 flex px-4 sm:px-[50px] flex-col gap-8 lg:mt-[12.85cqw] lg:ml-[0.42cqw] lg:gap-[1.88cqw]">
            <h1 className="font-arimo text-[44px] leading-none tracking-[-0.01em] sm:text-[56px] lg:text-[4.861cqw] lg:leading-[4.236cqw] lg:tracking-normal">
              We automate <br />
              salary partitions <br />
              that ignite <br />
              financial clarity.
            </h1>
            <StoreBadges />
          </section>

          <HeroArtwork className="relative mt-10 ml-[-8%] w-[116%] lg:absolute lg:top-[28.79%] lg:right-0 lg:m-0 lg:w-[82.64%]" />
        </div>
      </main>
      <Outlet />
    </>
  )
}
