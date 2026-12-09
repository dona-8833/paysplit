import { useState } from "react"
import { useNavigate } from "react-router"

import { OtpInput } from "@/components/ui/otp-input"
import { StepCard } from "../components/KycFields"
import { maskPhone, NIGERIA_METHOD_LABELS, useKyc } from "../kyc"

export function VerifyIdStep() {
  const navigate = useNavigate()
  const { data } = useKyc()
  const [code, setCode] = useState<string[]>(() => Array(6).fill(""))
  const [resent, setResent] = useState(false)
  const { short } = NIGERIA_METHOD_LABELS[data.nigeriaMethod]
  const maskedPhone = maskPhone(data.phone)

  return (
    <StepCard
      title={`Verify ${short}`}
      description={`We've sent a code to ${maskedPhone ?? `the phone number linked to your ${short}`}`}
      submitLabel={`Verify ${short} phone number`}
      submitDisabled={!code.every(Boolean)}
      onSubmit={() => navigate("/kyc/liveness")}
    >
      <div className="flex w-full flex-col items-center gap-3">
        <OtpInput value={code} onChange={setCode} />
        <p className="w-full text-center text-sm leading-5 text-ink-600" aria-live="polite">
          {resent ? (
            "A new code is on its way."
          ) : (
            <>
              Didn’t get a code?{" "}
              <button type="button" onClick={() => setResent(true)} className="underline hover:text-ink-900">
                Click to resend
              </button>
              .
            </>
          )}
        </p>
      </div>
    </StepCard>
  )
}
