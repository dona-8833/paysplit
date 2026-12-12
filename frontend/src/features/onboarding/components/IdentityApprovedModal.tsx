import { Check } from "lucide-react"
import { Link } from "react-router"

import { Button } from "@/components/ui/button"
import { Modal, ModalActions, ModalTitle } from "@/components/ui/modal"

import { methodCopy } from "../kyc-methods"
import type { KycMethodKey } from "../kyc-types"

type IdentityApprovedModalProps = {
  open: boolean
  onClose: () => void
  /** The verified method, to name it in the message ("Your BVN and liveness check…"). */
  method: KycMethodKey | null
  /** Where "Continue to Setup Checklist" goes. */
  continueTo: string
}

/** Rays behind the badge: soft grey wedges fading out from the centre. */
const RAYS = {
  backgroundImage: "repeating-conic-gradient(from 0deg at 50% 48%, #eef1f5 0deg 9deg, #fff 9deg 30deg)",
  maskImage: "radial-gradient(circle at 50% 48%, #000 25%, transparent 72%)",
  WebkitMaskImage: "radial-gradient(circle at 50% 48%, #000 25%, transparent 72%)",
} as const

/** Shown once Didit's result is approved (the server says so; never the iframe or the URL). */
export function IdentityApprovedModal({ open, onClose, method, continueTo }: IdentityApprovedModalProps) {
  const what = method ? methodCopy(method).inSentence : "ID"

  return (
    <Modal open={open} onClose={onClose} width={460}>
      <div className="relative flex w-full flex-col items-center gap-6 overflow-hidden px-6 pt-20 pb-6 text-center sm:px-14">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={RAYS} />
        <span
          aria-hidden="true"
          className="relative flex size-36 items-center justify-center rounded-full bg-[linear-gradient(180deg,#03101f_0%,#0d3f6b_45%,#2f9ff0_100%)] shadow-ui-xl sm:size-40"
        >
          <Check className="size-20 text-[#fff]" strokeWidth={4} />
        </span>
        <div className="relative flex flex-col gap-2">
          <ModalTitle className="text-2xl leading-8 font-normal text-[#171918]">Identity Approved</ModalTitle>
          <p className="text-base leading-[27px] text-ink-600">
            Your {what} and liveness check have been authenticated by the provider.
          </p>
        </div>
      </div>
      <ModalActions divider="narrow" inset={false}>
        <Button asChild variant="brand" size="xl" className="w-full">
          <Link to={continueTo}>Continue to Setup Checklist</Link>
        </Button>
      </ModalActions>
    </Modal>
  )
}
