import { useState } from "react"

import { Button } from "@/components/ui/button"

/**
 * Recovery codes, shown once (enrolment and "Create new recovery codes"). They live only in the
 * parent's state and are gone when it closes; the download is made in memory, never stored.
 */
export function RecoveryCodes({ codes, onDone, doneLabel = "Continue" }: { codes: string[]; onDone: () => void; doneLabel?: string }) {
  const [saved, setSaved] = useState(false)
  const [copied, setCopied] = useState(false)
  const text = codes.join("\n")

  async function copyAll() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      // Clipboard refused: the codes stay selectable on screen.
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([`PaySplit Admin recovery codes\n\n${text}\n`], { type: "text/plain" }))
    const link = document.createElement("a")
    link.href = url
    link.download = "paysplit-admin-recovery-codes.txt"
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm leading-5 text-[#555653]">
        Each code works once, if you lose access to your authenticator app. We won&apos;t show them again.
      </p>
      <ul aria-label="Recovery codes" className="grid grid-cols-2 gap-2 rounded-[12px] border border-[#e4e4e4] bg-[#f9fafb] p-4 font-mono text-sm">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="light-outline" className="h-10 rounded-[12px] px-4" onClick={() => void copyAll()}>
          {copied ? "Copied" : "Copy all"}
        </Button>
        <Button type="button" variant="light-outline" className="h-10 rounded-[12px] px-4" onClick={download}>
          Download .txt
        </Button>
        <span role="status" className="sr-only">
          {copied ? "Recovery codes copied" : ""}
        </span>
      </div>
      <label className="flex items-start gap-2 text-sm leading-5 text-[#171918]">
        <input type="checkbox" className="mt-0.5 size-4" checked={saved} onChange={(event) => setSaved(event.target.checked)} />
        I&apos;ve saved these codes somewhere safe
      </label>
      <Button type="button" variant="brand" size="xl" disabled={!saved} onClick={onDone}>
        {doneLabel}
      </Button>
    </div>
  )
}
