import { useState } from "react"
import { cn } from "cn"

type CopyButtonProps = {
  value: string
  /** What is copied, for the accessible name, e.g. "account number". */
  label: string
  /** 24px icon artwork; the green copy icon by default. */
  icon?: string
  className?: string
}

/** Copies a value to the clipboard and briefly confirms it. */
export function CopyButton({ value, label, icon = "/images/dashboard/copy.png", className }: CopyButtonProps) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      // Clipboard access can be refused; the value stays selectable on screen.
    }
  }

  return (
    <>
    <button
      type="button"
      onClick={copy}
      aria-label={copied ? `${label} copied` : `Copy ${label}`}
      title={copied ? "Copied" : "Copy"}
      className={cn("flex rounded-[6px] p-0.5 transition-colors hover:bg-[#eef2f6]", className)}
    >
      <img src={icon} alt="" width={24} height={24} className="block size-6" />
    </button>
    {/* Announces the confirmation; a changed aria-label alone isn't read out. */}
    <span role="status" className="sr-only">
      {copied ? `${label[0].toUpperCase()}${label.slice(1)} copied` : ""}
    </span>
    </>
  )
}
