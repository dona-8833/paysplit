import { useState } from "react"
import { Copy, Share2 } from "lucide-react"

import { Button } from "@/components/ui/button"

/**
 * "Please pay my salary into: …" with Copy all and Share. Share falls back to copying where the
 * browser can't share.
 */
export function ShareAccount({ text }: { text: string }) {
  const [notice, setNotice] = useState("")

  async function copy(done = "Payment details copied. Paste them to your employer.") {
    try {
      await navigator.clipboard.writeText(text)
      setNotice(done)
    } catch {
      setNotice("Couldn't copy. Select the text above and copy it.")
    }
  }

  async function share() {
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "My salary account", text })
        return
      } catch (error) {
        // The user closed the share sheet: nothing to do.
        if (error instanceof DOMException && error.name === "AbortError") return
      }
    }
    await copy()
  }

  return (
    <div className="flex flex-col gap-3 rounded-[16px] border border-[#e4e4e4] bg-[#f9f9f9] p-4 font-inter">
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-sm leading-5 font-medium text-ink-900">Send this to your employer</p>
        <p className="text-sm leading-5 break-words text-ink-700">{text}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="light-outline"
          aria-label="Copy all payment details"
          onClick={() => void copy("Payment details copied.")}
        >
          <Copy aria-hidden="true" className="size-4" />
          Copy all
        </Button>
        <Button type="button" variant="light-outline" onClick={() => void share()}>
          <Share2 aria-hidden="true" className="size-4" />
          Share account details
        </Button>
      </div>
      <p role="status" className="text-sm leading-5 text-ink-600 empty:hidden">
        {notice}
      </p>
    </div>
  )
}
