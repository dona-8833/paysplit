import { cn } from "cn"
import { X } from "lucide-react"
import { Toast } from "radix-ui"
import { Link } from "react-router"

import { dismissToast, useToasts } from "@/lib/toast"

/** Renders toasts from lib/toast. Mounted once inside the router so actions can link in-app. */
export function Toaster() {
  const toasts = useToasts()

  return (
    <Toast.Provider swipeDirection="right" duration={6000}>
      {toasts.map((item) => (
        <Toast.Root
          key={item.id}
          type={item.tone === "error" ? "foreground" : "background"}
          onOpenChange={(open) => {
            if (!open) dismissToast(item.id)
          }}
          className={cn(
            "flex w-full items-start gap-3 rounded-[14px] border bg-[#fff] p-4 font-inter shadow-[0_12px_32px_rgb(16_24_40/14%)]",
            "data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom-2 data-[state=closed]:animate-out data-[state=closed]:fade-out-0",
            item.tone === "error" ? "border-[#f3c5c5]" : "border-[#e4e4e4]",
          )}
        >
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            {item.title && (
              <Toast.Title className="text-sm leading-5 font-semibold text-ink-900">{item.title}</Toast.Title>
            )}
            <Toast.Description className="text-sm leading-5 text-ink-700">{item.message}</Toast.Description>
            {item.action && (
              <Toast.Action asChild altText={`${item.action.label}: ${item.action.to}`}>
                <Link
                  to={item.action.to}
                  onClick={() => dismissToast(item.id)}
                  className="w-fit text-sm leading-5 font-medium text-blue-500 underline"
                >
                  {item.action.label}
                </Link>
              </Toast.Action>
            )}
          </div>
          <Toast.Close
            aria-label="Dismiss"
            className="flex size-6 shrink-0 items-center justify-center rounded text-ink-500 hover:text-ink-900"
          >
            <X className="size-4" aria-hidden="true" />
          </Toast.Close>
        </Toast.Root>
      ))}
      <Toast.Viewport className="fixed right-4 bottom-[calc(80px+env(safe-area-inset-bottom))] z-[60] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2 outline-none lg:bottom-6" />
    </Toast.Provider>
  )
}
