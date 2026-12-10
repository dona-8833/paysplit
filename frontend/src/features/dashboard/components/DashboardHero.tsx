import { useEffect, useState } from "react"
import { cn } from "cn"
import { Link } from "react-router"

import { greeting, longDateParts } from "@/lib/format"

const HERO_BACKGROUND = [
  "radial-gradient(446.4px 361.46px at 67% 318.92px, rgb(51 167 245 / 23%) 0%, rgb(51 167 245 / 17.2%) 45%, rgb(51 167 245 / 0%) 100%)",
  "radial-gradient(532.8px 375.1px at 13% 329.15px, rgb(51 167 245 / 31%), rgb(51 167 245 / 0%))",
  "linear-gradient(90deg, #000, #121212)",
].join(", ")

const SLIDE_INTERVAL_MS = 6000

type NotificationCardProps = { messages: string[] }

/** Stacked notification carousel in the hero; advances on its own and from the dots. */
function NotificationCard({ messages }: NotificationCardProps) {
  const [index, setIndex] = useState(0)
  const current = index % messages.length

  useEffect(() => {
    if (messages.length < 2) return
    const timer = window.setInterval(() => setIndex((value) => value + 1), SLIDE_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [messages.length])

  return (
    <section
      aria-label="Notifications"
      aria-roledescription="carousel"
      className="absolute top-[98px] left-[calc(50%-162px)] hidden h-[323px] w-[329px] xl:block"
    >
      <img
        src="/images/dashboard/hero-cards.svg"
        alt=""
        width={400}
        height={440}
        className="pointer-events-none absolute top-[39px] left-[32px] block max-w-none"
      />
      <div className="relative h-full w-full rounded-[20px] bg-[url(/images/dashboard/notification-card.svg)] px-5 pt-[19px]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-[7px]">
            <img src="/images/dashboard/bell-white.svg" alt="" width={16} height={16} className="block size-4" />
            <span className="text-sm leading-5 text-[#fff]">Notification</span>
          </div>
          <Link to="/transactions" className="flex items-center gap-[6px] text-sm leading-5 text-blue-500 hover:underline">
            View
            <img src="/images/dashboard/chevron-right-blue-16.svg" alt="" width={16} height={16} className="block size-4" />
          </Link>
        </div>
        <p aria-live="polite" className="mt-[50px] h-[81px] max-w-[270px] text-lg leading-[27px] text-[#fff]">
          {messages[current]}
        </p>
        <div className="absolute top-[219px] left-[137px] flex gap-[2px]">
          {messages.map((message, dot) => (
            <button
              key={message}
              type="button"
              aria-label={`Show notification ${dot + 1} of ${messages.length}`}
              aria-current={dot === current}
              onClick={() => setIndex(dot)}
              className={cn(
                "h-1 rounded-[2px] transition-all",
                dot === current ? "w-[30px] bg-blue-500" : "w-2 bg-[#17415d] hover:bg-[#245e85]",
              )}
            />
          ))}
        </div>
      </div>
    </section>
  )
}

type DashboardHeroProps = {
  /** Null until the signed-in user has loaded: the greeting then leaves the name out. */
  firstName: string | null
  notifications: string[]
  onExport: () => void
}

export function DashboardHero({ firstName, notifications, onExport }: DashboardHeroProps) {
  const now = new Date()
  const { weekday, rest } = longDateParts(now)

  return (
    <section
      style={{ backgroundImage: HERO_BACKGROUND }}
      className="relative isolate h-[341px] w-full shrink-0 overflow-hidden"
    >
      <NotificationCard messages={notifications} />
      <div className="relative mx-auto flex h-full w-full max-w-[1440px] flex-wrap content-end items-end justify-between gap-x-6 gap-y-4 px-4 pb-5 md:px-9">
        <div className="flex flex-col gap-[13px] pb-px">
          <h1 className="font-arimo text-[30px] leading-9 text-[#fff] sm:text-[37px] sm:leading-[43px]">
            {greeting(now)}
            {firstName && `, ${firstName}`}!
          </h1>
          <p className="text-base leading-5 text-[#c1c1c1]">
            <span className="font-medium text-[#fff]">{weekday},</span> {rest}
          </p>
        </div>
        <div className="flex shrink-0 gap-3">
          <button
            type="button"
            onClick={onExport}
            className="flex h-[60px] items-center gap-2 rounded-[12px] border border-[rgb(255_255_255/45%)] bg-[rgb(0_0_0/20%)] px-5 text-sm leading-5 text-[#fff] transition-colors hover:bg-[rgb(255_255_255/8%)]"
          >
            Export
            <img src="/images/dashboard/export.svg" alt="" width={16} height={16} className="block size-4" />
          </button>
          <Link
            to="/wallet"
            className="flex h-[60px] items-center gap-2 rounded-[12px] bg-blue-500 px-5 text-sm leading-5 text-[#fff] transition-colors hover:bg-blue-600"
          >
            <img src="/images/dashboard/plus.svg" alt="" width={16} height={16} className="block size-4" />
            Create Wallet
          </Link>
        </div>
      </div>
    </section>
  )
}
