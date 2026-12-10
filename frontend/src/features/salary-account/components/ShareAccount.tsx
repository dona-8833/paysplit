import { useState } from "react"
import { Share2 } from "lucide-react"

import { CopyButton } from "@/components/common/CopyButton"
import { Button } from "@/components/ui/button"

/** Copy and share "Please pay my salary into: …". Share falls back to copying where the browser can't share. */
export function ShareAccount({ text }: { text: string }) {
  const [notice, setNotice] = useState("")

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
    try {
      await navigator.clipboard.writeText(text)
      setNotice("Payment details copied. Paste them to your employer.")
    } catch {
      setNotice("Couldn't copy. Select the text above and copy it.")
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-[16px] border border-[#e4e4e4] bg-[#f9f9f9] p-4 font-inter">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-sm leading-5 font-medium text-ink-900">Send this to your employer</p>
          <p className="text-sm leading-5 break-words text-ink-700">{text}</p>
        </div>
        <CopyButton value={text} label="payment details" />
      </div>
      <Button type="button" variant="light-outline" onClick={() => void share()} className="self-start">
        <Share2 aria-hidden="true" className="size-4" />
        Share account details
      </Button>
      <p role="status" className="text-sm leading-5 text-ink-600 empty:hidden">
        {notice}
      </p>
    </div>
  )
}
