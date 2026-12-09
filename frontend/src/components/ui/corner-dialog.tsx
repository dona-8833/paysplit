import type { ReactNode } from "react"
import { cn } from "cn"
import { Dialog } from "radix-ui"

type CornerDialogProps = {
  open: boolean
  onClose: () => void
  /** Accessible name, for dialogs whose visible heading is not a Dialog.Title. */
  title?: string
  /** Card width in px, as specified in the design. */
  width: number
  /** Blur the page behind the dim overlay. */
  blur?: boolean
  className?: string
  children: ReactNode
}

/**
 * Dialog card pinned to the top-right corner, under the header actions that open it
 * (Figma "Profile dropdown", "Sign out", "Complete Onboarding"). Centred on small screens.
 */
export function CornerDialog({ open, onClose, title, width, blur = false, className, children }: CornerDialogProps) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay
          className={cn(
            "fixed inset-0 z-50 bg-[rgb(0_0_0/40%)] data-[state=open]:animate-in data-[state=open]:fade-in-0",
            blur && "backdrop-blur-[6px]",
          )}
        />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => event.preventDefault()}
          style={{ maxWidth: width }}
          className={cn(
            "fixed inset-x-4 top-4 z-50 mx-auto max-h-[calc(100dvh-32px)] w-auto overflow-y-auto rounded-[20px] bg-[#fff] font-inter text-[#171918] shadow-ui-xl outline-none sm:inset-x-auto sm:top-7 sm:right-7 sm:w-full",
            "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-top-2",
            className,
          )}
        >
          {title && <Dialog.Title className="sr-only">{title}</Dialog.Title>}
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export const CornerDialogTitle = Dialog.Title
export const CornerDialogClose = Dialog.Close
