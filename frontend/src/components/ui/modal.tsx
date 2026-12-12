import { useRef, type ReactNode } from "react"
import { cn } from "cn"
import { Dialog } from "radix-ui"

type ModalProps = {
  open?: boolean
  onClose: () => void
  /** Hidden accessible name, only for modals without a ModalHeader (which names the dialog itself). */
  title?: string
  /** Max card width in px, as specified per modal in the design. */
  width?: number
  className?: string
  children: ReactNode
}

/**
 * Light modal card on a dimmed, blurred backdrop (Figma "Modal" + "Rectangle 1071").
 * Built on Radix Dialog for focus trapping, Escape-to-close and aria wiring.
 */
export function Modal({ open = true, onClose, title, width = 540, className, children }: ModalProps) {
  const contentRef = useRef<HTMLDivElement>(null)

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[rgb(0_0_0/40%)] backdrop-blur-[6px] data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        {/* Phones: wide side margins so the card reads as a dialog, not a full screen. */}
        <div className="fixed inset-0 z-50 grid grid-cols-[minmax(0,1fr)] place-items-center px-8 py-10 sm:p-4">
          <Dialog.Content
            ref={contentRef}
            aria-describedby={undefined}
            onOpenAutoFocus={(event) => {
              // Start in the first field rather than on the close button.
              const firstInput = contentRef.current?.querySelector<HTMLElement>("input, [role=checkbox]")
              if (firstInput) {
                event.preventDefault()
                firstInput.focus()
              }
            }}
            style={{ maxWidth: width }}
            className={cn(
              "relative isolate flex w-full flex-col items-center rounded-[20px] bg-[#fff] font-inter text-ink-900 shadow-ui-xl outline-none",
              // Capped height (80% of a phone screen): long forms scroll inside the card, and the
              // scroll doesn't spill over to the page behind it.
              "max-h-[80dvh] overflow-x-hidden overflow-y-auto overscroll-contain sm:max-h-[calc(100dvh-2rem)]",
              // Compact controls on phones: 48px fields and buttons instead of 60px (text stays 16px
              // so iOS doesn't zoom into inputs).
              "max-sm:[&_[data-slot=text-field-control]]:h-12 max-sm:[&_[data-slot=button][data-size=xl]]:h-12",
              "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95",
              className,
            )}
          >
            {title && <Dialog.Title className="sr-only">{title}</Dialog.Title>}
            {children}
          </Dialog.Content>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export function ModalCloseButton({ className }: { className?: string }) {
  return (
    <Dialog.Close
      aria-label="Close"
      className={cn(
        "absolute top-4 right-4 flex items-center justify-center rounded-[8px] p-[10px] transition-colors hover:bg-ink-200/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
        className,
      )}
    >
      <img src="/images/auth/x-close.svg" alt="" width={24} height={24} className="block size-6" />
    </Dialog.Close>
  )
}

type ModalHeaderProps = {
  title: ReactNode
  description?: ReactNode
  /** Brand icon above the title; omit for headers that use custom artwork. */
  showIcon?: boolean
  showClose?: boolean
  titleClassName?: string
  descriptionClassName?: string
  children?: ReactNode
}

export function ModalHeader({
  title,
  description,
  showIcon = true,
  showClose = true,
  titleClassName,
  descriptionClassName,
  children,
}: ModalHeaderProps) {
  return (
    <div className="relative flex w-full flex-col items-center pb-4 sm:pb-5">
      <div className="flex w-full flex-col items-center gap-3 px-5 pt-5 sm:gap-4 sm:px-6 sm:pt-6">
        {showIcon && (
          <img src="/images/auth/paysplit-icon.svg" alt="" width={48} height={48} className="block size-10 sm:size-12" />
        )}
        <div className="flex w-full flex-col items-center gap-1 text-center break-words">
          <Dialog.Title
            className={cn("w-full text-xl leading-7 font-medium text-black sm:text-2xl", titleClassName)}
          >
            {title}
          </Dialog.Title>
          {description && (
            <p className={cn("w-full text-sm leading-5 text-ink-600", descriptionClassName)}>{description}</p>
          )}
        </div>
        {children}
      </div>
      {showClose && <ModalCloseButton />}
    </div>
  )
}

const DIVIDERS = {
  default: "/images/auth/divider.svg",
  wide: "/images/auth/divider-wide.svg",
  narrow: "/images/auth/divider-415.svg",
  medium: "/images/setup/divider-678.svg",
}

type ModalActionsProps = {
  /** Divider artwork sized to the modal width: 540px (default), 803px (wide), 678px (medium) or 415px (narrow). */
  divider?: keyof typeof DIVIDERS
  /** Space above the divider: 32px after a form, none after a header that already pads itself. */
  inset?: boolean
  className?: string
  children: ReactNode
}

export function ModalActions({ divider = "default", inset = true, className, children }: ModalActionsProps) {
  return (
    <div className={cn("flex w-full flex-col items-start", inset && "pt-6 sm:pt-8")}>
      <div className="relative h-[25px] w-full" aria-hidden="true">
        <img
          src={DIVIDERS[divider]}
          alt=""
          className="absolute inset-0 block size-full max-w-none"
        />
      </div>
      <div className={cn("flex w-full flex-col items-center gap-3 px-5 pb-5 sm:px-6 sm:pb-6", className)}>
        {children}
      </div>
    </div>
  )
}

type TextureHeaderProps = {
  title: ReactNode
  description?: ReactNode
  showClose?: boolean
}

/** Centred title over the faded texture backdrop (Figma "Frame 2147224313"), used by the larger form modals. */
export function TextureHeader({ title, description, showClose = false }: TextureHeaderProps) {
  return (
    <div className="relative flex w-full flex-col items-center pt-12 pb-5">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <img
          src="/images/setup/header-texture.jpg"
          alt=""
          className="absolute inset-0 size-full max-w-none object-cover mix-blend-luminosity"
        />
        <div className="absolute inset-0 bg-[linear-gradient(-1.8deg,#fff_37.5%,rgb(255_255_255/89%)_50.2%,rgb(255_255_255/70%)_61.8%,rgb(255_255_255/0%)_92.5%)]" />
      </div>
      <div className="relative flex w-full flex-col items-center gap-1 px-14 text-center font-dm-sans">
        <Dialog.Title className="w-full text-xl leading-7 font-semibold break-words text-ink-900 sm:text-2xl">{title}</Dialog.Title>
        {description && <p className="w-full text-sm leading-5 text-ink-600">{description}</p>}
      </div>
      {showClose && <ModalCloseButton className="top-[46px]" />}
    </div>
  )
}

/** Names the dialog when a modal lays out its own heading instead of using ModalHeader. */
export const ModalTitle = Dialog.Title
